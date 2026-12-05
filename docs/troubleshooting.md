# Troubleshooting

## Database schema

The application expects the PostgreSQL schema documented in
[`SCHEMA.md`](./SCHEMA.md). Product brands
are stored only as `products.brand_id` references to `brand_master.id`; do not
re-add a `products.brand_name` column. Inventory and catalog queries join the
brand master to display the name, and ledger transactions copy that name into
`transactions.brand_snapshot`.

Each product can also be assigned a subcategory from `subcategory_master`.
Every subcategory belongs to one row in `category_master`, and the product
stores its main category and subcategory IDs. The product form only offers
subcategories belonging to its selected main category, and the API validates
that relationship before saving.

The first database query runs the idempotent schema check in `src/lib/db.js`.
When it finds the legacy `products.brand_name` column, the check copies distinct
brand names into `brand_master`, fills missing `products.brand_id` references,
and drops the redundant column. If an older `batches.location` text column is
present, its values are mapped to `location_master` and `batches.location_id`.
The live schema uses only `batches.location_id`. Location masters are
hierarchical: a top-level warehouse/counter contains sub-locations such as
aisles, shelves, racks, and bins. Existing flat location rows are migrated to
children of their former facility, preserving `batches.location_id`. The first
legacy "Main Warehouse" and "Front Showroom" locations are named "Central
Warehouse Node" and "Front Retail Showroom Counter"; these top-level locations
are seeded if missing. Stock receiving assigns stock to an existing sub-location,
and dashboard location filters can use either a whole parent or one child.

Products can optionally reference `subcategory_master` through
`products.subcategory_id`. Each subcategory belongs to a main category, and new
product creation requires choosing a subcategory that belongs to the selected
category. If the subcategory menu is empty, add a subcategory under that main
category in the Infrastructure Masters screen. The idempotent setup SQL for
Neon is [`sql/add-subcategory.sql`](./sql/add-subcategory.sql); sample sports
category rows are optional and available in
[`sql/seed-sports-categories.sql`](./sql/seed-sports-categories.sql).
For a manual upgrade of the flat location master, run
[`sql/add-location-hierarchy.sql`](./sql/add-location-hierarchy.sql).

Checkout uses `variations.selling_price` as the shared price for every batch of
a variation. `batches.cost_price` and `batches.mrp` remain batch-specific and
are captured as historical snapshots on sales and ledger entries. The checkout
does not accept a per-sale price override. The historical table names
`sales_invoices` and `sales_invoice_lines` remain internal; the checkout and
printed document are presented as a sales bill, not a GST tax invoice. New bill
numbers use the `BILL-YYYY-NNNNNN` format.

New variation QR codes are randomly generated numeric strings (11 digits
initially, with longer values available if collisions occur). The application
checks for an existing value while holding a transaction-level lock, and the
unique index on `variations.qr_code` provides a final database-level guard.
Existing QR codes are not changed, preserving already printed labels.

For a manual Neon setup, run
[`sql/add-invoices-and-selling-price.sql`](./sql/add-invoices-and-selling-price.sql)
to add sales-bill and snapshot fields, then
[`sql/move-selling-price-to-variations.sql`](./sql/move-selling-price-to-variations.sql)
to initialize each variation from its newest legacy batch (legacy selling price
when positive, otherwise MRP) and remove the obsolete batch selling-price
column. The application performs the equivalent idempotent migration during
schema initialization. Receiving stock requires selecting an existing location
from `location_master`; create or maintain locations in Infrastructure Masters.

Sales are finalized from QR checkout. A variation QR identifies the SKU variant;
quantity is tracked in batches rather than as a separate serialized row per
physical item. Checkout creates sales-bill lines, decrements batch quantities,
and writes matching ledger rows atomically. Customer returns are recorded as
`RETURN` and restock the original batch; supplier returns are `SUPPLIER_RETURN`
and remove quantity from stock. If checkout fails, it should leave no partial
sale or stock change. Check the application log for `Sales invoice creation failed`
and the database error.

Phone-camera QR scanning requires camera permission and a secure context
(HTTPS, or localhost during development). Typed input and USB scanners continue
to work without camera access.

The dashboard's QR label preview uses a 50 × 25 mm print size, with one sticker
per print page for compatible label printers. Keep optional text fields concise;
long text is clipped to prevent overflowing the physical label.

## Finding an earlier sales bill

Open **Sales Bills** from the navigation to search bill number, product, brand,
SKU, or variation QR. Search results are paginated; **View / print** opens the
full bill details and print action.

To add the subcategory table and product relation to the existing Neon database,
run [`sql/add-subcategory.sql`](./sql/add-subcategory.sql) in the Neon SQL
Editor. The application bootstrap also creates these objects if they are
missing, but the SQL migration is provided for explicit database setup.

If a database request fails after a schema change:

1. Check the application server log for `Schema Verification Error` and the
   PostgreSQL error immediately following it.
2. Verify `DATABASE_URL` points to the intended database and that its role can
   create/alter tables and indexes during the initial schema check.
3. Compare the database tables and foreign keys with the documented schema.
4. Restart the application after correcting database configuration so a failed
   schema initialization can be retried.

Do not manually restore removed `products.brand_name` or `batches.location`
columns to work around a query error. Update the affected query to use the
corresponding master-table join instead.

## Dashboard inventory search and filters

The dashboard requests `/api/inventory` with URL query parameters:

| Parameter | Purpose |
| --- | --- |
| `search` | Matches product, brand, SKU, batch, supplier, location code, category, or subcategory |
| `sku` | Partial SKU match |
| `brandId` | Exact `brand_master.id` |
| `categoryId` | Exact `category_master.id` |
| `subcategoryId` | Exact `subcategory_master.id` |
| `locationId` | Exact `location_master.id` |
| `stockStatus` | `in-stock`, `low-stock`, or `out-of-stock` |
| `page` | One-based result page |
| `viewMode` | `batch` (one row per batch) or `variation` (one row per variation, quantities summed across batches) |

Filters are combined with AND; fields within the general search are combined
with OR. The count and inventory queries share the same filters so pagination
reflects the filtered result set. Stock-status filters and location filters are
evaluated consistently with the selected view; variation mode aggregates stock
from the batches matching the active filters.

If the dashboard shows an inventory error, check the browser Network panel for
the `/api/inventory` response status and inspect the application server log for
`Critical inventory lookup error`. A `400` indicates an invalid filter value;
a `500` indicates an API or database failure.

## Local validation

Run the project checks after changing the schema integration:

```bash
npm run lint
npm run build
```
