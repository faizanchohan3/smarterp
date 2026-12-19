import { supabase } from "@/integrations/supabase/client";

/** True when a sale or ledger row has been voided. */
export const isVoided = (row: { voided_at?: string | null } | null | undefined) => !!row?.voided_at;

/**
 * Ids of this business's voided sales. Used to drop their sale_items and
 * payments from totals. Returns an empty set if the void columns don't exist
 * yet (migration not run), so the app keeps working as before.
 */
export async function voidedSaleIds(businessId: string | null | undefined): Promise<Set<string>> {
  if (!businessId) return new Set();
  const { data, error } = await (supabase.from("sales").select("id") as any)
    .eq("business_id", businessId)
    .not("voided_at", "is", null);
  if (error || !data) return new Set();
  return new Set((data as { id: string }[]).map((r) => r.id));
}

const MISSING_COLUMN_HELP =
  "Void ke liye database update chahiye: Supabase SQL Editor mein migration 20261219000001_void_sales.sql chalayein.";

/**
 * Void a sale: keep the invoice, mark it voided, put stock back and take its
 * ledger entries out of the books (they stay, flagged as voided).
 * The sale is marked first, and only if it wasn't already voided, so stock is
 * never restored twice.
 */
export async function voidSale(opts: {
  sale: { id: string; invoice_number: string };
  reason: string;
  businessId: string;
  userId?: string | null;
}): Promise<{ error?: string }> {
  const { sale, reason, businessId, userId } = opts;

  // Preferred: one database transaction (stock is added back inside the
  // database, so two people at once can't overwrite each other's count).
  const { error: rpcErr } = await (supabase.rpc as any)("void_sale_atomic", { p_sale_id: sale.id, p_reason: reason });
  if (!rpcErr) return {};
  if (rpcErr.code !== "PGRST202" && rpcErr.code !== "42883") {
    const missing = /voided_at|void_reason|voided_by/.test(rpcErr.message || "");
    return { error: missing ? MISSING_COLUMN_HELP : rpcErr.message };
  }

  // Fallback until migration 20261219000006 is run: step by step from the browser.
  const now = new Date().toISOString();

  const { data: marked, error } = await (supabase.from("sales") as any)
    .update({ voided_at: now, void_reason: reason.trim() || null, voided_by: userId ?? null })
    .eq("id", sale.id)
    .is("voided_at", null)
    .select("id");
  if (error) {
    const missing = error.code === "42703" || error.code === "PGRST204" || /voided_at|void_reason|voided_by/.test(error.message || "");
    return { error: missing ? MISSING_COLUMN_HELP : error.message };
  }
  if (!marked || marked.length === 0) return { error: "Ye sale pehle hi void ho chuki hai." };

  // Put own-stock items back on the shelf.
  const { data: saleItems } = await (supabase.from("sale_items").select("product_id, quantity, in_stock") as any).eq("sale_id", sale.id);
  for (const item of saleItems || []) {
    if (item.product_id && item.in_stock !== false) {
      const { data: prod } = await (supabase.from("products").select("stock_quantity") as any).eq("id", item.product_id).maybeSingle();
      if (prod) {
        await (supabase.from("products") as any)
          .update({ stock_quantity: Number(prod.stock_quantity) + Number(item.quantity || 0) })
          .eq("id", item.product_id);
      }
    }
  }

  // Every ledger entry this sale created references its invoice number
  // (sale debit, payments, repayments, drop-ship gold owed).
  const { error: ledgerErr } = await (supabase.from("ledger_entries") as any)
    .update({ voided_at: now })
    .eq("business_id", businessId)
    .is("voided_at", null)
    .ilike("description", `%${sale.invoice_number}%`);
  if (ledgerErr) return { error: `Sale void ho gayi, lekin ledger update nahi hua: ${ledgerErr.message}` };

  return {};
}
