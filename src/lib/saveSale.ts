import { supabase } from "@/integrations/supabase/client";
import { ACCOUNTS, postAccountEntries, type AccountPosting } from "@/lib/accounting";

export interface SalePayload {
  businessId: string;
  /** sales row (without id) */
  sale: Record<string, any>;
  /** sale_items rows (without sale_id) */
  items: Record<string, any>[];
  /** own-stock items to take off the shelf */
  stock: { product_id: string; quantity: number }[];
  /** customer / supplier ledger_entries rows (without business_id) */
  ledger: Record<string, any>[];
  /** Chart of Accounts postings and their shared description */
  accounts: AccountPosting[];
  accountsDescription: string;
}

export interface SaveSaleResult {
  saleId?: string;
  error?: string;
  /** Sale was saved, but something after it failed (legacy path only). */
  warning?: string;
  /** True when the one-transaction database function was used. */
  atomic?: boolean;
}

// "function doesn't exist yet" — the migration hasn't been run on this database.
const isMissingFunction = (err: any) =>
  err?.code === "PGRST202" || err?.code === "42883" || /create_sale_atomic/.test(err?.message || "") && /not find|does not exist/i.test(err?.message || "");

/**
 * Save a sale with everything it touches. Uses the `create_sale_atomic`
 * database function so it's all-or-nothing; falls back to the old
 * step-by-step saving only if that function isn't installed yet.
 */
export async function saveSale(p: SalePayload): Promise<SaveSaleResult> {
  const accounts = p.accounts.map((a) => ({
    ...ACCOUNTS[a.account],
    description: p.accountsDescription,
    debit: a.debit || 0,
    credit: a.credit || 0,
  }));

  const { data, error } = await (supabase.rpc as any)("create_sale_atomic", {
    p_sale: { ...p.sale, business_id: p.businessId },
    p_items: p.items,
    p_stock: p.stock,
    p_ledger: p.ledger,
    p_accounts: accounts,
  });

  if (!error) return { saleId: data as string, atomic: true };
  if (!isMissingFunction(error)) return { error: error.message };

  return saveSaleStepByStep(p);
}

/** The old way: one request per step. Not atomic — kept only as a fallback. */
async function saveSaleStepByStep(p: SalePayload): Promise<SaveSaleResult> {
  const { data: sale, error } = await (supabase.from("sales") as any)
    .insert({ ...p.sale, business_id: p.businessId })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const { error: itemErr } = await (supabase.from("sale_items") as any).insert(
    p.items.map((it) => ({ ...it, sale_id: sale.id }))
  );
  if (itemErr) return { saleId: sale.id, error: `Items save nahi huay: ${itemErr.message}` };

  for (const s of p.stock) {
    const { data: prod } = await (supabase.from("products").select("stock_quantity") as any).eq("id", s.product_id).maybeSingle();
    if (prod) {
      await (supabase.from("products") as any)
        .update({ stock_quantity: Math.max(0, Number(prod.stock_quantity) - s.quantity) })
        .eq("id", s.product_id);
    }
  }

  const failed: string[] = [];
  for (const row of p.ledger) {
    const { error: lErr } = await (supabase.from("ledger_entries") as any).insert({ ...row, business_id: p.businessId });
    if (lErr) failed.push(lErr.message);
  }

  await postAccountEntries(p.businessId, p.accountsDescription, p.accounts);

  return {
    saleId: sale.id,
    warning: failed.length
      ? `Ledger entry fail hui: ${failed[0]} — invoice khol kar "Ledger Mein Add Karo" se theek karein.`
      : undefined,
  };
}
