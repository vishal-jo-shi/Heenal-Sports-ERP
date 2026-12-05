import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { authRateLimit } from "@/lib/rate-limit";

export async function POST(request) {
  const rateLimitResult = await authRateLimit(request);
  if (rateLimitResult.limited) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${rateLimitResult.retryAfter} seconds.` },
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
    return NextResponse.json({ error: "Provide a valid email address." }, { status: 400 });
  }

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (
    !email ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return NextResponse.json({ error: "Provide a valid email address." }, { status: 400 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const redirectTo = new URL("/auth/callback", request.url).toString();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      console.error("Password reset email request failed:", error.message);
      return NextResponse.json(
        { error: "Could not send a password link. Check the Supabase email configuration and try again." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { message: "If this email belongs to an account, Supabase will send a password link. Check your inbox and spam folder." },
      { headers: { "Cache-Control": "no-store", ...rateLimitResult.headers } }
    );
  } catch (error) {
    console.error("Password reset request failed:", error.message);
    return NextResponse.json(
      { error: "Could not request a password link. Check the authentication configuration." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
