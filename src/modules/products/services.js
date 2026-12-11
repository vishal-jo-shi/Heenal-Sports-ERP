import { db } from "@/lib/db";
import { validateManualQrCode, assertQrCodeAvailable } from "@/lib/variation-qr";
import { convertToBaseUnits, normalizeBaseUnit, normalizePackOptions } from "./units";

export async function getPaginatedProducts(
  page = 1,
  pageSize = 20,
  filters = {},
  viewMode = "batch",
  { includeCost = true, includePurchasingDetails = true } = {}
) {
  if (!["batch", "variation"].includes(viewMode)) {
    throw new Error("Inventory view must be batch or variation.");
  }
  const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(pageSize, 10) || 20));
  const offset = (currentPage - 1) * limit;
  const fromClause = `
    FROM products p
    JOIN variations v ON p.id = v.product_id
    LEFT JOIN batches b ON v.id = b.variation_id
    LEFT JOIN batches origin_batch ON origin_batch.id = b.origin_batch_id
    LEFT JOIN location_master lm ON b.location_id = lm.id
    LEFT JOIN location_master parent_lm ON parent_lm.id = lm.parent_location_id
    LEFT JOIN brand_master bm ON p.brand_id = bm.id
    LEFT JOIN category_master cm ON p.category_id = cm.id
    LEFT JOIN subcategory_master scm ON p.subcategory_id = scm.id
  `;
  const conditions = [];
  const queryParams = [];
  const addCondition = (condition, value) => {
    queryParams.push(value);
    conditions.push(condition.replace("?", `$${queryParams.length}`));
  };

  const search = String(filters.search || "").trim();
  if (search) {
    queryParams.push(`%${search}%`);
    const parameter = `$${queryParams.length}`;
    const searchableColumns = [
      `p.product_name ILIKE ${parameter}`,
      `bm.brand_name ILIKE ${parameter}`,
      `v.sku ILIKE ${parameter}`,
      `lm.unique_location_code ILIKE ${parameter}`,
      `lm.location_code ILIKE ${parameter}`,
      `lm.location_name ILIKE ${parameter}`,
      `parent_lm.location_name ILIKE ${parameter}`,
      `cm.category_name ILIKE ${parameter}`,
      `scm.subcategory_name ILIKE ${parameter}`
    ];
    if (includePurchasingDetails) {
      searchableColumns.push(
        `b.batch_number ILIKE ${parameter}`,
        `origin_batch.batch_number ILIKE ${parameter}`,
        `b.supplier_manufacturer ILIKE ${parameter}`
      );
    }
    conditions.push(`(${searchableColumns.join(" OR ")})`);
  }

  const sku = String(filters.sku || "").trim();
  if (sku) addCondition("v.sku ILIKE ?", `%${sku}%`);

  for (const [filterName, column] of [
    ["brandId", "p.brand_id"],
    ["categoryId", "p.category_id"],
    ["subcategoryId", "p.subcategory_id"]
  ]) {
    if (filters[filterName]) {
      const id = Number(filters[filterName]);
      if (!Number.isSafeInteger(id) || id < 1) {
        throw new Error(`Invalid ${filterName} filter.`);
      }
      addCondition(`${column} = ?`, id);
    }
  }
  if (filters.locationId) {
    const id = Number(filters.locationId);
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new Error("Invalid locationId filter.");
    }
    queryParams.push(id);
    const parameter = `$${queryParams.length}`;
    conditions.push(`(b.location_id = ${parameter} OR lm.parent_location_id = ${parameter})`);
  }

  let havingClause = "";
  switch (filters.stockStatus) {
    case "":
    case undefined:
      break;
    case "in-stock":
      if (viewMode === "variation") havingClause = "HAVING COALESCE(SUM(b.on_hand_qty), 0) > 0";
      else conditions.push("COALESCE(b.on_hand_qty, 0) > 0");
      break;
    case "low-stock":
      if (viewMode === "variation") havingClause = "HAVING COALESCE(SUM(b.on_hand_qty), 0) BETWEEN 1 AND 5";
      else conditions.push("COALESCE(b.on_hand_qty, 0) BETWEEN 1 AND 5");
      break;
    case "out-of-stock":
      if (viewMode === "variation") havingClause = "HAVING COALESCE(SUM(b.on_hand_qty), 0) = 0";
      else conditions.push("COALESCE(b.on_hand_qty, 0) = 0");
      break;
    default:
      throw new Error("Invalid stock status filter.");
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const productsQuery = viewMode === "batch" ? `
    SELECT
      p.id AS product_id,
      p.product_name,
      p.brand_id,
      p.shared_specs,
      p.has_variable_prices,
      p.default_selling_price,
      bm.brand_name,
      v.id AS variant_id,
      v.sku,
      v.qr_code,
      v.base_unit,
      v.specs,
      p.category_id,
      p.subcategory_id,
      b.id AS batch_id,
      NULL::integer AS batch_count,
      COALESCE(origin_batch.batch_number, b.batch_number) AS batch_number,
      b.supplier_manufacturer,
      b.received_date,
      b.dates_meta,
      b.on_hand_qty,
      ${includeCost ? "b.cost_price" : "NULL::numeric"} AS cost_price,
      NULL::numeric AS max_cost_price,
      v.selling_price,
      b.mrp,
      NULL::numeric AS max_mrp,
      b.location_id,
      lm.location_code AS unique_location_code,
      lm.location_code AS location_display,
      cm.category_name,
      scm.subcategory_name
    ${fromClause}
  ` : `
    SELECT
      p.id AS product_id,
      p.product_name,
      p.brand_id,
      p.shared_specs,
      p.has_variable_prices,
      p.default_selling_price,
      bm.brand_name,
      v.id AS variant_id,
      v.sku,
      v.qr_code,
      v.base_unit,
      v.specs,
      p.category_id,
      p.subcategory_id,
      NULL::integer AS batch_id,
      COUNT(DISTINCT b.id)::integer AS batch_count,
      NULL::varchar AS batch_number,
      STRING_AGG(DISTINCT b.supplier_manufacturer, ', ' ORDER BY b.supplier_manufacturer) AS supplier_manufacturer,
      MAX(b.received_date) AS received_date,
      NULL::jsonb AS dates_meta,
      COALESCE(SUM(b.on_hand_qty), 0)::integer AS on_hand_qty,
      ${includeCost ? "MIN(b.cost_price)" : "NULL::numeric"} AS cost_price,
      ${includeCost ? "MAX(b.cost_price)" : "NULL::numeric"} AS max_cost_price,
      v.selling_price,
      MIN(b.mrp) AS mrp,
      MAX(b.mrp) AS max_mrp,
      NULL::integer AS location_id,
      STRING_AGG(DISTINCT lm.location_code, ', ' ORDER BY lm.location_code) AS unique_location_code,
      STRING_AGG(DISTINCT lm.location_code, ', ' ORDER BY lm.location_code) AS location_display,
      cm.category_name,
      scm.subcategory_name
    ${fromClause}
  `;

  const groupByClause = viewMode === "variation"
    ? `GROUP BY
         p.id, p.product_name, p.brand_id, p.shared_specs,
         p.has_variable_prices, p.default_selling_price, bm.brand_name,
         v.id, v.sku, v.qr_code, v.specs, v.selling_price,
         v.base_unit,
         p.category_id, p.subcategory_id, cm.category_name, scm.subcategory_name`
    : "";
  const orderBy = viewMode === "batch"
    ? "ORDER BY b.created_at DESC NULLS LAST, p.product_name, v.sku"
    : "ORDER BY p.product_name, v.sku";
  const productsResult = await db.query(
    `${productsQuery} ${whereClause} ${groupByClause} ${havingClause}
      ${orderBy}
      LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`,
    [...queryParams, limit, offset]
  );
  const countQuery = viewMode === "batch"
    ? `SELECT COUNT(*) ${fromClause} ${whereClause}`
    : `SELECT COUNT(*)::integer AS count FROM (
         SELECT v.id ${fromClause} ${whereClause}
         GROUP BY v.id ${havingClause}
       ) matching_variations`;
  const countResult = await db.query(countQuery, queryParams);
  const totalCount = Number.parseInt(countResult.rows[0]?.count || "0", 10);

  return {
    products: productsResult.rows,
    viewMode,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / limit))
  };
}

