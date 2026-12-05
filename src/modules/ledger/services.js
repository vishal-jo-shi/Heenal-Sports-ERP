import { db } from "@/lib/db";

function validateReturnQuantity(value) {
  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) {
    throw new Error("Return quantity must be a whole number between 1 and 1,000.");
  }
  return quantity;
}

async function addReturnLedgerEntry(client, item, type, quantity, invoiceLineId = null) {
  await client.query(
    `INSERT INTO transactions (
       transaction_type, scanned_barcode, quantity,
       product_name_snapshot, brand_snapshot, sku_snapshot, specs_snapshot,
       batch_number_snapshot, cost_price_snapshot, selling_price_snapshot, mrp_snapshot,
       product_id, variation_id, batch_id, invoice_line_id
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      type, item.qr_code, quantity, item.product_name, item.brand_name, item.sku,
      JSON.stringify(item.specs || {}), item.batch_number, item.cost_price,
      item.selling_price, item.mrp, item.product_id, item.variation_id,
      item.batch_id, invoiceLineId
    ]
  );
}

export async function processTransaction(qrCode, type, options = {}) {
  if (!["RETURN", "SUPPLIER_RETURN"].includes(type)) {
    return { error: "Choose a customer return or supplier return operation." };
  }
  if (typeof qrCode !== "string" || !/^\d{11,20}$/.test(qrCode.trim())) {
    return { error: "Scan or enter a valid numeric variation QR code." };
  }

  let quantity;
  try {
    quantity = validateReturnQuantity(options.quantity);
  } catch (error) {
    return { error: error.message };
  }

  return db.transaction(async (client) => {
    const variationResult = await client.query(
      `SELECT v.id AS variation_id, v.qr_code, v.sku, v.specs, v.product_id,
              v.selling_price, p.product_name, COALESCE(bm.brand_name, 'Unknown') AS brand_name
       FROM variations v
       JOIN products p ON p.id = v.product_id
       LEFT JOIN brand_master bm ON bm.id = p.brand_id
       WHERE v.qr_code = $1
       FOR UPDATE OF v`,
      [qrCode.trim()]
    );
    if (variationResult.rowCount !== 1) {
      return { error: "Variation QR code was not found." };
    }
    const variation = variationResult.rows[0];

    if (type === "SUPPLIER_RETURN") {
      const batches = await client.query(
        `SELECT id AS batch_id, batch_number, on_hand_qty, cost_price, mrp
         FROM batches
         WHERE variation_id = $1 AND on_hand_qty > 0
         ORDER BY received_date, created_at, id
         FOR UPDATE`,
        [variation.variation_id]
      );
      const availableQty = batches.rows.reduce((sum, batch) => sum + Number(batch.on_hand_qty), 0);
      if (availableQty < quantity) {
        return { error: `Only ${availableQty} unit(s) of ${variation.sku} are in stock to return.` };
      }

      let remaining = quantity;
      for (const batch of batches.rows) {
        if (remaining === 0) break;
        const returnedQty = Math.min(remaining, Number(batch.on_hand_qty));
        await client.query(
          "UPDATE batches SET on_hand_qty = on_hand_qty - $1 WHERE id = $2 AND on_hand_qty >= $1",
          [returnedQty, batch.batch_id]
        );
        await addReturnLedgerEntry(
          client,
          { ...variation, ...batch, qr_code: variation.qr_code },
          type,
          returnedQty
        );
        remaining -= returnedQty;
      }
      return { success: true, quantity };
    }

    const invoiceNumber = String(options.invoice_number || "").trim();
    if (!invoiceNumber) {
      return { error: "Enter the original invoice number to identify the customer purchase." };
    }
    const invoiceResult = await client.query(
      "SELECT id FROM sales_invoices WHERE invoice_number = $1 FOR UPDATE",
      [invoiceNumber]
    );
    if (invoiceResult.rowCount !== 1) {
      return { error: "Original invoice was not found." };
    }

    const lines = await client.query(
      `SELECT
         l.id AS invoice_line_id, l.batch_id, l.quantity, l.returned_quantity,
         l.product_name_snapshot AS product_name, l.brand_snapshot AS brand_name,
         l.sku_snapshot AS sku, l.specs_snapshot AS specs,
         l.batch_number_snapshot AS batch_number, l.cost_price_snapshot AS cost_price,
         l.selling_price, l.mrp_snapshot AS mrp, l.variation_id, l.product_id
       FROM sales_invoice_lines l
       WHERE l.invoice_id = $1 AND l.variation_id = $2
         AND l.returned_quantity < l.quantity
       ORDER BY l.line_number
       FOR UPDATE OF l`,
      [invoiceResult.rows[0].id, variation.variation_id]
    );
    const returnableQty = lines.rows.reduce(
      (sum, line) => sum + Number(line.quantity) - Number(line.returned_quantity),
      0
    );
    if (returnableQty < quantity) {
      return { error: `This invoice has only ${returnableQty} unreturned unit(s) of ${variation.sku}.` };
    }

    let remaining = quantity;
    for (const line of lines.rows) {
      if (remaining === 0) break;
      const lineRemaining = Number(line.quantity) - Number(line.returned_quantity);
      const returnedQty = Math.min(remaining, lineRemaining);
      if (!line.batch_id) {
        throw new Error(`The original batch for invoice line ${line.invoice_line_id} is unavailable.`);
      }
      await client.query(
        "UPDATE batches SET on_hand_qty = on_hand_qty + $1 WHERE id = $2",
        [returnedQty, line.batch_id]
      );
      await client.query(
        `UPDATE sales_invoice_lines
         SET returned_quantity = returned_quantity + $1,
             returned_at = CASE WHEN returned_quantity + $1 = quantity THEN CURRENT_TIMESTAMP ELSE returned_at END
         WHERE id = $2`,
        [returnedQty, line.invoice_line_id]
      );
      await addReturnLedgerEntry(
        client,
        { ...line, qr_code: variation.qr_code, batch_id: line.batch_id },
        type,
        returnedQty,
        line.invoice_line_id
      );
      remaining -= returnedQty;
    }

    await client.query(
      `UPDATE sales_invoices invoice
       SET status = CASE
         WHEN NOT EXISTS (
           SELECT 1 FROM sales_invoice_lines
           WHERE invoice_id = invoice.id AND returned_quantity < quantity
         ) THEN 'RETURNED'
         WHEN EXISTS (
           SELECT 1 FROM sales_invoice_lines
           WHERE invoice_id = invoice.id AND returned_quantity > 0
         ) THEN 'PARTIALLY_RETURNED'
         ELSE 'COMPLETED'
       END
       WHERE invoice.id = $1`,
      [invoiceResult.rows[0].id]
    );

    return { success: true, quantity };
  });
}
