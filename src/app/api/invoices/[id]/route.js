import { databaseFailureResponse } from "@/lib/db";
import { getSalesInvoice } from "@/modules/ledger";
import {
  authorizationResponse,
  getUserAuthorization
} from "@/lib/supabase/require-admin";

export async function GET(_request, { params }) {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;

  try {
    const { id } = await params;
    if (!/^\d+$/.test(id)) {
      return Response.json({ error: "Invalid sales bill identifier." }, { status: 400 });
    }

    const isManager = authorization.role === "manager";
    const invoice = await getSalesInvoice(Number(id), {
      includeCost: !isManager,
      todayOnly: isManager
    });
    if (!invoice) {
      return Response.json({ error: "Sales bill not found." }, { status: 404 });
    }
    return Response.json({ invoice });
  } catch (error) {
    return databaseFailureResponse(error, "This sales bill could not be loaded.");
  }
}
