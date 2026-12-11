# Heenal Sports ERP — Application Architecture

## Overview

Heenal Sports ERP is a Next.js application for sports product catalog,
location-aware inventory, QR sales checkout, sales bills, and stock movement
history. It uses Neon PostgreSQL for application data and Supabase Auth for
staff sign-in.

| Area | Implementation |
| --- | --- |
| Framework | Next.js 16 App Router |
| UI | React 19, JavaScript and TypeScript, Tailwind CSS |
| Database | PostgreSQL on Neon, accessed through `pg` |
| Authentication | Supabase Auth with server-side role checks |
| QR | Numeric variation QR codes; camera scanning via `@zxing/browser` |
| Printer | Browser Web Bluetooth connection managed by a shared top-bar context |

## Core inventory model

- **Product** stores shared name, brand, category/subcategory, description,
  shared specifications, and shared-price settings.
- **Variation** is a sellable SKU with its own QR, specifications, price when
  prices vary, and a base-unit label such as `pairs` or `balls`.
- **Pack option** optionally represents a named number of a variation's base
  units with an optional total price override. It is not a variation or a
  separately counted stock balance.
- **Batch** stores a receipt lot in integer base units, including supplier,
  cost and MRP per base unit, received date, and sub-location.
- **Location** is a parent/child hierarchy. Stock is assigned to child
  sub-locations; parent locations group them for filtering.
- **Sales bill** snapshots each selling unit and its price while stock and
  ledger movements are stored in base units.

Receiving, transfers, checkout, and returns convert any selected pack count
into base units on the server. Checkout retains one bill line per selected
variation/selling-unit pair and records the batch allocations for each line.
Existing variation QR identity is unchanged; scanning a QR does not encode a
pack size.

## Roles

- **Primary Admin:** the user matching `ADMIN_EMAIL`.
- **Additional Admin or Manager:** active records in `app_user_roles`.
- **Admin:** product/catalog edits, receipt, stock transfer, delete actions,
  all bills, returns, and ledger history.
- **Manager:** stock dashboard without purchasing-cost details, QR checkout,
  current-day bills, and customer returns.

Role checks are applied by server/API helpers as well as by navigation. The
client role context controls presentation; it is not the authorization
boundary.

## Routes

Route groups in parentheses are Next.js organization and do not appear in the
URL.

### Public

| Route | Purpose |
| --- | --- |
| `/login` | Staff sign-in |
| `/forgot-password` | Request a password link |
| `/reset-password` | Choose a new password |
| `/auth/callback` | Supabase authentication callback |

### Authenticated

| Route | Purpose |
| --- | --- |
| `/` | Inventory dashboard, filters, QR labels, and Admin edits |
| `/ledger` | QR sales checkout |
| `/ledger/returns` | Customer returns |
| `/sales-bills` | Admin bill search; Manager's current-day bills |
| `/sales-bills/[id]` | Sales bill details/print |
| `/print-studio` | Label/receipt layout preview |
| `/printer-test` | Browser printer test |

### Admin pages

| Route | Purpose |
| --- | --- |
| `/products` | Product and variation catalog, base units, and pack options |
| `/add-product` | Receive or restock a variation |
| `/stock-transfers` | Transfer base-unit stock between sub-locations |
| `/masters` | Manage brands, categories, subcategories, and locations |
| `/ledger/supplier-returns` | Supplier returns |
| `/ledger/history` | Stock movement history |
| `/invoices/[id]` | Admin invoice detail route |
| `/qr-labels` | Variation QR labels |

### API routes

| Route | Methods / function |
| --- | --- |
| `/api/auth/login` | `POST` — sign in |
| `/api/auth/logout` | `POST` — sign out |
| `/api/auth/request-password-reset` | `POST` — send password link |
| `/api/auth/update-password` | `POST` — update password |
| `/api/inventory` | `GET` list/filter; `POST` receive; `PATCH` update |
| `/api/products` | Product/variation catalog operations |
| `/api/locations` | Location lookup |
| `/api/masters` | `GET` and `POST` master data |
| `/api/stock-transfers` | `GET` and `POST` stock transfers |
| `/api/qr-codes` | Variation QR lookup and label data |
| `/api/invoices` | `GET` bills; `POST` checkout |
| `/api/invoices/[id]` | `GET` bill details |
| `/api/returns` | `POST` customer or supplier return |
| `/api/ledger/history` | `GET` stock movement history |
| `/api/printer/print` | Authenticated print preparation endpoint |

