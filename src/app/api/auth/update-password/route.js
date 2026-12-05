import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  authorizationResponse,
  getUserAuthorization
} from "@/lib/supabase/require-admin";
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
    return NextResponse.json({ error: "Provide a valid new password." }, { status: 400 });
  }

  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length < 6 || password.length > 256) {
    return NextResponse.json({ error: "Password must be between 6 and 256 characters." }, { status: 400 });
  }

  try {
    const authorization = await getUserAuthorization();
    const authResponse = authorizationResponse(authorization, "admin", "manager");
    if (authResponse) return authResponse;

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      console.error("Password update failed:", error.message);
      return NextResponse.json(
        { error: "Supabase could not update the password. Request a new link and try again." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { message: "Your password has been updated successfully." },
      { headers: { "Cache-Control": "no-store", ...rateLimitResult.headers } }
    );
  } catch (error) {
    console.error("Password update failed:", error.message);
    return NextResponse.json(
      { error: "Could not update the password. Check the authentication configuration." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
