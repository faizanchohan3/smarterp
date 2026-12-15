import { useAuth } from "@/contexts/AuthContext";

/** Closing line of a printed report: a bullion rule and a short provenance note. */
const ReportFooter = () => {
  const { shopName } = useAuth();
  return (
    <div className="print-branding mt-8 print:mt-6">
      <div className="h-px bg-[#B08A2E]" />
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1 pt-3 text-xs text-[#4F5D56]">
        <p>
          Prepared from {shopName ? `${shopName}'s` : "the shop's"} own records. Confidential, for internal use.
        </p>
        <p>
          Printed {new Date().toLocaleString("en-PK", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}, SmartERP
        </p>
      </div>
    </div>
  );
};

export default ReportFooter;