async function setAuditEmails(client, { productId = null, variationId = null, batchId = null, userEmail = null }) {
  const normalizedEmail = typeof userEmail === "string" ? userEmail.trim().toLowerCase() : null;
  if (!normalizedEmail) return;

  if (productId !== null) {
    await client.query(
      "UPDATE products SET updated_by_email = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
      [normalizedEmail, productId]
    );
  }
  if (variationId !== null) {
    await client.query(
      "UPDATE variations SET updated_by_email = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
      [normalizedEmail, variationId]
    );
  }
  if (batchId !== null) {
    await client.query(
      "UPDATE batches SET updated_by_email = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
      [normalizedEmail, batchId]
    );
  }
}

export async function registerNewProduct(data) {
  if (!data || typeof data !== "object") {
    throw new Error("A valid shipment entry is required.");
  }

  const enteredQuantity = Number(data.quantity);
  const costPrice = Number(data.cost_price);
  const mrp = Number(data.mrp);
  const batchNumber = String(data.batch_number || "").trim().toUpperCase();
  const supplier = String(data.supplier_manufacturer || "").trim();
  if (!Number.isSafeInteger(enteredQuantity) || enteredQuantity < 1) {
    throw new Error("Quantity must be a positive whole number.");
  }
  if (!Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(mrp) || mrp < 0) {
    throw new Error("Cost price and MRP must be valid non-negative amounts.");
  }
  if (!batchNumber || !supplier) {
    throw new Error("Batch number and supplier are required.");
  }

  return db.transaction(async (client) => {
    let variantId;
    if (data.is_new_catalog_item) {
      const productName = String(data.product_name || "").trim();
      const brandId = Number(data.brand_id);
      const categoryId = Number(data.category_id);
      const subcategoryId = Number(data.subcategory_id);
      const sku = String(data.sku || "").trim().toUpperCase();
      if (!productName || !sku || !Number.isSafeInteger(brandId) || brandId < 1 ||
          !Number.isSafeInteger(categoryId) || categoryId < 1 ||
          !Number.isSafeInteger(subcategoryId) || subcategoryId < 1) {
        throw new Error("Product name, SKU, brand, category, and subcategory are required for a new product.");
      }

      const brandResult = await client.query(
        "SELECT brand_name FROM brand_master WHERE id = $1 AND is_active = TRUE",
        [brandId]
      );
      if (brandResult.rows.length === 0) {
        throw new Error("The selected brand is unavailable.");
      }

      const subcategoryResult = await client.query(
        "SELECT id FROM subcategory_master WHERE id = $1 AND category_id = $2",
        [subcategoryId, categoryId]
      );
      if (subcategoryResult.rows.length === 0) {
        throw new Error("The selected subcategory does not belong to the selected category.");
      }

      const requestedSellingPrice = data.selling_price === "" || data.selling_price == null
        ? mrp
        : Number(data.selling_price);
      const sellingPrice = requestedSellingPrice;
      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        throw new Error("Variation selling price must be a valid non-negative amount.");
      }

      const createdByEmail = typeof data.created_by_email === "string" ? data.created_by_email.trim().toLowerCase() : null;
      const productResult = await client.query(
        `INSERT INTO products (
           product_name, brand_id, category_id, subcategory_id,
           has_variable_prices, default_selling_price, created_by_email, updated_by_email
         )
         VALUES ($1, $2, $3, $4, FALSE, $5, $6, $6)
         RETURNING id`,
        [productName, brandId, categoryId, subcategoryId, sellingPrice, createdByEmail]
      );
      const qrCode = validateManualQrCode(data.qr_code);
      await assertQrCodeAvailable(client, qrCode);
      const baseUnit = normalizeBaseUnit(data.base_unit || "units");
      const variationResult = await client.query(
        `INSERT INTO variations (product_id, sku, qr_code, selling_price, base_unit, specs, created_by_email, updated_by_email)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
         RETURNING id, qr_code`,
        [productResult.rows[0].id, sku, qrCode, sellingPrice, baseUnit, JSON.stringify(data.specs || {}), createdByEmail]
      );
      variantId = variationResult.rows[0].id;
      const packOptions = normalizePackOptions(data.pack_options);
      for (const option of packOptions) {
        await client.query(
          `INSERT INTO variation_pack_options (
             variation_id, pack_name, units_per_pack, selling_price
           ) VALUES ($1, $2, $3, $4)`,
          [variantId, option.pack_name, option.units_per_pack, option.selling_price]
        );
      }
    } else {
      variantId = Number(data.variant_id);
      if (!Number.isSafeInteger(variantId) || variantId < 1) {
        throw new Error("Select an existing product SKU before processing stock.");
      }
    }

    const packageOptionId = data.pack_option_id ? Number(data.pack_option_id) : null;
    let unitsPerReceivedUnit = 1;
    if (packageOptionId !== null) {
      if (!Number.isSafeInteger(packageOptionId) || packageOptionId < 1) {
        throw new Error("Choose a valid receiving pack option.");
      }
      const packageOption = await client.query(
        `SELECT units_per_pack
         FROM variation_pack_options
         WHERE id = $1 AND variation_id = $2 AND is_active = TRUE
         FOR SHARE`,
        [packageOptionId, variantId]
      );
      if (packageOption.rowCount !== 1) {
        throw new Error("The selected pack option is not active for this variation.");
      }
      unitsPerReceivedUnit = Number(packageOption.rows[0].units_per_pack);
    }
    const quantity = convertToBaseUnits(enteredQuantity, unitsPerReceivedUnit);

    const resolvedLocationId = Number(data.location_id);
    if (!Number.isSafeInteger(resolvedLocationId) || resolvedLocationId < 1) {
      throw new Error("Select an existing warehouse location.");
    }
    const locationResult = await client.query(
      "SELECT unique_location_code FROM location_master WHERE id = $1 AND parent_location_id IS NOT NULL",
      [resolvedLocationId]
    );
    if (locationResult.rows.length === 0) {
      throw new Error("Select an existing sub-location inside a warehouse or counter.");
    }

    const datesMeta = {
      warranty_expiry: data.warranty_expiry || null,
      expiration_date: data.expiration_date || null,
      type: data.expiration_date ? "Expiry" : "Warranty"
    };

    const createdByEmail = typeof data.created_by_email === "string" ? data.created_by_email.trim().toLowerCase() : null;
    const batchResult = await client.query(
      `INSERT INTO batches (
         batch_number, variation_id, supplier_manufacturer, received_date,
         dates_meta, on_hand_qty, cost_price, mrp, location_id, created_by_email, updated_by_email
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
       RETURNING *`,
      [
        batchNumber,
        variantId,
        supplier,
        data.received_date || new Date().toISOString().slice(0, 10),
        JSON.stringify(datesMeta),
        quantity,
        costPrice,
        mrp,
        resolvedLocationId,
        createdByEmail
      ]
    );
    return batchResult.rows[0];
  });
}

