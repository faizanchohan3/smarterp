import { useBusinessData } from "@/hooks/useBusinessData";
import DataTable from "@/components/shared/DataTable";
import { formatCurrency } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection } from "@/components/reports/Statement";
import { usePeriod } from "@/components/reports/period";

const ReportExpenses = () => {
  const { data: expenses } = useBusinessData("expenses");
  const period = usePeriod("all");

  // Purchases → "Record Sale" stores resale revenue here too (category=
  // 'purchase_resale') -- it's revenue, not an expense, so it's excluded
  // the same way ReportProfitLoss does.
  const filtered = expenses.filter((e: any) => e.category !== "purchase_resale" && period.contains(e.date || e.created_at));
  const total = filtered.reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

  // Where the money went, largest category first.
  const byCategory = Object.entries(
    filtered.reduce((acc: Record<string, number>, e: any) => {
      const k = (e.category || "Other").toString();
      acc[k] = (acc[k] || 0) + Number(e.amount || 0);
      return acc;
    }, {}),
  ).sort((a, b) => (b[1] as number) - (a[1] as number)) as [string, number][];

  return (
    <ReportLayout title="Expenses" description="Rent, bills, salaries and other running costs of the shop." period={period} receiptOnly>
      <BottomLine
        label={`Spent, ${period.label === "All time" ? "all time" : period.label}`}
        value={formatCurrency(total)}
        note={`${filtered.length} entr${filtered.length === 1 ? "y" : "ies"} across ${byCategory.length} categor${byCategory.length === 1 ? "y" : "ies"}.`}
        aside={byCategory.length > 0 && (
          <div className="w-full md:max-w-sm md:flex-1">
            <p className="mb-2 text-sm text-muted-foreground">Where it went</p>
            <ul className="space-y-2">
              {byCategory.slice(0, 5).map(([cat, amt]) => (
                <li key={cat} className="text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate capitalize">{cat.replace(/_/g, " ")}</span>
                    <span className="shrink-0 tabular-nums">{formatCurrency(amt)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-bullion" style={{ width: `${total > 0 ? (amt / total) * 100 : 0}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      />

      <ReportSection title="Entries" aside={`${filtered.length} entries`}>
        <DataTable columns={[
          { key: "date", label: "Date", render: (v: string, row: any) => new Date(v || row.created_at).toLocaleDateString() },
          { key: "category", label: "Category", render: (v: string) => <span className="capitalize">{(v || "Other").replace(/_/g, " ")}</span> },
          { key: "description", label: "Description" },
          { key: "amount", label: "Amount", render: (v: number) => formatCurrency(v) },
        ]} data={filtered} totals={{ amount: formatCurrency(total) }} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportExpenses;
