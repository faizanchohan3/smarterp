import { useMemo, useState } from "react";

export type PeriodKey = "all" | "today" | "this-month" | "last-month" | "this-year" | "custom";

export const PERIOD_OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "this-month", label: "This month" },
  { key: "last-month", label: "Last month" },
  { key: "this-year", label: "This year" },
  { key: "all", label: "All time" },
  { key: "custom", label: "Custom" },
];

const pad = (n: number) => String(n).padStart(2, "0");
export const toISODate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Date-only strings ("2026-08-01") parse as UTC midnight while "…T23:59:59"
// parses as local time, which shifts a range by the UTC offset. Build both
// ends as explicit local calendar-day boundaries instead.
const startOfDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 0, 0, 0, 0); };
const endOfDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 23, 59, 59, 999); };

const rangeFor = (key: PeriodKey, customFrom: string, customTo: string): { from: string; to: string } => {
  const now = new Date();
  switch (key) {
    case "today": return { from: toISODate(now), to: toISODate(now) };
    case "this-month": return { from: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)), to: toISODate(now) };
    case "last-month": return {
      from: toISODate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: toISODate(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
    case "this-year": return { from: toISODate(new Date(now.getFullYear(), 0, 1)), to: toISODate(now) };
    case "custom": return { from: customFrom, to: customTo };
    default: return { from: "", to: "" };
  }
};

const fmtDay = (s: string) => startOfDay(s).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });

export interface Period {
  key: PeriodKey;
  setKey: (k: PeriodKey) => void;
  from: string;
  to: string;
  setFrom: (s: string) => void;
  setTo: (s: string) => void;
  /** Human label, e.g. "1 Dec 2026 to 15 Dec 2026" or "All time". */
  label: string;
  /** True when a date-like value falls inside the period (always true for All time). */
  contains: (value: string | Date | null | undefined) => boolean;
}

export function usePeriod(initial: PeriodKey = "all"): Period {
  const [key, setKey] = useState<PeriodKey>(initial);
  const [customFrom, setFrom] = useState("");
  const [customTo, setTo] = useState("");

  return useMemo(() => {
    const { from, to } = rangeFor(key, customFrom, customTo);
    const lo = from ? startOfDay(from) : null;
    const hi = to ? endOfDay(to) : null;
    let label = "All time";
    if (from && to) label = from === to ? fmtDay(from) : `${fmtDay(from)} to ${fmtDay(to)}`;
    else if (from) label = `From ${fmtDay(from)}`;
    else if (to) label = `Up to ${fmtDay(to)}`;
    return {
      key, setKey, from, to, setFrom, setTo, label,
      contains: (value) => {
        if (!lo && !hi) return true;
        if (!value) return false;
        const d = value instanceof Date ? value : new Date(value);
        if (lo && d < lo) return false;
        if (hi && d > hi) return false;
        return true;
      },
    };
  }, [key, customFrom, customTo]);
}
