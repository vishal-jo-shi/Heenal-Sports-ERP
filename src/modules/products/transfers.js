import { db } from "@/lib/db";
import { convertToBaseUnits } from "./units";

export async function getStockTransferData() {
  const [locations, stock, history] = await Promise.all([
    db.query(`
      SELECT location.id, location.location_name, location.location_code,
             location.parent_location_id, parent.location_name AS parent_location_name,
             parent.location_code AS parent_location_code,
             parent.location_name || ' / ' || location.location_name AS display_name
      FROM location_master location
      JOIN location_master parent ON parent.id = location.parent_location_id
      ORDER BY parent.location_name, location.location_name
    `),
    db.query(`
      SELECT b.id AS batch_id, b.variation_id, b.batch_number,
             COALESCE(origin.batch_number, b.batch_number) AS source_batch_number,
             b.on_hand_qty, b.cost_price, b.mrp, b.received_date, b.dates_meta,
             v.sku, v.qr_code, v.specs, v.base_unit, p.product_name, b.location_id,
             location.location_name, location.location_code,
             parent.location_name AS parent_location_name,
             COALESCE((
               SELECT JSON_AGG(JSON_BUILD_OBJECT(
                 'id', pack.id,
                 'pack_name', pack.pack_name,
                 'units_per_pack', pack.units_per_pack,
                 'selling_price', pack.selling_price
               ) ORDER BY pack.units_per_pack)
               FROM variation_pack_options pack
               WHERE pack.variation_id = v.id AND pack.is_active = TRUE
             ), '[]'::json) AS pack_options
      FROM batches b
      LEFT JOIN batches origin ON origin.id = b.origin_batch_id
      JOIN variations v ON v.id = b.variation_id
      JOIN products p ON p.id = v.product_id
      JOIN location_master location ON location.id = b.location_id
      JOIN location_master parent ON parent.id = location.parent_location_id
      WHERE b.on_hand_qty > 0
      ORDER BY p.product_name, v.sku, b.received_date, b.created_at, b.id
    `),
    db.query(`
      SELECT transfer.id, transfer.created_at, transfer.from_location_id,
             transfer.to_location_id, transfer.created_by_email,
             from_location.location_name AS from_location_name,
             from_parent.location_name AS from_parent_name,
             to_location.location_name AS to_location_name,
             to_parent.location_name AS to_parent_name,
             variation.sku, variation.qr_code, variation.base_unit, product.product_name,
             SUM(line.quantity)::integer AS quantity
      FROM stock_transfers transfer
      JOIN stock_transfer_lines line ON line.transfer_id = transfer.id
      JOIN variations variation ON variation.id = line.variation_id
      JOIN products product ON product.id = variation.product_id
      JOIN location_master from_location ON from_location.id = transfer.from_location_id
      JOIN location_master from_parent ON from_parent.id = from_location.parent_location_id
      JOIN location_master to_location ON to_location.id = transfer.to_location_id
      JOIN location_master to_parent ON to_parent.id = to_location.parent_location_id
      GROUP BY transfer.id, from_location.location_name, from_parent.location_name,
               to_location.location_name, to_parent.location_name,
               variation.sku, variation.qr_code, variation.base_unit, product.product_name
      ORDER BY transfer.created_at DESC
      LIMIT 30
    `)
  ]);
  return { locations: locations.rows, stock: stock.rows, history: history.rows };
}

function readPositiveId(value, label) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error(`${label} is required.`);
  return id;
}

