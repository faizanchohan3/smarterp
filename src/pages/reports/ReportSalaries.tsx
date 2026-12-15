import { useBusinessData } from "@/hooks/useBusinessData";
import DataTable from "@/components/shared/DataTable";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection } from "@/components/reports/Statement";
import { usePeriod } from "@/components/reports/period";

const ReportSalaries = () => {
  const { data: salaries } = useBusinessData("salaries");
  const { data: employees } = useBusinessData("employees");
  const period = usePeriod("all");

  const filtered = salaries.filter((s: any) => period.contains(s.paid_at || s.created_at));
  const total = filtered.reduce((s: number, x: any) => s + Number(x.amount || 0), 0);
  const staffPaid = new Set(filtered.map((s: any) => s.employee_id)).size;

  return (
    <ReportLayout title="Salaries" description="Wages paid to staff." period={period} receiptOnly>
      <BottomLine
        label={`Paid in wages, ${period.label === "All time" ? "all time" : period.label}`}
        value={formatCurrency(total)}
        note={`${filtered.length} payment${filtered.length === 1 ? "" : "s"} to ${staffPaid} staff member${staffPaid === 1 ? "" : "s"}.`}
      />

      <ReportSection title="Payments" aside={`${filtered.length} payments`}>
        <DataTable columns={[
          { key: "employee_id", label: "Employee", render: (v: string) => employees.find((e: any) => e.id === v)?.name || "—" },
          { key: "month", label: "For month" },
          { key: "paid_at", label: "Paid on", render: (v: string, row: any) => new Date(v || row.created_at).toLocaleDateString() },
          { key: "amount", label: "Amount", render: (v: number) => formatCurrency(v) },
        ]} data={filtered} totals={{ amount: formatCurrency(total) }} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportSalaries;
