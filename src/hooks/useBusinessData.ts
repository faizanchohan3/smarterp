import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { isJwtExpired } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { voidedSaleIds } from "@/lib/voidSale";
import { askDeleteReason, deleteWithReason } from "@/lib/audit";

type TableName = "customers" | "suppliers" | "employees" | "categories" | "products" | "sales" | "purchases" | "expenses" | "payments" | "ledger_entries" | "salaries" | "sale_items" | "purchase_items" | "gold_rates" | "chart_of_accounts" | "karigars" | "job_cards" | "custom_orders" | "customer_ledger" | "employee_ledger" | "karigar_ledger";

// After a long-idle tab, the access token can expire before Supabase's
// background auto-refresh catches up. Rather than surface a raw "JWT
// expired" toast, try one silent session refresh + retry; if the session
// is truly dead, sign out so the user gets a clean login screen instead.
const withJwtRetry = async <T,>(run: () => Promise<{ data: T; error: any }>): Promise<{ data: T; error: any }> => {
  const result = await run();
  if (result.error && isJwtExpired(result.error)) {
    const { error: refreshErr } = await supabase.auth.refreshSession();
    if (!refreshErr) return run();
    await supabase.auth.signOut();
  }
  return result;
};

// Voided sales stay in the database for the audit trail but must not count
// anywhere. Sales and ledger rows carry voided_at themselves; sale items and
// payments are dropped when their parent sale is voided.
const SELF_VOIDABLE: TableName[] = ["sales", "ledger_entries"];
const SALE_CHILDREN: TableName[] = ["sale_items", "payments"];

export function useBusinessData(table: TableName, options: { includeVoided?: boolean } = {}) {
  const { includeVoided = false } = options;
  const { businessId } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    const { data: rows, error } = await withJwtRetry(() => (supabase
      .from(table)
      .select("*") as any)
      .eq("business_id", businessId)
      .order("created_at", { ascending: false }));

    if (error) {
      if (!isJwtExpired(error)) toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      let result: any[] = (rows as any[] | null) || [];
      if (!includeVoided) {
        if (SELF_VOIDABLE.includes(table)) {
          result = result.filter((r) => !r.voided_at);
        } else if (SALE_CHILDREN.includes(table)) {
          const voided = await voidedSaleIds(businessId);
          if (voided.size) result = result.filter((r) => !r.sale_id || !voided.has(r.sale_id));
        }
      }
      setData(result);
    }
    setLoading(false);
  }, [businessId, table, includeVoided]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const create = async (record: Record<string, any>) => {
    const { error } = await withJwtRetry(() => (supabase.from(table) as any).insert({ ...record, business_id: businessId }));
    if (error) {
      if (!isJwtExpired(error)) toast({ title: "Error", description: error.message, variant: "destructive" });
      return false;
    }
    toast({ title: "Created successfully" });
    await fetchData();
    return true;
  };

  const update = async (id: string, record: Record<string, any>) => {
    const { error } = await withJwtRetry(() => (supabase.from(table) as any).update(record).eq("id", id));
    if (error) {
      if (!isJwtExpired(error)) toast({ title: "Error", description: error.message, variant: "destructive" });
      return false;
    }
    toast({ title: "Updated successfully" });
    await fetchData();
    return true;
  };

  // Every delete asks why; the reason goes to the owner's Audit log along
  // with who deleted what. Cancelling the prompt cancels the delete.
  const remove = async (id: string, reason?: string) => {
    const why = reason ?? askDeleteReason();
    if (!why) return false;
    const { error } = await withJwtRetry(() => deleteWithReason(table, id, why) as any);
    if (error) {
      if (!isJwtExpired(error)) toast({ title: "Error", description: error.message, variant: "destructive" });
      return false;
    }
    toast({ title: "Deleted successfully" });
    await fetchData();
    return true;
  };

  return { data, loading, fetch: fetchData, create, update, remove };
}
