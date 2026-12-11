import { db } from "@/lib/db";

function readPositiveId(value, label) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    const error = new Error(`${label} must be a positive whole number.`);
    error.status = 400;
    throw error;
  }
  return id;
}

function deletionError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function auditEmail(userEmail) {
  return typeof userEmail === "string" ? userEmail.trim().toLowerCase() || null : null;
}

export async function deleteCatalogVariation(value, userEmail) {
  const variationId = readPositiveId(value, "Variation ID");
  return db.transaction(async client => {
    const variationResult = await client.query(
      `SELECT variation.id, variation.product_id, variation.sku, variation.qr_code,
              product.product_name
       FROM variations variation
       JOIN products product ON product.id = variation.product_id
       WHERE variation.id = $1
       FOR UPDATE OF variation`,
      [variationId]
    );
    const variation = variationResult.rows[0];
    if (!variation) throw deletionError("The variation was not found.", 404);

    const references = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM batches WHERE variation_id = $1) AS has_batches,
         EXISTS (SELECT 1 FROM sales_invoice_lines WHERE variation_id = $1) AS has_sales,
         EXISTS (
           SELECT 1 FROM sales_invoice_line_allocations allocation
           JOIN sales_invoice_lines line ON line.id = allocation.invoice_line_id
           WHERE line.variation_id = $1
         ) AS has_sales_allocations,
         EXISTS (SELECT 1 FROM transactions WHERE variation_id = $1) AS has_transactions,
         EXISTS (SELECT 1 FROM stock_transfer_lines WHERE variation_id = $1) AS has_transfers,
         EXISTS (SELECT 1 FROM serialized_barcodes WHERE variation_id = $1) AS has_serialized_units`,
      [variationId]
    );
    const usage = references.rows[0];
    if (usage.has_batches) {
      throw deletionError("Delete its eligible batches first. A variation with batches cannot be deleted.", 409);
    }
    if (usage.has_sales || usage.has_sales_allocations || usage.has_transactions || usage.has_transfers || usage.has_serialized_units) {
      throw deletionError("This variation has sales, return, transfer, or serialized-stock history and cannot be deleted.", 409);
    }

    await client.query(
      `INSERT INTO inventory_record_deletion_audit (
         record_type, record_id, product_id, product_name_snapshot,
         variation_id, sku_snapshot, qr_code_snapshot, deleted_by_email
       )
       VALUES ('variation', $1, $2, $3, $1, $4, $5, $6)`,
      [
        variation.id, variation.product_id, variation.product_name,
        variation.sku, variation.qr_code, auditEmail(userEmail)
      ]
    );
    await client.query("DELETE FROM variations WHERE id = $1", [variationId]);
    return { product_name: variation.product_name, sku: variation.sku };
  });
}

export async function deleteInventoryBatch(value, expectedOnHandValue, userEmail) {
  const batchId = readPositiveId(value, "Batch ID");
  const expectedOnHandQty = Number(expectedOnHandValue);
  if (!Number.isSafeInteger(expectedOnHandQty) || expectedOnHandQty < 0) {
    throw deletionError("A valid expected batch quantity is required. Refresh and try again.", 400);
  }
  return db.transaction(async client => {
    const batchResult = await client.query(
      `SELECT batch.id, batch.batch_number, batch.variation_id, batch.on_hand_qty,
              batch.location_id, variation.product_id, variation.sku, variation.qr_code,
              product.product_name, location.location_code
       FROM batches batch
       JOIN variations variation ON variation.id = batch.variation_id
       JOIN products product ON product.id = variation.product_id
       LEFT JOIN location_master location ON location.id = batch.location_id
       WHERE batch.id = $1
       FOR UPDATE OF batch`,
      [batchId]
    );
    const batch = batchResult.rows[0];
    if (!batch) throw deletionError("The batch was not found.", 404);
    if (Number(batch.on_hand_qty) !== expectedOnHandQty) {
      throw deletionError("The batch quantity changed. Refresh the inventory and review the quantity before deleting.", 409);
    }

    const references = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM sales_invoice_lines WHERE batch_id = $1) AS has_sales,
         EXISTS (SELECT 1 FROM sales_invoice_line_allocations WHERE batch_id = $1) AS has_sales_allocations,
         EXISTS (SELECT 1 FROM transactions WHERE batch_id = $1) AS has_transactions,
         EXISTS (
           SELECT 1 FROM stock_transfer_lines
           WHERE source_batch_id = $1 OR destination_batch_id = $1
         ) AS has_transfers,
         EXISTS (SELECT 1 FROM serialized_barcodes WHERE batch_id = $1) AS has_serialized_units`,
      [batchId]
    );
    const usage = references.rows[0];
    if (usage.has_sales || usage.has_sales_allocations || usage.has_transactions || usage.has_transfers || usage.has_serialized_units) {
      throw deletionError("This batch has sales, return, transfer, or serialized-stock history and cannot be deleted.", 409);
    }

    await client.query(
      `INSERT INTO inventory_record_deletion_audit (
         record_type, record_id, product_id, product_name_snapshot,
         variation_id, sku_snapshot, qr_code_snapshot, batch_id,
         batch_number_snapshot, on_hand_qty, location_id,
         location_code_snapshot, deleted_by_email
       )
       VALUES ('batch', $1, $2, $3, $4, $5, $6, $1, $7, $8, $9, $10, $11)`,
      [
        batch.id, batch.product_id, batch.product_name, batch.variation_id,
        batch.sku, batch.qr_code, batch.batch_number, batch.on_hand_qty,
        batch.location_id, batch.location_code, auditEmail(userEmail)
      ]
    );
    await client.query("DELETE FROM batches WHERE id = $1", [batchId]);
    return {
      product_name: batch.product_name,
      sku: batch.sku,
      batch_number: batch.batch_number,
      quantity_removed: Number(batch.on_hand_qty),
      location_code: batch.location_code
    };
  });
}
