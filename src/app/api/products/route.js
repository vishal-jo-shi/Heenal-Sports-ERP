import { databaseFailureResponse, publicDatabaseError } from "@/lib/db";
import {
  createCatalogProduct,
  createCatalogVariation,
  deleteCatalogVariation,
  getProductCatalog,
  updateVariationUnitOptions
} from "@/modules/products";
import { requireAdmin, getUserAuthorization } from "@/lib/supabase/require-admin";

export async function GET() {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    return Response.json(await getProductCatalog(), {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return databaseFailureResponse(error, "The product catalog could not be loaded.");
  }
}

export async function POST(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const body = await request.json();
    const authorization = await getUserAuthorization();
    if (body?.type === "product") {
      const product = await createCatalogProduct(body, authorization.email);
      return Response.json({ success: true, product }, { status: 201 });
    }
    if (body?.type === "variation") {
      const variation = await createCatalogVariation(body, authorization.email);
      return Response.json({ success: true, variation }, { status: 201 });
    }
    return Response.json({ error: "Choose whether to create a product or a variation." }, { status: 400 });
  } catch (error) {
    if (publicDatabaseError(error)) {
      return databaseFailureResponse(error, "The catalog entry could not be saved.");
    }
    console.error("Product catalog update failed:", error);
    return Response.json(
      { error: error.message || "The catalog entry could not be saved.", retryable: false },
      { status: error.code === "23505" ? 409 : 400 }
    );
  }
}

export async function PATCH(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const body = await request.json();
    if (body?.type !== "unit-options") {
      return Response.json({ error: "Choose a variation unit configuration to update." }, { status: 400 });
    }
    const authorization = await getUserAuthorization();
    const variation = await updateVariationUnitOptions(body, authorization.email);
    return Response.json({ success: true, variation });
  } catch (error) {
    if (publicDatabaseError(error)) {
      return databaseFailureResponse(error, "The variation units could not be updated.");
    }
    console.error("Variation unit configuration update failed:", error);
    return Response.json(
      { error: error.message || "The variation units could not be updated.", retryable: false },
      { status: error.code === "23505" ? 409 : 400 }
    );
  }
}

export async function DELETE(request) {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "The delete request must contain valid JSON." }, { status: 400 });
  }
  if (body?.type !== "variation") {
    return Response.json({ error: "Choose a variation to delete." }, { status: 400 });
  }

  try {
    const authorization = await getUserAuthorization();
    const deleted = await deleteCatalogVariation(body.variation_id, authorization.email);
    return Response.json({ success: true, deleted });
  } catch (error) {
    if (publicDatabaseError(error)) {
      return databaseFailureResponse(error, "The variation could not be deleted.");
    }
    console.error("Product variation deletion failed:", error);
    return Response.json(
      { error: error.message || "The variation could not be deleted.", retryable: false },
      { status: error.status || (error.code === "23503" ? 409 : 400) }
    );
  }
}
