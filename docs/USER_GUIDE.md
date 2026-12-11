# User guide

This is the living user guide for the current application. It describes
workflows that are implemented today; placeholder navigation marked “Soon” is
not an available feature. As the application changes, update this manual to
match the screens and permissions.

## 1. What the application does

Use the application to maintain a sports-shop product catalog and stock,
organize storage locations, identify variations with QR codes, complete sales,
and—when signed in as an administrator—review bills, returns, and stock
movements.

Inventory and sales data are stored in Neon. Supabase is used to authenticate
staff; it is not the inventory database.

### Important terms

- **Product:** The catalog item, for example a particular sports shoe.
- **Variation:** A sellable SKU of that product, such as size 10 / White.
  The SKU, QR code, and variation-specific specifications belong to it. Its
  stock is counted in one configured base unit (for example, pairs, balls, or
  pieces). Its price is per base unit and comes from the shared product price
  unless different variation prices are enabled.
- **Pack option:** An optional way to receive, transfer, or sell several base
  units together, such as a box of 12 balls. It is not a separate variation,
  QR code, or stock balance.
- **Batch:** A shipment/receipt of a variation. Quantity, supplier, cost, MRP,
  received date, and storage location belong to the batch. Quantity, cost, and
  MRP are stored in the variation's base unit.
- **QR code:** A numeric code identifying a variation, not a single physical
  unit or pack size. Staff choose a configured pack after scanning when
  selling by pack.
- **Sales Bill:** The checkout document. It is not a GST tax invoice.
- **Ledger:** The stock-movement history. Checkout records stock outflow and
  its price/cost snapshots here.

## 2. Roles and permissions

| Task | Admin | Manager |
| --- | --- | --- |
| Sign in with a provisioned Supabase Auth account | Yes | Yes |
| View currently in-stock products, selling prices, and quantities | Yes | Yes |
| View cost, MRP, suppliers, batch information, and stock ledger | Yes | No |
| Add products or receive/restock stock | Yes | No |
| Edit product, variation, selling price, or batch details | Yes | No |
| Maintain brand, category, subcategory, and location masters | Yes | No |
| Sell stock using QR checkout | Yes | Yes |
| Open/print sales bills | Any bill | Current-day bills |
| Search all sales-bill history | Yes | No |
| Process customer returns | Yes | Yes |
| Process supplier returns | Yes | No |
| Access stock movement history | Yes | No |

Permissions are checked by the server. Hiding a menu item is not the only
restriction; manager requests to restricted APIs are denied as well.

## 3. Signing in and out

1. Open the deployed application, or `http://localhost:3000` during local
   development. Protected pages send signed-out users to `/login`.
2. Enter the email and password for the account created by the administrator
   in **Supabase → Authentication → Users**.
3. Supabase verifies the credentials. The application then checks the signed-in
   email against the primary administrator email or its active role assignment
   in Neon.
4. Use **Sign out** in the sidebar when finished.

### Add an Admin or Manager

Creating a Supabase Auth account alone does not grant access. Use this process
for each additional staff member:

1. In **Supabase → Authentication → Users**, invite or create the person with
   their work email. Public self-registration should remain disabled. They will
   sign in to the app with this Supabase email and password.
2. Open the **Neon SQL Editor** for the database used by the app. Run
   [`add-manager-role.sql`](./sql/add-manager-role.sql) once to create or
   update the `app_user_roles` table so it accepts both roles.
3. Run one of the following statements in Neon, replacing the example email
   with the exact email used for their Supabase account.

**Grant full Admin access:**

```sql
INSERT INTO app_user_roles (email, role)
VALUES ('admin@example.com', 'admin')
ON CONFLICT (email) DO UPDATE
SET role = EXCLUDED.role, is_active = TRUE, updated_at = CURRENT_TIMESTAMP;
```

**Grant Manager access (view available stock and sell only):**

