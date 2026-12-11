# Troubleshooting

## Database initialization or request failures

The live schema bootstrap is in `src/lib/db.js`; see
[Database schema](./SCHEMA.md). When a database-backed request fails:

1. Read the server log for `Schema Verification Error`, the endpoint error, and
   the PostgreSQL error detail.
2. Verify `DATABASE_URL` points to the intended Neon database and is valid.
3. Ensure the database role can create/alter tables, constraints, and indexes
   during schema initialization.
4. Confirm the relevant master data exists and is active.
5. After correcting the configuration or permissions, retry the request. The
   bootstrap uses a transaction, so a failed initialization should not leave
   a partial schema upgrade.

Do not add obsolete columns such as `products.brand_name` or
`batches.location` as a workaround; the current model uses master-table
relations.

Optional/manual scripts are in `docs/sql/`. They are not a complete ordered
migration set. Normal installations use the application bootstrap. See the
[Development guide](../DEVELOPMENT.md#2-database-and-migrations).

## Authentication and roles

- **Redirect to `/login`:** Sign in again. Confirm the Supabase session is
  valid and that the production callback URL is allow-listed in Supabase.
- **Staff account has no access:** Confirm the Supabase account exists and is
  active. For non-primary staff, check the normalized email, `admin` or
  `manager` role, and `is_active = TRUE` in `app_user_roles`.
- **Password setup link fails:** Request a fresh link and confirm the exact
  `/auth/callback` URL is configured as a Supabase redirect URL.
- **Database/auth service unavailable:** Check server logs and environment
  variables. The application requires `DATABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and
  `ADMIN_EMAIL`.

See [Staff authentication](./STAFF_AUTH.md) for role setup.

## Inventory dashboard and filters

The dashboard calls `GET /api/inventory`. If the request fails, inspect the
browser Network panel for the response status and payload, then check the
server log for the inventory endpoint error.

- **400 response:** Check query values such as `page`, `viewMode`,
  `locationId`, category/brand IDs, and stock status. IDs must identify valid
  records; pagination must be a positive whole number.
- **500 response:** Check the server-side database error and schema state.
- **No results:** Clear filters one at a time; confirm a child location has
  stock and that category/subcategory values match the product.
- **Variation totals differ by location:** The active location filter limits
  the batches included in the aggregate.

The `locationId` filter can refer to a parent or a child location. Inventory
display uses the child sub-location code; location selectors include parent
context.

## Base units, packs, and stock quantities

The system stores inventory in each variation's base unit, not in sealed
packages. Pack quantities are converted to base units for receiving,
transfers, checkout, and returns.

- **Pack option missing:** Verify the option is active and belongs to the
  selected variation.
- **Quantity conversion rejected:** Quantity and pack multiplier must be
  positive whole numbers. Confirm the requested base-unit total is within the
  supported stock limit.
- **Pack sale total differs from expectation:** A configured pack price is
  the total price for one pack. When blank, the sale price is base-unit price
  multiplied by pack size.
- **Existing quantity appears wrong after changing the unit label:** Changing
  a base-unit label does not convert stock. Reconcile all batch quantities to
  the chosen unit before enabling pack options.
- **Insufficient stock at checkout:** Confirm available base units at the
  selected sub-location. A sale can use multiple FIFO batches at that
  location, but cannot draw stock from other locations.
- **Wrong bill/return quantity:** Bill selling quantity is the number of
  selected selling units; stock, returnable quantity, and allocation history
  are base units.

## QR checkout, bills, and returns

- **QR not found:** Confirm the code is the numeric variation QR and that the
  variation still exists. Pack options do not have separate QRs.
- **Phone camera cannot start:** Allow camera access and use HTTPS in
  deployment (localhost is permitted for development). Typed QR input and USB
  scanners do not need camera permission.
- **Sale rejected for insufficient stock:** Refresh checkout and confirm the
  selected selling location and available base-unit quantity. Another sale
  may have consumed stock after the initial scan.
- **Checkout fails:** It should not partially create a bill or decrement
  stock. Check the server log for `Sales invoice creation failed` and the
  database error before retrying.
- **Customer return rejected:** Use the original sales bill/variation and
  enter no more than the remaining returnable base-unit quantity.
- **Supplier return rejected:** Only Admins can process supplier returns;
  verify the selected location has available stock.
- **Cannot delete a batch/variation:** Deletion is blocked when historical
  sales, returns, transfers, or allocation references need it.

## Printer connection

The protected application has a shared browser printer context and top-bar
printer control. The app scans for Bluetooth Low Energy (BLE) devices, not
Bluetooth Classic/SPP devices. The connection can persist across protected
page navigation, subject to browser and device support.

- **Printer not supported:** Use Chrome on Windows or Android with Bluetooth
  enabled and open the app over HTTPS or localhost. iPhone Safari does not
  support Web Bluetooth, so it cannot connect to the printer directly.
- **Printer does not appear:** Turn it on and enable its BLE/discovery mode.
  The browser picker can show nearby BLE devices, but OS-paired-only or
  Bluetooth Classic/SPP devices will not appear. Pairing it in system settings
  alone does not make a Classic printer available to the browser.
- **Device appears but cannot connect:** Its BLE services may not expose a
  writable printer characteristic supported by the browser. Confirm the
  printer's Bluetooth mode and firmware/service details.
- **Connection lost:** Reconnect from the top-bar printer control and check
  that the printer is powered on and discoverable.
- **Permission prompt does not appear:** Use a secure context (HTTPS or
  localhost), enable Bluetooth, and start connection from the explicit
  top-bar action.
- **Print job does not arrive:** Confirm the printer is connected, select the
  correct receipt/label mode, and retry. Review the status message shown in
  the printer control. Ethernet printing is not yet configured in the app.

`NEXT_PUBLIC_PRINT_BRIDGE_URL` is still present for the older print-studio
flow, but a `print-bridge/` implementation is not included in this repository.

## Local checks

Run the smallest relevant project check after a code change:

```powershell
npm run test
npm run lint
npm run build
```

Current automated tests do not replace authenticated browser testing against
a non-production Neon/Supabase environment.
