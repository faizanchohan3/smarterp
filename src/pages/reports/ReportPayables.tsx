import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useBusinessData } from "@/hooks/useBusinessData";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { askDeleteReason, deleteWithReason } from "@/lib/audit";
import { useToast } from "@/hooks/use-toast";
import DataTable from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/currency";
import { Trash2 } from "lucide-react";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection } from "@/components/reports/Statement";
import { TOLA_TO_GRAM, getLatestRate } from "@/lib/gold";

const ReportPayables = () => {
  const navigate = useNavigate();
  const { data: purchases, fetch: fetchPurchases } = useBusinessData("purchases");
  const { data: suppliers } = useBusinessData("suppliers");
  const { data: goldRates } = useBusinessData("gold_rates" as any);
  const { businessId } = useAuth();
  const { toast } = useToast();
  const [goldBySupplier, setGoldBySupplier] = useState<Record<string, number>>({});
  const [viewSupplier, setViewSupplier] = useState<any>(null);

  // Drop-ship debts are owed in GOLD (Cost Weight), not a frozen PKR price —
  // the real balance lives on the supplier ledger's gold_credit/gold_debit, not
  // in the purchases table.
  useEffect(() => {
    if (!businessId) return;
    (async () => {
      const { data } = await (supabase
        .from("ledger_entries")
        .select("reference_id, gold_credit, gold_debit") as any)
        .eq("business_id", businessId)
        .eq("entry_type", "supplier");
      const grouped: Record<string, number> = {};
      (data || []).forEach((e: any) => {
        grouped[e.reference_id] = (grouped[e.reference_id] || 0) + (Number(e.gold_credit) || 0) - (Number(e.gold_debit) || 0);
      });
      setGoldBySupplier(grouped);
    })();
  }, [businessId]);

  const latestRate: any = getLatestRate(goldRates as any[]);
  const goldRatePerGram = latestRate ? (Number(latestRate.tola_24k) || 0) / TOLA_TO_GRAM : 0;

  const supplierPayables = suppliers.map((s: any) => {
    const supPurchases = purchases.filter((p: any) => p.supplier_id === s.id);
    const total_purchases = supPurchases.reduce((sum: number, p: any) => sum + Number(p.total_amount), 0);
    const total_paid = supPurchases.reduce((sum: number, p: any) => sum + Number(p.paid_amount), 0);
    const gold_owed = goldBySupplier[s.id] || 0;
    const gold_payable = gold_owed * goldRatePerGram;
    return {
      ...s,
      total_purchases, total_paid,
      remaining: total_purchases - total_paid,
      gold_owed, gold_payable,
      grand_total: (total_purchases - total_paid) + gold_payable,
    };
  }).filter(s => s.total_purchases > 0 || s.gold_owed > 0.0001);

  const totalCashRemaining = supplierPayables.reduce((s, c) => s + c.remaining, 0);
  const totalGoldOwed = supplierPayables.reduce((s, c) => s + c.gold_owed, 0);
  const totalGoldPayable = supplierPayables.reduce((s, c) => s + c.gold_payable, 0);
  const totalPayable = totalCashRemaining + totalGoldPayable;

  const purchasesForSupplier = (supplierId: string) => purchases.filter((p: any) => p.supplier_id === supplierId);

  const deletePurchase = async (purchase: any) => {
    const reason = askDeleteReason(`Delete purchase ${purchase.invoice_number} (${formatCurrency(purchase.total_amount)})? This restores stock and removes its ledger entries.`);
    if (!reason) return;
    const { data: purchaseItems } = await (supabase.from("purchase_items") as any).select("*").eq("purchase_id", purchase.id);
    for (const item of purchaseItems || []) {
      if (item.product_id) {
        const { data: prod } = await (supabase.from("products").select("stock_quantity") as any).eq("id", item.product_id).maybeSingle();
        if (prod) {
          await (supabase.from("products") as any)
            .update({ stock_quantity: Math.max(0, Number(prod.stock_quantity) - Number(item.quantity || 0)) })
            .eq("id", item.product_id);
        }
      }
    }
    await (supabase.from("ledger_entries") as any).delete().eq("business_id", businessId).ilike("description", `%${purchase.invoice_number}%`);
    await (supabase.from("ledger_entries") as any).delete().eq("business_id", businessId).eq("description", `CUST_PURCHASE:${purchase.id}`);
    const { error } = await deleteWithReason("purchases", purchase.id, reason);
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Purchase deleted" });
    fetchPurchases();
  };

  const gramsFmt = (g: number) => `${g.toFixed(3)} g`;

  return (
    <ReportLayout
      title="Payables"
      description="What you still owe suppliers: unpaid bills in cash, plus drop-ship gold valued at today's 24K rate."
      receiptOnly
      printSubtitle={`As of ${new Date().toLocaleDateString("en-PK", { day: "numeric", month: "long", year: "numeric" })}`}
    >
      <BottomLine
        label="You owe suppliers"
        value={formatCurrency(totalPayable)}
        tone={totalPayable > 0 ? "owed" : "neutral"}
        note={totalGoldOwed > 0 && !latestRate
          ? <span className="text-destructive">No gold rate is set, so gold owed is counted as Rs 0. Add today's rate on the Gold rates page.</span>
          : `${supplierPayables.filter(s => s.grand_total > 0).length} supplier${supplierPayables.filter(s => s.grand_total > 0).length === 1 ? "" : "s"} with a balance.`}
        parts={[
          { label: "Unpaid bills", value: formatCurrency(totalCashRemaining), op: "+" },
          { label: `Gold owed, ${gramsFmt(totalGoldOwed)}`, value: formatCurrency(totalGoldPayable), op: "+" },
          { label: "Total owed", value: formatCurrency(totalPayable), op: "=" },
        ]}
      />

      <ReportSection title="By supplier" aside={`${supplierPayables.length} suppliers`}>
        <DataTable columns={[
          { key: "name", label: "Supplier", render: (v, row) => (
            <button
              type="button"
              className="rounded text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-bullion"
              onClick={() => navigate(`/ledger?tab=supplier&id=${row.id}`)}
            >
              {v}
            </button>
          )},
          { key: "phone", label: "Phone" },
          { key: "remaining", label: "Unpaid bills", render: (v: number, row: any) => (
            v > 0 ? (
              <button type="button" className="rounded underline decoration-dotted underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setViewSupplier(row)}>
                {formatCurrency(v)}
              </button>
            ) : <span className="text-muted-foreground">—</span>
          )},
          { key: "gold_owed", label: "Gold owed", render: (v: number) => v > 0 ? gramsFmt(v) : <span className="text-muted-foreground">—</span> },
          { key: "gold_payable", label: "Gold at today's rate", render: (v: number) => v > 0 ? formatCurrency(v) : <span className="text-muted-foreground">—</span> },
          { key: "grand_total", label: "Total owed", render: (v: number) => (
            <span className={v > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}>{v > 0 ? formatCurrency(v) : "Settled"}</span>
          )},
        ]} data={supplierPayables} totals={{
          remaining: formatCurrency(totalCashRemaining),
          gold_owed: gramsFmt(totalGoldOwed),
          gold_payable: formatCurrency(totalGoldPayable),
          grand_total: formatCurrency(totalPayable),
        }} />
      </ReportSection>

      {/* Raw purchase rows behind a supplier's unpaid-bills figure — screen only */}
      <Dialog open={!!viewSupplier} onOpenChange={(o) => !o && setViewSupplier(null)}>
        <DialogContent className="max-w-lg print:hidden">
          <DialogHeader><DialogTitle>Bills from {viewSupplier?.name}</DialogTitle></DialogHeader>
          {viewSupplier && (
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full text-sm">
                <thead><tr className="bg-muted/50">
                  <th className="p-2.5 text-left font-medium">Bill</th>
                  <th className="p-2.5 text-left font-medium">Date</th>
                  <th className="p-2.5 text-right font-medium">Total</th>
                  <th className="p-2.5 text-right font-medium">Paid</th>
                  <th className="p-2.5"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody>
                  {purchasesForSupplier(viewSupplier.id).map((p: any) => (
                    <tr key={p.id} className="border-t">
                      <td className="p-2.5 font-medium">{p.invoice_number}</td>
                      <td className="p-2.5">{new Date(p.created_at).toLocaleDateString()}</td>
                      <td className="p-2.5 text-right">{formatCurrency(p.total_amount)}</td>
                      <td className="p-2.5 text-right">{formatCurrency(p.paid_amount)}</td>
                      <td className="p-2.5 text-right">
                        <Button variant="ghost" size="icon" aria-label={`Delete bill ${p.invoice_number}`} onClick={() => deletePurchase(p)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </ReportLayout>
  );
};

export default ReportPayables;
