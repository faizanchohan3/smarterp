import { useNavigate } from "react-router-dom";
import { useBusinessData } from "@/hooks/useBusinessData";
import DataTable from "@/components/shared/DataTable";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection } from "@/components/reports/Statement";

const ReportReceivables = () => {
  const navigate = useNavigate();
  const { data: sales } = useBusinessData("sales");
  const { data: customers } = useBusinessData("customers");
  const { data: payments } = useBusinessData("payments");

  const customerReceivables = customers.map((c: any) => {
    const custSales = sales.filter((s: any) => s.customer_id === c.id);
    const total_sales = custSales.reduce((s: number, sale: any) => s + Number(sale.final_amount), 0);
    const sales_paid = custSales.reduce((s: number, sale: any) => s + Number(sale.paid_amount), 0);
    // Customer payments not tied to a sale (those tied to a sale already update sale.paid_amount)
    const extraPayments = payments
      .filter((p: any) => p.type === "customer_payment" && p.reference_id === c.id && !p.sale_id)
      .reduce((s: number, p: any) => s + Number(p.amount), 0);
    const total_paid = sales_paid + extraPayments;
    return { ...c, total_sales, total_paid, remaining: total_sales - total_paid };
  })
    .filter(c => c.total_sales > 0 || c.total_paid > 0)
    .sort((a, b) => b.remaining - a.remaining);

  const totalReceivable = customerReceivables.reduce((s, c) => s + Math.max(0, c.remaining), 0);
  const totalSales = customerReceivables.reduce((s, c) => s + c.total_sales, 0);
  const totalPaid = customerReceivables.reduce((s, c) => s + c.total_paid, 0);
  const owing = customerReceivables.filter(c => c.remaining > 0);
  const largest = owing[0];

  return (
    <ReportLayout
      title="Receivables"
      description="Customers who still owe on their invoices, largest balance first."
      receiptOnly
      printSubtitle={`As of ${new Date().toLocaleDateString("en-PK", { day: "numeric", month: "long", year: "numeric" })}`}
    >
      <BottomLine
        label="Customers owe you"
        value={formatCurrency(totalReceivable)}
        tone={totalReceivable > 0 ? "owed" : "neutral"}
        note={owing.length > 0
          ? `${owing.length} customer${owing.length === 1 ? "" : "s"} with a balance. Largest: ${largest.name}, ${formatCurrency(largest.remaining)}.`
          : "Every customer is paid up."}
        parts={[
          { label: "Billed to customers", value: formatCurrency(totalSales), op: "+" },
          { label: "Received", value: formatCurrency(totalPaid), op: "−" },
          { label: "Still owed", value: formatCurrency(totalSales - totalPaid), op: "=" },
        ]}
      />

      <ReportSection title="By customer" aside={`${customerReceivables.length} customers`}>
        <DataTable columns={[
          { key: "name", label: "Customer", render: (v: string, row: any) => (
            <button
              type="button"
              className="rounded text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-bullion"
              onClick={() => navigate(`/customers/${row.id}`)}
            >
              {v}
            </button>
          )},
          { key: "phone", label: "Phone" },
          { key: "total_sales", label: "Billed", render: (v: number) => formatCurrency(v) },
          { key: "total_paid", label: "Received", render: (v: number) => formatCurrency(v) },
          { key: "remaining", label: "Still owed", render: (v: number) => (
            <span className={v > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}>{v > 0 ? formatCurrency(v) : "Paid up"}</span>
          )},
        ]} data={customerReceivables} totals={{
          total_sales: formatCurrency(totalSales),
          total_paid: formatCurrency(totalPaid),
          remaining: formatCurrency(totalReceivable),
        }} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportReceivables;
