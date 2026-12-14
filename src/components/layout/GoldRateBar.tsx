import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Coins, X, Eye } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { formatRateTime } from "@/lib/gold";
import { autoSyncSarafaRate, SARAFA_NOTE_PREFIX } from "@/lib/sarafaRate";
import { Button } from "@/components/ui/button";
import SarafaCredit from "@/components/shared/SarafaCredit";

const STORAGE_KEY = "gold-rate-bar-hidden";
const AUTO_SYNC_MS = 10 * 60 * 1000;

const GoldRateBar = () => {
  const { businessId } = useAuth();
  const [rate, setRate] = useState<any>(null);
  const [hidden, setHidden] = useState<boolean>(() => localStorage.getItem(STORAGE_KEY) === "1");

  const fetchLatest = async () => {
    if (!businessId) return;
    const { data } = await (supabase.from("gold_rates" as any) as any)
      .select("*")
      .eq("business_id", businessId)
      .order("rate_date", { ascending: false })
      .order("rate_time", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(1);
    if (data && data.length) setRate(data[0]);
  };

  useEffect(() => {
    fetchLatest();
    const handler = () => fetchLatest();
    window.addEventListener("gold-rate-updated", handler);
    return () => window.removeEventListener("gold-rate-updated", handler);
  }, [businessId]);

  // The bar is on every business page, so it drives the Sarafa auto-update:
  // check the feed now and every 10 minutes; a new reading gets saved and
  // fires "gold-rate-updated", which refreshes this bar and the Dashboard.
  useEffect(() => {
    if (!businessId) return;
    autoSyncSarafaRate(businessId);
    const id = window.setInterval(() => autoSyncSarafaRate(businessId), AUTO_SYNC_MS);
    return () => window.clearInterval(id);
  }, [businessId]);

  const toggle = () => {
    const next = !hidden;
    setHidden(next);
    localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  };

  const today = new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
  const isLive = !!rate && rate.rate_date === today && String(rate.notes || "").startsWith(SARAFA_NOTE_PREFIX);

  if (hidden) {
    return (
      <button
        onClick={toggle}
        className="fixed bottom-4 right-4 z-50 flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground pl-2.5 pr-3 py-1.5 text-xs shadow-gold print:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Eye className="w-3.5 h-3.5" /> Show gold rate
      </button>
    );
  }

  // The Sarafa board: the one bold element in the app chrome. Each karat is its
  // own column (hairline-separated) with the rupee figure in bullion, read
  // like the rate board hanging in a bazaar shop.
  const cells = rate ? [
    { k: "24K", v: rate.tola_24k, cls: "" },
    { k: "22K", v: rate.tola_22k, cls: "" },
    { k: "21K", v: rate.tola_21k, cls: "hidden sm:flex" },
    { k: "18K", v: rate.tola_18k, cls: "hidden md:flex" },
    { k: "Silver", v: rate.silver_tola, cls: "hidden lg:flex" },
  ] : [];

  return (
    <div className="sticky top-0 z-30 print:hidden bg-[hsl(163_51%_11%)] text-sidebar-foreground border-b border-bullion/40">
      <div className="flex items-stretch overflow-x-auto">
        <div className="flex items-center gap-2 px-3 sm:px-4 shrink-0">
          {isLive ? (
            <span className="relative flex h-2 w-2" aria-hidden>
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 animate-ping motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
          ) : (
            <Coins className="w-4 h-4 text-sidebar-primary" aria-hidden />
          )}
          <span className="font-display text-lg leading-none font-bold whitespace-nowrap">Sarafa rate</span>
        </div>

        {rate ? (
          <dl className="flex items-stretch">
            {cells.map(c => (
              <div key={c.k} className={`${c.cls || "flex"} flex-col justify-center px-3 sm:px-4 py-1.5 border-l border-white/10`}>
                <dt className="text-[11px] text-sidebar-muted leading-tight">{c.k} / tola</dt>
                <dd className="text-sm sm:text-base font-semibold text-sidebar-primary tabular-nums leading-tight whitespace-nowrap">
                  {formatCurrency(c.v)}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="flex items-center px-3 text-xs text-sidebar-muted whitespace-nowrap">No rate saved yet. Add one on the Gold rates page.</p>
        )}

        <div className="ml-auto flex items-center gap-3 pl-3 pr-1.5 shrink-0">
          {rate && (
            <span className="hidden md:inline text-[11px] text-sidebar-muted whitespace-nowrap">
              {isLive ? "Live" : "Updated"} {new Date(rate.rate_date).toLocaleDateString()}{rate.rate_time ? `, ${formatRateTime(rate.rate_time)}` : ""}
            </span>
          )}
          <SarafaCredit rate={rate} className="text-[11px] text-sidebar-muted hover:text-sidebar-foreground" />
          <Button variant="ghost" size="icon" className="h-7 w-7 text-sidebar-muted hover:bg-white/10 hover:text-sidebar-foreground" onClick={toggle} aria-label="Hide gold rate">
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default GoldRateBar;
