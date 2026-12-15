import { cn } from "@/lib/utils";
import { PERIOD_OPTIONS, Period } from "./period";

const PeriodPicker = ({ period, className }: { period: Period; className?: string }) => (
  <div className={cn("flex flex-col items-stretch gap-2 sm:items-end", className)}>
    <div
      role="radiogroup"
      aria-label="Report period"
      className="flex gap-0.5 overflow-x-auto rounded-lg border bg-card p-0.5 shadow-soft [scrollbar-width:none]"
    >
      {PERIOD_OPTIONS.map(opt => {
        const active = period.key === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => period.setKey(opt.key)}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] transition-colors motion-reduce:transition-none",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-primary text-primary-foreground font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-muted",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
    {period.key === "custom" && (
      <div className="flex items-center gap-2 text-sm">
        <label className="sr-only" htmlFor="period-from">From</label>
        <input
          id="period-from"
          type="date"
          value={period.from}
          max={period.to || undefined}
          onChange={e => period.setFrom(e.target.value)}
          className="h-9 rounded-md border bg-card px-2.5 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <span className="text-muted-foreground">to</span>
        <label className="sr-only" htmlFor="period-to">To</label>
        <input
          id="period-to"
          type="date"
          value={period.to}
          min={period.from || undefined}
          onChange={e => period.setTo(e.target.value)}
          className="h-9 rounded-md border bg-card px-2.5 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
    )}
  </div>
);

export default PeriodPicker;
