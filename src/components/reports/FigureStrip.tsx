import { cn } from "@/lib/utils";
import { Tone } from "./BottomLine";

export interface Figure {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
}

const toneText: Record<Tone, string> = {
  neutral: "",
  gain: "text-success",
  loss: "text-destructive",
  owed: "text-destructive",
};

/**
 * Supporting figures in one ruled strip rather than a grid of identical cards:
 * they read as one row of the same ledger, separated by column rules.
 */
const FigureStrip = ({ figures, className }: { figures: Figure[]; className?: string }) => (
  <dl
    className={cn(
      "figure-strip flex flex-wrap overflow-hidden rounded-xl border bg-card shadow-soft print:shadow-none",
      className,
    )}
  >
    {figures.map(f => (
      <div
        key={f.label}
        className="min-w-[10rem] flex-1 basis-1/2 border-b border-r px-5 py-4 sm:basis-0 -mb-px -mr-px"
      >
        <dt className="text-[13px] text-muted-foreground">{f.label}</dt>
        <dd className={cn("mt-1 text-xl font-semibold tabular-nums tracking-tight", toneText[f.tone ?? "neutral"])}>
          {f.value}
        </dd>
        {f.hint && <dd className="mt-0.5 text-xs text-muted-foreground">{f.hint}</dd>}
      </div>
    ))}
  </dl>
);

export default FigureStrip;
