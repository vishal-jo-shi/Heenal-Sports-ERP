import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Admin sign-out failed:", error.message);
      return NextResponse.json({ error: "Could not sign out." }, { status: 503 });
    }
    return NextResponse.json({ success: true }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    console.error("Admin sign-out failed:", error.message);
    return NextResponse.json({ error: "Could not sign out." }, { status: 503 });
  }
}
