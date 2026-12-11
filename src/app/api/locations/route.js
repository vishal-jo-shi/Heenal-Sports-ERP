import { databaseFailureResponse, db } from "@/lib/db";
import {
  authorizationResponse,
  getUserAuthorization
} from "@/lib/supabase/require-admin";

export async function GET() {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;

  try {
    const result = await db.query(`
      SELECT location.id, location.location_name, location.location_code,
             parent.location_name AS parent_location_name
      FROM location_master location
      JOIN location_master parent ON parent.id = location.parent_location_id
      ORDER BY parent.location_name, location.location_name
    `);
    return Response.json({ locations: result.rows }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return databaseFailureResponse(error, "Locations could not be loaded.");
  }
}
