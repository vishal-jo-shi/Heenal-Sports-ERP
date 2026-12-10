import { isAdminEmail } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";

function isExpiredSessionError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "").toLowerCase();
  return (
    error?.name === "AuthSessionMissingError" ||
    error?.status === 401 ||
    code === "session_not_found" ||
    code === "refresh_token_not_found" ||
    code === "refresh_token_already_used" ||
    code === "invalid_grant" ||
    message.includes("refresh token")
  );
}

function unauthorized() {
  return Response.json(
    { error: "Your sign-in session has expired or is invalid. Please sign in again.", code: "session_expired", retryable: false },
    { status: 401, headers: { "Cache-Control": "no-store" } }
  );
}

function unavailable() {
  return Response.json(
    { error: "Authentication is temporarily unavailable. Please try again in a moment.", code: "authentication_unavailable", retryable: true },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}

export async function getUserAuthorization() {
  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch (error) {
    console.error("Admin authentication configuration error:", error.message);
    return { status: "unavailable" };
  }

  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error) {
      if (isExpiredSessionError(error)) {
        return { status: "unauthorized" };
      }
      console.error("Admin session verification failed:", error.message);
      return { status: "unavailable" };
    }

    const email = typeof data?.claims?.email === "string"
      ? data.claims.email.trim().toLowerCase()
      : "";
    if (!email) return { status: "unauthorized" };
    if (isAdminEmail(email)) return { status: "authorized", role: "admin", email };

    const result = await db.query(
      `SELECT role
       FROM app_user_roles
       WHERE email = $1 AND is_active = TRUE`,
      [email]
    );
    if (result.rows[0]?.role === "admin" || result.rows[0]?.role === "manager") {
      return { status: "authorized", role: result.rows[0].role, email };
    }
    return { status: "forbidden", email };
  } catch (error) {
    if (isExpiredSessionError(error)) {
      return { status: "unauthorized" };
    }
    console.error("Admin session verification failed:", error.message);
    return { status: "unavailable" };
  }
}

export async function verifyAdmin() {
  const authorization = await getUserAuthorization();
  return authorization.status === "authorized" && authorization.role === "admin"
    ? "authorized"
    : authorization.status === "unavailable"
      ? "unavailable"
      : "unauthorized";
}

export function authorizationResponse(authorization, ...allowedRoles) {
  if (authorization.status === "authorized" && allowedRoles.includes(authorization.role)) {
    return null;
  }
  if (authorization.status === "unavailable") return unavailable();
  if (authorization.status === "unauthorized") return unauthorized();
  return Response.json(
    { error: "You do not have permission to perform this action." },
    { status: 403, headers: { "Cache-Control": "no-store" } }
  );
}

export async function requireRole(...allowedRoles) {
  return authorizationResponse(await getUserAuthorization(), ...allowedRoles);
}

export async function requireAdmin() {
  return requireRole("admin");
}
