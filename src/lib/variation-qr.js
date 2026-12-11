import { randomBytes } from "node:crypto";

const QR_CODE_MIN_LENGTH = 11;
const QR_CODE_MAX_LENGTH = 20;
const QR_CODE_LOCK_NAMESPACE = 734821;
const QR_CODE_LOCK_KEY = 1;

// Manual QR codes are entered by the user (not auto-generated).
// For now the requirement is an exact 11-digit numeric code.
export const MANUAL_QR_LENGTH = 11;

export function validateManualQrCode(rawCode) {
  const code = String(rawCode ?? "").trim();
  if (!/^\d+$/.test(code)) {
    throw new Error("QR code must contain digits only.");
  }
  if (code.length !== MANUAL_QR_LENGTH) {
    throw new Error(`QR code must be exactly ${MANUAL_QR_LENGTH} digits.`);
  }
  return code;
}

export async function assertQrCodeAvailable(client, code, { excludeVariationId = null } = {}) {
  const result = excludeVariationId
    ? await client.query(
        "SELECT 1 FROM variations WHERE qr_code = $1 AND id <> $2",
        [code, excludeVariationId]
      )
    : await client.query("SELECT 1 FROM variations WHERE qr_code = $1", [code]);
  if (result.rowCount > 0) {
    throw new Error(`QR code ${code} is already assigned to another variation.`);
  }
  const deletedCode = await client.query(
    `SELECT 1
     FROM inventory_record_deletion_audit
     WHERE record_type = 'variation' AND qr_code_snapshot = $1`,
    [code]
  );
  if (deletedCode.rowCount > 0) {
    throw new Error(`QR code ${code} was previously used and cannot be reassigned.`);
  }
}

export function createRandomVariationQrCode(length = QR_CODE_MIN_LENGTH) {
  if (!Number.isSafeInteger(length) || length < QR_CODE_MIN_LENGTH || length > QR_CODE_MAX_LENGTH) {
    throw new Error(`Variation QR code length must be between ${QR_CODE_MIN_LENGTH} and ${QR_CODE_MAX_LENGTH} digits.`);
  }

  let code = "";
  while (code.length < length) {
    const bytes = randomBytes((length - code.length) * 2);
    for (const byte of bytes) {
      if (byte >= 250 || (code.length === 0 && byte < 10)) continue;
      code += String(byte % 10);
      if (code.length === length) break;
    }
  }

  return code;
}

export async function generateUniqueVariationQrCode(client) {
  await client.query("SELECT pg_advisory_xact_lock($1, $2)", [
    QR_CODE_LOCK_NAMESPACE,
    QR_CODE_LOCK_KEY
  ]);

  for (let attempt = 0; attempt < 100; attempt += 1) {
    const length = Math.min(
      QR_CODE_MIN_LENGTH + Math.floor(attempt / 10),
      QR_CODE_MAX_LENGTH
    );
    const code = createRandomVariationQrCode(length);
    const existingCode = await client.query(
      `SELECT 1 FROM variations WHERE qr_code = $1
       UNION ALL
       SELECT 1 FROM inventory_record_deletion_audit
       WHERE record_type = 'variation' AND qr_code_snapshot = $1
       LIMIT 1`,
      [code]
    );
    if (existingCode.rowCount === 0) return code;
  }

  throw new Error("Could not generate a unique variation QR code after 100 checked attempts.");
}
