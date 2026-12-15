import { useNavigate } from "react-router-dom";
import { useBusinessData } from "@/hooks/useBusinessData";
import DataTable from "@/components/shared/DataTable";
import { formatNumber } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection } from "@/components/reports/Statement";
import { usePeriod } from "@/components/reports/period";

const ReportCustomers = () => {
  const navigate = useNavigate();
  const { data: customers } = useBusinessData("customers");
  const thisMonth = usePeriod("this-month");
  const joined = customers.filter((c: any) => thisMonth.contains(c.created_at)).length;

  return (
    <ReportLayout title="Customers" description="Everyone you have sold to, with their contact and reference details." receiptOnly printSubtitle={`${customers.length} customers`}>
      <BottomLine
        label="Customers on your books"
        value={formatNumber(customers.length)}
        note={joined > 0 ? `${joined} added this month.` : "None added this month."}
      />
      <ReportSection title="Directory" aside={`${customers.length} customers`}>
        <DataTable columns={[
          { key: "name", label: "Name", render: (v: string, row: any) => (
            <button
              type="button"
              className="rounded text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-bullion"
              onClick={() => navigate(`/customers/${row.id}`)}
            >
              {v}
            </button>
          )},
          { key: "phone", label: "Phone" },
          { key: "alt_phone", label: "Other phone" },
          { key: "reference", label: "Reference" },
          { key: "reference_phone", label: "Reference phone" },
          { key: "address", label: "Address" },
          { key: "created_at", label: "Customer since", render: (v: string) => new Date(v).toLocaleDateString() },
        ]} data={customers} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportCustomers;