export async function transferStock(data, userEmail) {
  const fromLocationId = readPositiveId(data?.from_location_id, "Current location");
  const toLocationId = readPositiveId(data?.to_location_id, "Destination location");
  const variationId = readPositiveId(data?.variation_id, "Variation");
  const enteredQuantity = Number(data?.quantity);
  const batchId = data?.batch_id ? readPositiveId(data.batch_id, "Batch") : null;
  const packageOptionId = data?.pack_option_id
    ? readPositiveId(data.pack_option_id, "Pack option")
    : null;
  if (fromLocationId === toLocationId) throw new Error("Choose two different locations.");
  if (!Number.isSafeInteger(enteredQuantity) || enteredQuantity < 1) {
    throw new Error("Transfer quantity must be a positive whole number.");
  }

  return db.transaction(async client => {
    const locations = await client.query(
      `SELECT id
       FROM location_master
       WHERE id = ANY($1::integer[]) AND parent_location_id IS NOT NULL
       FOR UPDATE`,
      [[fromLocationId, toLocationId]]
    );
    if (locations.rowCount !== 2) throw new Error("Select valid sub-locations for both sides of the transfer.");

    const variationResult = await client.query(
      "SELECT base_unit FROM variations WHERE id = $1 FOR SHARE",
      [variationId]
    );
    if (variationResult.rowCount !== 1) throw new Error("The selected variation was not found.");
    const baseUnit = variationResult.rows[0].base_unit || "units";
    let unitsPerTransferUnit = 1;
    let transferUnitLabel = baseUnit;
    if (packageOptionId !== null) {
      const optionResult = await client.query(
        `SELECT pack_name, units_per_pack
         FROM variation_pack_options
         WHERE id = $1 AND variation_id = $2 AND is_active = TRUE
         FOR SHARE`,
        [packageOptionId, variationId]
      );
      if (optionResult.rowCount !== 1) {
        throw new Error("The selected pack option is not active for this variation.");
      }
      unitsPerTransferUnit = Number(optionResult.rows[0].units_per_pack);
      transferUnitLabel = optionResult.rows[0].pack_name;
    }
    const quantity = convertToBaseUnits(enteredQuantity, unitsPerTransferUnit);

    const sourceBatches = await client.query(
      `SELECT id, variation_id, batch_number, origin_batch_id, supplier_manufacturer,
              received_date, dates_meta, on_hand_qty, cost_price, mrp
       FROM batches
       WHERE variation_id = $1
         AND location_id = $2
         AND on_hand_qty > 0
         AND ($3::integer IS NULL OR id = $3)
       ORDER BY received_date, created_at, id
       FOR UPDATE`,
      [variationId, fromLocationId, batchId]
    );
    const availableQuantity = sourceBatches.rows.reduce(
      (total, batch) => total + Number(batch.on_hand_qty),
      0
    );
    if (availableQuantity < quantity) {
      throw new Error(`Only ${availableQuantity} ${baseUnit} are available at the current location.`);
    }

    const transferResult = await client.query(
      `INSERT INTO stock_transfers (from_location_id, to_location_id, created_by_email)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [fromLocationId, toLocationId, userEmail || null]
    );
    const transferId = transferResult.rows[0].id;
    let remaining = quantity;
    const lines = [];

    for (const source of sourceBatches.rows) {
      if (remaining === 0) break;
      const movedQuantity = Math.min(remaining, Number(source.on_hand_qty));
      const sourceUpdate = await client.query(
        `UPDATE batches
         SET on_hand_qty = on_hand_qty - $1, updated_by_email = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3 AND on_hand_qty >= $1
         RETURNING id`,
        [movedQuantity, userEmail || null, source.id]
      );
      if (sourceUpdate.rowCount !== 1) {
        throw new Error("Stock changed during transfer. No transfer was completed; refresh and try again.");
      }

      const originBatchId = source.origin_batch_id || source.id;
      const destinationBatch = await client.query(
        `INSERT INTO batches (
           batch_number, variation_id, supplier_manufacturer, received_date, dates_meta,
           on_hand_qty, cost_price, mrp, location_id, origin_batch_id,
           created_by_email, updated_by_email
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
         RETURNING id`,
        [
          `TRF-${transferId}-${source.id}`, variationId, source.supplier_manufacturer,
          source.received_date, JSON.stringify(source.dates_meta || {}),
          movedQuantity, source.cost_price, source.mrp, toLocationId,
          originBatchId, userEmail || null
        ]
      );
      await client.query(
        `INSERT INTO stock_transfer_lines (
           transfer_id, variation_id, source_batch_id, destination_batch_id, quantity
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [transferId, variationId, source.id, destinationBatch.rows[0].id, movedQuantity]
      );
      lines.push({ source_batch_id: source.id, quantity: movedQuantity });
      remaining -= movedQuantity;
    }

    return {
      transfer_id: transferId,
      quantity,
      base_quantity: quantity,
      requested_quantity: enteredQuantity,
      units_per_sale_unit: unitsPerTransferUnit,
      unit_label: transferUnitLabel,
      base_unit: baseUnit,
      lines
    };
  });
}
