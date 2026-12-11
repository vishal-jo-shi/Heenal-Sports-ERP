import { Pool } from 'pg';
import { generateUniqueVariationQrCode } from '@/lib/variation-qr';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false,
  connectionTimeoutMillis: 8000,
  query_timeout: 20000,
  statement_timeout: 20000,
  idleTimeoutMillis: 30000,
  max: 10,
});

const TRANSIENT_DB_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ECONNABORTED",
  "57P01",
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "08007",
  "53300",
]);

export function isTransientDatabaseError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  return TRANSIENT_DB_CODES.has(code) || /getaddrinfo|timeout|connection terminated|ECONNRESET|ENOTFOUND/i.test(message);
}

export function publicDatabaseError(error) {
  if (!process.env.DATABASE_URL) {
    return {
      error: "The inventory database is not configured. The administrator needs to set DATABASE_URL before data can be loaded.",
      code: "database_not_configured",
      retryable: false,
    };
  }
  const code = String(error?.code || "");
  if (code === "28P01") {
    return {
      error: "The inventory database rejected the configured login credentials. An administrator needs to correct DATABASE_URL.",
      code: "database_credentials",
      retryable: false,
    };
  }
  if (code === "3D000") {
    return {
      error: "The configured database name does not exist. An administrator needs to correct DATABASE_URL.",
      code: "database_not_found",
      retryable: false,
    };
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || /getaddrinfo ENOTFOUND/i.test(String(error?.message || ""))) {
    return {
      error: "The inventory database address could not be found, so nothing was loaded. The network lookup failed before a connection was opened. This is usually temporary — try again and the stock list should come back.",
      code: "database_unreachable",
      retryable: true,
    };
  }
  if (code === "ETIMEDOUT" || /timeout/i.test(String(error?.message || ""))) {
    return {
      error: "The inventory database took too long to answer, so this request was stopped. No changes were saved. Try again.",
      code: "database_timeout",
      retryable: true,
    };
  }
  if (isTransientDatabaseError(error)) {
    return {
      error: "The inventory database connection dropped before the data could be read. Nothing was changed. Try again.",
      code: "database_connection",
      retryable: true,
    };
  }
  return null;
}

export function databaseFailureResponse(error, fallback) {
  const described = publicDatabaseError(error);
  if (described?.retryable) {
    console.warn(`${fallback} (${described.code}):`, error?.message || error);
  } else {
    console.error(fallback, error);
  }
  if (described) {
    return Response.json(described, {
      status: described.retryable ? 503 : 500,
      headers: {
        "Cache-Control": "no-store",
        ...(described.retryable ? { "Retry-After": "3" } : {})
      }
    });
  }
  return Response.json(
    { error: fallback, code: "request_failed", retryable: false },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withDatabaseRetry(operation) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isTransientDatabaseError(error) || attempt === 3) break;
      await delay(350 * attempt);
    }
  }
  throw lastError;
}