```sql
INSERT INTO app_user_roles (email, role)
VALUES ('manager@example.com', 'manager')
ON CONFLICT (email) DO UPDATE
SET role = EXCLUDED.role, is_active = TRUE, updated_at = CURRENT_TIMESTAMP;
```

4. The staff member opens the application at `/login` and signs in with their
   Supabase credentials. The app verifies their signed-in email, finds the
   active Neon role assignment, and grants the corresponding permissions.

### Set or reset a staff password

Supabase invitation emails provide a secure link, not a password. After the
account is created/invited and any required Neon role is assigned, the staff
member can:

1. Open the application `/login` page and choose **Forgot or need to set your
   password?**
2. Enter the same email used for their Supabase Auth account and choose **Send
   password link**.
3. Open the Supabase email on the same browser/device and follow the link.
   The link returns to the app's secure callback and then opens **Choose a
   password**.
4. Enter and confirm a new password of at least 8 characters, save it, then
   return to `/login` and sign in.

Password links are time-limited and single-use; request a fresh link if one
expires. The app never stores or emails the password. For deployments, the
administrator must add that site's exact `/auth/callback` URL under Supabase
**Authentication → URL Configuration → Redirect URLs**. For example,
`https://your-domain.example/auth/callback`; local development uses
`http://localhost:3000/auth/callback`.

The primary Admin is configured separately using the server-side `ADMIN_EMAIL`
environment variable and does not need a Neon role row. You can assign `admin`
to as many additional users as needed; no separate `.env` entry is required
for them. An `admin` role gives full application access, while `manager` gives
the limited inventory and checkout permissions listed above.

**Revoke an additional Admin or Manager** without deleting their Supabase
account:

```sql
UPDATE app_user_roles
SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
WHERE email = 'staff@example.com';
```

See [Staff authentication](./STAFF_AUTH.md) for the authentication
configuration and role details. Public self-registration is not part of the
application.

## 4. Administrator setup before daily use

Set up master values before adding catalog items:

1. Open **Infrastructure Masters Desk**.
2. Add the sports brands used by the shop.
3. Add top-level locations such as a warehouse or showroom/counter.
4. Add child locations beneath each parent, such as a rack, shelf, or bin.
   Stock receipts must use a child location.
5. Add categories and their subcategories. Examples might be Footwear →
   Sneakers / Athletic or Apparel → Tops / T-Shirts.

Master values are used in product entry and inventory filters. The application
does not automatically create every sport-shop category; enter the values
needed for your business here.

## 5. Create products and variations

1. Open **Product Catalog** (`/products`) and create the product using its
   shared name, brand, category/subcategory, optional description, and any
   specifications common to every variation. Leave **Allow different prices
   for variations** unchecked to enter one shared selling price in rupees.
   Enable it only when variations need different prices.
2. In **Add a variation**, select that product and enter the variation SKU,
   its existing 11-digit numeric QR identity, variation-specific
   specifications, and the stock base-unit label (for example, `pairs`).
   Variable-price products require a selling price per base unit for each
   variation; otherwise the shared product price is applied automatically.
3. If the item is also handled in packs, add pack labels and integer base-unit
   counts (for example, `Box of 12`, `12`). A blank pack price uses
   base-unit price × pack size; an entered price overrides that total.
4. Add more variations to the same product for genuinely different sellable
   options, such as sizes or colors. Pack sizes are not variations and do not
   get separate QR codes or stock balances.
5. Repeat for other products. Creating a product or variation does not add
   stock.

Do not create a new variation for every supplier delivery. A delivery is a
batch of an existing variation.

## 6. Receive more stock for an existing variation

1. Open **Catalog New Sports Gear** (`/add-product`).
2. Choose the existing variation/SKU and select the receiving unit: the base
   unit or a configured pack size.
3. Enter the quantity in that selected receiving unit. The form shows the
   converted base-unit quantity that will be added to stock.
