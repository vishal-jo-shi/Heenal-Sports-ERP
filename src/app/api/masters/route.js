import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/supabase/require-admin";

// GET: Fetch lists from all masters to populate select input elements
export async function GET() {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const brands = await db.query("SELECT id, brand_name FROM brand_master WHERE is_active = TRUE ORDER BY brand_name ASC;");
    const locations = await db.query(`
      SELECT
        location.id, location.parent_location_id, location.location_name,
        location.unique_location_code,
        parent.location_name AS parent_location_name,
        CASE
          WHEN parent.id IS NULL THEN location.location_name
          ELSE parent.location_name || ' / ' || location.location_name
        END AS display_name
      FROM location_master location
      LEFT JOIN location_master parent ON parent.id = location.parent_location_id
      ORDER BY parent.location_name NULLS FIRST, location.location_name
    `);
    const categories = await db.query("SELECT id, category_name FROM category_master ORDER BY category_name ASC;");
    const subcategories = await db.query(`
      SELECT s.id, s.category_id, s.subcategory_name, c.category_name
      FROM subcategory_master s
      JOIN category_master c ON c.id = s.category_id
      ORDER BY c.category_name, s.subcategory_name ASC
    `);

    return Response.json({
      brands: brands.rows || [],
      locations: locations.rows || [],
      categories: categories.rows || [],
      subcategories: subcategories.rows || []
    });
  } catch (error) {
    console.error("Master registry loading fault:", error);
    return Response.json({ error: "Failed to load infrastructure master lists." }, { status: 500 });
  }
}

// POST: Add a new master option dynamically from administrative panels
export async function POST(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const body = await request.json();
    if (!body || typeof body !== "object") {
      return Response.json({ error: "A master entry is required." }, { status: 400 });
    }
    const { target_master } = body;

    if (target_master === "BRAND") {
      const brandName = typeof body.brand_name === "string" ? body.brand_name.trim() : "";
      if (!brandName) {
        return Response.json({ error: "Brand name is required." }, { status: 400 });
      }
      const res = await db.query(
        "INSERT INTO brand_master (brand_name, company_entity_name, vendor_contact_email) VALUES ($1, $2, $3) RETURNING *",
        [brandName, body.company_entity_name || null, body.vendor_contact_email || null]
      );
      return Response.json({ success: true, item: res.rows[0] });
    }

    if (target_master === "LOCATION") {
      const locationName = typeof body.location_name === "string" ? body.location_name.trim() : "";
      const parentId = body.parent_location_id ? Number(body.parent_location_id) : null;
      if (!locationName || locationName.length > 150) {
        return Response.json({ error: "Location name is required and must not exceed 150 characters." }, { status: 400 });
      }
      if (parentId !== null && (!Number.isSafeInteger(parentId) || parentId < 1)) {
        return Response.json({ error: "Choose a valid higher-level location." }, { status: 400 });
      }

      let parentLocation = null;
      if (parentId !== null) {
        const parentResult = await db.query(
          "SELECT id, location_name, unique_location_code, parent_location_id FROM location_master WHERE id = $1",
          [parentId]
        );
        parentLocation = parentResult.rows[0];
        if (!parentLocation || parentLocation.parent_location_id !== null) {
          return Response.json({ error: "Sub-locations must belong directly to a higher-level location." }, { status: 400 });
        }
      }

      const slug = locationName.toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 55);
      if (!slug) {
        return Response.json({ error: "Location name must include at least one letter or number." }, { status: 400 });
      }
      const codePrefix = parentLocation ? parentLocation.unique_location_code : "FAC";
      const code = `${codePrefix}-${slug}`.slice(0, 100);
      const res = await db.query(
        `INSERT INTO location_master (
           facility_name, zone_aisle, shelf_bin, parent_location_id,
           location_name, unique_location_code
         )
         VALUES ($1, NULL, NULL, $2, $3, $4)
         RETURNING id, parent_location_id, location_name, unique_location_code`,
        [parentLocation?.location_name || locationName, parentId, locationName, code]
      );
      return Response.json({ success: true, item: res.rows[0] });
    }

    if (target_master === "CATEGORY") {
      const categoryName = typeof body.category_name === "string" ? body.category_name.trim() : "";
      if (!categoryName) {
        return Response.json({ error: "Category name is required." }, { status: 400 });
      }
      const res = await db.query(
        "INSERT INTO category_master (category_name, tax_hsn_code) VALUES ($1, $2) RETURNING *",
        [categoryName, body.tax_hsn_code || null]
      );
      return Response.json({ success: true, item: res.rows[0] });
    }

    if (target_master === "SUBCATEGORY") {
      const categoryId = Number(body.category_id);
      const subcategoryName = typeof body.subcategory_name === "string"
        ? body.subcategory_name.trim()
        : "";
      if (!Number.isSafeInteger(categoryId) || categoryId < 1 || !subcategoryName) {
        return Response.json(
          { error: "Choose a category and provide a subcategory name." },
          { status: 400 }
        );
      }
      const category = await db.query(
        "SELECT id FROM category_master WHERE id = $1",
        [categoryId]
      );
      if (category.rows.length === 0) {
        return Response.json({ error: "The selected category does not exist." }, { status: 400 });
      }
      const result = await db.query(
        `INSERT INTO subcategory_master (category_id, subcategory_name)
         VALUES ($1, $2)
         RETURNING id, category_id, subcategory_name`,
        [categoryId, subcategoryName]
      );
      return Response.json({ success: true, item: result.rows[0] });
    }

    return Response.json({ error: "Invalid operational master directive targets." }, { status: 400 });
  } catch (err) {
    console.error("Failed creating master entry:", err);
    if (err.code === "23505") {
      return Response.json({ error: "That master entry already exists." }, { status: 409 });
    }
    return Response.json({ error: err.message || "Could not create the master entry." }, { status: 500 });
  }
}
