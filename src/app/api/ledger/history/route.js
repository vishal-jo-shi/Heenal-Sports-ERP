import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/supabase/require-admin";

export async function GET() {
  const authResponse = await requireAdmin();
  if (authResponse) return authResponse;

  try {
    const historyQuery = `
      SELECT 
        transactions.id, transactions.transaction_type, transactions.scanned_barcode,
        transactions.quantity, transactions.product_name_snapshot, transactions.brand_snapshot,
        transactions.sku_snapshot, transactions.specs_snapshot,
        transactions.batch_number_snapshot, transactions.cost_price_snapshot,
        transactions.selling_price_snapshot, transactions.mrp_snapshot,
        transactions.invoice_line_id,
        sales_invoices.id AS invoice_id,
        sales_invoices.invoice_number,
        sales_invoice_lines.line_number,
        transactions.created_at
      FROM transactions
      LEFT JOIN sales_invoice_lines
        ON sales_invoice_lines.id = transactions.invoice_line_id
      LEFT JOIN sales_invoices
        ON sales_invoices.id = sales_invoice_lines.invoice_id
      ORDER BY transactions.created_at DESC, transactions.id DESC;
    `;
    
    const result = await db.query(historyQuery);
    return Response.json({ logs: result.rows || [] });
  } catch (err) {
    console.error("Failed to fetch immutable registry snapshots:", err);
    return Response.json({ error: "Failed to extract transaction audit trails." }, { status: 500 });
  }
}
