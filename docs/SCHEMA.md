# Database schema

PostgreSQL / Neon schema for Heenal Sports inventory. Live bootstrap SQL lives in `src/lib/db.js` (`verifyAndCreateTables`, line 277). The UI talks about **QR codes**; some column names still say `barcode` for compatibility (`sales_invoice_lines.barcode`, `transactions.scanned_barcode`). Those columns store the numeric variation QR.

## 1. Relational Database Schema Model (PostgreSQL Syntax)

### 🧾 Lookup Tables
Brands, categories, subcategories, and warehouse locations are maintained as relational master data. A subcategory belongs to one main category; products store both `category_id` and `subcategory_id`. Products refer to brands only through `brand_id`; there is no duplicated brand-name column on `products`. The application joins `brand_master` whenever it needs to display or snapshot a brand name. Batches refer to warehouse locations through `location_id`.
```sql
CREATE TABLE brand_master (
    id SERIAL PRIMARY KEY,
    brand_name VARCHAR(150) NOT NULL,
    company_entity_name VARCHAR(255),
    vendor_contact_email VARCHAR(150),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE category_master (
    id SERIAL PRIMARY KEY,
    category_name VARCHAR(100) NOT NULL,
    tax_hsn_code VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE subcategory_master (
    id SERIAL PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES category_master(id) ON DELETE CASCADE,
    subcategory_name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_subcategory_master_category_name
    ON subcategory_master(category_id, LOWER(subcategory_name));

CREATE TABLE location_master (
    id SERIAL PRIMARY KEY,
    parent_location_id INTEGER REFERENCES location_master(id) ON DELETE RESTRICT,
    location_name VARCHAR(150) NOT NULL,
    unique_location_code VARCHAR(100) NOT NULL UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_location_master_parent ON location_master(parent_location_id);
CREATE UNIQUE INDEX idx_location_master_parent_name
    ON location_master(COALESCE(parent_location_id, 0), LOWER(location_name));
```

`parent_location_id IS NULL` identifies a higher-level site such as Central
Warehouse Node or Front Retail Showroom Counter. Child rows represent a precise
stock location such as an aisle, shelf, rack, or counter bin. `batches.location_id`
should point to a child location; dashboard filters can target either a child or
its higher-level parent.

### 📦 Table 1: `products`
Stores the high-level catalog metadata, independent of variation size, color,
and inbound wholesale delivery lots.
```sql
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    product_name VARCHAR(255) NOT NULL,
    brand_id INTEGER REFERENCES brand_master(id) ON DELETE SET NULL,
    category_id INTEGER REFERENCES category_master(id) ON DELETE SET NULL,
    subcategory_id INTEGER REFERENCES subcategory_master(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```
Indexes: `idx_products_brand (brand_id)`, `idx_products_category (category_id)`, and `idx_products_subcategory (subcategory_id)`.

### 🧬 Table 2: `variations`
Maps each sellable SKU directly to its parent product. The numeric QR identifies
this variation, while `JSONB` stores flexible attributes (for example, apparel
size or racket grip size) without adding schema columns.
```sql
CREATE TABLE variations (
    id SERIAL PRIMARY KEY,
    product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
    sku VARCHAR(100) UNIQUE NOT NULL, -- Global Unique Index Identifier (e.g., 'NK-AIRM-W10-W')
    qr_code VARCHAR(32) UNIQUE,       -- Random numeric variation identity, 11-20 digits
    selling_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00, -- Shared across batches of this variation
    specs JSONB DEFAULT '{}'::jsonb,  -- Matrix specs vault (e.g., {"size": "10", "color": "White"})
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_variations_sku ON variations(sku);
```

### 🚚 Table 3: `batches`
Tracks received stock by shipment lot. Each batch records supplier, quantity,
cost, MRP, lifecycle dates, and warehouse location. Selling price belongs to
the variation and is shared by every batch of that sellable SKU.
```sql
CREATE TABLE batches (
    id SERIAL PRIMARY KEY,
    batch_number VARCHAR(100) UNIQUE NOT NULL, -- Custom human-readable lot key (e.g., 'BCH-NK-2026-09A')
    variation_id INTEGER REFERENCES variations(id) ON DELETE CASCADE,
    supplier_manufacturer VARCHAR(255) NOT NULL,
    received_date DATE NOT NULL DEFAULT CURRENT_DATE,
    dates_meta JSONB DEFAULT '{}'::jsonb, -- Dual-date tracking (e.g., {"warranty_expiry": "2028-09-01"})
    on_hand_qty INTEGER NOT NULL DEFAULT 0 CHECK (on_hand_qty >= 0),
    cost_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    mrp NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    location_id INTEGER REFERENCES location_master(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_batches_number ON batches(batch_number);
```

