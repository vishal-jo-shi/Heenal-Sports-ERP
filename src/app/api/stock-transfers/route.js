import { databaseFailureResponse, publicDatabaseError } from "@/lib/db";
import { getStockTransferData, transferStock } from "@/modules/products";
import { getUserAuthorization, requireAdmin } from "@/lib/supabase/require-admin";

export async function GET() {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    return Response.json(await getStockTransferData(), {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return databaseFailureResponse(error, "Location stock could not be loaded.");
  }
}

export async function POST(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const authorization = await getUserAuthorization();
    const result = await transferStock(await request.json(), authorization.email);
    return Response.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (publicDatabaseError(error)) {
      return databaseFailureResponse(error, "The stock transfer could not be completed.");
    }
    console.error("Inventory stock transfer failed:", error);
    return Response.json(
      { error: error.message || "The stock transfer could not be completed.", retryable: false },
      { status: error.code === "23505" ? 409 : 400 }
    );
  }
}
