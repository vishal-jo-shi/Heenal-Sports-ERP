import { db } from "@/lib/db";

export async function createSalesInvoice(items, createdByEmail) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw new Error("Add between 1 and 100 scanned product variations before completing the sale.");
  }

  const normalizedItems = items.map((item) => {
    const qrCode = typeof item?.qr_code === "string" ? item.qr_code.trim() : "";
    const quantity = Number(item?.quantity);
    if (!/^\d{11,20}$/.test(qrCode) ||
        !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error("Each sales bill line must have a valid numeric QR code and quantity.");
    }
    return { qrCode, quantity };
  });
  const uniqueQrCodes = new Set(normalizedItems.map(item => item.qrCode));
  if (uniqueQrCodes.size !== normalizedItems.length) {
    throw new Error("Combine quantities for the same variation QR code into one checkout line.");
  }
  if (normalizedItems.reduce((sum, item) => sum + item.quantity, 0) > 1000) {
    throw new Error("A checkout cannot exceed 1,000 units.");
  }

  return db.transaction(async (client) => {
    const qrCodes = normalizedItems.map(item => item.qrCode);
    const variationsResult = await client.query(
      `SELECT
         v.id AS variation_id, v.qr_code, v.sku, v.specs, v.product_id,
         v.selling_price, p.product_name, p.brand_id,
         COALESCE(bm.brand_name, 'Unknown') AS brand_name
       FROM variations v
       JOIN products p ON v.product_id = p.id
       LEFT JOIN brand_master bm ON p.brand_id = bm.id
       WHERE v.qr_code = ANY($1::varchar[])
       ORDER BY v.id
       FOR UPDATE OF v`,
      [qrCodes]
    );
    if (variationsResult.rowCount !== normalizedItems.length) {
      throw new Error("One or more variation QR codes were not found.");
    }

    const requestedByVariation = new Map(
      normalizedItems.map(item => [
        variationsResult.rows.find(variation => variation.qr_code === item.qrCode).variation_id,
        item
      ])
    );
    const batchesResult = await client.query(
      `SELECT
         b.id AS batch_id, b.variation_id, b.batch_number, b.on_hand_qty,
         b.cost_price, b.mrp, b.received_date,
         v.sku, v.specs, v.product_id, v.qr_code,
         p.product_name, COALESCE(bm.brand_name, 'Unknown') AS brand_name
       FROM batches b
       JOIN variations v ON v.id = b.variation_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN brand_master bm ON p.brand_id = bm.id
       WHERE b.variation_id = ANY($1::integer[]) AND b.on_hand_qty > 0
       ORDER BY b.received_date, b.created_at, b.id
       FOR UPDATE OF b`,
      [[...requestedByVariation.keys()]]
    );
    const batchesByVariation = new Map();
    for (const batch of batchesResult.rows) {
      const list = batchesByVariation.get(batch.variation_id) || [];
      list.push(batch);
      batchesByVariation.set(batch.variation_id, list);
    }
    const allocatedLines = [];
    for (const variation of variationsResult.rows) {
      const requestItem = requestedByVariation.get(variation.variation_id);
      const batches = batchesByVariation.get(variation.variation_id) || [];
      const availableQty = batches.reduce((sum, batch) => sum + Number(batch.on_hand_qty), 0);
      if (availableQty < requestItem.quantity) {
        throw new Error(`${variation.sku} has only ${availableQty} unit(s) available.`);
      }

      let remaining = requestItem.quantity;
      for (const batch of batches) {
        if (!remaining) break;
        const allocatedQty = Math.min(remaining, Number(batch.on_hand_qty));
        allocatedLines.push({
          ...batch,
          qr_code: variation.qr_code,
          variation_id: variation.variation_id,
          specs: variation.specs,
          product_id: variation.product_id,
          product_name: variation.product_name,
          brand_name: variation.brand_name,
          quantity: allocatedQty,
          sellingPrice: Number(variation.selling_price)
        });
        remaining -= allocatedQty;
      }
    }

    const invoiceInsert = await client.query(
      "INSERT INTO sales_invoices (total_amount, created_by_email) VALUES (0, $1) RETURNING id",
      [createdByEmail]
    );
    const invoiceId = invoiceInsert.rows[0].id;
    const invoiceNumber = `BILL-${new Date().getFullYear()}-${String(invoiceId).padStart(6, "0")}`;
    let totalAmountCents = 0;

    for (const [index, item] of allocatedLines.entries()) {
      const line = await client.query(
        `INSERT INTO sales_invoice_lines (
           invoice_id, line_number, barcode, product_id, variation_id, batch_id,
           product_name_snapshot, brand_snapshot, sku_snapshot, specs_snapshot,
           batch_number_snapshot, quantity, selling_price, cost_price_snapshot, mrp_snapshot
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING id`,
        [
          invoiceId, index + 1, item.qr_code, item.product_id, item.variation_id,
          item.batch_id, item.product_name, item.brand_name, item.sku,
          JSON.stringify(item.specs || {}), item.batch_number, item.quantity, item.sellingPrice,
          item.cost_price, item.mrp
        ]
      );
      const invoiceLineId = line.rows[0].id;
      totalAmountCents += Math.round(item.sellingPrice * 100) * item.quantity;

      const batchUpdate = await client.query(
        "UPDATE batches SET on_hand_qty = on_hand_qty - $1 WHERE id = $2 AND on_hand_qty >= $1",
        [item.quantity, item.batch_id]
      );
      if (batchUpdate.rowCount !== 1) {
        throw new Error(`Stock changed while processing ${item.sku}; no invoice was completed.`);
      }

      await client.query(
        `INSERT INTO transactions (
           transaction_type, scanned_barcode, quantity, product_name_snapshot, brand_snapshot,
           sku_snapshot, specs_snapshot, batch_number_snapshot, cost_price_snapshot,
           selling_price_snapshot, mrp_snapshot, product_id, variation_id, batch_id, invoice_line_id
         )
         VALUES ('OUT', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          item.qr_code, item.quantity, item.product_name, item.brand_name, item.sku,
          JSON.stringify(item.specs || {}), item.batch_number, item.cost_price,
          item.sellingPrice, item.mrp, item.product_id, item.variation_id, item.batch_id, invoiceLineId
        ]
      );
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
       ${includeCost ? "l.batch_number_snapshot" : "NULL::varchar"} AS batch_number_snapshot,
       l.selling_price,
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

export async function getQrCodeDetails(qrCode, { includeCost = true } = {}) {
  if (typeof qrCode !== "string" || !/^\d{11,20}$/.test(qrCode.trim())) return null;
  const result = await db.query(
    `SELECT
       v.qr_code, v.id AS variant_id, v.sku, v.specs,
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
  const batches = await db.query(
    `SELECT b.on_hand_qty
            ${includeCost ? `, b.id AS batch_id, b.batch_number, b.cost_price,
                 b.mrp, b.supplier_manufacturer, b.received_date,
                 lm.unique_location_code,
                 CASE WHEN parent.id IS NULL THEN lm.location_name
                      ELSE parent.location_name || ' / ' || lm.location_name END AS location_display` : ""}
     FROM batches b
     ${includeCost ? `LEFT JOIN location_master lm ON lm.id = b.location_id
     LEFT JOIN location_master parent ON parent.id = lm.parent_location_id` : ""}
     WHERE b.variation_id = $1 AND b.on_hand_qty > 0
     ORDER BY b.received_date, b.created_at, b.id`,
    [result.rows[0].variant_id]
  );
  return {
    ...result.rows[0],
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
    `SELECT v.qr_code, v.sku, v.specs, v.selling_price AS starting_price,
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
