import { processTransaction } from "@/modules/ledger";
import { requireAdmin } from "@/lib/supabase/require-admin";

export async function POST(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const { qr_code, legacyBarcode, quantity, invoice_number, returnType } = await request.json();
    if (!["CUSTOMER", "SUPPLIER"].includes(returnType)) {
      return Response.json({ error: "Choose a customer or supplier return." }, { status: 400 });
    }
    const transactionType = returnType === "SUPPLIER" ? "SUPPLIER_RETURN" : "RETURN";
    const scannedQrCode = qr_code || legacyBarcode;
    if (!scannedQrCode) {
      return Response.json({ error: "QR code is required." }, { status: 400 });
    }
    const result = await processTransaction(scannedQrCode, transactionType, { quantity, invoice_number });
    if (result.error) return Response.json({ error: result.error }, { status: 400 });
    return Response.json({ success: true });
  } catch (error) {
    console.error("Inventory return failed:", error);
    return Response.json(
      { error: error.message || "Could not process this return." },
      { status: 500 }
    );
  }
}
