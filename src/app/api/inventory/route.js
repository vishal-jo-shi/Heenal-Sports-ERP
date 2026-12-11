import { databaseFailureResponse, db, publicDatabaseError } from "@/lib/db";
import {
  deleteInventoryBatch,
  getPaginatedProducts,
  registerNewProduct,
  updateInventoryRecord
} from "@/modules/products";
import { processTransaction } from "@/modules/ledger";
import {
  authorizationResponse,
  getUserAuthorization,
  requireAdmin
} from "@/lib/supabase/require-admin";
import { inventoryFiltersSchema, validateQuery } from "@/lib/validation";

// GET: Fetches the current inventory page and master metadata for entry forms.
export async function GET(request) {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;
  const isManager = authorization.role === "manager";

  try {
    const queryResult = validateQuery(inventoryFiltersSchema)(new URL(request.url).searchParams);
    if (queryResult.error) return Response.json({ error: queryResult.error }, { status: 400 });

    const filters = queryResult.data;
    const viewMode = isManager ? "variation" : (filters.viewMode || "batch");
    filters.viewMode = viewMode;
    const page = Number(filters.page) || 1;

    const [inventory, catalog, brands, locations, categories, subcategories] = await Promise.all([
      getPaginatedProducts(page, 20, filters, viewMode, {
        includeCost: !isManager,
        includePurchasingDetails: !isManager
      }),
      isManager ? Promise.resolve({ rows: [] }) : db.query(`
        SELECT
          v.id AS variant_id,
          v.sku,
          v.qr_code,
          v.selling_price,
          v.base_unit,
          COALESCE((
            SELECT JSON_AGG(JSON_BUILD_OBJECT(
              'id', pack.id,
              'pack_name', pack.pack_name,
              'units_per_pack', pack.units_per_pack,
              'selling_price', pack.selling_price
            ) ORDER BY pack.units_per_pack)
            FROM variation_pack_options pack
            WHERE pack.variation_id = v.id AND pack.is_active = TRUE
          ), '[]'::json) AS pack_options,
          p.product_name,
          bm.brand_name,
          cm.category_name,
          scm.subcategory_name
        FROM variations v
        JOIN products p ON v.product_id = p.id
        LEFT JOIN brand_master bm ON p.brand_id = bm.id
        LEFT JOIN category_master cm ON p.category_id = cm.id
        LEFT JOIN subcategory_master scm ON p.subcategory_id = scm.id
        ORDER BY v.sku ASC
      `),
      db.query("SELECT id, brand_name FROM brand_master WHERE is_active = TRUE ORDER BY brand_name ASC"),
      db.query(`
        SELECT
          location.id, location.parent_location_id, location.location_name,
          location.location_code,
          parent.location_name AS parent_location_name,
          CASE WHEN parent.id IS NULL THEN location.location_name
               ELSE parent.location_name || ' / ' || location.location_name END AS display_name
        FROM location_master location
        LEFT JOIN location_master parent ON parent.id = location.parent_location_id
        ORDER BY parent.location_name NULLS FIRST, location.location_name
      `),
      db.query("SELECT id, category_name FROM category_master ORDER BY category_name ASC"),
      db.query(`
        SELECT subcategory_master.id, subcategory_master.category_id,
               subcategory_master.subcategory_name, category_master.category_name
        FROM subcategory_master
        JOIN category_master ON category_master.id = subcategory_master.category_id
        ORDER BY category_master.category_name, subcategory_master.subcategory_name ASC
      `)
    ]);

    const products = isManager
      ? inventory.products.map(product => Object.fromEntries(
          Object.entries(product).filter(([key]) =>
            ![
              "cost_price", "max_cost_price", "supplier_manufacturer", "batch_number",
              "received_date", "dates_meta", "mrp", "max_mrp", "batch_count"
            ].includes(key)
          )
        ))
      : inventory.products;

    return Response.json({
      ...inventory,
      products,
      viewMode,
      catalog: catalog.rows,
      masters: {
        brands: brands.rows,
        locations: locations.rows,
        categories: categories.rows,
        subcategories: subcategories.rows
      }
    });
  } catch (error) {
    return databaseFailureResponse(error, "Inventory could not be loaded.");
  }
}

// POST: Direct entry routing parsing payloads into transaction engines
export async function POST(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const authorization = await getUserAuthorization();
    const data = await request.json();
    if (data?.action === "TRANSACTION") {
      const result = await processTransaction(data.id, data.type);
      if (result.error) {
        return Response.json({ error: result.error }, { status: 400 });
      }
      return Response.json(result);
    }

    const result = await registerNewProduct({
      ...data,
      created_by_email: authorization?.email || null,
      updated_by_email: authorization?.email || null
    });
    return Response.json({ success: true, batch: result });
  } catch (error) {
    const described = publicDatabaseError(error);
    if (described) return databaseFailureResponse(error, "The product could not be saved.");
    console.error("Product inward registration failure:", error);
    return Response.json({ error: error.message || "Failed to process inbound lot entry.", retryable: false }, { status: 400 });
  }
}

export async function PATCH(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const authorization = await getUserAuthorization();
    const data = await request.json();
    const result = await updateInventoryRecord({
      ...data,
      updated_by_email: authorization?.email || null
    });
    return Response.json(result);
  } catch (error) {
    const described = publicDatabaseError(error);
    if (described) return databaseFailureResponse(error, "The inventory record could not be updated.");
    console.error("Inventory update failed:", error);
    const status = error.code === "23505" ? 409 : 400;
    return Response.json(
      { error: error.message || "Failed to update the inventory record.", retryable: false },
      { status }
    );
  }
}

export async function DELETE(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The delete request must contain valid JSON." }, { status: 400 });
  }
  if (!body?.batch_id) {
    return Response.json({ error: "A batch ID is required." }, { status: 400 });
  }
  if (body.expected_on_hand_qty == null) {
    return Response.json({ error: "The expected batch quantity is required." }, { status: 400 });
  }

  try {
    const authorization = await getUserAuthorization();
    const deleted = await deleteInventoryBatch(
      body.batch_id,
      body.expected_on_hand_qty,
      authorization.email
    );
    return Response.json({ success: true, deleted });
  } catch (error) {
    if (publicDatabaseError(error)) {
      return databaseFailureResponse(error, "The batch could not be deleted.");
    }
    console.error("Inventory batch deletion failed:", error);
    return Response.json(
      { error: error.message || "The batch could not be deleted.", retryable: false },
      { status: error.status || (error.code === "23503" ? 409 : 400) }
    );
  }
}
