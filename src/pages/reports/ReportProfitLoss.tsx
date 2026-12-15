import { useEffect, useState } from "react";
import { useBusinessData } from "@/hooks/useBusinessData";
import { supabase } from "@/integrations/supabase/client";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import FigureStrip from "@/components/reports/FigureStrip";
import { ReportSection, StatementLine } from "@/components/reports/Statement";
import { usePeriod } from "@/components/reports/period";

const TOLA_IN_GRAMS = 11.664;

const ReportProfitLoss = () => {
  const { data: sales } = useBusinessData("sales");
  const { data: purchases } = useBusinessData("purchases");
  const { data: expenses } = useBusinessData("expenses");
  const { data: products } = useBusinessData("products");
  const period = usePeriod("all");

  // sale_items has no business_id column of its own (scoped indirectly via
  // sale_id -> sales.business_id), so it can't go through useBusinessData's
  // generic .eq("business_id", ...) filter -- fetch it directly, scoped
  // through this business's own (already-filtered) sale ids.
  const [saleItems, setSaleItems] = useState<any[]>([]);
  useEffect(() => {
    const saleIds = sales.map((s: any) => s.id);
    if (saleIds.length === 0) { setSaleItems([]); return; }
    (async () => {
      const { data } = await (supabase.from("sale_items").select("*") as any).in("sale_id", saleIds);
      setSaleItems(data || []);
    })();
  }, [sales]);

  // expenses rows carry a user-picked `date` separate from created_at, so
  // `date` must come first when filtering.
  const inPeriod = (rows: any[]) => rows.filter((r: any) => period.contains(r.date || r.created_at));

  const filteredSales = inPeriod(sales);
  const filteredPurchases = inPeriod(purchases);
  const allFilteredExp = inPeriod(expenses);

  // Purchases → "Record Sale" stores its result as an expenses row
  // (category='purchase_resale', amount=sold price, profit in a JSON
  // description) -- it's profit on a resale, not an operating expense.
  const resaleExpenses = allFilteredExp.filter((e: any) => e.category === "purchase_resale");
  const regularExpenses = allFilteredExp.filter((e: any) => e.category !== "purchase_resale");

  const totalInventoryPrice = products.reduce((s: number, p: any) => s + Number(p.price || 0) * Number(p.stock_quantity || 0), 0);
  const totalPurchase = filteredPurchases.reduce((s: number, p: any) => s + Number(p.total_amount || 0), 0);
  const totalSale = filteredSales.reduce((s: number, x: any) => s + Number(x.final_amount || 0), 0);
  const totalExpense = regularExpenses.reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

  const totalProfitInPurchase = resaleExpenses.reduce((s: number, e: any) => {
    try { return s + (JSON.parse(e.description || "{}").profit || 0); } catch { return s; }
  }, 0);

  // Profit in sales is the margin, not the sale amount: sale price minus the
  // gold cost basis of what was sold (cost_weight at that sale's own gold rate;
  // falls back to a flat cost_price for older rows).
  const filteredSaleIds = new Set(filteredSales.map((s: any) => s.id));
  const saleById = new Map(filteredSales.map((s: any) => [s.id, s]));
  const filteredSaleItems = saleItems.filter((it: any) => filteredSaleIds.has(it.sale_id));
  const totalCostOfGoodsSold = filteredSaleItems.reduce((sum: number, it: any) => {
    const sale: any = saleById.get(it.sale_id);
    const tolaRate = Number(sale?.tola_rate) || 0;
    const qty = Number(it.quantity) || 1;
    if (Number(it.cost_weight) > 0 && tolaRate > 0) {
      return sum + (Number(it.cost_weight) / TOLA_IN_GRAMS) * tolaRate * qty;
    }
    if (Number(it.cost_price) > 0) return sum + Number(it.cost_price) * qty;
    return sum;
  }, 0);
  const totalProfitInSales = totalSale - totalCostOfGoodsSold;
  const actualProfit = totalProfitInPurchase + totalProfitInSales;
  const finalProfitLoss = actualProfit - totalExpense;
  const isProfit = finalProfitLoss >= 0;
  const signed = (n: number) => (n < 0 ? `− ${formatCurrency(Math.abs(n))}` : formatCurrency(n));

  return (
    <ReportLayout
      title="Profit & loss"
      description="What the shop earned after the cost of gold sold and running expenses."
      period={period}
    >
      <BottomLine
        label={`${isProfit ? "Net profit" : "Net loss"}, ${period.label.toLowerCase() === "all time" ? "all time" : period.label}`}
        value={signed(finalProfitLoss)}
        tone={isProfit ? "gain" : "loss"}
        parts={[
          { label: "Profit on sales", value: signed(totalProfitInSales), op: "+" },
          { label: "Profit on resales", value: signed(totalProfitInPurchase), op: "+" },
          { label: "Expenses", value: formatCurrency(totalExpense), op: "−" },
          { label: isProfit ? "Net profit" : "Net loss", value: signed(finalProfitLoss), op: "=" },
        ]}
      />

      <FigureStrip figures={[
        { label: "Sales", value: formatCurrency(totalSale), hint: `${filteredSales.length} invoices` },
        { label: "Purchases", value: formatCurrency(totalPurchase), hint: `${filteredPurchases.length} bills` },
        { label: "Expenses", value: formatCurrency(totalExpense), hint: `${regularExpenses.length} entries` },
        { label: "Stock value", value: formatCurrency(totalInventoryPrice), hint: "As of today" },
      ]} />

      <ReportSection title="Statement" aside={period.label}>
        <StatementLine label="Sales" amount={formatCurrency(totalSale)} note={`${filteredSales.length} invoices`} />
        <StatementLine label="Less cost of gold sold" amount={`− ${formatCurrency(totalCostOfGoodsSold)}`} note="Cost weight of each piece at that sale's gold rate" indent />
        <StatementLine level="subtotal" label="Profit on sales" amount={signed(totalProfitInSales)} tone={totalProfitInSales >= 0 ? "gain" : "loss"} />
        <StatementLine
          label="Profit on resales"
          amount={signed(totalProfitInPurchase)}
          note={`Purchased items sold on (${resaleExpenses.length} resale${resaleExpenses.length === 1 ? "" : "s"})`}
          tone={totalProfitInPurchase >= 0 ? "neutral" : "loss"}
        />
        <StatementLine level="subtotal" label="Gross profit" amount={signed(actualProfit)} />
        <StatementLine label="Less expenses" amount={`− ${formatCurrency(totalExpense)}`} note="Rent, bills, salaries and other running costs" indent />
        <StatementLine level="total" label={isProfit ? "Net profit" : "Net loss"} amount={signed(finalProfitLoss)} tone={isProfit ? "gain" : "loss"} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportProfitLoss;
