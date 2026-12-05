import { createSalesInvoice, getSalesBills } from "@/modules/ledger";
import {
  authorizationResponse,
  getUserAuthorization,
  requireAdmin
} from "@/lib/supabase/require-admin";

export async function GET(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const { searchParams } = new URL(request.url);
    const pageValue = searchParams.get("page") || "1";
    const page = Number(pageValue);
    const search = searchParams.get("search") || "";
    if (!/^\d+$/.test(pageValue) || !Number.isSafeInteger(page) || page < 1) {
      return Response.json({ error: "Page must be a positive whole number." }, { status: 400 });
    }
    if (search.length > 100) {
      return Response.json({ error: "Search must be 100 characters or fewer." }, { status: 400 });
    }
    const result = await getSalesBills({ search, page });
    return Response.json(result);
  } catch (error) {
    console.error("Sales bill history lookup failed:", error);
    return Response.json({ error: "Could not load sales bills." }, { status: 500 });
  }
}

export async function POST(request) {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;

  try {
    const body = await request.json();
    const invoice = await createSalesInvoice(body?.items, authorization.email);
    return Response.json({ success: true, invoice }, { status: 201 });
  } catch (error) {
    console.error("Sales invoice creation failed:", error);
    return Response.json(
      { error: error.message || "Could not complete the sales bill." },
      { status: 400 }
    );
  }
}
