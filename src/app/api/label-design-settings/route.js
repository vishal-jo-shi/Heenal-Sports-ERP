import { databaseFailureResponse, db } from "@/lib/db";
import {
  authorizationResponse,
  getUserAuthorization
} from "@/lib/supabase/require-admin";
import { LABEL_DOTS } from "@/lib/printer/types";

const MAX_SETTINGS_BYTES = 40000;
const POSITION_KEYS = new Set(["x", "y"]);
const STYLE_KEYS = new Set(["fontSize", "fontFamily", "bold", "italic", "underline", "padding", "qrSize"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validatePositions(value) {
  if (!isRecord(value) || Object.keys(value).length > 100) return false;
  return Object.values(value).every((position) =>
    isRecord(position) &&
    Object.keys(position).every((key) => POSITION_KEYS.has(key)) &&
    Number.isSafeInteger(position.x) &&
    Number.isSafeInteger(position.y) &&
    position.x >= 0 &&
    position.x <= LABEL_DOTS.width &&
    position.y >= 0 &&
    position.y <= LABEL_DOTS.height
  );
}

function validateStyles(value) {
  if (!isRecord(value) || Object.keys(value).length > 100) return false;
  return Object.values(value).every((style) =>
    isRecord(style) &&
    Object.entries(style).every(([key, setting]) => {
      if (!STYLE_KEYS.has(key)) return false;
      if (key === "fontFamily") return ["sans", "mono", "serif"].includes(setting);
      if (["bold", "italic", "underline"].includes(key)) return typeof setting === "boolean";
      if (typeof setting !== "number" || !Number.isSafeInteger(setting)) return false;
      if (key === "fontSize") return setting >= 6 && setting <= 40;
      if (key === "padding") return setting >= 0 && setting <= 16;
      return setting >= 0 && setting <= 406;
    })
  );
}

export async function GET() {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;

  try {
    const result = await db.query(
      `SELECT positions, styles, updated_at
       FROM label_design_settings
       WHERE user_email = $1`,
      [authorization.email]
    );
    return Response.json(
      { settings: result.rows[0] || null },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return databaseFailureResponse(error, "Label design settings could not be loaded.");
  }
}

export async function PUT(request) {
  const authorization = await getUserAuthorization();
  const authResponse = authorizationResponse(authorization, "admin", "manager");
  if (authResponse) return authResponse;

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Label settings must contain valid JSON." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    Buffer.byteLength(JSON.stringify(body), "utf8") > MAX_SETTINGS_BYTES ||
    !validatePositions(body.positions) ||
    !validateStyles(body.styles)
  ) {
    return Response.json({ error: "The label layout or styles are invalid." }, { status: 400 });
  }

  try {
    const result = await db.query(
      `INSERT INTO label_design_settings (user_email, positions, styles)
       VALUES ($1, $2::jsonb, $3::jsonb)
       ON CONFLICT (user_email) DO UPDATE
       SET positions = EXCLUDED.positions,
           styles = EXCLUDED.styles,
           updated_at = CURRENT_TIMESTAMP
       RETURNING updated_at`,
      [
        authorization.email,
        JSON.stringify(body.positions),
        JSON.stringify(body.styles)
      ]
    );
    return Response.json(
      { saved: true, updatedAt: result.rows[0].updated_at },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return databaseFailureResponse(error, "Label design settings could not be saved.");
  }
}
