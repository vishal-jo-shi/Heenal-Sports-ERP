# Database schema

The live PostgreSQL schema and upgrade logic are defined in
`src/lib/db.js`. The application performs an idempotent, transactional schema
bootstrap on its first database-backed request. This document describes the
current model; it is not a replacement for the bootstrap SQL.

## Inventory model

```text
product
  └── variation (SKU, QR identity, base unit, price)
        ├── pack options (label, units per pack, optional pack price)
        └── batches (base-unit quantity, location, cost/MRP per base unit)
              └── transfers preserve origin batch

sales invoice
  └── sales invoice line (selling-unit snapshot, base-unit quantity)
        └── sales invoice line allocations (per-batch quantities)
```

Products contain shared catalog fields. Variations are the separately
sellable SKUs and QR identities. Pack options are not variations and do not
have their own inventory balance or QR code.

## Tables

| Table | Purpose and important fields |
| --- | --- |
| `app_user_roles` | Additional staff access: normalized `email`, `role` (`admin` or `manager`), and `is_active`. `ADMIN_EMAIL` is the primary admin setting. |
| `brand_master` | Brand names and optional company/contact data. |
| `category_master`, `subcategory_master` | Category hierarchy; subcategory belongs to a category. |
| `location_master` | Hierarchical locations with `parent_location_id`, `location_name`, and child `location_code`. |
| `products` | Shared product name, brand/category IDs, description, `shared_specs`, shared/variable price mode, and `default_selling_price`. |
| `variations` | Product relation, unique SKU and QR, `selling_price`, `base_unit`, and variation `specs`. |
| `variation_pack_options` | Variation-specific `pack_name`, integer `units_per_pack`, nullable pack `selling_price`, and `is_active`. Active pack sizes are unique per variation. |
| `batches` | Supplier lot, integer `on_hand_qty`, `cost_price`, `mrp`, `received_date`, `location_id`, and optional `origin_batch_id`. |
| `stock_transfers`, `stock_transfer_lines` | Transfer header plus source/destination batch lines and base-unit quantity. |
| `sales_invoices` | Bill number, total amount, selling location, creator, status, and timestamp. |
| `sales_invoice_lines` | Bill item and product snapshots, QR, `quantity`, `returned_quantity`, selling-unit snapshot, price snapshot, and line total. |
| `sales_invoice_line_allocations` | Base-unit quantity and returned quantity per invoice line and source batch. |
| `transactions` | Stock movement history (`OUT`, `RETURN`, `SUPPLIER_RETURN`) with item/batch/price snapshots and quantity. |
| `inventory_record_deletion_audit` | Snapshot of an eligible deleted variation or batch; reserves deleted variation QR values. |
| `serialized_barcodes` | Legacy compatibility table; current quantity inventory does not use it. |
| `app_schema_migrations` | Keys for one-time schema/data upgrade steps. |

## Quantity and price conventions

All stored stock quantities are integer base units. This includes:

- `batches.on_hand_qty`
- `stock_transfer_lines.quantity`
- `sales_invoice_lines.quantity` and `returned_quantity`
- `sales_invoice_line_allocations.quantity` and `returned_quantity`
- `transactions.quantity`

For an invoice line:

- `sold_quantity` is how many units of the selected selling option were sold.
- `units_per_sold_unit` is the base-unit multiplier.
- `quantity = sold_quantity * units_per_sold_unit`.
- `sold_unit_label` and `base_unit_snapshot` preserve the labels at sale time.
- `selling_price` is the selected selling-unit price.
- `base_unit_selling_price_snapshot` records the base-unit price at sale time.
- `line_total` is the total amount for the invoice line.

For a pack option, `selling_price` may be null. Null means use the current
base-unit selling price multiplied by `units_per_pack`; a non-null value is the
total override price for one pack. Batch `cost_price` and `mrp` are both per
base unit.

Returns reference the invoice line and restore stock according to its batch
allocation history. This supports a sale line supplied by multiple FIFO
batches. Older invoice lines may lack explicit allocation rows and retain the
legacy single-batch return path.

## Relationships and safeguards

- Each variation belongs to one product; its SKU and QR are unique.
- Each pack option belongs to one variation. Inactive options preserve their
  historical identity for existing bills.
- Each batch belongs to a variation and optionally a child location.
- A transfer line references its source batch and destination batch; the
  destination retains the original lot through `origin_batch_id`.
- A bill line belongs to one invoice. Batch allocation rows connect that line
  to the batches consumed.
- Historical stock references prevent deleting batches/variations that are
  still used. Successful eligible deletions are recorded in the audit table.

`barcode` in `sales_invoice_lines` and `scanned_barcode` in `transactions`
are legacy column names containing the numeric variation QR code.

## Schema initialization and legacy databases

`src/lib/db.js` is authoritative. On initial database access it creates
missing tables/indexes, adds required columns and constraints, and applies
guarded legacy conversions (including older product/brand, location, and
selling-price formats). A migration ledger prevents one-time data conversions
from being repeated.

The optional SQL scripts in `docs/sql/` cover selected explicit/manual
upgrades and sample data. They are not a complete ordered migration series;
use the application bootstrap for a normal installation. A database role
without DDL permissions may fail schema initialization. See
[Troubleshooting](./troubleshooting.md) for diagnosis.
