import { cn } from "@/lib/utils";

export type Tone = "neutral" | "gain" | "loss" | "owed";

const toneText: Record<Tone, string> = {
  neutral: "text-foreground",
  gain: "text-success",
  loss: "text-destructive",
  owed: "text-destructive",
};

export interface BottomLinePart {
  label: string;
  value: string;
  /** "+" or "−" shown before the label to spell out the sum. */
  op?: "+" | "−" | "=";
}

interface BottomLineProps {
  label: string;
  value: string;
  tone?: Tone;
  /** The arithmetic that produces the figure, read left to right. */
  parts?: BottomLinePart[];
  note?: React.ReactNode;
  aside?: React.ReactNode;
}

/**
 * The one figure each report exists to answer, set like the last line of a
 * ledger page: engraved serif numerals over the accountant's double rule.
 */
const BottomLine = ({ label, value, tone = "neutral", parts, note, aside }: BottomLineProps) => (
  <section aria-label={label} className="rounded-xl border bg-card px-5 py-6 shadow-soft sm:px-8 sm:py-7 print:border-0 print:px-0 print:shadow-none">
    <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p
          className={cn(
            // Cormorant defaults to old-style figures; money needs lining ones to read at a glance.
            "mt-1 inline-block font-display font-bold leading-none tracking-tight [font-variant-numeric:lining-nums_tabular-nums]",
            "text-[2.75rem] sm:text-[3.5rem]",
            "border-b-[3px] border-double border-bullion pb-2",
            toneText[tone],
          )}
        >
          {value}
        </p>
        {note && <div className="mt-3 max-w-xl text-sm text-muted-foreground">{note}</div>}
      </div>

      {parts && parts.length > 0 && (
        <dl className="min-w-0 text-sm md:min-w-[18rem] md:max-w-sm md:flex-1">
          {parts.map((p, i) => (
            <div
              key={p.label}
              className={cn(
                "flex items-baseline justify-between gap-4 py-1.5",
                p.op === "=" ? "mt-1 border-t border-foreground/70 pt-2 font-semibold" : i > 0 && "border-t border-dashed",
              )}
            >
              <dt className="flex min-w-0 items-baseline gap-2 text-muted-foreground">
                <span aria-hidden className="w-3 shrink-0 text-center text-foreground/70">{p.op ?? ""}</span>
                <span className={cn("truncate", p.op === "=" && "text-foreground")}>{p.label}</span>
              </dt>
              <dd className="shrink-0 tabular-nums">{p.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {aside}
    </div>
  </section>
);

export default BottomLine;
