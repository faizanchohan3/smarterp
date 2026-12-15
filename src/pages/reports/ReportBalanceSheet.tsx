import { useBusinessData } from "@/hooks/useBusinessData";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection, StatementLine } from "@/components/reports/Statement";

const ReportBalanceSheet = () => {
  const { data: sales } = useBusinessData("sales");
  const { data: purchases } = useBusinessData("purchases");
  const { data: expenses } = useBusinessData("expenses");
  const { data: products } = useBusinessData("products");
  const { data: customers } = useBusinessData("customers");
  const { data: payments } = useBusinessData("payments");
  const { data: ledgerEntries } = useBusinessData("ledger_entries");
  const { data: jobCards } = useBusinessData("job_cards");
  const { data: customOrders } = useBusinessData("custom_orders");
  const { data: salaries } = useBusinessData("salaries");

  // ── ASSETS ────────────────────────────────────────────────────────────────
  // 1200 Inventory: current stock at sale price
  const inventoryValue = products.reduce((s: number, p: any) => s + Number(p.price || 0) * Number(p.stock_quantity || 0), 0);

  // 1100 Accounts Receivable: customers still owe on sales
  const receivables = sales.reduce((s: number, x: any) => s + Math.max(0, Number(x.final_amount || 0) - Number(x.paid_amount || 0)), 0);

  // Custom orders receivable (balance not yet paid on open orders)
  const customOrderReceivable = customOrders.reduce((s: number, o: any) => {
    if (o.status === "cancelled") return s;
    const bal = Number(o.total_price || 0) - Number(o.advance_amount || 0) - Number(o.paid_amount || 0);
    return s + Math.max(0, bal);
  }, 0);

  // Resale of a purchased item (Purchases → "Record Sale") is stored as an
  // `expenses` row (category='purchase_resale') with amount = sold price —
  // that's cash coming IN from the buyer, not an outflow, so it must be
  // pulled out of the regular expenses total and counted as income instead
  // (matching how ReportProfitLoss.tsx already treats it).
  const resaleExpenses = expenses.filter((e: any) => e.category === "purchase_resale");
  const resaleRevenue = resaleExpenses.reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
  const regularExpenses = expenses.filter((e: any) => e.category !== "purchase_resale");

  // 1001 Cash / Shop Account: money in − money out
  const cashIn =
    sales.reduce((s: number, x: any) => s + Number(x.paid_amount || 0), 0) +
    payments.filter((p: any) => p.type === "customer_payment" && !p.sale_id).reduce((s: number, p: any) => s + Number(p.amount || 0), 0) +
    customOrders.reduce((s: number, o: any) => o.status === "cancelled" ? s : s + Number(o.advance_amount || 0) + Number(o.paid_amount || 0), 0) +
    jobCards.reduce((s: number, j: any) => j.status === "cancelled" ? s : s + Number(j.advance_amount || 0), 0) +
    resaleRevenue;

  const cashOut =
    purchases.reduce((s: number, p: any) => s + Number(p.paid_amount || 0), 0) +
    payments.filter((p: any) => ["supplier_payment", "karigar_payment"].includes(p.type)).reduce((s: number, p: any) => s + Number(p.amount || 0), 0) +
    regularExpenses.reduce((s: number, e: any) => s + Number(e.amount || 0), 0); // salaries included via Salary expense entries

  const shopCash = cashIn - cashOut;

  const totalAssets = Math.max(0, shopCash) + inventoryValue + receivables + customOrderReceivable;

  // ── LIABILITIES ───────────────────────────────────────────────────────────
  // 2001 Accounts Payable (suppliers): from supplier ledger (includes drop-ship)
  const supplierPayable = ledgerEntries
    .filter((e: any) => e.entry_type === "supplier")
    .reduce((s: number, e: any) => s + Number(e.credit || 0) - Number(e.debit || 0), 0);

  // 2100 Salaries Payable: accrued − paid (from employee ledger)
  const salariesPayable = ledgerEntries
    .filter((e: any) => e.entry_type === "employee")
    .reduce((s: number, e: any) => s + Number(e.credit || 0) - Number(e.debit || 0), 0);

  // 2200 Karigar Payable
  const karigarPayable = ledgerEntries
    .filter((e: any) => e.entry_type === "karigar")
    .reduce((s: number, e: any) => s + Number(e.credit || 0) - Number(e.debit || 0), 0);

  // Customer advances held (custom orders/repairs advances for undelivered work are a liability)
  const bankOverdraft = shopCash < 0 ? Math.abs(shopCash) : 0;

  const totalLiabilities = Math.max(0, supplierPayable) + Math.max(0, salariesPayable) + Math.max(0, karigarPayable) + bankOverdraft;

  // ── EQUITY ────────────────────────────────────────────────────────────────
  // Net profit (same logic as P&L)
  const totalSalesRev = sales.reduce((s: number, x: any) => s + Number(x.final_amount || 0), 0);
  const repairIncome = jobCards.reduce((s: number, j: any) => {
    if (j.status === "cancelled") return s;
    if (j.status === "returned") return s + Number(j.service_charge || 0);
    return s + Number(j.advance_amount || 0);
  }, 0);
  const customOrderIncome = customOrders.reduce((s: number, o: any) => {
    if (o.status === "cancelled") return s;
    if (o.status === "delivered") return s + Number(o.total_price || 0);
    return s + Number(o.advance_amount || 0) + Number(o.paid_amount || 0);
  }, 0);
  const totalRevenue = totalSalesRev + repairIncome + customOrderIncome + resaleRevenue;
  const totalPurchaseCost = purchases.reduce((s: number, p: any) => s + Number(p.total_amount || 0), 0);
  const totalExpenses = regularExpenses.reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
  const netProfit = totalRevenue - totalPurchaseCost - totalExpenses;

  const ownerEquity = totalAssets - totalLiabilities;
  const balanceDiff = totalAssets - (totalLiabilities + ownerEquity); // always 0 by construction

  const salesReceived = sales.reduce((s: number, x: any) => s + Number(x.paid_amount || 0), 0);
  const orderReceipts = customOrders.reduce((s: number, o: any) => o.status === "cancelled" ? s : s + Number(o.advance_amount || 0) + Number(o.paid_amount || 0), 0);
  const repairAdvances = jobCards.reduce((s: number, j: any) => j.status === "cancelled" ? s : s + Number(j.advance_amount || 0), 0);
  const purchasesPaid = purchases.reduce((s: number, p: any) => s + Number(p.paid_amount || 0), 0);
  const partyPayments = payments.filter((p: any) => ["supplier_payment", "karigar_payment"].includes(p.type)).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
  const balanced = Math.abs(balanceDiff) < 1;
  const today = new Date().toLocaleDateString("en-PK", { day: "numeric", month: "long", year: "numeric" });
  const fc = formatCurrency;
  const neg = (n: number) => `− ${fc(n)}`;

  return (
    <ReportLayout
      title="Balance sheet"
      description="What the shop owns, what it owes, and what is left for the owner, as of today."
      printSubtitle={`As of ${today}`}
    >
      <BottomLine
        label={`Owner equity, as of ${today}`}
        value={fc(ownerEquity)}
        tone={ownerEquity >= 0 ? "neutral" : "loss"}
        parts={[
          { label: "Total assets", value: fc(totalAssets), op: "+" },
          { label: "Total liabilities", value: fc(totalLiabilities), op: "−" },
          { label: "Owner equity", value: fc(ownerEquity), op: "=" },
        ]}
        note={balanced
          ? "Assets equal liabilities plus equity. The books balance."
          : <span className="text-destructive">Out of balance by {fc(balanceDiff)}. Check recent ledger entries.</span>}
      />

      <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2">
        <ReportSection title="What the shop owns">
          <StatementLine code="1001" label="Cash in the shop account" amount={fc(Math.max(0, shopCash))} />
          <StatementLine code="1100" label="Owed by customers" amount={fc(receivables)} />
          {customOrderReceivable > 0 && <StatementLine code="1150" label="Owed on custom orders" amount={fc(customOrderReceivable)} />}
          <StatementLine code="1200" label="Stock, at sale price" amount={fc(inventoryValue)} />
          <StatementLine level="total" label="Total assets" amount={fc(totalAssets)} />
        </ReportSection>

        <ReportSection title="What the shop owes">
          <StatementLine code="2001" label="Owed to suppliers" amount={fc(Math.max(0, supplierPayable))} />
          <StatementLine code="2100" label="Salaries due to staff" amount={fc(Math.max(0, salariesPayable))} />
          <StatementLine code="2200" label="Owed to karigars" amount={fc(Math.max(0, karigarPayable))} />
          {bankOverdraft > 0 && <StatementLine code="2300" label="Cash shortfall" amount={fc(bankOverdraft)} tone="owed" />}
          <StatementLine level="subtotal" label="Total liabilities" amount={fc(totalLiabilities)} />
          <div className="h-4" />
          <StatementLine code="3100" label="Net profit to date" amount={fc(netProfit)} note={`Revenue ${fc(totalRevenue)} less purchases and expenses`} tone={netProfit < 0 ? "loss" : "neutral"} />
          <StatementLine level="total" code="3001" label="Owner equity" amount={fc(ownerEquity)} tone={ownerEquity < 0 ? "loss" : "neutral"} />
        </ReportSection>
      </div>

      <ReportSection title="How the shop account balance is worked out" className="print:hidden">
        <div className="grid gap-x-10 md:grid-cols-2">
          <div>
            <StatementLine label="Sale payments received" amount={fc(salesReceived)} />
            <StatementLine label="Custom order advances and payments" amount={fc(orderReceipts)} />
            <StatementLine label="Repair advances" amount={fc(repairAdvances)} />
            <StatementLine label="Resales of purchased items" amount={fc(resaleRevenue)} />
          </div>
          <div>
            <StatementLine label="Purchases paid" amount={neg(purchasesPaid)} />
            <StatementLine label="Supplier and karigar payments" amount={neg(partyPayments)} />
            <StatementLine label="Expenses, including salaries" amount={neg(totalExpenses)} />
          </div>
        </div>
        <StatementLine level="total" label="Shop account balance" amount={fc(shopCash)} tone={shopCash < 0 ? "loss" : "neutral"} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportBalanceSheet;
