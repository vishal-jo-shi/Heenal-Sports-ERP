import { db } from "@/lib/db";
import { assertQrCodeAvailable, validateManualQrCode } from "@/lib/variation-qr";
import { normalizeBaseUnit, normalizePackOptions } from "./units";

function readId(value, label) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error(`${label} is required.`);
  }
  return id;
}

function readSpecifications(value, label) {
  if (value == null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be a key/value object.`);
  }
  const entries = Object.entries(value);
  if (entries.length > 50) throw new Error(`${label} cannot contain more than 50 entries.`);

  const normalized = {};
  for (const [rawKey, rawValue] of entries) {
    const key = String(rawKey).trim();
    const specValue = String(rawValue ?? "").trim();
    if (!key || !specValue) continue;
    if (key.length > 80 || specValue.length > 255) {
      throw new Error(`${label} keys must be under 80 characters and values under 255 characters.`);
    }
    if (Object.keys(normalized).some(existing => existing.toLowerCase() === key.toLowerCase())) {
      throw new Error(`${label} cannot contain duplicate keys.`);
    }
    normalized[key] = specValue;
  }
  return normalized;
}

export async function getProductCatalog() {
  const [products, variations, packOptions, brands, categories, subcategories] = await Promise.all([
    db.query(`
      SELECT p.id, p.product_name, p.brand_id, p.category_id, p.subcategory_id,
             p.description, p.shared_specs, p.has_variable_prices,
             p.default_selling_price, bm.brand_name, cm.category_name,
             scm.subcategory_name, COUNT(v.id)::integer AS variation_count
      FROM products p
      LEFT JOIN brand_master bm ON bm.id = p.brand_id
      LEFT JOIN category_master cm ON cm.id = p.category_id
      LEFT JOIN subcategory_master scm ON scm.id = p.subcategory_id
      LEFT JOIN variations v ON v.product_id = p.id
      GROUP BY p.id, bm.brand_name, cm.category_name, scm.subcategory_name
      ORDER BY p.product_name, p.id
    `),
    db.query(`
      SELECT v.id, v.product_id, v.sku, v.qr_code, v.selling_price, v.base_unit, v.specs,
             p.product_name
      FROM variations v
      JOIN products p ON p.id = v.product_id
      ORDER BY p.product_name, v.sku
    `),
    db.query(`
      SELECT id, variation_id, pack_name, units_per_pack, selling_price
      FROM variation_pack_options
      WHERE is_active = TRUE
      ORDER BY variation_id, units_per_pack
    `),
    db.query("SELECT id, brand_name FROM brand_master WHERE is_active = TRUE ORDER BY brand_name"),
    db.query("SELECT id, category_name FROM category_master ORDER BY category_name"),
    db.query(`
      SELECT id, category_id, subcategory_name
      FROM subcategory_master
      ORDER BY subcategory_name
    `)
  ]);
  const packOptionsByVariation = new Map();
  for (const option of packOptions.rows) {
    const options = packOptionsByVariation.get(option.variation_id) || [];
    options.push(option);
    packOptionsByVariation.set(option.variation_id, options);
  }
  return {
    products: products.rows,
    variations: variations.rows.map(variation => ({
      ...variation,
      pack_options: packOptionsByVariation.get(variation.id) || []
    })),
    masters: {
      brands: brands.rows,
      categories: categories.rows,
      subcategories: subcategories.rows
    }
  };
}

export async function createCatalogProduct(data, userEmail) {
  const productName = String(data?.product_name || "").trim();
  const description = String(data?.description || "").trim();
  const brandId = readId(data?.brand_id, "Brand");
  const categoryId = readId(data?.category_id, "Category");
  const subcategoryId = readId(data?.subcategory_id, "Subcategory");
  const sharedSpecs = readSpecifications(data?.shared_specs, "Shared specifications");
  const hasVariablePrices = data?.has_variable_prices === true;
  const defaultSellingPrice = hasVariablePrices ? null : Number(data?.default_selling_price);
  if (!productName || productName.length > 255) {
    throw new Error("Product name is required and must be 255 characters or fewer.");
  }
  if (description.length > 2000) throw new Error("Description must be 2,000 characters or fewer.");
  if (!hasVariablePrices &&
      (!Number.isFinite(defaultSellingPrice) || defaultSellingPrice < 0)) {
    throw new Error("Enter a valid shared selling price in rupees.");
  }

  return db.transaction(async client => {
    const brand = await client.query(
      "SELECT id FROM brand_master WHERE id = $1 AND is_active = TRUE",
      [brandId]
    );
    if (brand.rowCount !== 1) throw new Error("The selected brand is unavailable.");
    const subcategory = await client.query(
      "SELECT id FROM subcategory_master WHERE id = $1 AND category_id = $2",
      [subcategoryId, categoryId]
    );
    if (subcategory.rowCount !== 1) {
      throw new Error("The selected subcategory does not belong to the selected category.");
    }
    const result = await client.query(
      `INSERT INTO products (
         product_name, brand_id, category_id, subcategory_id, description,
         shared_specs, has_variable_prices, default_selling_price,
         created_by_email, updated_by_email
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
       RETURNING id, product_name, brand_id, category_id, subcategory_id,
                 description, shared_specs, has_variable_prices,
                 default_selling_price`,
      [
        productName, brandId, categoryId, subcategoryId,
        description || null, JSON.stringify(sharedSpecs), hasVariablePrices,
        defaultSellingPrice, userEmail || null
      ]
    );
    return result.rows[0];
  });
}

export async function createCatalogVariation(data, userEmail) {
  const productId = readId(data?.product_id, "Product");
  const sku = String(data?.sku || "").trim().toUpperCase();
  const qrCode = validateManualQrCode(data?.qr_code);
  const specs = readSpecifications(data?.specs, "Variation specifications");
  const baseUnit = normalizeBaseUnit(data?.base_unit || "units");
  const packOptions = normalizePackOptions(data?.pack_options);
  if (!sku || sku.length > 100) throw new Error("SKU is required and must be 100 characters or fewer.");

  return db.transaction(async client => {
    const product = await client.query(
      `SELECT id, has_variable_prices, default_selling_price
       FROM products WHERE id = $1 FOR UPDATE`,
      [productId]
    );
    if (product.rowCount !== 1) throw new Error("The selected product was not found.");
    const parentProduct = product.rows[0];
    let sellingPrice;
    if (parentProduct.has_variable_prices) {
      sellingPrice = Number(data?.selling_price);
      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        throw new Error("Enter a valid selling price in rupees for this variation.");
      }
    } else if (parentProduct.default_selling_price !== null) {
      sellingPrice = Number(parentProduct.default_selling_price);
    } else {
      sellingPrice = Number(data?.selling_price);
      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        throw new Error("Enter the shared selling price in rupees for this product.");
      }
      await client.query(
        `UPDATE products
         SET default_selling_price = $1, updated_at = CURRENT_TIMESTAMP,
             updated_by_email = $2
         WHERE id = $3 AND default_selling_price IS NULL`,
        [sellingPrice, userEmail || null, productId]
      );
    }

    await assertQrCodeAvailable(client, qrCode);
    const result = await client.query(
      `INSERT INTO variations (
         product_id, sku, qr_code, selling_price, base_unit, specs, created_by_email, updated_by_email
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
       RETURNING id, product_id, sku, qr_code, selling_price, base_unit, specs`,
      [productId, sku, qrCode, sellingPrice, baseUnit, JSON.stringify(specs), userEmail || null]
    );
    for (const option of packOptions) {
      await client.query(
        `INSERT INTO variation_pack_options (
           variation_id, pack_name, units_per_pack, selling_price
         ) VALUES ($1, $2, $3, $4)`,
        [result.rows[0].id, option.pack_name, option.units_per_pack, option.selling_price]
      );
    }
    return result.rows[0];
  });
}

export async function updateVariationUnitOptions(data, userEmail) {
  const variationId = readId(data?.variation_id, "Variation");
  const baseUnit = normalizeBaseUnit(data?.base_unit);
  const packOptions = normalizePackOptions(data?.pack_options, { allowIds: true });

  return db.transaction(async client => {
    const variation = await client.query(
      "SELECT id, base_unit FROM variations WHERE id = $1 FOR UPDATE",
      [variationId]
    );
    if (variation.rowCount !== 1) throw new Error("The selected variation was not found.");
    if (variation.rows[0].base_unit !== baseUnit && data?.confirm_existing_base_unit !== true) {
      throw new Error("Confirm that current stock quantities already represent the new base unit before changing its label.");
    }

    const existing = await client.query(
      "SELECT id FROM variation_pack_options WHERE variation_id = $1",
      [variationId]
    );
    const existingIds = new Set(existing.rows.map(row => Number(row.id)));
    for (const option of packOptions) {
      if (option.id != null && !existingIds.has(option.id)) {
        throw new Error("A pack option does not belong to the selected variation.");
      }
    }

    await client.query(
      `UPDATE variation_pack_options
       SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
       WHERE variation_id = $1 AND is_active = TRUE`,
      [variationId]
    );
    await client.query(
      `UPDATE variations
       SET base_unit = $1, updated_by_email = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3`,
      [baseUnit, userEmail || null, variationId]
    );

    for (const option of packOptions) {
      if (option.id != null) {
        await client.query(
          `UPDATE variation_pack_options
           SET pack_name = $1, units_per_pack = $2, selling_price = $3,
               is_active = TRUE, updated_at = CURRENT_TIMESTAMP
           WHERE id = $4 AND variation_id = $5`,
          [option.pack_name, option.units_per_pack, option.selling_price, option.id, variationId]
        );
      } else {
        await client.query(
          `INSERT INTO variation_pack_options (
             variation_id, pack_name, units_per_pack, selling_price
           ) VALUES ($1, $2, $3, $4)`,
          [variationId, option.pack_name, option.units_per_pack, option.selling_price]
        );
      }
    }

    const updated = await client.query(
      `SELECT id, variation_id, base_unit
       FROM variations WHERE id = $1`,
      [variationId]
    );
    return updated.rows[0];
  });
}