export async function updateInventoryRecord(data) {
  const productId = Number(data?.product_id);
  const variantId = Number(data?.variant_id);
  const productName = String(data?.product_name || "").trim();
  const brandId = Number(data?.brand_id);
  const categoryId = Number(data?.category_id);
  const subcategoryId = Number(data?.subcategory_id);
  const sku = String(data?.sku || "").trim().toUpperCase();
  const sellingPrice = Number(data?.selling_price);
  const batchId = data?.batch_id ? Number(data.batch_id) : null;
  const qrCode = data?.qr_code != null && String(data.qr_code).trim() !== ""
    ? validateManualQrCode(data.qr_code)
    : null;

  if (![productId, variantId, brandId, categoryId, subcategoryId].every(
    value => Number.isSafeInteger(value) && value > 0
  ) || !productName || !sku || !Number.isFinite(sellingPrice) || sellingPrice < 0) {
    throw new Error("Product, brand, category, subcategory, SKU, and variation selling price are required.");
  }

  const actingUserEmail = typeof data?.updated_by_email === "string" ? data.updated_by_email.trim().toLowerCase() : null;

  return db.transaction(async (client) => {
    const productPricing = await client.query(
      "SELECT has_variable_prices FROM products WHERE id = $1 FOR UPDATE",
      [productId]
    );
    if (productPricing.rowCount !== 1) throw new Error("Product was not found.");
    const hasVariablePrices = productPricing.rows[0].has_variable_prices;

    const subcategory = await client.query(
      "SELECT id FROM subcategory_master WHERE id = $1 AND category_id = $2",
      [subcategoryId, categoryId]
    );
    if (subcategory.rowCount !== 1) {
      throw new Error("The selected subcategory does not belong to the selected category.");
    }
    const brand = await client.query(
      "SELECT id FROM brand_master WHERE id = $1 AND is_active = TRUE",
      [brandId]
    );
    if (brand.rowCount !== 1) {
      throw new Error("The selected brand is unavailable.");
    }

    const productUpdate = await client.query(
      `UPDATE products
       SET product_name = $1, brand_id = $2, category_id = $3, subcategory_id = $4, updated_by_email = $5, updated_at = CURRENT_TIMESTAMP
       WHERE id = $6`,
      [productName, brandId, categoryId, subcategoryId, actingUserEmail, productId]
    );
    if (productUpdate.rowCount !== 1) throw new Error("Product was not found.");
    if (!hasVariablePrices) {
      await client.query(
        `UPDATE products
         SET default_selling_price = $1, updated_by_email = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [sellingPrice, actingUserEmail, productId]
      );
    }

    if (qrCode !== null) {
      await assertQrCodeAvailable(client, qrCode, { excludeVariationId: variantId });
    }

    const variationUpdate = qrCode !== null
      ? await client.query(
          "UPDATE variations SET sku = $1, qr_code = $2, specs = $3, selling_price = $4, updated_by_email = $5, updated_at = CURRENT_TIMESTAMP WHERE id = $6 AND product_id = $7",
          [sku, qrCode, JSON.stringify(data.specs || {}), sellingPrice, actingUserEmail, variantId, productId]
        )
      : await client.query(
          "UPDATE variations SET sku = $1, specs = $2, selling_price = $3, updated_by_email = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $5 AND product_id = $6",
          [sku, JSON.stringify(data.specs || {}), sellingPrice, actingUserEmail, variantId, productId]
        );
    if (variationUpdate.rowCount !== 1) throw new Error("Product SKU was not found.");
    if (!hasVariablePrices) {
      await client.query(
        `UPDATE variations
         SET selling_price = $1, updated_by_email = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE product_id = $3`,
        [sellingPrice, actingUserEmail, productId]
      );
    }

    if (batchId !== null) {
      const costPrice = Number(data.cost_price);
      const mrp = Number(data.mrp);
      const supplier = String(data.supplier_manufacturer || "").trim();
      const locationId = Number(data.location_id);
      if (!Number.isSafeInteger(batchId) || batchId < 1 ||
          ![costPrice, mrp].every(value => Number.isFinite(value) && value >= 0) ||
          !supplier ||
          !Number.isSafeInteger(locationId) || locationId < 1) {
        throw new Error("Batch quantity, supplier, cost, MRP, or location is invalid.");
      }

      const batchExists = await client.query(
        "SELECT id FROM batches WHERE id = $1 AND variation_id = $2 FOR UPDATE",
        [batchId, variantId]
      );
      if (batchExists.rowCount !== 1) throw new Error("Batch was not found for this SKU.");

      const location = await client.query(
        "SELECT id FROM location_master WHERE id = $1 AND parent_location_id IS NOT NULL",
        [locationId]
      );
      if (location.rowCount !== 1) throw new Error("Select an existing sub-location inside a warehouse or counter.");

      const datesMeta = {
        warranty_expiry: data.warranty_expiry || null,
        expiration_date: data.expiration_date || null,
        type: data.expiration_date ? "Expiry" : "Warranty"
      };
      const batchUpdate = await client.query(
        `UPDATE batches
         SET supplier_manufacturer = $1, cost_price = $2,
             mrp = $3, location_id = $4, dates_meta = $5, updated_by_email = $6, updated_at = CURRENT_TIMESTAMP
         WHERE id = $7`,
        [supplier, costPrice, mrp, locationId, JSON.stringify(datesMeta), actingUserEmail, batchId]
      );
      if (batchUpdate.rowCount !== 1) throw new Error("Batch could not be updated.");
    }

    await setAuditEmails(client, { productId, variationId: variantId, batchId, userEmail: actingUserEmail });
    return { success: true };
  });
}
