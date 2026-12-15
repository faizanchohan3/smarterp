import { useBusinessData } from "@/hooks/useBusinessData";
import DataTable from "@/components/shared/DataTable";
import { formatNumber } from "@/lib/currency";
import ReportLayout from "@/components/reports/ReportLayout";
import BottomLine from "@/components/reports/BottomLine";
import { ReportSection } from "@/components/reports/Statement";

const ReportSuppliers = () => {
  const { data: suppliers } = useBusinessData("suppliers");
  const { data: purchases } = useBusinessData("purchases");
  const active = new Set(purchases.map((p: any) => p.supplier_id).filter(Boolean)).size;

  return (
    <ReportLayout title="Suppliers" description="Everyone you buy gold and stock from." receiptOnly printSubtitle={`${suppliers.length} suppliers`}>
      <BottomLine
        label="Suppliers on your books"
        value={formatNumber(suppliers.length)}
        note={`${active} of them ${active === 1 ? "has" : "have"} at least one purchase recorded.`}
      />
      <ReportSection title="Directory" aside={`${suppliers.length} suppliers`}>
        <DataTable columns={[
          { key: "name", label: "Name" },
          { key: "phone", label: "Phone" },
          { key: "alt_phone", label: "Other phone" },
          { key: "address", label: "Address" },
          { key: "created_at", label: "Supplier since", render: (v: string) => new Date(v).toLocaleDateString() },
        ]} data={suppliers} />
      </ReportSection>
    </ReportLayout>
  );
};

export default ReportSuppliers;
