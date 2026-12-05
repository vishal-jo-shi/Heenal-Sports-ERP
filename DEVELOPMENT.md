# Development Guide — Heenal Sports Inventory & Sales

## 1. Quick Start

```bash
# Clone & install
git clone <repo-url>
cd heenal-sports-inventory-management
npm install

# Environment setup
cp .env.example .env.local
# Edit .env.local with your credentials

# Database setup (Neon PostgreSQL)
# Run migrations in Neon SQL Editor or via script
# See docs/sql/ for migration files

# Start development
npm run dev          # Frontend at http://localhost:3000
# In separate terminal:
cd print-bridge && npm start  # Print bridge at http://localhost:4000
```

## 2. Required Environment Variables

Create `.env.local` in project root:

```env
# Database (Neon PostgreSQL)
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require

# Supabase Auth
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-anon-key

# Print Bridge
NEXT_PUBLIC_PRINT_BRIDGE_URL=http://localhost:4000

# Admin (first user - no Neon role row needed)
ADMIN_EMAIL=admin@yourdomain.com
```

## 3. Database Setup (Neon)

Run migrations in order (Neon SQL Editor):

```sql
-- 1. Core tables
\i docs/sql/01_core_tables.sql

-- 2. Categories & locations
\i docs/sql/02_categories_locations.sql

-- 3. Products & variations
\i docs/sql/03_products_variations.sql

-- 4. Batches & stock
\i docs/sql/04_batches_stock.sql

-- 5. Sales & transactions
\i docs/sql/05_sales_transactions.sql

-- 6. QR codes & labels
\i docs/sql/06_qr_labels.sql

-- 7. Roles & permissions
\i docs/sql/07_roles.sql
```

Or use the automated script:
```bash
npm run db:migrate
```

## 4. Adding Users (Admin / Manager)

### Primary Admin (ADMIN_EMAIL)
1. Create user in **Supabase → Authentication → Users**
2. Set `ADMIN_EMAIL` to that exact email in `.env.local`
3. User sets password via `/forgot-password` → `/reset-password`

