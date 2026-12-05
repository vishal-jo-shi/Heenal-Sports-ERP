# Application Specification — Heenal Sports Inventory & Sales

## Overview

**Heenal Sports Inventory & Sales** is a full-stack inventory management and point-of-sale system for a sports equipment shop. Built with Next.js 14 (App Router), PostgreSQL (Neon), Supabase Auth, and a local print bridge for thermal label/receipt printing.

**Key Features:**
- Multi-role access (Admin / Manager)
- QR-code based inventory (50mm × 25mm labels)
- Real-time stock tracking with batch/FIFO management
- Sales checkout with camera/QR scanning
- Customer & supplier returns with FIFO stock restoration
- Thermal label (TSPL) and receipt (ESC/POS) printing via local bridge
- Responsive UI (300px – 8K) with mobile hamburger menu
- Supabase Auth + Neon PostgreSQL + local print bridge

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 14 (App Router) |
| Language | JavaScript (ESM) |
| Database | PostgreSQL (Neon) |
| Auth | Supabase (email/password + magic links) |
| Styling | Tailwind CSS |
| Icons | Lucide React |
| QR Generation | `qrcode` (server), `qrcode.react` (client preview) |
| Print Bridge | Node.js + `serialport` + `usb` + `ws` |
| Printer | PeriPeri 2-in-1 (TSPL labels / ESC/POS receipts) |

---

## Project Structure

```
heenal-sports-inventory-management/
├── src/
│   ├── app/                          # Next.js App Router
│   │   ├── (protected)/              # Authenticated routes
│   │   │   ├── (admin)/              # Admin-only routes
│   │   │   │   ├── add-product/      # Product/batch creation
│   │   │   │   ├── ledger/           # Returns & history
│   │   │   │   ├── masters/          # Reference data management
│   │   │   │   ├── sales-bills/      # Sales bill list
│   │   │   │   └── page.js           # Admin dashboard
│   │   │   ├── api/                  # Protected API routes
│   │   │   │   ├── inventory/        # Product CRUD
│   │   │   │   ├── invoices/         # Sales bills
│   │   │   │   ├── ledger/history/   # Transaction audit
│   │   │   │   ├── masters/          # Reference data
│   │   │   │   ├── qr-codes/         # QR lookup
│   │   │   │   └── returns/          # Return processing
│   │   │   ├── layout.js             # Protected layout + shell
│   │   │   ├── ledger/               # QR checkout
│   │   │   └── page.js               # Inventory dashboard
│   │   ├── api/                      # Public API
│   │   │   ├── auth/                 # Login, logout, password reset
│   │   │   └── printer/print         # Print bridge endpoint
│   │   ├── auth/                     # Auth pages
│   │   │   ├── callback/             # Supabase OAuth callback
│   │   │   ├── login/                # Sign in
│   │   │   ├── forgot-password/      # Password reset request
│   │   │   └── reset-password/       # Password reset form
│   │   ├── print-studio/             # Label/receipt designer
│   │   ├── globals.css               # Global styles + print CSS
│   │   ├── layout.js                 # Root layout + viewport
│   │   └── proxy.js                  # Auth middleware for /api/*
│   ├── components/                   # Shared React components
│   │   ├── ProtectedAppShell.js      # Sidebar + hamburger + layout
│   │   ├── QrCodeImage.js            # Client QR preview
│   │   ├── SalesBillPage.js          # Sales bill document
│   │   ├── QrReturnForm.js           # Return form (customer/supplier)
│   │   ├── Button.js                 # Primary button
│   │   ├── LogoutButton.js           # Sign out
│   │   └── UserRoleContext.js        # Client role state
│   ├── lib/                          # Core utilities
│   │   ├── db.js                     # PostgreSQL pool + migrations
│   │   └── supabase/
│   │       ├── config.js             # Supabase config
│   │       ├── server.js             # Server client
│   │       └── require-admin.js      # AuthZ helpers
│   ├── modules/                      # Business logic modules
│   │   ├── products/
│   │   │   ├── index.js              # Exports
│   │   │   └── services.js           # Product CRUD, search
│   │   └── ledger/
│   │       ├── index.js              # Exports
│   │       ├── services.js           # Transaction processing
│   │       └── invoices.js           # Sales, QR lookup, bills
│   ├── middleware.ts                 # Auth protection
│   └── proxy.js                      # API auth middleware
├── print-bridge/                     # Local print server
│   ├── server.js                     # Express + WS + printer connections
│   ├── connections/
│   │   ├── bluetooth.js              # SerialPort (COM port)
│   │   ├── network.js                # TCP socket (port 9100)
│   │   └── usb.js                    # libusb
│   ├── commands/
│   │   ├── index.js                  # Exports
│   │   ├── tspl.js                   # TSPL label commands
│   │   └── escpos.js                 # ESC/POS receipt commands
│   ├── test-print.js                 # Test script
│   └── package.json
├── docs/
│   └── sql/                          # Database migrations
├── DEVELOPMENT.md                    # This guide
├── APPLICATION.md                    # This file
├── .env.example                      # Environment template
├── package.json
├── next.config.mjs
├── tailwind.config.js
└── jsconfig.json
```