const schemaQuery = `
    CREATE TABLE IF NOT EXISTS app_schema_migrations (
        migration_key VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS app_user_roles (
        email VARCHAR(254) PRIMARY KEY,
        role VARCHAR(30) NOT NULL CHECK (role IN ('admin', 'manager')),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK (email = LOWER(BTRIM(email)))
    );
    ALTER TABLE app_user_roles
        DROP CONSTRAINT IF EXISTS app_user_roles_role_check;
    ALTER TABLE app_user_roles
        ADD CONSTRAINT app_user_roles_role_check
        CHECK (role IN ('admin', 'manager'));

    CREATE TABLE IF NOT EXISTS label_design_settings (
        user_email VARCHAR(254) PRIMARY KEY,
        positions JSONB NOT NULL DEFAULT '{}'::jsonb,
        styles JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK (user_email = LOWER(BTRIM(user_email)))
    );

    CREATE TABLE IF NOT EXISTS brand_master (
        id SERIAL PRIMARY KEY,
        brand_name VARCHAR(150) NOT NULL,
        company_entity_name VARCHAR(255),
        vendor_contact_email VARCHAR(150),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS category_master (
        id SERIAL PRIMARY KEY,
        category_name VARCHAR(100) NOT NULL,
        tax_hsn_code VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS subcategory_master (
        id SERIAL PRIMARY KEY,
        category_id INTEGER NOT NULL REFERENCES category_master(id) ON DELETE CASCADE,
        subcategory_name VARCHAR(100) NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_subcategory_master_category_name
        ON subcategory_master(category_id, LOWER(subcategory_name));

    CREATE TABLE IF NOT EXISTS location_master (
        id SERIAL PRIMARY KEY,
        facility_name VARCHAR(150) NOT NULL DEFAULT 'Main Warehouse',
        zone_aisle VARCHAR(50),
        shelf_bin VARCHAR(50),
        parent_location_id INTEGER REFERENCES location_master(id) ON DELETE RESTRICT,
        location_name VARCHAR(150),
        location_code VARCHAR(60),
        unique_location_code VARCHAR(100) NOT NULL UNIQUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE location_master
        ADD COLUMN IF NOT EXISTS parent_location_id INTEGER;
    ALTER TABLE location_master
        ADD COLUMN IF NOT EXISTS location_name VARCHAR(150);
    ALTER TABLE location_master
        ADD COLUMN IF NOT EXISTS location_code VARCHAR(60);
    WITH normalized_location_codes AS (
      SELECT id,
             UPPER(LEFT(REGEXP_REPLACE(BTRIM(location_name), '[^A-Za-z0-9]+', '-', 'g'), 52)) AS base_code,
             ROW_NUMBER() OVER (
               PARTITION BY COALESCE(parent_location_id, 0),
                            LOWER(REGEXP_REPLACE(BTRIM(location_name), '[^A-Za-z0-9]+', '-', 'g'))
               ORDER BY id
             ) AS duplicate_number
      FROM location_master
      WHERE location_name IS NOT NULL AND location_code IS NULL
    )
    UPDATE location_master location
    SET location_code = LEFT(codes.base_code, 52) ||
      CASE WHEN codes.duplicate_number = 1 THEN '' ELSE '-' || location.id::text END
    FROM normalized_location_codes codes
    WHERE location.id = codes.id;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_location_master_parent_code
        ON location_master(COALESCE(parent_location_id, 0), LOWER(location_code));
    ALTER TABLE location_master
        ALTER COLUMN zone_aisle DROP NOT NULL;
    ALTER TABLE location_master
        ALTER COLUMN shelf_bin DROP NOT NULL;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_brand_master_name
        ON brand_master (LOWER(brand_name));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_category_master_name
        ON category_master (LOWER(category_name));

    CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        product_name VARCHAR(255) NOT NULL,
        brand_id INTEGER REFERENCES brand_master(id) ON DELETE SET NULL,
        category_id INTEGER REFERENCES category_master(id) ON DELETE SET NULL,
        subcategory_id INTEGER REFERENCES subcategory_master(id) ON DELETE SET NULL,
        description TEXT,
        shared_specs JSONB NOT NULL DEFAULT '{}'::jsonb,
        has_variable_prices BOOLEAN NOT NULL DEFAULT FALSE,
        default_selling_price NUMERIC(10, 2),
        created_by_email VARCHAR(254),
        updated_by_email VARCHAR(254),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS brand_id INTEGER REFERENCES brand_master(id) ON DELETE SET NULL;
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS category_id INTEGER REFERENCES category_master(id) ON DELETE SET NULL;
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS subcategory_id INTEGER REFERENCES subcategory_master(id) ON DELETE SET NULL;
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS description TEXT;
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS shared_specs JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS has_variable_prices BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS default_selling_price NUMERIC(10, 2);
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS created_by_email VARCHAR(254);
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS updated_by_email VARCHAR(254);
    ALTER TABLE products
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

    CREATE TABLE IF NOT EXISTS variations (
        id SERIAL PRIMARY KEY,
        product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
        sku VARCHAR(100) UNIQUE NOT NULL,
        qr_code VARCHAR(32),
        selling_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        base_unit VARCHAR(50) NOT NULL DEFAULT 'units',
        specs JSONB DEFAULT '{}'::jsonb,
        created_by_email VARCHAR(254),
        updated_by_email VARCHAR(254),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE variations
        ADD COLUMN IF NOT EXISTS qr_code VARCHAR(32);
    ALTER TABLE variations
        ADD COLUMN IF NOT EXISTS selling_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00;
    ALTER TABLE variations
        ADD COLUMN IF NOT EXISTS base_unit VARCHAR(50) NOT NULL DEFAULT 'units';
    ALTER TABLE variations
        ADD COLUMN IF NOT EXISTS created_by_email VARCHAR(254);
    ALTER TABLE variations
        ADD COLUMN IF NOT EXISTS updated_by_email VARCHAR(254);
    ALTER TABLE variations
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_variations_qr_code
        ON variations(qr_code);
    CREATE TABLE IF NOT EXISTS variation_pack_options (
        id SERIAL PRIMARY KEY,
        variation_id INTEGER NOT NULL REFERENCES variations(id) ON DELETE CASCADE,
        pack_name VARCHAR(80) NOT NULL,
        units_per_pack INTEGER NOT NULL CHECK (units_per_pack > 1),
        selling_price NUMERIC(10, 2) CHECK (selling_price IS NULL OR selling_price >= 0),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_variation_pack_options_active_size
        ON variation_pack_options(variation_id, units_per_pack)
        WHERE is_active = TRUE;
    CREATE INDEX IF NOT EXISTS idx_variation_pack_options_variation
        ON variation_pack_options(variation_id, is_active);

    CREATE TABLE IF NOT EXISTS batches (
        id SERIAL PRIMARY KEY,
        batch_number VARCHAR(100) UNIQUE NOT NULL,
        variation_id INTEGER REFERENCES variations(id) ON DELETE CASCADE,
        supplier_manufacturer VARCHAR(255) NOT NULL,
        received_date DATE NOT NULL DEFAULT CURRENT_DATE,
        dates_meta JSONB DEFAULT '{}'::jsonb,
        on_hand_qty INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_qty >= 0),
        cost_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        mrp NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        location_id INTEGER REFERENCES location_master(id) ON DELETE SET NULL,
        origin_batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
        created_by_email VARCHAR(254),
        updated_by_email VARCHAR(254),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE batches
        ADD COLUMN IF NOT EXISTS location_id INTEGER REFERENCES location_master(id) ON DELETE SET NULL;
    ALTER TABLE batches
        ADD COLUMN IF NOT EXISTS origin_batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL;
    ALTER TABLE batches
        ADD COLUMN IF NOT EXISTS created_by_email VARCHAR(254);
    ALTER TABLE batches
        ADD COLUMN IF NOT EXISTS updated_by_email VARCHAR(254);
    ALTER TABLE batches
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
    CREATE INDEX IF NOT EXISTS idx_batches_location ON batches(location_id);
    CREATE INDEX IF NOT EXISTS idx_batches_origin ON batches(origin_batch_id);
    CREATE TABLE IF NOT EXISTS stock_transfers (
        id SERIAL PRIMARY KEY,
        from_location_id INTEGER NOT NULL REFERENCES location_master(id) ON DELETE RESTRICT,
        to_location_id INTEGER NOT NULL REFERENCES location_master(id) ON DELETE RESTRICT,
        created_by_email VARCHAR(254),
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK (from_location_id <> to_location_id)
    );
    CREATE TABLE IF NOT EXISTS stock_transfer_lines (
        id SERIAL PRIMARY KEY,
        transfer_id INTEGER NOT NULL REFERENCES stock_transfers(id) ON DELETE RESTRICT,
        variation_id INTEGER NOT NULL REFERENCES variations(id) ON DELETE RESTRICT,
        source_batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
        destination_batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_stock_transfer_lines_transfer
        ON stock_transfer_lines(transfer_id, id);
    CREATE TABLE IF NOT EXISTS inventory_record_deletion_audit (
        id SERIAL PRIMARY KEY,
        record_type VARCHAR(20) NOT NULL CHECK (record_type IN ('variation', 'batch')),
        record_id INTEGER NOT NULL,
        product_id INTEGER,
        product_name_snapshot VARCHAR(255) NOT NULL,
        variation_id INTEGER,
        sku_snapshot VARCHAR(100),
        qr_code_snapshot VARCHAR(32),
        batch_id INTEGER,
        batch_number_snapshot VARCHAR(100),
        on_hand_qty INTEGER,
        location_id INTEGER,
        location_code_snapshot VARCHAR(60),
        deleted_by_email VARCHAR(254),
        deleted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_inventory_record_deletion_audit_date
        ON inventory_record_deletion_audit(deleted_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_deletion_reserved_qr
        ON inventory_record_deletion_audit(qr_code_snapshot)
        WHERE record_type = 'variation' AND qr_code_snapshot IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_location_master_parent ON location_master(parent_location_id);
    CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
    CREATE INDEX IF NOT EXISTS idx_products_subcategory ON products(subcategory_id);

    CREATE TABLE IF NOT EXISTS serialized_barcodes (
        barcode VARCHAR(100) PRIMARY KEY,
        batch_id INTEGER REFERENCES batches(id) ON DELETE RESTRICT,
        variation_id INTEGER REFERENCES variations(id) ON DELETE RESTRICT,
        status VARCHAR(50) NOT NULL DEFAULT 'In Stock',
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE serialized_barcodes
        ADD COLUMN IF NOT EXISTS batch_id INTEGER REFERENCES batches(id) ON DELETE RESTRICT;
    ALTER TABLE serialized_barcodes
        ADD COLUMN IF NOT EXISTS variation_id INTEGER REFERENCES variations(id) ON DELETE RESTRICT;

    CREATE TABLE IF NOT EXISTS transactions (
        id SERIAL PRIMARY KEY,
        transaction_type VARCHAR(10) NOT NULL,
        scanned_barcode VARCHAR(100) NOT NULL,
        product_name_snapshot VARCHAR(255) NOT NULL,
        brand_snapshot VARCHAR(255) NOT NULL,
        sku_snapshot VARCHAR(100) NOT NULL,
        specs_snapshot JSONB NOT NULL,
        batch_number_snapshot VARCHAR(100) NOT NULL,
        cost_price_snapshot NUMERIC(10, 2) NOT NULL,
        selling_price_snapshot NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
        mrp_snapshot NUMERIC(10, 2) NOT NULL,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        variation_id INTEGER REFERENCES variations(id) ON DELETE SET NULL,
        batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
        invoice_line_id INTEGER,
        quantity INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE transactions
        ALTER COLUMN transaction_type TYPE VARCHAR(30);
    ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS invoice_line_id INTEGER;
    ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS selling_price_snapshot NUMERIC(10, 2) NOT NULL DEFAULT 0.00;
    ALTER TABLE transactions
        ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;

    CREATE TABLE IF NOT EXISTS sales_invoices (
        id SERIAL PRIMARY KEY,
        invoice_number VARCHAR(50) UNIQUE,
        total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
        location_id INTEGER REFERENCES location_master(id) ON DELETE SET NULL,
        created_by_email VARCHAR(254),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
    ALTER TABLE sales_invoices
        ADD COLUMN IF NOT EXISTS location_id INTEGER REFERENCES location_master(id) ON DELETE SET NULL;
    ALTER TABLE sales_invoices
        ADD COLUMN IF NOT EXISTS created_by_email VARCHAR(254);
    CREATE INDEX IF NOT EXISTS idx_sales_invoices_creator
        ON sales_invoices(created_by_email, id);

    CREATE TABLE IF NOT EXISTS sales_invoice_lines (
        id SERIAL PRIMARY KEY,
        invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id) ON DELETE RESTRICT,
        line_number INTEGER NOT NULL,
        barcode VARCHAR(100) NOT NULL,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        variation_id INTEGER REFERENCES variations(id) ON DELETE SET NULL,
        batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
        product_name_snapshot VARCHAR(255) NOT NULL,
        brand_snapshot VARCHAR(150) NOT NULL,
        sku_snapshot VARCHAR(100) NOT NULL,
        specs_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
        batch_number_snapshot VARCHAR(100) NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        sold_quantity INTEGER,
        units_per_sold_unit INTEGER,
        sold_unit_label VARCHAR(80),
        base_unit_snapshot VARCHAR(50),
        package_option_id INTEGER REFERENCES variation_pack_options(id) ON DELETE SET NULL,
        selling_price NUMERIC(10, 2) NOT NULL,
        base_unit_selling_price_snapshot NUMERIC(10, 2),
        line_total NUMERIC(12, 2),
        cost_price_snapshot NUMERIC(10, 2) NOT NULL,
        mrp_snapshot NUMERIC(10, 2) NOT NULL,
        returned_quantity INTEGER NOT NULL DEFAULT 0,
        returned_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (invoice_id, line_number)
    );

    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS returned_quantity INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS sold_quantity INTEGER;
    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS units_per_sold_unit INTEGER;
    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS sold_unit_label VARCHAR(80);
    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS base_unit_snapshot VARCHAR(50);
    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS package_option_id INTEGER REFERENCES variation_pack_options(id) ON DELETE SET NULL;
    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS line_total NUMERIC(12, 2);
    ALTER TABLE sales_invoice_lines
        ADD COLUMN IF NOT EXISTS base_unit_selling_price_snapshot NUMERIC(10, 2);
    UPDATE sales_invoice_lines
    SET sold_quantity = quantity
    WHERE sold_quantity IS NULL;
    UPDATE sales_invoice_lines
    SET units_per_sold_unit = 1
    WHERE units_per_sold_unit IS NULL;
    UPDATE sales_invoice_lines line
    SET sold_unit_label = COALESCE(variation.base_unit, 'units')
    FROM variations variation
    WHERE line.variation_id = variation.id AND line.sold_unit_label IS NULL;
    UPDATE sales_invoice_lines
    SET sold_unit_label = 'units'
    WHERE sold_unit_label IS NULL;
    UPDATE sales_invoice_lines line
    SET base_unit_snapshot = COALESCE(variation.base_unit, 'units')
    FROM variations variation
    WHERE line.variation_id = variation.id AND line.base_unit_snapshot IS NULL;
    UPDATE sales_invoice_lines
    SET base_unit_snapshot = 'units'
    WHERE base_unit_snapshot IS NULL;
    UPDATE sales_invoice_lines
    SET line_total = ROUND(quantity * selling_price, 2)
    WHERE line_total IS NULL;
    UPDATE sales_invoice_lines
    SET base_unit_selling_price_snapshot = selling_price
    WHERE base_unit_selling_price_snapshot IS NULL;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN sold_quantity SET DEFAULT 1;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN sold_quantity SET NOT NULL;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN units_per_sold_unit SET DEFAULT 1;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN units_per_sold_unit SET NOT NULL;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN sold_unit_label SET DEFAULT 'units';
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN sold_unit_label SET NOT NULL;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN base_unit_snapshot SET DEFAULT 'units';
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN base_unit_snapshot SET NOT NULL;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN line_total SET DEFAULT 0;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN line_total SET NOT NULL;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN base_unit_selling_price_snapshot SET DEFAULT 0;
    ALTER TABLE sales_invoice_lines
        ALTER COLUMN base_unit_selling_price_snapshot SET NOT NULL;
    ALTER TABLE sales_invoice_lines
        DROP CONSTRAINT IF EXISTS sales_invoice_lines_quantity_check;
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'sales_invoice_lines_quantity_positive_check'
          AND conrelid = 'sales_invoice_lines'::regclass
      ) THEN
        ALTER TABLE sales_invoice_lines
          ADD CONSTRAINT sales_invoice_lines_quantity_positive_check
          CHECK (quantity > 0 AND returned_quantity >= 0 AND returned_quantity <= quantity);
      END IF;
    END;
    $$;
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'sales_invoice_lines_sale_unit_check'
          AND conrelid = 'sales_invoice_lines'::regclass
      ) THEN
        ALTER TABLE sales_invoice_lines
          ADD CONSTRAINT sales_invoice_lines_sale_unit_check
          CHECK (
            sold_quantity > 0 AND units_per_sold_unit > 0
            AND quantity = sold_quantity * units_per_sold_unit
          );
      END IF;
    END;
    $$;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'transactions_invoice_line_id_fkey'
          AND conrelid = 'transactions'::regclass
      ) THEN
        ALTER TABLE transactions
          ADD CONSTRAINT transactions_invoice_line_id_fkey
          FOREIGN KEY (invoice_line_id)
          REFERENCES sales_invoice_lines(id)
          ON DELETE SET NULL;
      END IF;
    END;
    $$;

    ALTER TABLE sales_invoice_lines
        DROP CONSTRAINT IF EXISTS sales_invoice_lines_barcode_key;
    CREATE INDEX IF NOT EXISTS idx_sales_invoice_lines_invoice
        ON sales_invoice_lines(invoice_id, line_number);
    CREATE INDEX IF NOT EXISTS idx_sales_invoice_lines_barcode
        ON sales_invoice_lines(barcode);
    CREATE INDEX IF NOT EXISTS idx_sales_invoice_lines_barcode_created
        ON sales_invoice_lines(barcode, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_transactions_invoice_line
        ON transactions(invoice_line_id);
    CREATE TABLE IF NOT EXISTS sales_invoice_line_allocations (
        id SERIAL PRIMARY KEY,
        invoice_line_id INTEGER NOT NULL REFERENCES sales_invoice_lines(id) ON DELETE RESTRICT,
        batch_id INTEGER NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        returned_quantity INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CHECK (returned_quantity >= 0 AND returned_quantity <= quantity),
        UNIQUE (invoice_line_id, batch_id)
    );
    CREATE INDEX IF NOT EXISTS idx_sales_invoice_line_allocations_batch
        ON sales_invoice_line_allocations(batch_id);
  `;