### Additional Admin / Manager
1. Create user in Supabase Auth (same email they'll use at login)
2. In Neon SQL Editor, insert into `app_user_roles`:

```sql
-- Admin
INSERT INTO app_user_roles (email, role)
VALUES ('admin2@domain.com', 'admin')
ON CONFLICT (email) DO UPDATE
SET role = EXCLUDED.role, is_active = TRUE, updated_at = CURRENT_TIMESTAMP;

-- Manager
INSERT INTO app_user_roles (email, role)
VALUES ('manager@domain.com', 'manager')
ON CONFLICT (email) DO UPDATE
SET role = EXCLUDED.role, is_active = TRUE, updated_at = CURRENT_TIMESTAMP;
```

3. User sets password at `/forgot-password` → `/reset-password`

### Revoke Access (without deleting Supabase user)
```sql
UPDATE app_user_roles
SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
WHERE email = 'staff@domain.com';
```

## 5. Key Commands

```bash
# Development
npm run dev              # Start Next.js dev server
npm run build            # Production build
npm run start            # Production server
npm run lint             # ESLint check
npm run typecheck        # TypeScript check (if tsconfig exists)

# Database
npm run db:migrate       # Run all migrations
npm run db:seed          # Seed sample data (optional)
npm run db:reset         # DANGER: Drop & recreate all tables

# Print Bridge
cd print-bridge && npm start    # Print bridge server (port 4000)
cd print-bridge && npm test     # Test label/receipt generation

# Print Bridge Config (print-bridge/.env)
PRINTER_TYPE=bluetooth          # usb | network | bluetooth
PRINTER_BT_PORT=COM3            # Bluetooth COM port
PRINTER_BT_BAUD=115200
# PRINTER_HOST=192.168.1.100    # Network printer IP
# PRINTER_PORT=9100             # Network printer port
# PRINTER_USB_VID=0x0483        # USB vendor ID
# PRINTER_USB_PID=0x5740        # USB product ID
```

## 6. Forms A–Z (Developer Walkthrough)

| Step | Screen | Route | Page File | API | Server Logic |
|------|--------|-------|-----------|-----|--------------|
| A | Sign in | `/login` | `src/app/login/page.js:13` | `POST /api/auth/login` | `src/app/api/auth/login/route.js:6` |
| B | Request password link | `/forgot-password` | `src/app/forgot-password/page.js:6` | `POST /api/auth/request-password-reset` | `src/app/api/auth/request-password-reset/route.js:4` |
| C | Auth callback | `/auth/callback` | `src/app/auth/callback/route.js:4` | (Supabase code exchange) | same file |
| D | Set password | `/reset-password` | `src/app/reset-password/page.js:6` | `POST /api/auth/update-password` | `src/app/api/auth/update-password/route.js:8` |
| E | Brand master | `/masters` tab BRAND | `src/app/(protected)/(admin)/masters/page.js:5` | `GET/POST /api/masters` | `src/app/api/masters/route.js` lines 5, 45 |
| F | Parent location | `/masters` tab LOCATION | same | same | same |
| G | Child location | `/masters` tab LOCATION | same | same | same |
| H | Category | `/masters` tab CATEGORY | same | same | same |
| I | Subcategory | `/masters` tab SUBCATEGORY | same | same | same |
| J | New product + first batch | `/add-product` → New Product | `src/app/(protected)/(admin)/add-product/page.js:6` | `POST /api/inventory` | `registerNewProduct` in `src/modules/products/services.js:229` |
| K | Restock existing SKU | `/add-product` → Restock SKU | same | same | same (`is_new_catalog_item: false`) |
| L | Inventory search/filters | `/` | `src/app/(protected)/page.js:25` | `GET /api/inventory` | `getPaginatedProducts` line 4 of `src/modules/products/services.js` |
| M | Update product / batch | `/` → Update product | same, `handleEditSubmit` ~line 165 | `PATCH /api/inventory` | `updateInventoryRecord` line 351 |
| N | Print QR labels | `/` → Details & QR labels | `openQrLabels` line 204 | `GET /api/qr-codes?product_id=` | `getProductQrLabels` in `src/modules/ledger/invoices.js:293` |
| O | QR checkout scan/type | `/ledger` | `src/app/(protected)/ledger/page.js:8` | `GET /api/qr-codes?qr_code=` | `getQrCodeDetails` line 255 |
| P | Complete sale | `/ledger` Complete sale | same, `completeSale` | `POST /api/invoices` | `createSalesInvoice` line 3 |
| Q | Open printed bill | `/sales-bills/[id]` | `src/components/SalesBillPage.js:4` | `GET /api/invoices/[id]` | `getSalesInvoice` line 161 |
| R | Search all bills | `/sales-bills` | `src/app/(protected)/(admin)/sales-bills/page.js:6` | `GET /api/invoices` | `getSalesBills` line 208 |
| S | Customer return | `/ledger/returns` | `src/components/QrReturnForm.js:6` | `POST /api/returns` | `processTransaction` in `src/modules/ledger/services.js:29` |
| T | Supplier return | `/ledger/supplier-returns` | same form, `type="SUPPLIER"` | same | same |
| U | Stock ledger | `/ledger/history` | `src/app/(protected)/(admin)/ledger/history/page.js:4` | `GET /api/ledger/history` | `src/app/api/ledger/history/route.js:4` |
| V | Sign out | sidebar | `src/components/LogoutButton.js:6` | `POST /api/auth/logout` | `src/app/api/auth/logout/route.js:4` |

**Typical first-run order:** A → E → F → G → H → I → J → L → N → O → P

## 7. QR vs Barcode Naming

- **UI term:** "QR code" (user-facing)
- **Database columns:** `variations.qr_code`, `sales_invoice_lines.barcode`, `transactions.scanned_barcode`
- **API parameter:** `qr_code` (primary), `legacyBarcode` (fallback)
- **UI labels:** "QR code", "Variation QR code", "QR label"
- **Legacy:** `barcode` param accepted as fallback for compatibility

## 8. Responsive Design (300px – 8K)

- **Desktop (≥1024px):** Sticky left sidebar (16rem), main content `max-w-7xl`
- **Mobile (<1024px):** Hamburger menu (☰) in top header, slide-over drawer
- **Viewport meta:** `width=device-width, initial-scale=1, maximum-scale=5`
- **Overflow protection:** `html, body { max-width: 100%; overflow-x: hidden; }`
- **Tables:** Horizontal scroll on mobile (`overflow-x-auto`)
- **Print:** `@page qr-sticker { size: 50mm 25mm; }` in globals.css

## 9. Print Bridge (PeriPeri Printer)

### Connection Types
| Type | Config | Notes |
|------|--------|-------|
| Bluetooth | `PRINTER_TYPE=bluetooth`, `PRINTER_BT_PORT=COM3` | Windows COM port |
| Network | `PRINTER_TYPE=network`, `PRINTER_HOST=192.168.1.100` | Port 9100 default |
| USB | `PRINTER_TYPE=usb`, `VID=0x0483`, `PID=0x5740` | Requires libusb |

### Start Print Bridge
```bash
cd print-bridge
npm install
npm start  # Runs on localhost:4000
```

### Test Print
```bash
# Label
curl -X POST http://localhost:4000/print \
  -H "Content-Type: application/json" \
  -d '{"mode":"label","data":{"productName":"Test","qrData":"TEST-001","price":"99.99","qty":"1"}}'

# Receipt
curl -X POST http://localhost:4000/print \
  -H "Content-Type: application/json" \
  -d '{"mode":"receipt","data":{"shopName":"Heenal Sports","items":[{"name":"Test","qty":"1","price":"99.99"}],"footerText":"Thank you!"}}'
```

## 10. Common Issues

| Issue | Fix |
|-------|-----|
| `window.print()` opens browser dialog | Use print bridge (`/print` endpoint) for silent printing |
| Printer not found | Check COM port (`Get-CimInstance Win32_SerialPort`), verify Bluetooth SPP pairing |
| QR code not scanning | Verify 11-20 digit format, check printer density (203 DPI) |
| Build fails | Run `npm run lint` first, check for missing imports |
| Auth redirect loop | Check Supabase redirect URLs include `http://localhost:3000/auth/callback` |

## 11. Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── (protected)/        # Authenticated routes
│   │   ├── (admin)/        # Admin-only routes
│   │   ├── api/            # API routes
│   │   ├── layout.js       # Protected layout + shell
│   │   └── page.js         # Inventory dashboard
│   ├── api/                # Public API routes
│   ├── auth/               # Auth pages
│   └── print-studio/       # Label/receipt designer
├── components/             # Shared React components
│   ├── ProtectedAppShell.js
│   ├── QrCodeImage.js
│   ├── SalesBillPage.js
│   └── ...
├── lib/                    # Utilities
│   ├── db.js               # PostgreSQL pool + migrations
│   └── supabase/           # Auth helpers
├── modules/                # Business logic
│   ├── products/           # Product services
│   └── ledger/             # Sales, transactions, QR
├── proxy.js                # Auth middleware for /api/*
└── middleware.ts           # Auth protection
```

## 12. Testing Checklist

- [ ] `npm run lint` passes
- [ ] `npm run build` passes
- [ ] Login → dashboard loads
- [ ] Add product → QR label prints
- [ ] QR checkout → sale completes
- [ ] Customer return → stock restored
- [ ] Supplier return → stock added
- [ ] Print bridge: label + receipt print
- [ ] Mobile responsive (300px, 375px, 768px, 1024px, 1440px, 2560px)
- [ ] Print bridge: Bluetooth COM3/COM4, Network, USB