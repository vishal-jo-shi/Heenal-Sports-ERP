import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const forgotPasswordUrl = new URL("/forgot-password", requestUrl.origin);

  if (!code) {
    return NextResponse.redirect(forgotPasswordUrl);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("Password-link verification failed:", error.message);
      return NextResponse.redirect(forgotPasswordUrl);
    }

    return NextResponse.redirect(new URL("/reset-password", requestUrl.origin), {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    console.error("Password-link callback failed:", error.message);
    return NextResponse.redirect(forgotPasswordUrl);
  }
}
