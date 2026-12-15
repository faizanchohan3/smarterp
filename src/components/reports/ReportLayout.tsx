import { Link } from "react-router-dom";
import { ChevronLeft, Printer } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import ReportHeader from "@/components/shared/ReportHeader";
import ReportFooter from "@/components/shared/ReportFooter";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import PeriodPicker from "./PeriodPicker";
import { Period } from "./period";

interface ReportLayoutProps {
  title: string;
  description: string;
  /** Shown on the printed letterhead under the title. Defaults to the period label. */
  printSubtitle?: string;
  period?: Period;
  /** Extra controls placed before the period picker (e.g. an account selector). */
  controls?: React.ReactNode;
  /** Print hides stat strips and strips card chrome (tables-only printout). */
  receiptOnly?: boolean;
  /** Set false when the page renders its own print-only template. */
  printLetterhead?: boolean;
  children: React.ReactNode;
}

const print = () => window.dispatchEvent(new Event("open-print-dialog"));

const ReportLayout = ({
  title, description, printSubtitle, period, controls, receiptOnly, printLetterhead = true, children,
}: ReportLayoutProps) => (
  <AppLayout>
    <div className={cn("mx-auto w-full max-w-6xl space-y-6", receiptOnly && "print-receipt-only")}>
      {printLetterhead && (
        <div className="hidden print:block">
          <ReportHeader title={title} subtitle={printSubtitle ?? period?.label} />
        </div>
      )}

      <header className="print:hidden">
        <Link
          to="/reports"
          className="inline-flex items-center gap-1 rounded text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          All reports
        </Link>
        <div className="mt-2 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 max-w-2xl">
            <h1 className="text-[2.5rem] leading-[1.05] text-foreground">{title}</h1>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{description}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start lg:justify-end">
            {controls}
            {period && <PeriodPicker period={period} />}
            <Button variant="outline" className="gap-2 self-start bg-card" onClick={print}>
              <Printer className="h-4 w-4" aria-hidden /> Print
            </Button>
          </div>
        </div>
      </header>

      {children}

      {printLetterhead && (
        <div className="hidden print:block">
          <ReportFooter />
        </div>
      )}
    </div>
  </AppLayout>
);

export default ReportLayout;