4. Enter batch number, supplier, cost per base unit, MRP per base unit,
   sub-location, and any dates.
5. Submit the receipt.

Restocking adds a batch and increases available quantity in base units. Pack
receipts are converted server-side; the database never tracks sealed packs
separately. Restocking does not generate a new QR code or change the
product/variation selling price. Before enabling packs on an existing
variation, confirm its current batch quantities already represent the chosen
base unit.

## 7. Browse inventory, locations, and QR labels

The dashboard (`/`) displays inventory with search, SKU, brand, category,
subcategory, location, and stock-level filters. Administrators can switch
between:

- **Batch-wise:** One row for each stock batch. Administrators can review
  supplier, batch, cost, MRP, location, and dates.
- **Product / variation-wise:** One row per variation, with quantities
  totalled across batches.

Administrators can use **Update product** to edit catalog/variation details or
the selected batch, and **Details & QR labels** to preview and print
variation QR stickers. The sticker controls let the administrator choose
which item details to include, add multiple custom text lines, and select
category, subcategory, and a sub-location code. The location prints as the
code alone, without a "Location:" prefix. Each text line and detail can be
styled and positioned on the 2×1-inch canvas (50.8×25.4mm); those coordinates
are shared by the Bluetooth TSPL output and browser-print fallback. The canvas
scales to fit narrow mobile screens without changing print positions. QR size
limits are independent of screen size and ID font size; the ID is reduced to
fit beneath its QR code when necessary. Layout and style changes sync to the
signed-in account; use **Sync layout** on the first device to share its existing
design, then sign in to the same account on the other device. To correct a
consistent printer alignment offset, turn on **Move all fields** and drag any
visible field; all visible fields move together while keeping their spacing
and staying within the label.

Managers see in-stock items in the variation-wise view, without cost, MRP,
supplier, or batch purchasing details. Their dashboard is read-only. Managers
must use **QR Sales Checkout** to sell stock.

Administrators can open **Location Stock & Transfers** (`/stock-transfers`) to
view stock by sub-location and transfer a quantity between two sub-locations.
Choose a variation, base unit or pack option, and quantity; the form converts
the requested amount to base units. The system moves the oldest source batch
first, or you can select a particular batch. A transfer preserves the source
batch identity and does not change the variation SKU or QR. The inventory
dashboard shows the sub-location code; location selectors retain the parent
path for context.

## 8. Complete a QR sale

1. Open **QR Sales Checkout** (`/ledger`) and select the selling sub-location.
2. Scan a variation QR with a phone camera, or type/scan its numeric value in
   the entry box and choose **Add item**.
3. Select the base unit or a configured pack option. Enter the number of
   selling units; the cart shows the equivalent base units that will be
   deducted from stock.
4. The pack price uses its configured override, or base-unit price multiplied
   by pack size when no override is set. Add another unit line if the same
   variation is being sold in a different package.
5. Review the bill total and choose **Complete sale & create sales bill**.
6. After the sale completes, use the sales-bill link to open and print the
   bill.

The camera requires browser permission and a secure HTTPS connection when
accessing the deployed site. If camera scanning is unavailable, type or scan
the QR code into the input field.

Checkout allocates base-unit quantity from available batches at the selected
selling location using FIFO (oldest received stock first). A pack sale can
consume stock across multiple batches; the bill keeps one sales line and the
database records its per-batch allocations. Changing location clears the
current cart so items cannot be accidentally sold from another location. The
database transaction creates the bill, records stock movement, and deducts
quantities together; a failed checkout should not partially complete.

Managers can complete sales and open/print bills created today. They cannot
browse earlier sales history or view cost snapshots.

## 9. Returns and ledger

Customer returns are available to Admins and Managers. Supplier returns and
the ledger/history screens are restricted to Admins:

- **Customer Returns:** Process a return using the original sales bill and its
  QR/line details. Enter return quantity in base units. The return cannot
  exceed the remaining returnable quantity and restores the original batch
  allocations, including sales split across multiple batches.