Server handler files under `src/app/api/` and authorization functions in
`src/lib/supabase/require-admin.js` are the source of truth for endpoint
behavior and role access.

## Key files

| Area | Files |
| --- | --- |
| Database and schema initialization | `src/lib/db.js` |
| Auth and authorization | `src/lib/supabase/server.js`, `src/lib/supabase/require-admin.js`, `src/middleware.ts` |
| Application shell and navigation | `src/app/(protected)/layout.js`, `src/components/ProtectedAppShell.js` |
| Product and pack validation | `src/modules/products/catalog.js`, `src/modules/products/units.js` |
| Receiving | `src/modules/products/services.js` |
| Transfers | `src/modules/products/transfers.js` |
| Deletion rules | `src/modules/products/deletions.js` |
| Checkout and bill lines | `src/modules/ledger/invoices.js` |
| Returns and ledger services | `src/modules/ledger/services.js` |
| Global browser printer connection | `src/lib/printer/PrinterContext.tsx`, `src/components/printer/PrinterMenuButton.tsx` |
| Shop-floor procedures | [User guide](./docs/USER_GUIDE.md) |
| Local development | [Development guide](./DEVELOPMENT.md) |
| Database model | [Schema overview](./docs/SCHEMA.md) |

## Database initialization

`src/lib/db.js` contains the live schema bootstrap and idempotent upgrades.
The first database-backed request creates or updates the required tables,
columns, indexes, and constraints in a transaction. The database role
therefore needs the required DDL permissions. The scripts in `docs/sql/` are
optional/manual scripts for selected legacy upgrades and sample data; they
are not a complete ordered migration framework.

Important tables include:

| Table | Responsibility |
| --- | --- |
| `products`, `variations` | Catalog, shared/variant attributes and price |
| `variation_pack_options` | Pack label, base-unit multiplier, optional price |
| `batches` | Available inventory per variation, batch, and location |
| `stock_transfers`, `stock_transfer_lines` | Auditable batch-preserving transfers |
| `sales_invoices`, `sales_invoice_lines` | Sales bills and line snapshots |
| `sales_invoice_line_allocations` | Per-batch allocation/return quantities |
| `transactions` | Stock movement ledger and snapshots |
| `app_user_roles` | Additional Admin and Manager access |
| `inventory_record_deletion_audit` | Retained deletion snapshots |

See [Database schema](./docs/SCHEMA.md) for quantities and relationships.

## Pack and base-unit accounting

`variations.base_unit` is the canonical quantity unit. A pack option stores
`pack_name`, integer `units_per_pack`, and nullable `selling_price`. If its
price is null, its sale price is the base-unit price multiplied by pack size;
otherwise it is the full price for the pack.

Stock balances, transfer quantities, invoice `quantity`, allocation
quantities, transaction quantities, and return quantities are all integer
base units. Invoice lines additionally snapshot `sold_quantity`,
`units_per_sold_unit`, `sold_unit_label`, `base_unit_snapshot`,
`base_unit_selling_price_snapshot`, and `line_total`. Pack option rows may be
deactivated rather than deleted, so historic bills retain their snapshots.
See the [unit conversion tests](./src/modules/products/units.test.js).

## Printer behavior

The authenticated application shell mounts a shared `PrinterProvider`; the
printer connection remains available as users navigate between protected
pages. The top-bar printer control manages connection state and printing uses
Web Bluetooth when supported by the browser and device. The connection is
browser-session/device dependent, not a server-global printer connection.

The `print-studio` contains an older print-preparation flow and the
`NEXT_PUBLIC_PRINT_BRIDGE_URL` setting remains in `.env.example`; a
`print-bridge/` implementation is not present at the repository root.

## Checks

| Command | Purpose |
| --- | --- |
| `npm run test` | Node test suite, including unit conversion tests |
| `npm run lint` | ESLint |
| `npm run build` | Next.js production build |

For setup and a pack conversion workflow, see the
[Development guide](./DEVELOPMENT.md).
