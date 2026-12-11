import { databaseFailureResponse } from "@/lib/db";
import { getProductQrLabels, getQrCodeDetails } from "@/modules/ledger";
import {
  authorizationResponse,
  getUserAuthorization
} from "@/lib/supabase/require-admin";

export async function GET(request) {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;
  const isManager = authorization.role === "manager";

  try {
    const searchParams = new URL(request.url).searchParams;
    const productId = searchParams.get("product_id");
    if (productId) {
      if (isManager) {
        return Response.json(
          { error: "Managers can look up QR codes only for active checkout." },
          { status: 403 }
        );
      }
      return Response.json({ items: await getProductQrLabels(productId) });
    }

    const qrCode = searchParams.get("qr_code") || searchParams.get("legacyBarcode") || "";
    const locationValue = searchParams.get("location_id");
    const locationId = locationValue ? Number(locationValue) : null;
    if (locationValue && (!Number.isSafeInteger(locationId) || locationId < 1)) {
      return Response.json({ error: "Choose a valid selling location." }, { status: 400 });
    }
    if (!qrCode.trim()) {
      return Response.json({ error: "Provide a numeric variation QR code to look up." }, { status: 400 });
    }
    const item = await getQrCodeDetails(qrCode, { includeCost: !isManager, locationId });
    if (!item) {
      return Response.json({ error: "Variation QR code not found." }, { status: 404 });
    }
    if (isManager && item.available_qty < 1) {
      return Response.json({ error: "This product is not currently available for sale." }, { status: 404 });
    }
    return Response.json({ item });
  } catch (error) {
    return databaseFailureResponse(error, "This QR code could not be looked up.");
  }
}