### 🏷️ Legacy table: `serialized_barcodes`
This table remains in the supplied PostgreSQL schema for compatibility with
older unit-level barcode work. The current inventory flow does not read or write
it: one numeric QR identifies a variation, while batch quantities track stock.
```sql
CREATE TABLE serialized_barcodes (
    barcode VARCHAR(100) PRIMARY KEY,
    batch_id INTEGER REFERENCES batches(id) ON DELETE RESTRICT,
    variation_id INTEGER REFERENCES variations(id) ON DELETE RESTRICT,
    status VARCHAR(50) NOT NULL DEFAULT 'In Stock',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

### 📜 Table 5: `transactions` (Immutable operations ledger)
Stores immutable snapshots of stock movements. Catalog edits do not change
historical product descriptions or price snapshots.
```sql
CREATE TABLE transactions (
    id SERIAL PRIMARY KEY,
    transaction_type VARCHAR(30) NOT NULL, -- OUT, RETURN, SUPPLIER_RETURN
    
    -- 🌟 IMMUTABLE SNAPSHOT DATA (Saved by value to prevent historical data drift)
    scanned_barcode VARCHAR(100) NOT NULL, -- Variation QR code
    product_name_snapshot VARCHAR(255) NOT NULL,
    brand_snapshot VARCHAR(255) NOT NULL,
    sku_snapshot VARCHAR(100) NOT NULL,
    specs_snapshot JSONB NOT NULL,
    batch_number_snapshot VARCHAR(100) NOT NULL,
    cost_price_snapshot NUMERIC(10, 2) NOT NULL,
    selling_price_snapshot NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    mrp_snapshot NUMERIC(10, 2) NOT NULL,
    
    -- Soft-reference constraints for system relational parsing
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    variation_id INTEGER REFERENCES variations(id) ON DELETE SET NULL,
    batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
    invoice_line_id INTEGER,
    quantity INTEGER NOT NULL DEFAULT 1,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_transactions_barcode ON transactions(scanned_barcode);
```

### Sales bills and bill lines

The UI calls the checkout document a **Sales Bill**; it is not presented as a
GST tax invoice. The database keeps the historical `sales_invoices` and
`sales_invoice_lines` table names for compatibility. A completed checkout
creates bill lines for the quantity allocated from each FIFO batch. Each line
stores the variation QR, sold-price snapshot, item snapshots, and original
batch/SKU references. `transactions.invoice_line_id` connects each stock-ledger
sale or customer return to its bill line.
```sql
CREATE TABLE sales_invoices (
    id SERIAL PRIMARY KEY,
    invoice_number VARCHAR(50) UNIQUE, -- UI bill number; new numbers use BILL-YYYY-NNNNNN
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sales_invoice_lines (
    id SERIAL PRIMARY KEY,
    invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id) ON DELETE RESTRICT,
    line_number INTEGER NOT NULL,
    barcode VARCHAR(100) NOT NULL, -- Stores the numeric variation QR code
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    variation_id INTEGER REFERENCES variations(id) ON DELETE SET NULL,
    batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
    product_name_snapshot VARCHAR(255) NOT NULL,
    brand_snapshot VARCHAR(150) NOT NULL,
    sku_snapshot VARCHAR(100) NOT NULL,
    specs_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    batch_number_snapshot VARCHAR(100) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    selling_price NUMERIC(10, 2) NOT NULL,
    cost_price_snapshot NUMERIC(10, 2) NOT NULL,
    mrp_snapshot NUMERIC(10, 2) NOT NULL,
    returned_at TIMESTAMP WITH TIME ZONE,
    returned_quantity INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (invoice_id, line_number)
);
```

The live PostgreSQL schema also has indexes on `batches.location_id`, `batches.batch_number`, `products.brand_id`, `products.category_id`, `products.subcategory_id`, `variations.sku`, `transactions.scanned_barcode`, invoice ID/line number, barcode history, and the invoice-line reference. Master names and location codes have case-insensitive or exact unique indexes as appropriate.

On the first database query, the application runs an idempotent schema check. It creates the subcategory master and adds the nullable `products.subcategory_id` relation for existing products. It adds `variations.selling_price`, invoice tables, invoice-line linkage, and selling-price snapshots. For a legacy schema with `batches.selling_price`, a one-time migration initializes each variation from its newest batch's selling price (or its MRP if the selling price is zero) and drops the obsolete batch column. When no legacy selling-price column exists, variation prices are initialized from the newest batch's MRP when positive. For an older database that stores `products.brand_name`, it creates any missing brand master entries, fills `products.brand_id`, and then removes the redundant text column. Existing flat location rows are migrated to parent-site/sub-location rows while preserving their IDs and their references from `batches.location_id`; old text values in `batches.location` are mapped before that hierarchy migration. The current schema does not require a text location column.

The **Sales Bills** screen searches historical bills by bill number, product name,
brand, SKU, or variation QR. It opens the full bill document with a print action.
QR stickers are laid out at 50 × 25 mm, with long optional text clipped to fit.
New variation QR codes are generated as random numeric strings of at least 11
digits, checked for an existing match before insertion, and protected by the
database unique index. Legacy QR values are retained so existing printed labels
remain usable; only variations that do not yet have a QR receive a random code.

For an existing Neon database, apply
[`sql/add-invoices-and-selling-price.sql`](./sql/add-invoices-and-selling-price.sql)
and then
[`sql/move-selling-price-to-variations.sql`](./sql/move-selling-price-to-variations.sql)
after the subcategory migration, followed by
[`sql/add-location-hierarchy.sql`](./sql/add-location-hierarchy.sql).
Alternatively, the application bootstrap applies these changes on its first
database request.

### QR checkout and stock workflow

Checkout accepts a typed numeric variation QR (including USB scanners that type
into the field) or a phone-camera QR scan on HTTPS/localhost. The QR identifies
the variation, not an individual physical unit; staff enter or adjust quantity
in the cart. Checkout uses the variation's shared selling price; cost and MRP
remain specific to each FIFO-allocated batch. Completing checkout locks the
selected batches, writes the sales bill and line snapshots, records stock-out
ledger events, and decrements batch quantities in one database transaction. A
failure rolls back the entire checkout. The dashboard prints one customizable
QR label per variation and can display inventory batch-wise or variation-wise.

Customer returns use the original sales bill number and variation QR to identify
the bill lines, restore the original batch quantities, and link the return event
to its line. Supplier returns decrement available batch quantities. Both
operations write stock-ledger events. The legacy `serialized_barcodes` table is
not used for quantity tracking in this variation-QR model.

### Sports shop category examples

| Main category | Subcategory | Product line / item name | Product type |
| --- | --- | --- | --- |
| Footwear (Shoes) | Sneakers / Athletic | Nike Air Max 90 | Shoe |
| Footwear (Shoes) | Lifestyle / Casual | Nike Air Max 270 | Shoe |
| Apparel (Clothing) | Tops / T-Shirts | Nike Air Max Graphic Tee | Shirt |
| Apparel (Clothing) | Outerwear | Sports training jacket | Jacket |

The main category and subcategory are selected from their master lists when a
product is created. The item name is stored in `products.product_name`; SKU,
size, color, and other sellable-variant attributes are stored in the variation
record. The example product type (such as Shoe or Shirt) is conveyed by this
classification; this schema does not add a separate product-type column.

The Neon migration for an existing database is available at
[`sql/add-subcategory.sql`](./sql/add-subcategory.sql). Optional
idempotent sample category and subcategory rows are in
[`sql/seed-sports-categories.sql`](./sql/seed-sports-categories.sql).

---

## 2. Dynamic Workflow Operations

```unset
[Inward Batch] ──> Variation QR identity + quantity ──> [ batches ]
                                                             │
                                                     Scanned at Checkouts
                                                             ▼
[ Batch Quantity Decrement ] <── (Sales bill) ──> [ Immutable Ledger Snapshot ]
```

### 📈 Operation A: Processing a New Inward Batch (Stock In)
1. **Catalog Alignment:** When new goods arrive, the system verifies the master catalog tables. If the baseline **Product** (Layer 1) or specific **Variation SKU** (Layer 2) do not exist yet, the system registers them instantly.
2. **Commercial Lot Initialization:** The receiving manager creates a record entry in the **Batches** table (Layer 3), inputting wholesale cost prices, retail MRP configurations, physical warehouse aisle placement, and any relevant lifecycle dates (such as sports supplement expiration parameters or high-end racket warranty dates).
3. **Variation QR:** Each variation has one numeric QR identity. Restocking the same variation reuses its QR and increases quantity in a new batch; labels can be printed from the dashboard.

### 📉 Operation B: Point of Sale (POS) Order Fulfillment (Stock Out)
1. **Sticker Scanning Input:** A retail associate scans the variation QR at a store counter using a USB scanner or phone camera.
2. **Stock Lookup:** The backend finds the variation and sums available quantities across its batches. The cashier enters the number of units sold.
3. **Quantity Update:** Completing a bill decreases `on_hand_qty` across its allocated FIFO batches by the quantity sold.
4. **Immutable Snapshot Ledger Write:** The transaction module extracts all associated text fields and pricing metrics from the master tables, saving a copy-by-value operational row into the **Transactions** table. This guarantees that gross profit margins are calculated accurately based on the original lot cost price, completely unaffected by future catalog updates.

### 🔄 Operation C: Reverse Logistics (Returns & Warranty Verification)
1. **Sales lookup:** For a customer return, the clerk scans the variation QR and enters the original sales bill number so the system can locate remaining returnable quantity and its batch.
2. **Return quantity check:** For customer returns, the system only accepts units that remain unreturned on the original bill line.
3. **Stock updates:** A validated customer return increases the original batch quantity; a supplier return decreases available batch quantity. Both are retained as ledger events.
