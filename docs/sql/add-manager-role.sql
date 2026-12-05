CREATE TABLE IF NOT EXISTS app_user_roles (
    email VARCHAR(254) PRIMARY KEY,
    role VARCHAR(30) NOT NULL CHECK (role IN ('admin', 'manager')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (email = LOWER(BTRIM(email)))
);
ALTER TABLE app_user_roles
    DROP CONSTRAINT IF EXISTS app_user_roles_role_check;
ALTER TABLE app_user_roles
    ADD CONSTRAINT app_user_roles_role_check
    CHECK (role IN ('admin', 'manager'));

-- Run the relevant command after creating the person in Supabase Auth.
-- Replace the sample address with the same email used for the Supabase Auth user.
-- Grant full admin access:
-- INSERT INTO app_user_roles (email, role)
-- VALUES ('second-admin@example.com', 'admin')
-- ON CONFLICT (email) DO UPDATE
-- SET role = EXCLUDED.role, is_active = TRUE, updated_at = CURRENT_TIMESTAMP;

-- Grant manager checkout and inventory-view access:
-- INSERT INTO app_user_roles (email, role)
-- VALUES ('manager@example.com', 'manager')
-- ON CONFLICT (email) DO UPDATE
-- SET role = EXCLUDED.role, is_active = TRUE, updated_at = CURRENT_TIMESTAMP;

-- Revoke an assigned admin or manager without deleting their account:
-- UPDATE app_user_roles
-- SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
-- WHERE email = 'manager@example.com';
