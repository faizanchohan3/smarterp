import { useBusinessData } from "@/hooks/useBusinessData";
import DataTable from "@/components/shared/DataTable";
import StatusBadge from "@/components/shared/StatusBadge";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection } from "@/components/reports/Statement";
import { usePeriod } from "@/components/reports/period";

const getStatus = (paid: number, total: number) => {
  if (total <= 0 || paid >= total) return "full";
  if (paid > 0) return "partial";
  return "unpaid";
};

const ReportPurchases = () => {
  const { data: purchases } = useBusinessData("purchases");
  const { data: suppliers } = useBusinessData("suppliers");
  const period = usePeriod("all");

  const filtered = purchases.filter((p: any) => period.contains(p.created_at));
  const total = filtered.reduce((s: number, p: any) => s + Number(p.total_amount || 0), 0);
  const paid = filtered.reduce((s: number, p: any) => s + Number(p.paid_amount || 0), 0);
  const due = total - paid;

  return (
    <ReportLayout title="Purchases" description="Stock bought from suppliers, and how much of each bill is still unpaid." period={period} receiptOnly>
      <BottomLine
        label={`Bought, ${period.label === "All time" ? "all time" : period.label}`}
        value={formatCurrency(total)}
        note={`${filtered.length} bill${filtered.length === 1 ? "" : "s"}.`}
        parts={[
          { label: "Paid to suppliers", value: formatCurrency(paid) },
          { label: "Still to pay", value: formatCurrency(due), op: "=" },
        ]}
      />

      <ReportSection title="Bills" aside={`${filtered.length} bills`}>
        <DataTable columns={[
          { key: "invoice_number", label: "Bill" },
          { key: "supplier_id", label: "Supplier", render: (v: string) => suppliers.find((s: any) => s.id === v)?.name || "—" },
          { key: "total_amount", label: "Amount", render: (v: number) => formatCurrency(v) },
          { key: "paid_amount", label: "Paid", render: (v: number) => formatCurrency(v) },
          { key: "id", label: "Still to pay", render: (_: any, row: any) => {
            const rem = Number(row.total_amount) - Number(row.paid_amount);
            return <span className={rem > 0 ? "font-medium text-destructive" : "text-muted-foreground"}>{rem > 0 ? formatCurrency(rem) : "Paid"}</span>;
          }},
          { key: "payment_status", label: "Status", render: (_: string, row: any) => <StatusBadge status={getStatus(Number(row.paid_amount), Number(row.total_amount))} /> },
          { key: "created_at", label: "Date", render: (v: string) => new Date(v).toLocaleDateString() },
        ]} data={filtered} totals={{
          total_amount: formatCurrency(total),
          paid_amount: formatCurrency(paid),
          id: formatCurrency(due),
        }} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportPurchases;