---

## Features & Pages

### Public Routes (No Auth)

| Route | File | Description |
|-------|------|-------------|
| `/login` | `src/app/login/page.js:13` | Email/password sign in |
| `/forgot-password` | `src/app/forgot-password/page.js:6` | Request password reset link |
| `/reset-password` | `src/app/reset-password/page.js:6` | Set new password |
| `/auth/callback` | `src/app/auth/callback/route.js:4` | Supabase OAuth callback |

### Protected Routes (Require Auth)

#### Dashboard (Both Roles)
| Route | File | Description |
|-------|------|-------------|
| `/` | `src/app/(protected)/page.js:25` | Inventory grid with filters, search, edit modal, QR label print |

#### Admin Only
| Route | File | Description |
|-------|------|-------------|
| `/add-product` | `src/app/(protected)/(admin)/add-product/page.js:6` | New product + first batch OR restock existing SKU |
| `/masters` | `src/app/(protected)/(admin)/masters/page.js:5` | Brand, Location (parent/child), Category, Subcategory |
| `/sales-bills` | `src/app/(protected)/(admin)/sales-bills/page.js:6` | All sales bills with search |
| `/sales-bills/[id]` | `src/components/SalesBillPage.js:4` | Printable sales bill |
| `/ledger/returns` | `src/app/(protected)/(admin)/ledger/returns/page.js:3` | Customer returns (QR + invoice) |
| `/ledger/supplier-returns` | `src/app/(protected)/(admin)/ledger/supplier-returns/page.js:3` | Supplier returns (QR only) |
| `/ledger/history` | `src/app/(protected)/(admin)/ledger/history/page.js:4` | Immutable transaction audit log |

#### Both Roles
| Route | File | Description |
|-------|------|-------------|
| `/ledger` | `src/app/(protected)/ledger/page.js:8` | QR checkout (camera + manual entry) |
| `/print-studio` | `src/app/print-studio/page.js:25` | Label/receipt designer with live preview |

---

## Navigation (Sidebar)

**Desktop (≥1024px):** Sticky left sidebar (`w-64`, `lg:flex`)
**Mobile (<1024px):** Hamburger menu (☰) → slide-over drawer

### Admin Navigation (`src/components/ProtectedAppShell.js:24-57`)

| Group | Links |
|-------|-------|
| Product Management | Inventory Grid Dashboard, Catalog New Sports Gear, Bulk CSV Import, Mass Batch Updates, Purge Control Center |
| Enterprise Data Control | Infrastructure Masters Desk |
| Allocation Ledger Engine | QR Sales Checkout, Sales Bills, Customer Returns, Supplier Returns, Audited Transaction Logs |
| Future Strategic Modules | NoSQL Dynamic Spec Setup, Proactive Low-Stock Alerts, Multi-Warehouse Routing |

### Manager Navigation (`src/components/ProtectedAppShell.js:59-67`)

| Group | Links |
|-------|-------|
| Shop Floor | Available Inventory, QR Sales Checkout |

---

