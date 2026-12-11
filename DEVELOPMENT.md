# Development guide

## 1. Local setup

Requirements: Node.js 20.19 or newer, npm, a Neon PostgreSQL database, and a
Supabase Auth project.

```powershell
npm install
Copy-Item .env.example .env.local
```

Set `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `ADMIN_EMAIL` in `.env.local`.
Configure the exact local callback URL
`http://localhost:3000/auth/callback` in the Supabase redirect allow-list.

```powershell
npm run dev
```

Open `http://localhost:3000`. The first database-backed request runs the
idempotent schema bootstrap in `src/lib/db.js`. The Neon role must be allowed
to create/alter tables and indexes. There is no `db:migrate`, `db:seed`, or
`db:reset` npm script.

## 2. Database and migrations

`src/lib/db.js` is the authoritative live schema and migration source. Its
bootstrap runs transactionally when the application first connects to Neon
and upgrades existing tables before serving the request. Optional SQL scripts
for specific historical upgrades are under `docs/sql/`; they are not a
sequential numbered migration set and are not needed when application
bootstrap succeeds.

The current pack/unit feature adds:

- `variations.base_unit` and active/inactive `variation_pack_options`.
- Invoice selling-unit snapshots and `sales_invoice_line_allocations`.
- A one-time backfill for historical invoice lines so their existing
  quantities remain base-unit quantities with a multiplier of one.

If bootstrap fails, check the server log for **Schema Verification Error** and
the PostgreSQL error immediately following it. Confirm the application points
at the intended `DATABASE_URL` and that the database role can perform the
required DDL. See [Troubleshooting](./docs/troubleshooting.md).

## 3. Staff access

1. Disable public sign-ups and create/invite each staff account in Supabase
   Authentication.
2. Set `ADMIN_EMAIL` for the primary administrator.
3. Add additional Admin or Manager roles to `app_user_roles` in Neon. The
   application bootstraps the table; SQL examples are in
   [`docs/sql/add-manager-role.sql`](./docs/sql/add-manager-role.sql) and
   [Staff authentication](./docs/STAFF_AUTH.md).

Supabase authenticates staff. Neon stores inventory, bills, role assignments,
and stock history. A Manager can view available stock without costs, complete
QR sales, and view only that day's bills. Admin-only operations are enforced
in the API as well as navigation.

## 4. Inventory unit rules

The stock ledger tracks one integer balance per variation in its configured
base unit (for example, `pairs`, `balls`, or `pieces`). Do not create a
variation or stock row for each pack size. Pack options contain a label, an
integer base-unit multiplier, and an optional total pack price.

Server-side conversion is required for every operation:

| Workflow | Input | Stored quantity |
| --- | --- | --- |
| Receiving | Base unit or pack count | Batch `on_hand_qty` in base units |
| Location transfer | Base unit or pack count | Transfer line and destination batch in base units |
| Checkout | Base unit or pack count | Invoice `quantity`, allocation, and ledger rows in base units |
| Customer/supplier return | Base-unit count | Return and ledger quantities in base units |

Variation QR codes remain unchanged. After scanning, checkout chooses the
selling unit. A pack price override is the total price for one pack; without
one, price is base-unit price multiplied by pack size. Bills snapshot the
chosen selling label, multiplier, price, and total. Batch cost and MRP are
entered per base unit.

Before changing the base-unit label of an existing variation, reconcile its
current stock so the numeric quantities truly represent that unit. Changing a
label does not convert stock.

## 5. Main screens and implementation map

| Workflow | Route | Main files |
| --- | --- | --- |
| Product and variation catalog | `/products` | `src/app/(protected)/(admin)/products/page.js`, `src/modules/products/catalog.js` |
| Receive/restock | `/add-product` | `src/app/(protected)/(admin)/add-product/page.js`, `src/modules/products/services.js` |
| Inventory and filters | `/` | `src/app/(protected)/page.js`, `src/modules/products/services.js` |
| Location stock and transfers | `/stock-transfers` | `src/app/(protected)/(admin)/stock-transfers/page.js`, `src/modules/products/transfers.js` |
| QR checkout and returns | `/ledger` and `/ledger/returns` | `src/app/(protected)/ledger/page.js`, `src/modules/ledger/invoices.js`, `src/modules/ledger/services.js` |
| Sales bill history/print | `/sales-bills` | `src/app/(protected)/sales-bills/page.js`, `src/components/SalesBillPage.js` |
| Infrastructure masters | `/masters` | `src/app/(protected)/(admin)/masters/page.js` |
| Database schema/bootstrap | — | `src/lib/db.js` |
| Shared printer UI | `/printer-test`, `/print-studio` | `src/lib/printer/PrinterContext.tsx`, `src/components/printer/` |

For the data model and complete route summary, see
[Application architecture](./APPLICATION.md). Shop-floor procedures are in
the [User guide](./docs/USER_GUIDE.md).

## 6. Available commands

```powershell
npm run dev
npm run test
npm run lint
npm run build
npm run start
```

`npm run test` runs the focused Node test suite. Lint currently reports seven
existing warnings in navigation/location code; new lint errors should be
treated as failures.

The browser printer UI connects to the configured
`NEXT_PUBLIC_PRINT_BRIDGE_URL`. The printer relay is a separate local service
and is not included as a root-level `print-bridge/` directory in this
repository.

## 7. Recommended pack conversion smoke test

Use a non-production database and a test variation:

1. Configure base unit `balls`, pack option `Box of 6`, multiplier `6`, and
   leave the pack price blank.
2. Receive two boxes. Confirm batch stock increases by 12 balls.
3. Transfer one box. Confirm source/destination quantities change by six
   balls and transfer history reports base units.
4. Sell one box. Confirm the bill shows one box, its base-unit equivalent,
   and a line total of six base-unit prices. Confirm stock decreases by six
   balls.
5. Return two balls against that bill. Confirm only two units return to their
   allocated batch and the invoice line retains its original pack snapshot.
6. Repeat with an explicit pack-price override and confirm the bill total uses
   the override.

Do not test live database mutations without confirming the target database.