- **Supplier Returns:** Record stock returned to a supplier. Available stock is
  entered in base units and consumed from batches using FIFO allocation at
  the selected sub-location.
- **Audited Transaction Logs:** Review stock movements and historical product,
  batch, and price/cost snapshots.
- **Sales Bills:** Search bill history and open a bill for viewing/printing.

Follow the values and validation messages on each return screen. Do not
manually adjust stock to compensate for a return; use the appropriate return
workflow so stock and ledger history remain consistent.

## 10. Update product or stock details (administrator)

From the inventory dashboard, use **Update product** on the relevant row.
Product name, brand, category/subcategory, SKU, variation specifications, and
variation selling price apply to the catalog/variation. For products using a
shared price, changing the price updates the product and all its variations.
For variable-price products, it updates only the selected variation. Batch
fields such as supplier, cost, MRP, location, and dates apply to the selected
batch. Product shared specifications are entered in Product Catalog and apply
across the product's variations.

Stock quantity is managed by receiving stock, checkout, and returns; it is not
directly edited in the update form. This preserves the stock movement history.

## 11. Delete an unused variation or a wrong batch (administrator)

In **Product Catalog**, use **Delete** beside a variation. A variation can be
deleted only when it has no batches, sales, returns, transfers, or serialized
stock. Delete eligible batches first; historical variations cannot be deleted.
A deleted variation's QR code remains reserved and cannot be assigned again.

On the inventory dashboard, switch to **Batch-wise** and use **Delete batch**
on the relevant batch row. A confirmation names the batch and warns how many
units will be removed. A batch with sales, returns, transfers, or serialized
stock history is blocked from deletion. Successful deletions are recorded in
the deletion audit table; deleting a batch with remaining quantity removes
that quantity from inventory.

Managers cannot update or delete products, variations, or batches. Deleting a
product itself is not currently supported.

## 12. Troubleshooting

- **Sent to `/login`:** Sign in again. If a valid account is rejected, ask the
  administrator to confirm the Supabase account and, for a manager, its active
  Neon role entry.
- **Manager can sign in but sees no stock:** The manager dashboard displays
  only variations with available stock. Ask the administrator to check receipt
  quantity and location.
- **QR not found or unavailable:** Check that the label matches the variation,
  that the code is numeric, and that the variation has available stock.
- **Sale rejected for insufficient stock:** Refresh the checkout and confirm
  the available base-unit quantity and pack factor. Another sale may have
  consumed stock after the initial scan.
- **Pack option is unavailable:** Confirm it is active for this variation and
  the requested pack count converts to no more than the available base units.
- **Existing quantity looks wrong after setting a base unit:** Changing a
  label does not convert stock. Reconcile batch quantities in the chosen base
  unit before enabling pack options.
- **Camera cannot start:** Allow camera permission and use HTTPS on the
  deployed site, or enter the QR code manually.
- **Master or inventory request fails:** Check the database connection and
  verify the relevant master data exists. Contact the administrator if an
  error persists.
- **A navigation item says “Soon”:** That feature is a placeholder and is not
  currently available.

## 13. Operational notes

- The app uses Neon for inventory, staff-role assignments, sales bills, and
  stock-ledger data; Supabase Auth verifies staff credentials.
- Never share login passwords or put them in source files.
- Ask the administrator to deactivate the user's `app_user_roles` entry to
  remove that additional admin's or manager's application access.
- QR values identify variations and remain stable when more stock for that
  variation is received.

## 14. Change log

- **2026-09-29:** Initial user manual covering current inventory, batch,
  variation QR, sales, return, administrator, and manager workflows.
- **2026-09-29:** Added instructions for granting a second full-access admin.
- **2026-09-29:** Added complete Admin and Manager provisioning, sign-in, and
  access-revocation instructions.