export async function verifyAndCreateTables() {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query(schemaQuery);
    const moveSellingPriceToVariation = await client.query(`
      INSERT INTO app_schema_migrations (migration_key)
      VALUES ('move-batch-selling-price-to-variation-v1')
      ON CONFLICT (migration_key) DO NOTHING
      RETURNING migration_key
    `);
    const hasLegacyBatchSellingPrice = await client.query(`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'batches'
          AND column_name = 'selling_price'
      ) AS exists
    `);
    if (moveSellingPriceToVariation.rowCount > 0 && hasLegacyBatchSellingPrice.rows[0].exists) {
      await client.query(`
        UPDATE variations v
        SET selling_price = (
          SELECT CASE WHEN b.selling_price > 0 THEN b.selling_price ELSE b.mrp END
          FROM batches b
          WHERE b.variation_id = v.id
          ORDER BY b.received_date DESC, b.created_at DESC, b.id DESC
          LIMIT 1
        )
        WHERE v.selling_price = 0
          AND EXISTS (
            SELECT 1
            FROM batches b
            WHERE b.variation_id = v.id
              AND (b.selling_price > 0 OR b.mrp > 0)
          )
      `);
    }
    if (moveSellingPriceToVariation.rowCount > 0 && !hasLegacyBatchSellingPrice.rows[0].exists) {
      await client.query(`
        UPDATE variations v
        SET selling_price = (
          SELECT b.mrp
          FROM batches b
          WHERE b.variation_id = v.id
          ORDER BY b.received_date DESC, b.created_at DESC, b.id DESC
          LIMIT 1
        )
        WHERE v.selling_price = 0
          AND EXISTS (
            SELECT 1 FROM batches b
            WHERE b.variation_id = v.id AND b.mrp > 0
          )
      `);
    }
    const initializeProductPriceModes = await client.query(`
      INSERT INTO app_schema_migrations (migration_key)
      VALUES ('initialize-product-price-modes-v1')
      ON CONFLICT (migration_key) DO NOTHING
      RETURNING migration_key
    `);
    if (initializeProductPriceModes.rowCount > 0) {
      await client.query(`
          WITH variation_prices AS (
            SELECT product_id,
                   COUNT(DISTINCT selling_price) AS distinct_price_count,
                   MIN(selling_price) AS shared_price
            FROM variations
            GROUP BY product_id
          )
          UPDATE products product
          SET has_variable_prices = prices.distinct_price_count > 1,
              default_selling_price = CASE
                WHEN prices.distinct_price_count = 1 THEN prices.shared_price
                ELSE NULL
              END
          FROM variation_prices prices
          WHERE product.id = prices.product_id
      `);
    }
    await client.query("ALTER TABLE batches DROP COLUMN IF EXISTS selling_price");
    const variationsMissingQr = await client.query(
      "SELECT id FROM variations WHERE qr_code IS NULL ORDER BY id FOR UPDATE"
    );
    for (const variation of variationsMissingQr.rows) {
      const qrCode = await generateUniqueVariationQrCode(client);
      const updateResult = await client.query(
        "UPDATE variations SET qr_code = $1 WHERE id = $2 AND qr_code IS NULL",
        [qrCode, variation.id]
      );
      if (updateResult.rowCount !== 1) {
        throw new Error(`Could not assign a QR code to variation ${variation.id}.`);
      }
    }
    await client.query("DROP SEQUENCE IF EXISTS variation_qr_code_seq");
    await client.query(`
      UPDATE sales_invoice_lines
      SET returned_quantity = quantity
      WHERE returned_at IS NOT NULL AND returned_quantity = 0
    `);

    const hasLegacyBrandColumn = await client.query(`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'products'
          AND column_name = 'brand_name'
      ) AS exists
    `);
    if (hasLegacyBrandColumn.rows[0].exists) {
      await client.query(`
        INSERT INTO brand_master (brand_name)
        SELECT DISTINCT ON (LOWER(LEFT(BTRIM(brand_name), 150)))
          LEFT(BTRIM(brand_name), 150)
        FROM products
        WHERE NULLIF(BTRIM(brand_name), '') IS NOT NULL
        ORDER BY LOWER(LEFT(BTRIM(brand_name), 150)), BTRIM(brand_name)
        ON CONFLICT DO NOTHING;

        UPDATE products p
        SET brand_id = bm.id
        FROM brand_master bm
        WHERE p.brand_id IS NULL
          AND LOWER(LEFT(BTRIM(p.brand_name), 150)) = LOWER(bm.brand_name);

        ALTER TABLE products DROP COLUMN brand_name;
      `);
    }

    const hasLegacyLocationColumn = await client.query(`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'batches'
          AND column_name = 'location'
      ) AS exists
    `);
    if (hasLegacyLocationColumn.rows[0].exists) {
      await client.query(`
        INSERT INTO location_master (
          facility_name, zone_aisle, shelf_bin, unique_location_code
        )
        SELECT DISTINCT ON (LOWER(BTRIM(location)))
          'Main Warehouse', LEFT(BTRIM(location), 50), 'Existing', LEFT(BTRIM(location), 100)
        FROM batches
        WHERE NULLIF(BTRIM(location), '') IS NOT NULL
        ORDER BY LOWER(BTRIM(location)), BTRIM(location)
        ON CONFLICT DO NOTHING;

        UPDATE batches b
        SET location_id = lm.id
        FROM location_master lm
        WHERE b.location_id IS NULL
          AND LOWER(LEFT(BTRIM(b.location), 100)) = LOWER(lm.unique_location_code);
      `);
    }

    await client.query(`
      INSERT INTO app_schema_migrations (migration_key)
      VALUES ('location-master-hierarchy-v1')
      ON CONFLICT (migration_key) DO NOTHING
    `);
    await client.query(`
        INSERT INTO location_master (
          facility_name, location_name, unique_location_code
        )
        SELECT DISTINCT ON (LOWER(BTRIM(facility_name)))
          CASE LOWER(BTRIM(facility_name))
            WHEN 'main warehouse' THEN 'Central Warehouse Node'
            WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
            WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
            ELSE LEFT(BTRIM(facility_name), 150)
          END,
          CASE LOWER(BTRIM(facility_name))
            WHEN 'main warehouse' THEN 'Central Warehouse Node'
            WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
            WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
            ELSE LEFT(BTRIM(facility_name), 150)
          END,
          'FAC-' || MD5(LOWER(CASE LOWER(BTRIM(facility_name))
            WHEN 'main warehouse' THEN 'Central Warehouse Node'
            WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
            WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
            ELSE LEFT(BTRIM(facility_name), 150)
          END))
        FROM location_master
        WHERE location_name IS NULL
          AND NULLIF(BTRIM(facility_name), '') IS NOT NULL
        ORDER BY LOWER(BTRIM(facility_name)), BTRIM(facility_name)
        ON CONFLICT (unique_location_code) DO NOTHING
    `);
    await client.query(`
        UPDATE location_master child
        SET parent_location_id = parent.id,
            location_name = COALESCE(
              NULLIF(CONCAT_WS(' / ', NULLIF(BTRIM(child.zone_aisle), ''),
                               NULLIF(BTRIM(child.shelf_bin), '')), ''),
              child.unique_location_code
            )
        FROM location_master parent
        WHERE child.location_name IS NULL
          AND parent.location_name IS NOT NULL
          AND parent.parent_location_id IS NULL
          AND parent.unique_location_code = 'FAC-' || MD5(LOWER(CASE LOWER(BTRIM(child.facility_name))
            WHEN 'main warehouse' THEN 'Central Warehouse Node'
            WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
            WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
            ELSE LEFT(BTRIM(child.facility_name), 150)
          END))
    `);
    await client.query(`
        INSERT INTO location_master (facility_name, location_name, unique_location_code)
        SELECT defaults.location_name, defaults.location_name,
               'LOC-ROOT-' || MD5(LOWER(defaults.location_name))
        FROM (VALUES
          ('Central Warehouse Node'),
          ('Front Retail Showroom Counter')
        ) AS defaults(location_name)
        WHERE NOT EXISTS (
          SELECT 1 FROM location_master existing
          WHERE existing.parent_location_id IS NULL
            AND LOWER(existing.location_name) = LOWER(defaults.location_name)
        )
        ON CONFLICT (unique_location_code) DO NOTHING
    `);
    await client.query(`
      WITH normalized_location_codes AS (
        SELECT id,
               UPPER(LEFT(REGEXP_REPLACE(BTRIM(location_name), '[^A-Za-z0-9]+', '-', 'g'), 52)) AS base_code,
               ROW_NUMBER() OVER (
                 PARTITION BY COALESCE(parent_location_id, 0),
                              LOWER(REGEXP_REPLACE(BTRIM(location_name), '[^A-Za-z0-9]+', '-', 'g'))
                 ORDER BY id
               ) AS duplicate_number
        FROM location_master
        WHERE location_name IS NOT NULL AND location_code IS NULL
      )
      UPDATE location_master location
      SET location_code = LEFT(codes.base_code, 52) ||
        CASE WHEN codes.duplicate_number = 1 THEN '' ELSE '-' || location.id::text END
      FROM normalized_location_codes codes
      WHERE location.id = codes.id
    `);
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'location_master_parent_location_id_fkey'
            AND conrelid = 'location_master'::regclass
        ) THEN
          ALTER TABLE location_master
            ADD CONSTRAINT location_master_parent_location_id_fkey
            FOREIGN KEY (parent_location_id)
            REFERENCES location_master(id)
            ON DELETE RESTRICT;
        END IF;
      END;
      $$;
    `);
    await client.query(`
      ALTER TABLE location_master
        ALTER COLUMN location_name SET NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_location_master_parent_name
        ON location_master(COALESCE(parent_location_id, 0), LOWER(location_name));
    `);
    await client.query("COMMIT");
    transactionStarted = false;
    console.log("🚀 Neon Cloud Engine: Immutable Snapshot Architecture Active.");
  } catch (err) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Schema migration rollback failure:", rollbackError);
      }
    }
    if (isTransientDatabaseError(err)) {
      console.warn("Transient database error during schema verification:", err?.message || err);
    } else {
      console.error("❌ Schema Verification Error:", err);
    }
    throw err;
  } finally {
    client.release();
  }
}

let schemaReady;

function ensureSchema() {
  if (!schemaReady) {
    schemaReady = verifyAndCreateTables().catch((error) => {
      schemaReady = undefined;
      throw error;
    });
  }
  return schemaReady;
}

export const db = {
  query: async (...args) => withDatabaseRetry(async () => {
    await ensureSchema();
    return pool.query(...args);
  }),
  transaction: async (callback) => withDatabaseRetry(async () => {
    await ensureSchema();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await callback(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Database transaction rollback failure:", rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }
  }),
};
