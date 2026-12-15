import { Link } from "react-router-dom";
import AppLayout from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useBusinessData } from "@/hooks/useBusinessData";
import { formatCurrency, formatNumber } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { usePeriod } from "@/components/reports/period";

interface Entry {
  path: string;
  name: string;
  about: string;
  figure?: string;
  figureHint?: string;
  owed?: boolean;
}

const Row = ({ e }: { e: Entry }) => (
  <li>
    <Link
      to={e.path}
      className="group block rounded-md px-2 py-3 -mx-2 transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
    >
      <span className="flex items-baseline gap-2">
        <span className="font-medium text-foreground group-hover:underline group-hover:decoration-bullion group-hover:underline-offset-4">
          {e.name}
        </span>
        <span aria-hidden className="relative -top-1 min-w-6 flex-1 border-b-2 border-dotted border-foreground/20" />
        {e.figure !== undefined && (
          <span className={cn("shrink-0 font-semibold tabular-nums", e.owed && "text-destructive")}>
            {e.figure}
          </span>
        )}
      </span>
      <span className="mt-0.5 flex items-baseline justify-between gap-4 text-[13px] text-muted-foreground">
        <span>{e.about}</span>
        {e.figureHint && <span className="shrink-0">{e.figureHint}</span>}
      </span>
    </Link>
  </li>
);

const Group = ({ title, entries }: { title: string; entries: Entry[] }) => (
  <section className="break-inside-avoid">
    <h2 className="font-display text-[1.75rem] font-bold leading-tight">{title}</h2>
    <div className="mt-2 h-px bg-bullion/60" />
    <ul className="mt-1">
      {entries.map(e => <Row key={e.path} e={e} />)}
    </ul>
  </section>
);

const ReportsHome = () => {
  const { shopName } = useAuth();
  const { data: sales, loading: l1 } = useBusinessData("sales");
  const { data: purchases, loading: l2 } = useBusinessData("purchases");
  const { data: expenses, loading: l3 } = useBusinessData("expenses");
  const { data: products, loading: l4 } = useBusinessData("products");
  const { data: customers } = useBusinessData("customers");
  const { data: suppliers } = useBusinessData("suppliers");
  const { data: salaries } = useBusinessData("salaries");
  const { data: payments } = useBusinessData("payments");
  const loading = l1 || l2 || l3 || l4;

  const month = usePeriod("this-month");
  const monthName = new Date().toLocaleDateString("en-PK", { month: "long" });
  const sum = (rows: any[], f: (r: any) => number) => rows.reduce((s, r) => s + (f(r) || 0), 0);

  // Same rule as ReportReceivables: per customer, sale balances less payments
  // not tied to a sale; only positive balances count.
  const receivable = sum(customers, c => {
    const own = sales.filter((s: any) => s.customer_id === c.id);
    const loose = sum(
      payments.filter((p: any) => p.type === "customer_payment" && p.reference_id === c.id && !p.sale_id),
      p => Number(p.amount),
    );
    return Math.max(0, sum(own, s => Number(s.final_amount) - Number(s.paid_amount)) - loose);
  });
  const payableCash = Math.max(0, sum(purchases, p => Number(p.total_amount) - Number(p.paid_amount)));

  const salesMonth = sales.filter((s: any) => month.contains(s.created_at));
  const purchasesMonth = purchases.filter((p: any) => month.contains(p.created_at));
  const expensesMonth = expenses.filter((e: any) => e.category !== "purchase_resale" && month.contains(e.date || e.created_at));
  const salariesMonth = salaries.filter((s: any) => month.contains(s.paid_at || s.created_at));
  const stockValue = sum(products, p => Number(p.price) * Number(p.stock_quantity));
  const stockPieces = sum(products, p => Number(p.stock_quantity));

  const show = (v: string) => (loading ? "…" : v);

  const groups: { title: string; entries: Entry[] }[] = [
    {
      title: "Where the shop stands",
      entries: [
        { path: "/reports/profit-loss", name: "Profit & loss", about: "Sales margin and resale profit, less expenses" },
        { path: "/reports/balance-sheet", name: "Balance sheet", about: "What the shop owns, owes, and is worth today" },
        { path: "/reports/gold-profit", name: "Gold profit", about: "Margin on each sale against its gold cost. Internal only" },
      ],
    },
    {
      title: "Who owes whom",
      entries: [
        { path: "/reports/receivables", name: "Receivables", about: "Customers with unpaid balances", figure: show(formatCurrency(receivable)), owed: receivable > 0 },
        { path: "/reports/payables", name: "Payables", about: "Suppliers you still owe, in cash and gold", figure: show(formatCurrency(payableCash)), figureHint: "cash part", owed: payableCash > 0 },
      ],
    },
    {
      title: `Trade in ${monthName}`,
      entries: [
        { path: "/reports/sales", name: "Sales", about: "Invoices with weight, making and balance", figure: show(formatCurrency(sum(salesMonth, s => Number(s.final_amount)))), figureHint: `${salesMonth.length} invoices` },
        { path: "/reports/purchases", name: "Purchases", about: "Stock bought from suppliers", figure: show(formatCurrency(sum(purchasesMonth, p => Number(p.total_amount)))), figureHint: `${purchasesMonth.length} bills` },
        { path: "/reports/expenses", name: "Expenses", about: "Rent, bills and running costs", figure: show(formatCurrency(sum(expensesMonth, e => Number(e.amount)))), figureHint: `${expensesMonth.length} entries` },
        { path: "/reports/salaries", name: "Salaries", about: "Wages paid to staff", figure: show(formatCurrency(sum(salariesMonth, s => Number(s.amount)))), figureHint: `${salariesMonth.length} payments` },
      ],
    },
    {
      title: "Stock & people",
      entries: [
        { path: "/reports/inventory", name: "Inventory", about: "Pieces in stock, by weight and value", figure: show(formatCurrency(stockValue)), figureHint: `${formatNumber(stockPieces)} pieces` },
        { path: "/reports/customers", name: "Customers", about: "Everyone you have sold to", figure: show(formatNumber(customers.length)) },
        { path: "/reports/suppliers", name: "Suppliers", about: "Everyone you buy from", figure: show(formatNumber(suppliers.length)) },
        { path: "/reports/chart-of-accounts", name: "Chart of accounts", about: "Trial balance, and any account's full history" },
      ],
    },
  ];

  return (
    <AppLayout>
      <div className="mx-auto w-full max-w-6xl">
        <header className="max-w-2xl">
          <h1 className="text-[3rem] leading-none">Reports</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            {shopName ? `${shopName}'s books` : "The shop's books"}, kept from every sale, purchase and payment you record.
            Figures under Trade are for {monthName} so far. Open a report to choose another period or print it.
          </p>
        </header>

        <div className="mt-10 grid gap-x-16 gap-y-10 lg:grid-cols-2">
          {groups.map(g => <Group key={g.title} title={g.title} entries={g.entries} />)}
        </div>
      </div>
    </AppLayout>
  );
};

export default ReportsHome;
