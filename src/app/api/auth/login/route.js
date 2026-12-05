import { NextResponse } from "next/server";
import { getAdminEmail, isAdminEmail } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { authRateLimit } from "@/lib/rate-limit";

export async function POST(request) {
  const rateLimitResult = await authRateLimit(request);
  if (rateLimitResult.limited) {
    return NextResponse.json(
      { error: `Too many login attempts. Try again in ${rateLimitResult.retryAfter} seconds.` },
      { status: 429, headers: rateLimitResult.headers }
    );
  }

  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Provide valid login credentials." }, { status: 400 });
  }

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || email.length > 254 || !password || password.length > 256) {
    return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    // Supabase requires email confirmation (mailer_autoconfirm = false).
    // Surface a clear message instead of a generic "incorrect credentials".
    if (error && (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message || ""))) {
      return NextResponse.json(
        { error: "Your email is not confirmed yet. Check your inbox for the confirmation link, then sign in." },
        { status: 403, headers: rateLimitResult.headers }
      );
    }

    if (error || !data.user || data.user.email?.trim().toLowerCase() !== email) {
      if (data.user) await supabase.auth.signOut();
      return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
    }

    const assignedRole = isAdminEmail(email)
      ? { rows: [{ role: "admin" }] }
      : await db.query(
          "SELECT role FROM app_user_roles WHERE email = $1 AND is_active = TRUE",
          [email]
        );
    if (!["admin", "manager"].includes(assignedRole.rows[0]?.role)) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
    }

    return NextResponse.json({ success: true }, {
      headers: { 
        "Cache-Control": "no-store",
        ...rateLimitResult.headers
      }
    });
  } catch (error) {
    console.error("Admin sign-in failed:", error.message);
    return NextResponse.json({ error: "Could not sign in. Check the authentication configuration." }, { status: 503 });
  }
}