## Database Schema (Key Tables)

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `products` | Product catalog | `id`, `product_name`, `brand_id`, `category_id`, `subcategory_id`, `sku`, `specs` |
| `variations` | Sellable SKUs | `id`, `product_id`, `qr_code` (11-20 digits), `selling_price`, `specs` |
| `batches` | Stock lots | `id`, `variation_id`, `batch_number`, `on_hand_qty`, `cost_price`, `mrp`, `location_id`, `received_date` |
| `sales_invoices` | Sales bills | `id`, `invoice_number`, `total_amount`, `status`, `created_by_email`, `created_at` |
| `sales_invoice_lines` | Bill lines | `id`, `invoice_id`, `line_number`, `barcode` (stores QR), `quantity`, `selling_price` |
| `transactions` | Stock ledger | `id`, `transaction_type` (OUT/RETURN/SUPPLIER_RETURN), `scanned_barcode`, `quantity`, `created_at` |
| `app_user_roles` | Staff access | `email`, `role` (admin/manager), `is_active` |
| `brand_master`, `location_master`, `category_master`, `subcategory_master` | Reference data | Hierarchical masters |

---

## API Endpoints

### Auth (Public)
| Method | Route | File | Description |
|--------|-------|------|-------------|
| POST | `/api/auth/login` | `src/app/api/auth/login/route.js:6` | Email/password sign in |
| POST | `/api/auth/logout` | `src/app/api/auth/logout/route.js:4` | Sign out |
| POST | `/api/auth/request-password-reset` | `src/app/api/auth/request-password-reset/route.js:4` | Send reset email |
| POST | `/api/auth/update-password` | `src/app/api/auth/update-password/route.js:8` | Set new password |
| GET | `/auth/callback` | `src/app/auth/callback/route.js:4` | Supabase code exchange |

### Inventory (Protected)
| Method | Route | File | Description |
|--------|-------|------|-------------|
| GET | `/api/inventory` | `src/app/api/inventory/route.js:15` | Paginated search with filters |
| POST | `/api/inventory` | `src/app/api/inventory/route.js:120` | New product or restock |
| PATCH | `/api/inventory` | `src/app/api/inventory/route.js:147` | Update product/batch |

### Masters (Admin)
| Method | Route | File | Description |
|--------|-------|------|-------------|
| GET | `/api/masters` | `src/app/api/masters/route.js:5` | List all reference data |
| POST | `/api/masters` | `src/app/api/masters/route.js:45` | Create brand/location/category/subcategory |

### QR Codes (Protected)
| Method | Route | File | Description |
|--------|-------|------|-------------|
| GET | `/api/qr-codes?product_id=` | `src/app/api/qr-codes/route.js:16` | All QR labels for product |
| GET | `/api/qr-codes?qr_code=` | `src/app/api/qr-codes/route.js:26` | Lookup variation by QR |

### Sales (Protected)
| Method | Route | File | Description |
|--------|-------|------|-------------|
| GET | `/api/invoices` | `src/app/api/invoices/route.js:8` | Search sales bills |
| POST | `/api/invoices` | `src/app/api/invoices/route.js:31` | Create sale (checkout) |
| GET | `/api/invoices/[id]` | `src/app/api/invoices/[id]/route.js:7` | Get bill details |

### Returns (Admin)
| Method | Route | File | Description |
|--------|-------|------|-------------|
| POST | `/api/returns` | `src/app/api/returns/route.js:4` | Process customer/supplier return |

### Ledger (Admin)
| Method | Route | File | Description |
|--------|-------|------|-------------|
| GET | `/api/ledger/history` | `src/app/api/ledger/history/route.js:4` | Transaction audit log |

### Print Bridge
| Method | Route | File | Description |
|--------|-------|------|-------------|
| POST | `/print` | `print-bridge/server.js:138` | Print label (TSPL) or receipt (ESC/POS) |
| GET | `/status` | `print-bridge/server.js:111` | Printer connection status |
| GET | `/printers` | `print-bridge/server.js:121` | List USB printers |
| POST | `/test` | `print-bridge/server.js:203` | Test label print |

---

## Print System

### Label (TSPL) — 50mm × 25mm
**File:** `print-bridge/commands/tspl.js:1`
- Native `QRCODE` command for printer-rendered QR
- Layout: Shop header → Product name → QR code (center) → Price + Qty
- Command: `SIZE 50 mm, 25 mm`, `GAP 2 mm, 0 mm`, `QRCODE x,y,M,4,A,0,"data"`

