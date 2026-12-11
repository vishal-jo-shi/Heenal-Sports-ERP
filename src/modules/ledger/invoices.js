import { db } from "@/lib/db";
import { centsForSaleUnit, convertToBaseUnits } from "@/modules/products/units";

export async function createSalesInvoice(items, createdByEmail, locationId) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw new Error("Add between 1 and 100 scanned product variations before completing the sale.");
  }

  const normalizedItems = items.map((item) => {
    const qrCode = typeof item?.qr_code === "string" ? item.qr_code.trim() : "";
    const quantity = Number(item?.quantity);
    const packageOptionId = item?.package_option_id == null || String(item.package_option_id).trim() === ""
      ? null
      : Number(item.package_option_id);
    if (!/^\d{11,20}$/.test(qrCode) ||
        !Number.isSafeInteger(quantity) || quantity < 1 ||
        (packageOptionId !== null && (!Number.isSafeInteger(packageOptionId) || packageOptionId < 1))) {
      throw new Error("Each sales bill line must have a valid numeric QR code and quantity.");
    }
    return { qrCode, quantity, packageOptionId };
  });
  const uniqueLines = new Set(normalizedItems.map(item => `${item.qrCode}:${item.packageOptionId || "base"}`));
  if (uniqueLines.size !== normalizedItems.length) {
    throw new Error("Combine quantities for the same variation and selling unit into one checkout line.");
  }
  if (normalizedItems.reduce((sum, item) => sum + item.quantity, 0) > 1000) {
    throw new Error("A checkout cannot exceed 1,000 selling units.");
  }
  const sellingLocationId = Number(locationId);
  if (!Number.isSafeInteger(sellingLocationId) || sellingLocationId < 1) {
    throw new Error("Select the location completing this sale.");
  }

  return db.transaction(async (client) => {
    const locationResult = await client.query(
      "SELECT id FROM location_master WHERE id = $1 AND parent_location_id IS NOT NULL FOR SHARE",
      [sellingLocationId]
    );
    if (locationResult.rowCount !== 1) throw new Error("Select a valid selling sub-location.");
    const qrCodes = [...new Set(normalizedItems.map(item => item.qrCode))];
    const variationsResult = await client.query(
      `SELECT
         v.id AS variation_id, v.qr_code, v.sku, v.specs, v.product_id,
         v.selling_price, v.base_unit, p.product_name, p.brand_id,
         COALESCE(bm.brand_name, 'Unknown') AS brand_name
       FROM variations v
       JOIN products p ON v.product_id = p.id
       LEFT JOIN brand_master bm ON p.brand_id = bm.id
       WHERE v.qr_code = ANY($1::varchar[])
       ORDER BY v.id
       FOR UPDATE OF v`,
      [qrCodes]
    );
    if (variationsResult.rowCount !== qrCodes.length) {
      throw new Error("One or more variation QR codes were not found.");
    }

    const variationByQr = new Map(variationsResult.rows.map(variation => [variation.qr_code, variation]));
    const requestedOptionIds = normalizedItems
      .map(item => item.packageOptionId)
      .filter(id => id !== null);
    const optionsResult = requestedOptionIds.length
      ? await client.query(
          `SELECT id, variation_id, pack_name, units_per_pack, selling_price
           FROM variation_pack_options
           WHERE id = ANY($1::integer[]) AND is_active = TRUE
           FOR SHARE`,
          [requestedOptionIds]
        )
      : { rows: [] };
    const optionById = new Map(optionsResult.rows.map(option => [Number(option.id), option]));
    if (optionById.size !== new Set(requestedOptionIds).size) {
      throw new Error("One or more selected pack options are unavailable.");
    }
    const batchesResult = await client.query(
      `SELECT
         b.id AS batch_id, b.variation_id,
         COALESCE(origin_batch.batch_number, b.batch_number) AS batch_number,
         b.on_hand_qty,
         b.cost_price, b.mrp, b.received_date,
         v.sku, v.specs, v.product_id, v.qr_code,
         p.product_name, COALESCE(bm.brand_name, 'Unknown') AS brand_name
       FROM batches b
       LEFT JOIN batches origin_batch ON origin_batch.id = b.origin_batch_id
       JOIN variations v ON v.id = b.variation_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN brand_master bm ON p.brand_id = bm.id
       WHERE b.variation_id = ANY($1::integer[])
         AND b.location_id = $2
         AND b.on_hand_qty > 0
       ORDER BY b.received_date, b.created_at, b.id
       FOR UPDATE OF b`,
      [variationsResult.rows.map(variation => variation.variation_id), sellingLocationId]
    );
    const batchesByVariation = new Map();
    for (const batch of batchesResult.rows) {
      const list = batchesByVariation.get(batch.variation_id) || [];
      list.push(batch);
      batchesByVariation.set(batch.variation_id, list);
    }
    const remainingByBatch = new Map(
      batchesResult.rows.map(batch => [Number(batch.batch_id), Number(batch.on_hand_qty)])
    );
    const plans = [];
    let totalAmountCents = 0;
    let totalBaseQuantity = 0;
    for (const requestItem of normalizedItems) {
      const variation = variationByQr.get(requestItem.qrCode);
      const packageOption = requestItem.packageOptionId === null
        ? null
        : optionById.get(requestItem.packageOptionId);
      if (packageOption && Number(packageOption.variation_id) !== Number(variation.variation_id)) {
        throw new Error("The selected pack option does not belong to this variation.");
      }

      const unitsPerSaleUnit = packageOption ? Number(packageOption.units_per_pack) : 1;
      const baseQuantity = convertToBaseUnits(requestItem.quantity, unitsPerSaleUnit);
      totalBaseQuantity += baseQuantity;
      if (totalBaseQuantity > 1000) {
        throw new Error("A checkout cannot exceed 1,000 base units.");
      }
      const batches = batchesByVariation.get(variation.variation_id) || [];
      const availableQty = batches.reduce(
        (sum, batch) => sum + (remainingByBatch.get(Number(batch.batch_id)) || 0),
        0
      );
      if (availableQty < baseQuantity) {
        throw new Error(`${variation.sku} has only ${availableQty} ${variation.base_unit || "base unit"}(s) available.`);
      }

      const sellingPriceCents = centsForSaleUnit(variation.selling_price, packageOption);
      const lineTotalCents = sellingPriceCents * requestItem.quantity;
      if (!Number.isSafeInteger(lineTotalCents) || lineTotalCents > 9999999999) {
        throw new Error(`The line total for ${variation.sku} exceeds the supported bill amount.`);
      }
      totalAmountCents += lineTotalCents;
      if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents > 999999999999) {
        throw new Error("The sales bill total exceeds the supported amount.");
      }

      let remaining = baseQuantity;
      const allocations = [];
      for (const batch of batches) {
        if (!remaining) break;
        const batchId = Number(batch.batch_id);
        const batchAvailable = remainingByBatch.get(batchId) || 0;
        if (!batchAvailable) continue;
        const allocatedQty = Math.min(remaining, batchAvailable);
        allocations.push({ ...batch, quantity: allocatedQty });
        remainingByBatch.set(batchId, batchAvailable - allocatedQty);
        remaining -= allocatedQty;
      }
      plans.push({
        ...variation,
        qr_code: variation.qr_code,
        quantity: baseQuantity,
        soldQuantity: requestItem.quantity,
        unitsPerSaleUnit,
        saleUnitLabel: packageOption?.pack_name || variation.base_unit || "units",
        packageOptionId: packageOption?.id || null,
        sellingPriceCents,
        lineTotalCents,
        allocations
      });
    }

    const invoiceInsert = await client.query(
      "INSERT INTO sales_invoices (total_amount, location_id, created_by_email) VALUES (0, $1, $2) RETURNING id",
      [sellingLocationId, createdByEmail]
    );
    const invoiceId = invoiceInsert.rows[0].id;
    const invoiceNumber = `BILL-${new Date().getFullYear()}-${String(invoiceId).padStart(6, "0")}`;

    for (const [index, item] of plans.entries()) {
      const firstAllocation = item.allocations[0];
      const weightedCostCents = Math.round(item.allocations.reduce(
        (sum, allocation) => sum + Math.round(Number(allocation.cost_price) * 100) * allocation.quantity,
        0
      ) / item.quantity);
      const weightedMrpCents = Math.round(item.allocations.reduce(
        (sum, allocation) => sum + Math.round(Number(allocation.mrp) * 100) * allocation.quantity,
        0
      ) / item.quantity);
      const line = await client.query(
        `INSERT INTO sales_invoice_lines (
           invoice_id, line_number, barcode, product_id, variation_id, batch_id,
           product_name_snapshot, brand_snapshot, sku_snapshot, specs_snapshot,
           batch_number_snapshot, quantity, sold_quantity, units_per_sold_unit,
           sold_unit_label, base_unit_snapshot, package_option_id, selling_price,
           base_unit_selling_price_snapshot, line_total,
           cost_price_snapshot, mrp_snapshot
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
         RETURNING id`,
        [
          invoiceId, index + 1, item.qr_code, item.product_id, item.variation_id,
          firstAllocation.batch_id, item.product_name, item.brand_name, item.sku,
          JSON.stringify(item.specs || {}), firstAllocation.batch_number, item.quantity,
          item.soldQuantity, item.unitsPerSaleUnit, item.saleUnitLabel,
          item.base_unit || "units", item.packageOptionId,
          (item.sellingPriceCents / 100).toFixed(2),
          Number(item.selling_price).toFixed(2),
          (item.lineTotalCents / 100).toFixed(2), (weightedCostCents / 100).toFixed(2),
          (weightedMrpCents / 100).toFixed(2)
        ]
      );
      const invoiceLineId = line.rows[0].id;
      for (const allocation of item.allocations) {
        const batchUpdate = await client.query(
          "UPDATE batches SET on_hand_qty = on_hand_qty - $1 WHERE id = $2 AND on_hand_qty >= $1",
          [allocation.quantity, allocation.batch_id]
        );
        if (batchUpdate.rowCount !== 1) {
          throw new Error(`Stock changed while processing ${item.sku}; no invoice was completed.`);
        }
        await client.query(
          `INSERT INTO sales_invoice_line_allocations (invoice_line_id, batch_id, quantity)
           VALUES ($1, $2, $3)`,
          [invoiceLineId, allocation.batch_id, allocation.quantity]
        );
        await client.query(
          `INSERT INTO transactions (
             transaction_type, scanned_barcode, quantity, product_name_snapshot, brand_snapshot,
             sku_snapshot, specs_snapshot, batch_number_snapshot, cost_price_snapshot,
             selling_price_snapshot, mrp_snapshot, product_id, variation_id, batch_id, invoice_line_id
           )
           VALUES ('OUT', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            item.qr_code, allocation.quantity, item.product_name, item.brand_name, item.sku,
            JSON.stringify(item.specs || {}), allocation.batch_number, allocation.cost_price,
            item.selling_price, allocation.mrp, item.product_id, item.variation_id,
            allocation.batch_id, invoiceLineId
          ]
        );
      }
    }

    await client.query(
      "UPDATE sales_invoices SET invoice_number = $1, total_amount = $2 WHERE id = $3",
      [invoiceNumber, (totalAmountCents / 100).toFixed(2), invoiceId]
    );
    return {
      id: invoiceId,
      invoice_number: invoiceNumber,
      total_amount: (totalAmountCents / 100).toFixed(2)
    };
  });
}

export async function getSalesInvoice(
  invoiceId,
  { includeCost = true, todayOnly = false } = {}
) {
  const result = await db.query(
    `SELECT
       i.id, i.invoice_number, i.total_amount, i.status, i.created_at,
       l.id AS line_id, l.line_number, l.barcode, l.quantity, l.returned_quantity, l.product_name_snapshot,
       l.brand_snapshot, l.sku_snapshot, l.specs_snapshot,
       ${includeCost ? `COALESCE((
         SELECT STRING_AGG(batch_names.batch_number, ', ')
         FROM (
           SELECT DISTINCT COALESCE(origin.batch_number, batch.batch_number) AS batch_number
           FROM sales_invoice_line_allocations allocation
           JOIN batches batch ON batch.id = allocation.batch_id
           LEFT JOIN batches origin ON origin.id = batch.origin_batch_id
           WHERE allocation.invoice_line_id = l.id
           ORDER BY batch_number
         ) batch_names
       ), l.batch_number_snapshot)` : "NULL::varchar"} AS batch_number_snapshot,
       l.sold_quantity, l.units_per_sold_unit, l.sold_unit_label, l.base_unit_snapshot,
       l.selling_price, l.base_unit_selling_price_snapshot, l.line_total,
       ${includeCost ? "l.cost_price_snapshot" : "NULL::numeric"} AS cost_price_snapshot,
       ${includeCost ? "l.mrp_snapshot" : "NULL::numeric"} AS mrp_snapshot,
       l.returned_at
     FROM sales_invoices i
     LEFT JOIN sales_invoice_lines l ON l.invoice_id = i.id
     WHERE i.id = $1
       AND (
         $2::boolean = FALSE
         OR (i.created_at AT TIME ZONE 'Asia/Kolkata')::date
            = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
       )
     ORDER BY l.line_number`,
    [invoiceId, todayOnly]
  );
  if (result.rowCount === 0) return null;
  const { id, invoice_number, total_amount, status, created_at } = result.rows[0];
  return {
    id,
    invoice_number,
    total_amount,
    status,
    created_at,
    lines: result.rows.filter(row => row.line_id !== null).map(row => ({
      id: row.line_id,
      line_number: row.line_number,
      barcode: row.barcode,
      quantity: row.quantity,
      sold_quantity: row.sold_quantity,
      units_per_sold_unit: row.units_per_sold_unit,
      sold_unit_label: row.sold_unit_label,
      base_unit: row.base_unit_snapshot,
      line_total: row.line_total,
      base_unit_selling_price: row.base_unit_selling_price_snapshot,
      returned_quantity: row.returned_quantity,
      product_name: row.product_name_snapshot,
      brand_name: row.brand_snapshot,
      sku: row.sku_snapshot,
      specs: row.specs_snapshot,
      selling_price: row.selling_price,
      ...(includeCost ? { batch_number: row.batch_number_snapshot } : {}),
      ...(includeCost ? { cost_price: row.cost_price_snapshot } : {}),
      ...(includeCost ? { mrp: row.mrp_snapshot } : {}),
      returned_at: row.returned_at
    }))
  };
}

export async function getSalesBills({ search = "", page = 1, todayOnly = false } = {}) {
  const normalizedPage = Number.isSafeInteger(Number(page)) && Number(page) > 0
    ? Number(page)
    : 1;
  const pageSize = 25;
  const offset = (normalizedPage - 1) * pageSize;
  const normalizedSearch = String(search).trim();
  const searchPattern = `%${normalizedSearch}%`;
  const searchCondition = `
    ($1 = '' OR sales_invoices.invoice_number ILIKE $2
      OR sales_invoice_lines.product_name_snapshot ILIKE $2
      OR sales_invoice_lines.brand_snapshot ILIKE $2
      OR sales_invoice_lines.sku_snapshot ILIKE $2
      OR sales_invoice_lines.barcode ILIKE $2)
    ${todayOnly ? `AND (sales_invoices.created_at AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date` : ""}
  `;
  const [bills, count] = await Promise.all([
    db.query(
      `SELECT sales_invoices.id, sales_invoices.invoice_number, sales_invoices.total_amount,
              sales_invoices.status, sales_invoices.created_at,
              COUNT(sales_invoice_lines.id)::integer AS line_count,
              COALESCE(SUM(sales_invoice_lines.quantity), 0)::integer AS unit_count
       FROM sales_invoices
       LEFT JOIN sales_invoice_lines ON sales_invoice_lines.invoice_id = sales_invoices.id
       WHERE ${searchCondition}
       GROUP BY sales_invoices.id
       ORDER BY sales_invoices.created_at DESC, sales_invoices.id DESC
       LIMIT $3 OFFSET $4`,
      [normalizedSearch, searchPattern, pageSize, offset]
    ),
    db.query(
      `SELECT COUNT(DISTINCT sales_invoices.id)::integer AS total_count
       FROM sales_invoices
       LEFT JOIN sales_invoice_lines ON sales_invoice_lines.invoice_id = sales_invoices.id
       WHERE ${searchCondition}`,
      [normalizedSearch, searchPattern]
    )
  ]);
  const totalCount = Number(count.rows[0]?.total_count || 0);
  return {
    bills: bills.rows,
    page: normalizedPage,
    pageSize,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize))
  };
}

export async function getQrCodeDetails(qrCode, { includeCost = true, locationId = null } = {}) {
  if (typeof qrCode !== "string" || !/^\d{11,20}$/.test(qrCode.trim())) return null;
  const result = await db.query(
    `SELECT
      v.qr_code, v.id AS variant_id, v.sku, v.specs, v.base_unit,
       v.selling_price, p.id AS product_id, p.product_name,
       COALESCE(bm.brand_name, 'Unknown') AS brand_name,
       cm.category_name, scm.subcategory_name
     FROM variations v
     JOIN products p ON v.product_id = p.id
     LEFT JOIN brand_master bm ON p.brand_id = bm.id
     LEFT JOIN category_master cm ON p.category_id = cm.id
     LEFT JOIN subcategory_master scm ON p.subcategory_id = scm.id
     WHERE v.qr_code = $1`,
    [qrCode.trim()]
  );
  if (!result.rows[0]) return null;
  const locationFilter = locationId === null ? "" : "AND b.location_id = $2";
  const parameters = locationId === null
    ? [result.rows[0].variant_id]
    : [result.rows[0].variant_id, locationId];
  const batches = await db.query(
    `SELECT b.on_hand_qty
            ${includeCost ? `, b.id AS batch_id,
                 COALESCE(origin_batch.batch_number, b.batch_number) AS batch_number,
                 b.cost_price,
                 b.mrp, b.supplier_manufacturer, b.received_date,
                 lm.location_code AS location_display` : ""}
     FROM batches b
     ${includeCost ? `LEFT JOIN location_master lm ON lm.id = b.location_id
     LEFT JOIN batches origin_batch ON origin_batch.id = b.origin_batch_id` : ""}
     WHERE b.variation_id = $1 ${locationFilter} AND b.on_hand_qty > 0
     ORDER BY b.received_date, b.created_at, b.id`,
    parameters
  );
  const packageOptions = await db.query(
    `SELECT id, pack_name, units_per_pack, selling_price
     FROM variation_pack_options
     WHERE variation_id = $1 AND is_active = TRUE
     ORDER BY units_per_pack`,
    [result.rows[0].variant_id]
  );
  const basePriceCents = centsForSaleUnit(result.rows[0].selling_price);
  return {
    ...result.rows[0],
    pack_options: packageOptions.rows.map(option => ({
      ...option,
      effective_selling_price: (
        centsForSaleUnit(result.rows[0].selling_price, option) / 100
      ).toFixed(2)
    })),
    base_price_cents: basePriceCents,
    batches: batches.rows,
    available_qty: batches.rows.reduce((sum, batch) => sum + Number(batch.on_hand_qty), 0)
  };
}

export async function getProductQrLabels(productId) {
  const id = Number(productId);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new Error("A valid product identifier is required.");
  }
  const result = await db.query(
    `SELECT v.qr_code, v.sku, v.specs, v.base_unit,
            v.selling_price AS starting_price,
            COALESCE(SUM(b.on_hand_qty), 0)::integer AS available_qty
     FROM variations v
     LEFT JOIN batches b ON b.variation_id = v.id
     WHERE v.product_id = $1
     GROUP BY v.id
     ORDER BY v.sku`,
    [id]
  );
  return result.rows;
}
