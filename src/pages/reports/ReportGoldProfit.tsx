import { useState, useEffect } from "react";
import { useBusinessData } from "@/hooks/useBusinessData";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import DataTable from "@/components/shared/DataTable";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection, ReportEmpty } from "@/components/reports/Statement";
import { usePeriod } from "@/components/reports/period";

const TOLA_IN_GRAMS = 11.664;

const ReportGoldProfit = () => {
  const { data: sales } = useBusinessData("sales");
  const { data: customers } = useBusinessData("customers");
  const { businessId } = useAuth();
  const period = usePeriod("all");
  const [itemsBySale, setItemsBySale] = useState<Record<string, any[]>>({});

  useEffect(() => {
    if (!businessId) return;
    (async () => {
      const { data } = await (supabase.from("sale_items").select("*, sales!inner(business_id)") as any).eq("sales.business_id", businessId);
      const grouped: Record<string, any[]> = {};
      (data || []).forEach((it: any) => { (grouped[it.sale_id] ||= []).push(it); });
      setItemsBySale(grouped);
    })();
  }, [businessId]);

  // Only sales that have at least one item with a cost basis (cost_weight or cost_price)
  const salesWithCost = sales.filter((s: any) => {
    const its = itemsBySale[s.id] || [];
    return its.some((it: any) => Number(it.cost_weight) > 0 || Number(it.cost_price) > 0);
  });
  const filtered = salesWithCost.filter((s: any) => period.contains(s.created_at));

  const computeCost = (sale: any) => {
    const its = itemsBySale[sale.id] || [];
    const tolaRate = Number(sale.tola_rate) || 0;
    return its.reduce((s: number, it: any) => {
      const qty = Number(it.quantity) || 1;
      if (Number(it.cost_weight) > 0 && tolaRate > 0) return s + (Number(it.cost_weight) / TOLA_IN_GRAMS) * tolaRate * qty;
      if (Number(it.cost_price) > 0) return s + Number(it.cost_price) * qty;
      return s;
    }, 0);
  };

  const rows = filtered.map((s: any) => {
    const cost = computeCost(s);
    return { ...s, gold_cost: cost, gold_profit: Number(s.final_amount) - cost };
  });

  const totalSalesAmt = rows.reduce((s: number, r: any) => s + Number(r.final_amount || 0), 0);
  const totalCost = rows.reduce((s: number, r: any) => s + r.gold_cost, 0);
  const totalProfit = rows.reduce((s: number, r: any) => s + r.gold_profit, 0);
  const margin = totalSalesAmt > 0 ? (totalProfit / totalSalesAmt) * 100 : 0;
  const signed = (n: number) => (n < 0 ? `− ${formatCurrency(Math.abs(n))}` : formatCurrency(n));

  return (
    <ReportLayout
      title="Gold profit"
      description="Margin on each sale against the gold cost of the pieces sold. For the shop only; never shown to customers."
      period={period}
      printSubtitle={`Internal. ${period.label}`}
    >
      <BottomLine
        label={`Profit on gold, ${period.label === "All time" ? "all time" : period.label}`}
        value={signed(totalProfit)}
        tone={totalProfit >= 0 ? "gain" : "loss"}
        note={totalSalesAmt > 0 ? `A ${margin.toFixed(1)}% margin across ${rows.length} invoice${rows.length === 1 ? "" : "s"}.` : undefined}
        parts={[
          { label: "Sale amount", value: formatCurrency(totalSalesAmt), op: "+" },
          { label: "Gold cost", value: formatCurrency(totalCost), op: "−" },
          { label: "Profit", value: signed(totalProfit), op: "=" },
        ]}
      />

      <ReportSection title="Sales with a gold cost" aside={`${rows.length} invoices`}>
        {rows.length === 0 ? (
          <ReportEmpty>
            No sales in this period have a cost weight. Fill in "Cost weight" on the product, then sell it from Sales to see its profit here.
          </ReportEmpty>
        ) : (
          <DataTable columns={[
            { key: "invoice_number", label: "Invoice" },
            { key: "customer_id", label: "Customer", render: (v: string) => customers.find((c: any) => c.id === v)?.name || "Walk-in" },
            { key: "created_at", label: "Date", render: (v: string) => new Date(v).toLocaleDateString() },
            { key: "final_amount", label: "Sale amount", render: (v: number) => formatCurrency(v) },
            { key: "gold_cost", label: "Gold cost", render: (v: number) => formatCurrency(v) },
            { key: "gold_profit", label: "Profit", render: (v: number) => (
              <span className={v >= 0 ? "text-success font-semibold" : "text-destructive font-semibold"}>{signed(v)}</span>
            )},
          ]} data={rows} totals={{
            final_amount: formatCurrency(totalSalesAmt),
            gold_cost: formatCurrency(totalCost),
            gold_profit: signed(totalProfit),
          }} />
        )}
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportGoldProfit;