### Receipt (ESC/POS) — 80mm
**File:** `print-bridge/commands/escpos.js:1`
- Native `GS ( k` QR code command
- Layout: Shop header → Itemized lines → Total → QR code (first item with QR data) → Footer → Cut

### Print Bridge Connections
| Type | File | Config |
|------|------|--------|
| Bluetooth (SPP) | `connections/bluetooth.js` | `PRINTER_BT_PORT=COM3`, `115200` baud |
| Network (TCP) | `connections/network.js` | `PRINTER_HOST=192.168.1.100`, port 9100 |
| USB | `connections/usb.js` | `VID=0x0483`, `PID=0x5740` |

---

## Responsive Design

**Breakpoints:**
- Mobile: `< 1024px` (hamburger menu, slide-over drawer)
- Desktop: `≥ 1024px` (sticky sidebar)

**Viewport:** `width=device-width, initial-scale=1, maximum-scale=5` (`src/app/layout.js:4`)

**Overflow Protection:**
```css
html, body { max-width: 100%; overflow-x: hidden; }  /* globals.css:16-23 */
```

**Tables:** `overflow-x-auto` wrapper for horizontal scroll on mobile

**Print CSS:** `@page qr-sticker { size: 50mm 25mm; margin: 0; }` (`globals.css:50-53`)

**Supported Range:** 300px (mobile) → 7680px (8K desktop)

---

## QR vs Barcode Terminology

| Context | Term Used |
|---------|-----------|
| UI Labels | "QR code", "Variation QR code", "QR label" |
| Database Columns | `variations.qr_code`, `sales_invoice_lines.barcode`, `transactions.scanned_barcode` |
| API Parameters | `qr_code` (primary), `legacyBarcode` (fallback) |
| Code Variables | `qrCode`, `qrData`, `scannedQrCode` |
| Legacy | `barcode` param accepted for backward compatibility |

---

## Key Components

### ProtectedAppShell (`src/components/ProtectedAppShell.js`)
- **Lines 174-182:** Desktop sidebar (sticky, `lg:flex`)
- **Lines 184-203:** Mobile drawer (fixed, `lg:hidden`)
- **Lines 207-224:** Mobile header with hamburger (☰/✕)
- **Lines 153-169:** Auto-close on route change + Escape key

### QrCodeImage (`src/components/QrCodeImage.js`)
- Client-side QR preview using `qrcode` library
- Canvas rendering for live preview

### SalesBillPage (`src/components/SalesBillPage.js`)
- Line 51: Column header "Variation QR code"
- Line 67: Displays `line.barcode || line.qr_code`
- Print-optimized with `@media print` styles

### QrReturnForm (`src/components/QrReturnForm.js`)
- Customer return (QR + invoice number)
- Supplier return (QR only)

---

## Auth & Authorization

### Middleware (`src/middleware.ts` + `src/proxy.js`)
- Protects all `/api/*` routes
- Validates Supabase session cookie
- Returns 401 JSON for unauthenticated API calls

### Role Checks (`src/lib/supabase/require-admin.js`)
- `getUserAuthorization()` — returns `{ role, isAdmin, isManager, userEmail }`
- `requireAdmin()` — 403 if not admin
- Primary admin: `ADMIN_EMAIL` env var (bypasses Neon role table)

### UserRoleContext (`src/components/UserRoleContext.js`)
- Client-side role state for UI conditional rendering

---

## Forms A–Z Reference

