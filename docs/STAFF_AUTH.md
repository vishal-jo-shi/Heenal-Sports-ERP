# Staff authentication

Supabase Auth verifies staff email and password and stores the session in
HttpOnly cookies. Neon is the only application database (inventory, bills,
roles). Passwords are not stored in Neon. Do not add a Supabase database
connection string or service-role key.

Related screens: `/login` (`src/app/login/page.js`, `LoginPage` at line 13),
`/forgot-password` (`src/app/forgot-password/page.js`, line 6),
`/reset-password` (`src/app/reset-password/page.js`, line 6),
`/auth/callback` (`src/app/auth/callback/route.js`, `GET` at line 4).

Request protection: `src/proxy.js` (`proxy` at line 35). Role checks:
`src/lib/supabase/require-admin.js` (`getUserAuthorization` at line 19).

## Configure sign-in

1. In Supabase Authentication, disable public sign-ups. Create or invite each
   staff account from the Supabase dashboard.
2. Copy `.env.example` to `.env.local`. Set `DATABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and
   `ADMIN_EMAIL` (exact primary admin email).
3. The primary administrator is `ADMIN_EMAIL`. Extra staff need a Supabase Auth
   user **and** an `app_user_roles` row (`admin` or `manager`). SQL examples:
   [`sql/add-manager-role.sql`](./sql/add-manager-role.sql). The app also
   creates this table during Neon schema init (`src/lib/db.js`).
4. Staff sign in at `/login`. The app checks the verified session email against
   `ADMIN_EMAIL` or an active Neon role.

Allow each environment's exact callback URL in Supabase **Authentication → URL
Configuration → Redirect URLs**, for example
`http://localhost:3000/auth/callback` and
`https://your-domain.example/auth/callback`. Do not use a wildcard.

## Permissions

| Capability | Admin | Manager |
| --- | --- | --- |
| View inventory, quantities, selling price, and storage location | Yes | Yes |
| View cost price, batch purchasing details, or stock ledger | Yes | No |
| Create, update, or delete products and stock | Yes | No |
| Change infrastructure masters | Yes | No |
| Complete a QR checkout and create a sales bill | Yes | Yes |
| View/print a sales bill | Any bill | Only bills created by that manager |
| View sales-bill history, process returns, or view ledger | Yes | No |

Hiding a menu item is not the security boundary. APIs reject unauthorized
roles. Manager QR lookup omits cost and supplier details.

To revoke an extra admin or manager without deleting their Supabase account:

```sql
UPDATE app_user_roles
SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
WHERE email = 'staff@example.com';
```

Never authorize from user-editable Supabase `user_metadata`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon connection string for inventory and roles |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `ADMIN_EMAIL` | Primary full-access administrator email |

## First password and recovery

1. Open `/login` and choose **Forgot or need to set your password?**
2. Enter the Supabase Auth email. The app always shows a generic confirmation.
3. Open the email on the same browser and follow the link through
   `/auth/callback`.
4. At `/reset-password`, set a password of at least 8 characters, then sign in
   at `/login`.

API handlers: `src/app/api/auth/login/route.js` (`POST`, line 6),
`src/app/api/auth/logout/route.js` (`POST`, line 4),
`src/app/api/auth/request-password-reset/route.js` (`POST`, line 4),
`src/app/api/auth/update-password/route.js` (`POST`, line 8).
