# Heenal Sports Inventory and Sales

Sports-shop inventory and QR checkout. Next.js, Neon PostgreSQL, and Supabase
Auth. Neon holds products, stock, sales bills, staff roles, and the ledger.
Supabase only authenticates staff.

## Quick start

```bash
npm install
copy .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Fill `DATABASE_URL`, Supabase URL and publishable
key, and `ADMIN_EMAIL` in `.env.local`. Allow
`http://localhost:3000/auth/callback` in Supabase redirect URLs.

Full setup, libraries, commands, how to add admin/manager, and forms A–Z:
**[DEVELOPMENT.md](./DEVELOPMENT.md)**.

## What staff can do

- **Admin:** masters, receiving, catalog edits, QR labels, checkout, all bills,
  customer/supplier returns, stock ledger.
- **Manager:** in-stock inventory (no cost), QR checkout, current-day bills,
  and customer returns.

Variation QR codes identify a SKU, not a single unit or pack. Optional pack
sizes convert to base units for receiving, transfers, checkout, and returns;
inventory keeps one total base-unit balance. Checkout allocates batches FIFO
and writes a Sales Bill (not a GST tax invoice).

## Documentation

| File | Use it for |
| --- | --- |
| [DEVELOPMENT.md](./DEVELOPMENT.md) | Run locally, libraries, commands, staff SQL, forms A–Z |
| [APPLICATION.md](./APPLICATION.md) | Architecture, routes, APIs, roles, and inventory flow |
| [docs/USER_GUIDE.md](./docs/USER_GUIDE.md) | Shop-floor how-to |
| [docs/STAFF_AUTH.md](./docs/STAFF_AUTH.md) | Supabase, roles, password recovery |
| [docs/SCHEMA.md](./docs/SCHEMA.md) | PostgreSQL tables and inventory rules |
| [docs/troubleshooting.md](./docs/troubleshooting.md) | Schema, filters, packs, checkout, and printer issues |
| [docs/sql/](./docs/sql) | Historical/optional manual Neon scripts |

The application applies the current idempotent schema in `src/lib/db.js` when
it first connects to Neon. See the [Development Guide](./DEVELOPMENT.md) for
setup, validation, and migration troubleshooting.
