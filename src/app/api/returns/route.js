import { databaseFailureResponse, publicDatabaseError } from "@/lib/db";
import { processTransaction } from "@/modules/ledger";
import { authorizationResponse, getUserAuthorization } from "@/lib/supabase/require-admin";

export async function POST(request) {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;
  const isManager = authorization.role === "manager";

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The return request must contain valid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "A return request is required." }, { status: 400 });
  }

  try {
    const { qr_code, legacyBarcode, quantity, invoice_number, location_id, returnType } = body;
    if (!["CUSTOMER", "SUPPLIER"].includes(returnType)) {
      return Response.json({ error: "Choose a customer or supplier return." }, { status: 400 });
    }
    // Managers can only do customer returns
    if (isManager && returnType === "SUPPLIER") {
      return Response.json({ error: "Managers can only process customer returns." }, { status: 403 });
    }
    const transactionType = returnType === "SUPPLIER" ? "SUPPLIER_RETURN" : "RETURN";
    const scannedQrCode = qr_code || legacyBarcode;
    if (!scannedQrCode) {
      return Response.json({ error: "QR code is required." }, { status: 400 });
    }
    const result = await processTransaction(scannedQrCode, transactionType, {
      quantity,
      invoice_number,
      location_id
    });
    if (result.error) return Response.json({ error: result.error }, { status: 400 });
    return Response.json({ success: true, quantity: result.quantity });
  } catch (error) {
    if (publicDatabaseError(error)) return databaseFailureResponse(error, "This return could not be processed.");
    console.error("Inventory return failed:", error);
    return Response.json(
      { error: error.message || "Could not process this return.", retryable: false },
      { status: 500 }
    );
  }
}
