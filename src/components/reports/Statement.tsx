import { cn } from "@/lib/utils";
import { Tone } from "./BottomLine";

const toneText: Record<Tone, string> = {
  neutral: "",
  gain: "text-success",
  loss: "text-destructive",
  owed: "text-destructive",
};

/** A titled block of the books: a card with a plain heading and an optional figure or control on the right. */
export const ReportSection = ({ title, aside, children, className }: {
  title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string;
}) => (
  <section className={cn("rounded-xl border bg-card shadow-soft print:border-0 print:shadow-none", className)}>
    <div className="flex items-baseline justify-between gap-4 px-5 pt-5 sm:px-6">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {aside && <div className="text-sm text-muted-foreground">{aside}</div>}
    </div>
    <div className="px-5 pb-5 pt-3 sm:px-6">{children}</div>
  </section>
);

interface StatementLineProps {
  label: React.ReactNode;
  amount: string;
  note?: React.ReactNode;
  code?: string;
  /** line = ordinary entry, subtotal = single rule above, total = double rule below. */
  level?: "line" | "subtotal" | "total";
  tone?: Tone;
  indent?: boolean;
}

/**
 * One line of a financial statement. Subtotals sit under a single rule and the
 * final total under the accountant's double rule, the same way the khata is ruled.
 */
export const StatementLine = ({ label, amount, note, code, level = "line", tone = "neutral", indent }: StatementLineProps) => (
  <div
    className={cn(
      "flex items-baseline justify-between gap-4 py-2.5",
      level === "line" && "border-b border-dashed last:border-b-0",
      level === "subtotal" && "border-t border-foreground/60 font-semibold",
      level === "total" && "mt-1 border-t border-foreground/60 font-semibold",
    )}
  >
    <div className={cn("min-w-0", indent && "pl-4")}>
      <p className={cn("text-sm", level === "line" ? "text-foreground/85" : "text-foreground")}>
        {code && <span className="mr-2 text-xs tabular-nums text-muted-foreground">{code}</span>}
        {label}
      </p>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
    </div>
    <span
      className={cn(
        "shrink-0 tabular-nums",
        level === "total" ? "border-b-[3px] border-double border-bullion pb-0.5 text-base" : "text-sm",
        level === "line" && "font-medium",
        toneText[tone],
      )}
    >
      {amount}
    </span>
  </div>
);

/** Empty state for a report: says what's missing and where to fix it. */
export const ReportEmpty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>
);