See [DEVELOPMENT.md](./DEVELOPMENT.md#6-forms-a-z-developer-walkthrough) for complete step-by-step mapping of every user-facing form to its page, API, and server logic with file locations and line numbers.

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase anon key |
| `ADMIN_EMAIL` | Yes | Primary admin email (bypasses role table) |
| `NEXT_PUBLIC_PRINT_BRIDGE_URL` | No | Print bridge URL (default: `http://localhost:4000`) |
| `PRINTER_TYPE` | No | `bluetooth` \| `network` \| `usb` |
| `PRINTER_BT_PORT` | No | Bluetooth COM port (e.g., `COM3`) |
| `PRINTER_BT_BAUD` | No | Baud rate (default `115200`) |
| `PRINTER_HOST` | No | Network printer IP |
| `PRINTER_PORT` | No | Network printer port (default `9100`) |
| `PRINTER_USB_VID` | No | USB vendor ID (hex) |
| `PRINTER_USB_PID` | No | USB product ID (hex) |

---

## Testing & Validation

```bash
# Lint
npm run lint

# Type check (if TS)
npm run typecheck

# Build
npm run build

# Dev server
npm run dev

# Print bridge
cd print-bridge && npm start
```

### Manual Test Checklist
- [ ] Login → dashboard loads
- [ ] Add product → QR label prints via bridge
- [ ] QR checkout (camera + manual) → sale completes
- [ ] Customer return → stock restored FIFO
- [ ] Supplier return → stock added FIFO
- [ ] Print bridge: label + receipt print
- [ ] Mobile responsive (300px, 375px, 768px, 1024px, 1440px, 2560px)
- [ ] Print bridge: Bluetooth COM3/COM4, Network, USB

---

## File Index (Key Files)

| File | Purpose | Key Lines |
|------|---------|-----------|
| `src/app/(protected)/page.js` | Inventory dashboard | 25-842 |
| `src/app/(protected)/layout.js` | Protected layout | 1-15 |
| `src/components/ProtectedAppShell.js` | Sidebar + shell | 1-232 |
| `src/components/SalesBillPage.js` | Sales bill document | 1-89 |
| `src/app/(protected)/ledger/page.js` | QR checkout | 1-200+ |
| `src/app/(protected)/(admin)/add-product/page.js` | Product/batch form | 1-300+ |
| `src/app/(protected)/(admin)/masters/page.js` | Reference data | 1-300+ |
| `src/app/(protected)/(admin)/ledger/history/page.js` | Transaction audit | 1-146 |
| `src/app/print-studio/page.js` | Label/receipt designer | 1-600+ |
| `src/modules/products/services.js` | Product logic | 1-400+ |
| `src/modules/ledger/invoices.js` | Sales + QR lookup | 1-309 |
| `src/modules/ledger/services.js` | Transaction processing | 1-200+ |
| `src/lib/db.js` | DB pool + migrations | 1-300+ |
| `print-bridge/server.js` | Print server | 1-260 |
| `print-bridge/commands/tspl.js` | TSPL labels | 1-80 |
| `print-bridge/commands/escpos.js` | ESC/POS receipts | 1-150 |

---

## Migration History (docs/sql/)

| File | Purpose |
|------|---------|
| `01_core_tables.sql` | Core schema (products, variations, batches, invoices, transactions) |
| `02_categories_locations.sql` | Hierarchical masters |
| `03_products_variations.sql` | Product/variation enhancements |
| `04_batches_stock.sql` | Batch management |
| `05_sales_transactions.sql` | Sales + ledger |
| `06_qr_labels.sql` | QR code indexes |
| `07_roles.sql` | User roles table |

---

## Future Modules (Stubbed in Navigation)

| Module | Route | Status |
|--------|-------|--------|
| NoSQL Dynamic Spec Setup | `/modules/spec-builder` | Stubbed |
| Proactive Low-Stock Alerts | `/modules/alerts` | Stubbed |
| Multi-Warehouse Routing | `/modules/warehouses` | Stubbed |
| Bulk CSV Import | `/operations/bulk-import` | Stubbed |
| Mass Batch Updates | `/operations/mass-update` | Stubbed |
| Purge Control Center | `/operations/purge-registry` | Stubbed |

---

## Support & Troubleshooting

### Common Issues

| Issue | Resolution |
|-------|------------|
| `window.print()` shows browser dialog | Use print bridge `/print` endpoint for silent printing |
| Printer not found | Verify COM port: `Get-CimInstance Win32_SerialPort` |
| Bluetooth not pairing | Re-pair in SPP mode (remove BLE pairing, re-add) |
| QR not scanning | Verify 11-20 digit format, check 203 DPI density |
| Build fails | Run `npm run lint` first |
| Auth redirect loop | Check Supabase redirect URLs include `http://localhost:3000/auth/callback` |

### Logs
- Next.js: Console output in dev server
- Print bridge: Console output in `cd print-bridge && npm start`
- Database: Neon dashboard query logs