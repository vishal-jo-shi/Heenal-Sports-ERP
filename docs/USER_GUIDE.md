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
  The SKU, specifications, QR code, and selling price belong to the variation.
- **Batch:** A shipment/receipt of a variation. Quantity, supplier, cost, MRP,
  received date, and storage location belong to the batch.
- **QR code:** A numeric code identifying a variation, not a single physical
  unit. Repeated scans or an edited quantity add more units of the same
  variation to the sale.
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
| Open/print sales bills | Any bill | Bills created by that manager |
| Search all sales-bill history | Yes | No |
| Process customer/supplier returns | Yes | No |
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

## 5. Add a new product and its first stock

1. Go to **Catalog New Sports Gear** (the `/add-product` page).
2. Choose **New Product**.
3. Enter the product name, brand, category, subcategory, and a unique SKU.
4. Add variation specifications as key/value pairs, such as `Size = UK 8` and
   `Color = White`. Empty rows are ignored; remove unused rows with the minus
   control.
5. Enter the first batch details: batch number, supplier/manufacturer,
   quantity, cost price, selling price, MRP, and a child storage location.
6. Add any available warranty or expiry dates and submit.
7. The application creates a variation QR code. Print/apply a QR sticker to the
   items for that variation.

The selling price is shared by the variation across its batches. Cost and MRP
are recorded for each batch.

## 6. Receive more stock for an existing variation

1. Open **Catalog New Sports Gear**.
2. Select **Restock SKU**.
3. Choose the existing variation/SKU. The displayed selling price belongs to
   that variation.
4. Enter the new receipt's batch number, supplier, quantity, cost, MRP,
   location, and any dates.
5. Submit the receipt.

Restocking adds a batch and increases available quantity. It does not generate
a new QR code for the existing variation and does not change that variation's
shared selling price.

## 7. Browse inventory and QR labels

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
which supported item details to include.

Managers see in-stock items in the variation-wise view, without cost, MRP,
supplier, or batch purchasing details. Their dashboard is read-only. Managers
must use **QR Sales Checkout** to sell stock.

## 8. Complete a QR sale

1. Open **QR Sales Checkout** (`/ledger`).
2. Scan a variation QR with a phone camera, or type/scan its numeric value in
   the entry box and choose **Add item**.
3. Confirm the product, variation, available quantity, and selling price.
4. Scan the same variation again or change its quantity to add multiple units.
   Remove an item from the cart if it should not be sold.
5. Review the bill total and choose **Complete sale & create sales bill**.
6. After the sale completes, use the sales-bill link to open and print the
   bill.

The camera requires browser permission and a secure HTTPS connection when
accessing the deployed site. If camera scanning is unavailable, type or scan
the QR code into the input field.

Checkout uses the current selling price and allocates quantity from available
batches using FIFO (oldest received stock first). The database transaction
creates the bill, records stock movement, and deducts quantities together; a
failed checkout should not partially complete.

Managers can complete sales and open/print only the bills they created. They
cannot browse all sales history or view cost snapshots.

## 9. Returns and ledger (administrator)

These workflows are restricted to administrators:

- **Customer Returns:** Process a return using the original sales bill and its
  QR/line details. The return cannot exceed the remaining returnable quantity
  and restores the original stock batch.
- **Supplier Returns:** Record stock returned to a supplier. Available stock is
  consumed from batches using FIFO allocation.
- **Audited Transaction Logs:** Review stock movements and historical product,
  batch, and price/cost snapshots.
- **Sales Bills:** Search bill history and open a bill for viewing/printing.

Follow the values and validation messages on each return screen. Do not
manually adjust stock to compensate for a return; use the appropriate return
workflow so stock and ledger history remain consistent.

## 10. Update product or stock details (administrator)

From the inventory dashboard, use **Update product** on the relevant row.
Product name, brand, category/subcategory, SKU, specifications, and variation
selling price apply to the catalog/variation. Batch fields such as supplier,
cost, MRP, location, and dates apply to the selected batch.

Stock quantity is managed by receiving stock, checkout, and returns; it is not
directly edited in the update form. This preserves the stock movement history.

There is currently no general-purpose delete-product workflow in the
implemented screens. Do not treat future or “Soon” navigation placeholders as
working deletion tools.

## 11. Troubleshooting

- **Sent to `/login`:** Sign in again. If a valid account is rejected, ask the
  administrator to confirm the Supabase account and, for a manager, its active
  Neon role entry.
- **Manager can sign in but sees no stock:** The manager dashboard displays
  only variations with available stock. Ask the administrator to check receipt
  quantity and location.
- **QR not found or unavailable:** Check that the label matches the variation,
  that the code is numeric, and that the variation has available stock.
- **Sale rejected for insufficient stock:** Refresh the checkout and confirm
  the available quantity. Another sale may have consumed stock after the
  initial scan.
- **Camera cannot start:** Allow camera permission and use HTTPS on the
  deployed site, or enter the QR code manually.
- **Master or inventory request fails:** Check the database connection and
  verify the relevant master data exists. Contact the administrator if an
  error persists.
- **A navigation item says “Soon”:** That feature is a placeholder and is not
  currently available.

## 12. Operational notes

- The app uses Neon for inventory, staff-role assignments, sales bills, and
  stock-ledger data; Supabase Auth verifies staff credentials.
- Never share login passwords or put them in source files.
- Ask the administrator to deactivate the user's `app_user_roles` entry to
  remove that additional admin's or manager's application access.
- QR values identify variations and remain stable when more stock for that
  variation is received.

## 13. Change log

- **2026-09-29:** Initial user manual covering current inventory, batch,
  variation QR, sales, return, administrator, and manager workflows.
- **2026-09-29:** Added instructions for granting a second full-access admin.
- **2026-09-29:** Added complete Admin and Manager provisioning, sign-in, and
  access-revocation instructions.
