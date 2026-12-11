import { databaseFailureResponse, db, publicDatabaseError } from "@/lib/db";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { randomUUID } from "node:crypto";

// GET: Fetch lists from all masters to populate select input elements
export async function GET() {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const brands = await db.query(`
      SELECT id, brand_name, company_entity_name, vendor_contact_email
      FROM brand_master
      WHERE is_active = TRUE
      ORDER BY brand_name ASC
    `);
    const locations = await db.query(`
      SELECT
        location.id, location.parent_location_id, location.location_name,
        location.location_code,
        parent.location_name AS parent_location_name,
        CASE
          WHEN parent.id IS NULL THEN location.location_name
          ELSE parent.location_name || ' / ' || location.location_name
        END AS display_name
      FROM location_master location
      LEFT JOIN location_master parent ON parent.id = location.parent_location_id
      ORDER BY parent.location_name NULLS FIRST, location.location_name
    `);
    const categories = await db.query("SELECT id, category_name, tax_hsn_code FROM category_master ORDER BY category_name ASC;");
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
    return databaseFailureResponse(error, "The master lists could not be loaded.");
  }
}

// POST: Add a new master option dynamically from administrative panels
export async function POST(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The master entry must contain valid JSON." }, { status: 400 });
  }

  try {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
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
          "SELECT id, location_name, parent_location_id FROM location_master WHERE id = $1",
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
      const code = `LOC-${parentId || "ROOT"}-${slug}-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
      const res = await db.query(
        `INSERT INTO location_master (
           facility_name, zone_aisle, shelf_bin, parent_location_id,
           location_name, location_code, unique_location_code
         )
         VALUES ($1, NULL, NULL, $2, $3, $4, $5)
         RETURNING id, parent_location_id, location_name, location_code`,
        [parentLocation?.location_name || locationName, parentId, locationName, slug, code]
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
    if (publicDatabaseError(err)) return databaseFailureResponse(err, "The master entry could not be created.");
    console.error("Failed creating master entry:", err);
    if (err.code === "23505") {
      return Response.json({ error: "That master entry already exists." }, { status: 409 });
    }
    return Response.json({ error: err.message || "Could not create the master entry." }, { status: 500 });
  }
}

function readMasterId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function masterWriteError(error, fallback) {
  if (publicDatabaseError(error)) return databaseFailureResponse(error, fallback);
  console.error("Master update failed:", error);
  if (error.code === "23505") {
    return Response.json({ error: "That master entry already exists." }, { status: 409 });
  }
  if (error.code === "23503") {
    return Response.json(
      { error: "This master is still used by products, stock, or other masters." },
      { status: 409 }
    );
  }
  return Response.json({ error: error.message || fallback }, { status: 500 });
}

export async function PATCH(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The master update must contain valid JSON." }, { status: 400 });
  }

  try {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "A master update is required." }, { status: 400 });
    }
    const id = readMasterId(body?.id);
    if (!id) return Response.json({ error: "A valid master id is required." }, { status: 400 });

    if (body.target_master === "BRAND") {
      const brandName = typeof body.brand_name === "string" ? body.brand_name.trim() : "";
      if (!brandName || brandName.length > 150) {
        return Response.json({ error: "Brand name is required and must not exceed 150 characters." }, { status: 400 });
      }
      const company = typeof body.company_entity_name === "string" ? body.company_entity_name.trim() : "";
      const email = typeof body.vendor_contact_email === "string" ? body.vendor_contact_email.trim() : "";
      const res = await db.query(
        `UPDATE brand_master
         SET brand_name = $1, company_entity_name = $2, vendor_contact_email = $3
         WHERE id = $4 AND is_active = TRUE
         RETURNING id, brand_name, company_entity_name, vendor_contact_email`,
        [brandName, company || null, email || null, id]
      );
      if (!res.rows[0]) return Response.json({ error: "Brand not found." }, { status: 404 });
      return Response.json({ success: true, item: res.rows[0] });
    }

    if (body.target_master === "LOCATION") {
      const locationName = typeof body.location_name === "string" ? body.location_name.trim() : "";
      if (!locationName || locationName.length > 150) {
        return Response.json({ error: "Location name is required and must not exceed 150 characters." }, { status: 400 });
      }
      const locationCode = locationName.toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 55);
      if (!locationCode) {
        return Response.json({ error: "Location name must include at least one letter or number." }, { status: 400 });
      }
      const res = await db.query(
        `UPDATE location_master
         SET location_name = $1,
             location_code = $2,
             facility_name = CASE WHEN parent_location_id IS NULL THEN $1 ELSE facility_name END
         WHERE id = $3
         RETURNING id, parent_location_id, location_name, location_code`,
        [locationName, locationCode, id]
      );
      if (!res.rows[0]) return Response.json({ error: "Location not found." }, { status: 404 });
      return Response.json({ success: true, item: res.rows[0] });
    }

    if (body.target_master === "CATEGORY") {
      const categoryName = typeof body.category_name === "string" ? body.category_name.trim() : "";
      if (!categoryName || categoryName.length > 100) {
        return Response.json({ error: "Category name is required and must not exceed 100 characters." }, { status: 400 });
      }
      const taxCode = typeof body.tax_hsn_code === "string" ? body.tax_hsn_code.trim() : "";
      const res = await db.query(
        `UPDATE category_master
         SET category_name = $1, tax_hsn_code = $2
         WHERE id = $3
         RETURNING id, category_name, tax_hsn_code`,
        [categoryName, taxCode || null, id]
      );
      if (!res.rows[0]) return Response.json({ error: "Category not found." }, { status: 404 });
      return Response.json({ success: true, item: res.rows[0] });
    }

    if (body.target_master === "SUBCATEGORY") {
      const categoryId = Number(body.category_id);
      const subcategoryName = typeof body.subcategory_name === "string" ? body.subcategory_name.trim() : "";
      if (!Number.isSafeInteger(categoryId) || categoryId < 1 || !subcategoryName || subcategoryName.length > 100) {
        return Response.json({ error: "Choose a category and provide a subcategory name." }, { status: 400 });
      }
      const category = await db.query("SELECT id FROM category_master WHERE id = $1", [categoryId]);
      if (category.rows.length === 0) {
        return Response.json({ error: "The selected category does not exist." }, { status: 400 });
      }
      const res = await db.query(
        `UPDATE subcategory_master
         SET category_id = $1, subcategory_name = $2
         WHERE id = $3
         RETURNING id, category_id, subcategory_name`,
        [categoryId, subcategoryName, id]
      );
      if (!res.rows[0]) return Response.json({ error: "Subcategory not found." }, { status: 404 });
      return Response.json({ success: true, item: res.rows[0] });
    }

    return Response.json({ error: "Invalid operational master directive targets." }, { status: 400 });
  } catch (error) {
    return masterWriteError(error, "Could not update the master entry.");
  }
}

export async function DELETE(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const { searchParams } = new URL(request.url);
    const target = searchParams.get("target_master");
    const id = readMasterId(searchParams.get("id"));
    if (!id) return Response.json({ error: "A valid master id is required." }, { status: 400 });

    if (target === "BRAND") {
      const used = await db.query("SELECT 1 FROM products WHERE brand_id = $1 LIMIT 1", [id]);
      if (used.rowCount > 0) {
        const res = await db.query(
          "UPDATE brand_master SET is_active = FALSE WHERE id = $1 AND is_active = TRUE RETURNING id",
          [id]
        );
        if (!res.rows[0]) return Response.json({ error: "Brand not found." }, { status: 404 });
        return Response.json({ success: true, deactivated: true });
      }
      const res = await db.query("DELETE FROM brand_master WHERE id = $1 RETURNING id", [id]);
      if (!res.rows[0]) return Response.json({ error: "Brand not found." }, { status: 404 });
      return Response.json({ success: true });
    }

    if (target === "LOCATION") {
      const used = await db.query(
        `SELECT 1 FROM location_master WHERE parent_location_id = $1
         UNION ALL
         SELECT 1 FROM batches WHERE location_id = $1
         LIMIT 1`,
        [id]
      );
      if (used.rowCount > 0) {
        return Response.json(
          { error: "Remove child locations and stock batches that use this location first." },
          { status: 409 }
        );
      }
      const res = await db.query("DELETE FROM location_master WHERE id = $1 RETURNING id", [id]);
      if (!res.rows[0]) return Response.json({ error: "Location not found." }, { status: 404 });
      return Response.json({ success: true });
    }

    if (target === "CATEGORY") {
      const used = await db.query(
        `SELECT 1 FROM subcategory_master WHERE category_id = $1
         UNION ALL
         SELECT 1 FROM products WHERE category_id = $1
         LIMIT 1`,
        [id]
      );
      if (used.rowCount > 0) {
        return Response.json(
          { error: "Remove subcategories and products that use this category first." },
          { status: 409 }
        );
      }
      const res = await db.query("DELETE FROM category_master WHERE id = $1 RETURNING id", [id]);
      if (!res.rows[0]) return Response.json({ error: "Category not found." }, { status: 404 });
      return Response.json({ success: true });
    }

    if (target === "SUBCATEGORY") {
      const used = await db.query("SELECT 1 FROM products WHERE subcategory_id = $1 LIMIT 1", [id]);
      if (used.rowCount > 0) {
        return Response.json(
          { error: "Remove products that use this subcategory first." },
          { status: 409 }
        );
      }
      const res = await db.query("DELETE FROM subcategory_master WHERE id = $1 RETURNING id", [id]);
      if (!res.rows[0]) return Response.json({ error: "Subcategory not found." }, { status: 404 });
      return Response.json({ success: true });
    }

    return Response.json({ error: "Invalid operational master directive targets." }, { status: 400 });
  } catch (error) {
    return masterWriteError(error, "Could not delete the master entry.");
  }
}
