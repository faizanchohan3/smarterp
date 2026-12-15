import { useState, useEffect } from "react";
import { useBusinessData } from "@/hooks/useBusinessData";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import DataTable from "@/components/shared/DataTable";
import StatCard from "@/components/shared/StatCard";
import ReportHeader from "@/components/shared/ReportHeader";
import ReportFooter from "@/components/shared/ReportFooter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";
import { Plus, Printer, Coins, TrendingUp, Calendar, RefreshCw, Radio } from "lucide-react";
import { tolaRateForKarat, sortRatesLatestFirst } from "@/lib/gold";
import {
  type SarafaRate, type SarafaSource, fetchSarafaRate, getCachedSarafaRate, hasBoardRate,
  pickSarafaReading, rateTypeForTime, isSarafaAutoOn, setSarafaAutoOn, autoSyncSarafaRate,
  getSilverPremium, setSilverFromLocalRate, localSilver,
} from "@/lib/sarafaRate";

const GoldRates = () => {
  const { businessId } = useAuth();
  const { data: rates, fetch, remove } = useBusinessData("gold_rates" as any);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [form, setForm] = useState({
    rate_date: new Date().toISOString().slice(0, 10),
    rate_time: new Date().toTimeString().slice(0, 5),
    rate_type: "morning",
    tola_24k: "",
    tola_22k: "",
    tola_21k: "",
    tola_18k: "",
    silver_tola: "",
    notes: "",
  });

  // ── Live Sarafa rate (see src/lib/sarafaRate.ts) ──
  const [live, setLive] = useState<SarafaRate | null>(getCachedSarafaRate());
  const [liveError, setLiveError] = useState("");
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveSource, setLiveSource] = useState<SarafaSource>("board");
  const [autoOn, setAutoOn] = useState(isSarafaAutoOn);
  const [silverPct, setSilverPct] = useState(0);
  const [localSilverInput, setLocalSilverInput] = useState("");
  const [silverSaving, setSilverSaving] = useState(false);

  useEffect(() => {
    if (businessId) getSilverPremium(businessId).then(setSilverPct);
  }, [businessId]);

  const saveLocalSilver = async () => {
    const v = parseFloat(localSilverInput) || 0;
    if (!businessId || v <= 0) return;
    setSilverSaving(true);
    const { pct, error } = await setSilverFromLocalRate(businessId, v);
    setSilverSaving(false);
    if (error) {
      toast({
        title: "Silver rate save nahi hua",
        description: error.includes("silver_premium_pct")
          ? "Pehle Supabase SQL Editor mein ye chalayein: ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS silver_premium_pct NUMERIC NOT NULL DEFAULT 0;"
          : error,
        variant: "destructive",
      });
      return;
    }
    setSilverPct(pct ?? 0);
    setLocalSilverInput("");
    toast({ title: "Silver rate set", description: `Ab auto-update silver par ${pct}% lagayega.` });
  };

  const loadLive = async (force = false) => {
    setLiveLoading(true);
    setLiveError("");
    try {
      setLive(await fetchSarafaRate(force));
    } catch (err: any) {
      setLiveError(err?.message || "Sarafa rate load nahi hua");
    } finally {
      setLiveLoading(false);
    }
  };

  useEffect(() => { loadLive(); }, []);

  // The nav bar's auto-update may save a new rate while this page is open.
  useEffect(() => {
    const handler = () => fetch();
    window.addEventListener("gold-rate-updated", handler);
    return () => window.removeEventListener("gold-rate-updated", handler);
  }, [fetch]);

  const toggleAuto = () => {
    const next = !autoOn;
    setSarafaAutoOn(next);
    setAutoOn(next);
    if (next && businessId) autoSyncSarafaRate(businessId);
  };

  const hasBoard = hasBoardRate(live);
  const reading = live ? pickSarafaReading(live, liveSource) : null;
  const source = reading?.source ?? "association";
  const live24k = reading?.rate24k ?? 0;
  const liveLabel = reading?.label ?? "";

  const useLiveRate = () => {
    if (!live || !reading) return;
    const now = new Date();
    setForm({
      rate_date: now.toISOString().slice(0, 10),
      rate_time: now.toTimeString().slice(0, 5),
      rate_type: rateTypeForTime(),
      tola_24k: String(live24k),
      tola_22k: String(tolaRateForKarat(live24k, 22)),
      tola_21k: String(tolaRateForKarat(live24k, 21)),
      tola_18k: String(tolaRateForKarat(live24k, 18)),
      silver_tola: Number(live.silverTola) > 0 ? String(localSilver(live, silverPct)) : "",
      notes: reading.note,
    });
    setOpen(true);
  };

  const handleSubmit = async () => {
    if (!businessId) return;
    const tola24kRate = parseFloat(form.tola_24k) || 0;
    const { error } = await (supabase.from("gold_rates" as any) as any).insert({
      business_id: businessId,
      rate_date: form.rate_date,
      rate_time: form.rate_time || null,
      rate_type: form.rate_type,
      tola_rate: tola24kRate,
      gram_rate: tola24kRate / 11.664,
      tola_24k: tola24kRate,
      tola_22k: parseFloat(form.tola_22k) || 0,
      tola_21k: parseFloat(form.tola_21k) || 0,
      tola_18k: parseFloat(form.tola_18k) || 0,
      silver_tola: parseFloat(form.silver_tola) || 0,
      notes: form.notes || null,
    });
    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Gold rate saved" });
    setOpen(false);
    setForm({ rate_date: new Date().toISOString().slice(0, 10), rate_time: new Date().toTimeString().slice(0, 5), rate_type: "morning", tola_24k: "", tola_22k: "", tola_21k: "", tola_18k: "", silver_tola: "", notes: "" });
    fetch();
    window.dispatchEvent(new Event("gold-rate-updated"));
  };

  const sorted = sortRatesLatestFirst(rates as any[]).filter((r: any) => {
    if (dateFrom && r.rate_date < dateFrom) return false;
    if (dateTo && r.rate_date > dateTo) return false;
    return true;
  });
  const latest: any = sortRatesLatestFirst(rates as any[])[0];

  const columns = [
    { key: "rate_date", label: "Date", render: (v: string) => new Date(v).toLocaleDateString() },
    { key: "rate_time", label: "Time", render: (v: string) => v ? v.slice(0, 5) : "-" },
    { key: "rate_type", label: "Type", render: (v: string) => v?.charAt(0).toUpperCase() + v?.slice(1) },
    { key: "tola_24k", label: "24K / Tola", render: (v: number) => formatCurrency(v) },
    { key: "tola_22k", label: "22K / Tola", render: (v: number) => formatCurrency(v) },
    { key: "tola_21k", label: "21K / Tola", render: (v: number) => formatCurrency(v) },
    { key: "tola_18k", label: "18K / Tola", render: (v: number) => formatCurrency(v) },
    { key: "silver_tola", label: "Silver / Tola", render: (v: number) => formatCurrency(v) },
    { key: "notes", label: "Notes", render: (v: string) => v || "-" },
  ];

  return (
    <AppLayout>
      <div className="space-y-4 animate-fade-in print-receipt-only">
        <ReportHeader title="Gold Rates Report" subtitle="Daily gold & silver tola rates" />
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-2xl font-bold">Gold Rates</h1>
            <p className="text-sm text-muted-foreground">Daily gold & silver tola rates</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center print:hidden">
            <div className="flex gap-2 items-center bg-card border rounded-lg px-3 py-1.5">
              <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-auto h-8 text-sm border-0 p-0 focus-visible:ring-0" />
              <span className="text-muted-foreground text-xs">→</span>
              <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-auto h-8 text-sm border-0 p-0 focus-visible:ring-0" />
            </div>
            <Button variant="outline" size="sm" className="gap-2" onClick={() => window.dispatchEvent(new Event("open-print-dialog"))}>
              <Printer className="w-4 h-4" /> Print
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="gap-2"><Plus className="w-4 h-4" /> Add Rate</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Add Gold Rate</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-muted-foreground">Date</label>
                      <Input type="date" value={form.rate_date} onChange={e => setForm({ ...form, rate_date: e.target.value })} />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">Time</label>
                      <Input type="time" value={form.rate_time} onChange={e => setForm({ ...form, rate_time: e.target.value })} />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">Rate Type</label>
                    <select className="w-full px-3 py-2 border rounded-md text-sm" value={form.rate_type} onChange={e => setForm({ ...form, rate_type: e.target.value })}>
                      <option value="morning">Morning (6am-12pm)</option>
                      <option value="afternoon">Afternoon (12pm-6pm)</option>
                      <option value="evening">Evening (6pm-12am)</option>
                      <option value="night">Night (12am-6am)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="text-xs">24K / Tola</label><Input type="number" value={form.tola_24k} onChange={e => {
                      const v = e.target.value;
                      const n = parseFloat(v) || 0;
                      setForm({
                        ...form,
                        tola_24k: v,
                        tola_22k: n > 0 ? String(tolaRateForKarat(n, 22)) : form.tola_22k,
                        tola_21k: n > 0 ? String(tolaRateForKarat(n, 21)) : form.tola_21k,
                        tola_18k: n > 0 ? String(tolaRateForKarat(n, 18)) : form.tola_18k,
                      });
                    }} /></div>
                    <div><label className="text-xs">22K / Tola</label><Input type="number" value={form.tola_22k} onChange={e => setForm({ ...form, tola_22k: e.target.value })} /></div>
                    <div><label className="text-xs">21K / Tola</label><Input type="number" value={form.tola_21k} onChange={e => setForm({ ...form, tola_21k: e.target.value })} /></div>
                    <div><label className="text-xs">18K / Tola</label><Input type="number" value={form.tola_18k} onChange={e => setForm({ ...form, tola_18k: e.target.value })} /></div>
                    <div className="col-span-2"><label className="text-xs">Silver / Tola</label><Input type="number" value={form.silver_tola} onChange={e => setForm({ ...form, silver_tola: e.target.value })} /></div>
                  </div>
                  <Input placeholder="Notes (optional)" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
                  <Button className="w-full" onClick={handleSubmit}>Save Rate</Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard title="Latest 24K" value={latest ? formatCurrency(latest.tola_24k) : "-"} subtitle="per tola" icon={Coins} gradient="amber" />
          <StatCard title="Latest 22K" value={latest ? formatCurrency(latest.tola_22k) : "-"} subtitle="per tola" icon={TrendingUp} gradient="green" />
          <StatCard title="Latest Silver" value={latest ? formatCurrency(latest.silver_tola) : "-"} subtitle="per tola" icon={Coins} gradient="blue" />
          <StatCard title="Records" value={String(rates.length)} icon={Calendar} gradient="purple" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 print:hidden">
          <Card className="lg:col-span-2">
            <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm flex items-center gap-2"><Radio className="w-4 h-4 text-red-500" /> Live Sarafa Rate</CardTitle>
              <Button variant="ghost" size="sm" className="gap-1 h-7" onClick={() => loadLive(true)} disabled={liveLoading}>
                <RefreshCw className={`w-3.5 h-3.5 ${liveLoading ? "animate-spin" : ""}`} /> Refresh
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {liveError && (
                <p className="text-xs text-destructive">Live rate nahi mila: {liveError}</p>
              )}
              {live && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: "board" as const, title: "Karachi Sarafa Board", rate: live.board?.rate, sub: hasBoard ? `${live.board!.date}${live.board!.time ? ` · ${live.board!.time}` : ""}` : "Abhi available nahi" },
                      { key: "association" as const, title: "Sarafa Association", rate: live.gold24Tola, sub: live.date },
                    ].map(o => {
                      const active = source === o.key;
                      const disabled = o.key === "board" && !hasBoard;
                      return (
                        <button
                          key={o.key}
                          type="button"
                          disabled={disabled}
                          onClick={() => setLiveSource(o.key)}
                          className={`rounded-lg border p-2 text-left transition-colors ${active ? "border-primary bg-primary/10" : "hover:bg-muted/50"} ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
                        >
                          <div className="text-[11px] text-muted-foreground">{o.title} · 24K</div>
                          <div className="font-bold">{o.rate ? formatCurrency(o.rate) : "-"}</div>
                          <div className="text-[10px] text-muted-foreground">{o.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                    {[
                      { label: "24K", value: live24k },
                      { label: "22K", value: tolaRateForKarat(live24k, 22) },
                      { label: "21K", value: tolaRateForKarat(live24k, 21) },
                      { label: "18K", value: tolaRateForKarat(live24k, 18) },
                      { label: "Silver", value: localSilver(live, silverPct) },
                    ].map(r => (
                      <div key={r.label} className="rounded-lg border bg-amber-50/60 dark:bg-amber-950/20 p-2">
                        <div className="text-[11px] text-muted-foreground">{r.label} / Tola</div>
                        <div className="font-semibold text-sm">{formatCurrency(r.value)}</div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    22K/21K/18K = 24K × karat/24 · {liveLabel} ·{" "}
                    {/* Attribution is SarafaRate's condition for using the feed — keep it visible. */}
                    <a href="https://sarafarate.com/" target="_blank" rel="noopener noreferrer" className="underline">Rate: SarafaRate</a>
                  </p>
                  <div className="rounded-lg border p-2 space-y-1.5">
                    <div className="text-xs">
                      <span className="font-semibold">Silver (local Sarafa)</span>
                      <span className="text-muted-foreground">
                        {silverPct
                          ? ` — Association silver ${formatCurrency(Number(live.silverTola) || 0)} par ${silverPct > 0 ? "+" : ""}${silverPct}% lag raha hai.`
                          : " — abhi Association ka rate hai. Apne bazaar (Rawalpindi) ka aaj ka silver rate likh kar Set dabayein."}
                      </span>
                    </div>
                    <div className="flex gap-1">
                      <Input
                        type="number" placeholder="Aaj ka Rawalpindi silver / tola, e.g. 5130"
                        value={localSilverInput} onChange={e => setLocalSilverInput(e.target.value)}
                        className="h-8"
                      />
                      <Button type="button" size="sm" variant="outline" onClick={saveLocalSilver} disabled={!localSilverInput || silverSaving}>
                        {silverSaving ? "Saving…" : "Set"}
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border p-2">
                    <div className="text-xs">
                      <div className="font-semibold">Auto-update {autoOn ? "ON" : "OFF"}</div>
                      <div className="text-muted-foreground">
                        {autoOn
                          ? "Naya Karachi board rate khud save hota hai — nav bar, Dashboard & Sales mein khud aa jata hai (har 10 min check)."
                          : "Rate sirf neeche wale button se save hoga."}
                      </div>
                    </div>
                    <Button type="button" size="sm" variant={autoOn ? "default" : "outline"} onClick={toggleAuto}>
                      {autoOn ? "Band Karein" : "Chalu Karein"}
                    </Button>
                  </div>
                  <Button className="w-full gap-2" variant="outline" onClick={useLiveRate}><Plus className="w-4 h-4" /> Ye Rate Save Karein</Button>
                </>
              )}
              {!live && !liveError && <p className="text-xs text-muted-foreground">Loading...</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-sm">Sarafa Rate (PakGold)</CardTitle></CardHeader>
            <CardContent>
              {/* Official free PakGold widget — branding must stay visible per their terms. */}
              <iframe
                src="https://www.pakgold.net/widget/board?city=rawalpindi"
                title="PakGold live gold rate widget"
                loading="lazy"
                scrolling="no"
                style={{ width: "100%", maxWidth: 420, height: 320, border: 0, borderRadius: 12 }}
              />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm">Rate History</CardTitle></CardHeader>
          <CardContent>
            <DataTable columns={columns} data={sorted} onDelete={(row) => remove(row.id)} />
          </CardContent>
        </Card>
        <ReportFooter />
      </div>
    </AppLayout>
  );
};

export default GoldRates;
