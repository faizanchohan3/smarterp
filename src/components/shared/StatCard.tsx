import { Card, CardContent } from "@/components/ui/card";
import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  trend?: "up" | "down" | "neutral";
  className?: string;
  onClick?: () => void;
  gradient?: "blue" | "green" | "red" | "amber" | "purple" | "pink" | "gold" | "teal";
}

// The `gradient` prop is kept for every existing caller, but no longer paints
// the whole card — it only tints the icon chip, so colour carries meaning
// (green = money in, red = money out, amber = outstanding) instead of decoration.
const tones: Record<string, string> = {
  gold: "bg-bullion-pale text-[hsl(43_59%_30%)] dark:text-bullion",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  teal: "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300",
  red: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  pink: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  blue: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  purple: "bg-secondary text-primary dark:text-foreground",
};

const StatCard = ({ title, value, subtitle, icon: Icon, className, onClick, gradient = "gold" }: StatCardProps) => {
  const Wrapper = onClick ? "button" : "div";
  return (
    <Card className={cn("shadow-soft", onClick && "transition-colors hover:border-bullion/60", className)}>
      <Wrapper
        {...(onClick ? { onClick, type: "button" as const } : {})}
        className={cn(
          "block w-full text-left rounded-lg",
          onClick && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <CardContent className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm text-muted-foreground leading-snug">{title}</p>
            <span className={cn("p-1.5 rounded-md shrink-0", tones[gradient] || tones.gold)}>
              <Icon className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-semibold tabular-nums tracking-tight break-words leading-tight" title={value}>
            {value}
          </p>
          {subtitle && <p className="mt-1 text-xs text-muted-foreground truncate">{subtitle}</p>}
        </CardContent>
      </Wrapper>
    </Card>
  );
};

export default StatCard;
