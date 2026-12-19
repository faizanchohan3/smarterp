import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import StatCard from "@/components/shared/StatCard";
import SarafaCredit from "@/components/shared/SarafaCredit";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ShoppingCart, Receipt, Wallet, TrendingUp, TrendingDown, ArrowDownCircle, ArrowUpCircle, BellRing, Download, Upload, Database } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { formatCurrency } from "@/lib/currency";
import { formatRateTime } from "@/lib/gold";
import { toast } from "sonner";
import { voidedSaleIds } from "@/lib/voidSale";
import GlobalSearch from "@/components/shared/GlobalSearch";
import {
  exportBusinessData, downloadShopData, countRecords, recordCountsByTable,
  importBusinessData, type ShopDataBundle,
} from "@/lib/dataTransfer";

const Dashboard = () => {
  const { businessId, shopName } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({ sales: 0, purchases: 0, expenses: 0, profit: 0, receivable: 0, payable: 0 });
  const [chartData, setChartData] = useState<any[]>([]);
  const [dueSoon, setDueSoon] = useState<any[]>([]);
  const [latestRate, setLatestRate] = useState<any>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleExport = async () => {
    if (!businessId) return;
    setExporting(true);
    try {
      const bundle = await exportBusinessData(businessId, shopName || "shop");
      const total = countRecords(bundle);
      if (total === 0) {
        toast.warning("Nothing to export — this shop has no data yet.");
        return;
      }
      downloadShopData(bundle);
      toast.success(`Exported ${total} records`, { description: "Download started." });
    } catch (err: any) {
      toast.error("Export failed", { description: err.message });
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = async (file: File) => {
    if (!businessId) return;
    let bundle: ShopDataBundle;
    try {
      bundle = JSON.parse(await file.text());
      if (!bundle || bundle.version !== 1 || !bundle.tables) throw new Error("Not a recognised shop data export file.");
    } catch (err: any) {
      toast.error("Import failed", { description: err.message || "Invalid file." });
      return;
    }

    const total = countRecords(bundle);
    if (total === 0) {
      toast.warning("That file has no records to import.");
      return;
    }
    const breakdown = recordCountsByTable(bundle).map(([t, n]) => `${t}: ${n}`).join("\n");
    const ok = window.confirm(
      `Import ${total} records from "${bundle.shop_name}" into this shop?\n\n${breakdown}\n\n` +
      `This adds to whatever is already in this shop — it does not remove or overwrite existing data. This cannot be undone.`
    );
    if (!ok) return;

    setImporting(true);
    try {
      const result = await importBusinessData(businessId, bundle);
      const insertedTotal = Object.values(result.inserted).reduce((a, b) => a + b, 0);
      const skippedTotal = Object.values(result.skipped).reduce((a, b) => a + b, 0);
      toast.success(`Imported ${insertedTotal} records`, {
        description: skippedTotal > 0 ? `${skippedTotal} records were skipped (duplicate/invalid).` : "All records imported.",
        duration: 6000,
      });
      window.location.reload();
    } catch (err: any) {
      toast.error("Import failed partway through", { description: err.message });
    } finally {
      setImporting(false);
    }
  };

  useEffect(() => {
    if (!businessId) return;
    const fetchRate = async () => {
      const { data } = await (supabase.from("gold_rates" as any) as any)
        .select("*").eq("business_id", businessId)
        .order("rate_date", { ascending: false })
        .order("rate_time", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(1);
      if (data && data.length) setLatestRate(data[0]);
    };
    fetchRate();
    const handler = () => fetchRate();
    window.addEventListener("gold-rate-updated", handler);
    return () => window.removeEventListener("gold-rate-updated", handler);
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;

    const fetchStats = async () => {
      const [rawSalesRes, purchasesRes, expensesRes, customersRes, voidedIds] = await Promise.all([
        supabase.from("sales").select("id, invoice_number, customer_id, final_amount, paid_amount, created_at, repayment_date, tola_rate").eq("business_id", businessId),
        supabase.from("purchases").select("total_amount, paid_amount, created_at").eq("business_id", businessId),
        supabase.from("expenses").select("amount, date, created_at, category, description").eq("business_id", businessId),
        supabase.from("customers").select("id, name").eq("business_id", businessId),
        voidedSaleIds(businessId),
      ]);
      // Voided invoices stay on record but never count.
      const salesRes = { ...rawSalesRes, data: (rawSalesRes.data || []).filter((s: any) => !voidedIds.has(s.id)) };

      // ── Current month window (1st → today). Resets automatically on the 1st. ──
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const inThisMonth = (dateStr?: string) => dateStr ? new Date(dateStr) >= monthStart : false;

      const monthSales = (salesRes.data || []).filter((s: any) => inThisMonth(s.created_at));
      const monthPurchases = (purchasesRes.data || []).filter((p: any) => inThisMonth(p.created_at));
      // Expenses have their own user-picked `date` field, separate from
      // `created_at` (when the row happened to be saved) — filter by that,
      // same as the Expenses report does, so a backdated expense lands in
      // the month it's actually for.
      const monthExpensesAll = (expensesRes.data || []).filter((e: any) => inThisMonth(e.date || e.created_at));
      // Purchases → "Record Sale" stores its result as an expenses row too
      // (category="purchase_resale", amount=sold price, profit tucked into
      // a JSON description) — that's revenue on a resale, not a real
      // expense, so it's split out here rather than counted as one, same
      // as the Profit & Loss report.
      const monthExpenses = monthExpensesAll.filter((e: any) => e.category !== "purchase_resale");
      const monthResales = monthExpensesAll.filter((e: any) => e.category === "purchase_resale");

      const totalSales = monthSales.reduce((sum, s: any) => sum + Number(s.final_amount), 0);
      const totalPurchases = monthPurchases.reduce((sum, p: any) => sum + Number(p.total_amount), 0);
      const totalExpenses = monthExpenses.reduce((sum, e: any) => sum + Number(e.amount), 0);
      const resaleProfit = monthResales.reduce((sum, e: any) => {
        try { return sum + (JSON.parse(e.description || "{}").profit || 0); } catch { return sum; }
      }, 0);

      // Profit — same formula as the Profit & Loss report: sale margin (sale
      // price minus the gold cost basis of what was actually sold) + resale
      // profit, minus real expenses. NOT total sales minus total purchases
      // minus expenses — that conflates "bought inventory this month" with
      // "cost of what was sold this month" and swings wildly with buying activity.
      const saleIds = monthSales.map((s: any) => s.id);
      let costOfGoodsSold = 0;
      if (saleIds.length > 0) {
        const { data: items } = await (supabase.from("sale_items").select("sale_id, cost_weight, cost_price, quantity") as any).in("sale_id", saleIds);
        const saleById = new Map(monthSales.map((s: any) => [s.id, s]));
        const TOLA_IN_GRAMS = 11.664;
        costOfGoodsSold = (items || []).reduce((sum: number, it: any) => {
          const sale = saleById.get(it.sale_id);
          const tolaRate = Number(sale?.tola_rate) || 0;
          const qty = Number(it.quantity) || 1;
          if (Number(it.cost_weight) > 0 && tolaRate > 0) return sum + (Number(it.cost_weight) / TOLA_IN_GRAMS) * tolaRate * qty;
          if (Number(it.cost_price) > 0) return sum + Number(it.cost_price) * qty;
          return sum;
        }, 0);
      }
      const salesProfit = totalSales - costOfGoodsSold;
      const profit = salesProfit + resaleProfit - totalExpenses;

      // Receivable / Payable: FULL all-time totals (not month-limited)
      const receivable = (salesRes.data?.reduce((sum, s) => sum + (Number(s.final_amount) - Number(s.paid_amount)), 0)) || 0;
      const payable = (purchasesRes.data?.reduce((sum, p) => sum + (Number(p.total_amount) - Number(p.paid_amount)), 0)) || 0;

      setStats({
        sales: totalSales,
        purchases: totalPurchases,
        expenses: totalExpenses,
        profit,
        receivable,
        payable,
      });

      // Repayment due in next 2 days
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const cutoff = new Date(); cutoff.setDate(cutoff.getDate() + 2); cutoff.setHours(23, 59, 59, 999);
      const upcoming = (salesRes.data || []).filter((s: any) => {
        if (!s.repayment_date) return false;
        const rem = Number(s.final_amount) - Number(s.paid_amount);
        if (rem <= 0) return false;
        const d = new Date(s.repayment_date);
        return d >= today && d <= cutoff;
      }).map((s: any) => ({
        ...s,
        customer_name: customersRes.data?.find((c: any) => c.id === s.customer_id)?.name || "Walk-in",
        remaining: Number(s.final_amount) - Number(s.paid_amount),
      }));
      setDueSoon(upcoming);
      if (upcoming.length > 0) {
        const key = `repay-toast-${new Date().toDateString()}`;
        if (!sessionStorage.getItem(key)) {
          toast.warning(`${upcoming.length} customer repayment${upcoming.length > 1 ? "s" : ""} due in next 2 days`, {
            description: upcoming.slice(0, 3).map((u: any) => `${u.customer_name} • ${formatCurrency(u.remaining)}`).join("  |  "),
            duration: 6000,
          });
          sessionStorage.setItem(key, "1");
        }
      }

      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split("T")[0];
        const daySales = salesRes.data?.filter(s => (s as any).created_at?.startsWith(dateStr)).reduce((sum, s) => sum + Number(s.final_amount), 0) || 0;
        days.push({ day: d.toLocaleDateString("en", { weekday: "short" }), sales: daySales });
      }
      setChartData(days);
    };

    fetchStats();
  }, [businessId]);

  return (
    <AppLayout>
      <div className="space-y-6 animate-fade-in">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-1 border-b pb-4">
          <h1 className="text-4xl sm:text-5xl leading-none">{shopName || "Dashboard"}</h1>
          <p className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </header>

        <GlobalSearch />

        <Card className="border-amber-500/20 shadow-soft">
          <CardContent className="p-3 sm:p-4 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Database className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Shop Data Backup
              <span className="text-xs font-normal text-muted-foreground hidden sm:inline">— export everything, or import another shop's export into this one</span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="gap-2" onClick={handleExport} disabled={exporting}>
                <Download className="w-4 h-4" /> {exporting ? "Exporting…" : "Export Data"}
              </Button>
              <Button variant="outline" size="sm" className="gap-2" onClick={() => importInputRef.current?.click()} disabled={importing}>
                <Upload className="w-4 h-4" /> {importing ? "Importing…" : "Import Data"}
              </Button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportFile(file);
                  e.target.value = "";
                }}
              />
            </div>
          </CardContent>
        </Card>

        {latestRate && (
          <Card className="border-amber-500/40 bg-gradient-to-r from-amber-500/10 via-yellow-400/10 to-orange-500/10 shadow-soft">
            <CardContent className="p-3 sm:p-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-amber-400">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  Latest Gold Rate ({new Date(latestRate.rate_date).toLocaleDateString()}{latestRate.rate_time ? ` ${formatRateTime(latestRate.rate_time)}` : ""}{latestRate.rate_type ? ` — ${latestRate.rate_type}` : ""})
                </div>
                <div className="flex items-center gap-3 text-xs text-amber-700 dark:text-amber-400">
                  <SarafaCredit rate={latestRate} />
                  <button onClick={() => navigate("/gold-rates")} className="underline">Manage</button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs sm:text-sm">
                <div className="rounded-lg bg-amber-500/15 px-2 py-1.5"><div className="font-semibold">24K</div><div className="font-bold">{formatCurrency(latestRate.tola_24k)}</div></div>
                <div className="rounded-lg bg-amber-500/15 px-2 py-1.5"><div className="font-semibold">22K</div><div className="font-bold">{formatCurrency(latestRate.tola_22k)}</div></div>
                <div className="rounded-lg bg-amber-500/15 px-2 py-1.5"><div className="font-semibold">21K</div><div className="font-bold">{formatCurrency(latestRate.tola_21k)}</div></div>
                <div className="rounded-lg bg-amber-500/15 px-2 py-1.5"><div className="font-semibold">18K</div><div className="font-bold">{formatCurrency(latestRate.tola_18k)}</div></div>
                <div className="rounded-lg bg-slate-500/15 px-2 py-1.5"><div className="font-semibold">Silver</div><div className="font-bold">{formatCurrency(latestRate.silver_tola)}</div></div>
              </div>
            </CardContent>
          </Card>
        )}

        {dueSoon.length > 0 && (
          <Card className="border-amber-500/40 bg-gradient-to-r from-amber-500/10 to-transparent shadow-soft">
            <CardContent className="p-3 sm:p-4 flex items-start gap-3">
              <div className="p-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
                <BellRing className="w-5 h-5 animate-pulse" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-semibold text-sm">Upcoming repayments</p>
                  <span className="text-[10px] sm:text-xs px-2 py-0.5 rounded-full bg-amber-500 text-amber-950 font-bold">
                    {dueSoon.length} due in 2 days
                  </span>
                </div>
                <ul className="mt-2 space-y-1">
                  {dueSoon.map((s) => (
                    <li
                      key={s.id}
                      onClick={() => navigate(`/sales/${s.id}`)}
                      className="text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 px-2 py-1.5 rounded hover:bg-amber-500/10 cursor-pointer border border-transparent hover:border-amber-500/30 transition-colors"
                    >
                      <span className="truncate"><strong>{s.customer_name}</strong> — {s.invoice_number}</span>
                      <span className="text-amber-700 dark:text-amber-400 font-semibold whitespace-nowrap">
                        {formatCurrency(s.remaining)} • {new Date(s.repayment_date).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {(() => {
            const monthLabel = `1 ${new Date().toLocaleDateString("en", { month: "short" })} → ${new Date().getDate()} ${new Date().toLocaleDateString("en", { month: "short" })}`;
            return (
              <>
                <StatCard title="Total Sales" value={formatCurrency(stats.sales)} subtitle={monthLabel} icon={ShoppingCart} gradient="gold" onClick={() => navigate("/sales")} />
                <StatCard title="Purchases" value={formatCurrency(stats.purchases)} subtitle={monthLabel} icon={Receipt} gradient="purple" onClick={() => navigate("/purchases")} />
                <StatCard title="Expenses" value={formatCurrency(stats.expenses)} subtitle={monthLabel} icon={Wallet} gradient="red" onClick={() => navigate("/expenses")} />
                <StatCard title="Profit/Loss" value={formatCurrency(stats.profit)} subtitle={monthLabel} icon={stats.profit >= 0 ? TrendingUp : TrendingDown} trend={stats.profit >= 0 ? "up" : "down"} gradient={stats.profit >= 0 ? "green" : "red"} onClick={() => navigate("/reports/profit-loss")} />
                <StatCard title="To Receive" value={formatCurrency(stats.receivable)} subtitle="All-time • From customers" icon={ArrowDownCircle} gradient="teal" onClick={() => navigate("/reports/receivables")} />
                <StatCard title="To Pay" value={formatCurrency(stats.payable)} subtitle="All-time • To suppliers" icon={ArrowUpCircle} gradient="amber" onClick={() => navigate("/reports/payables")} />
              </>
            );
          })()}
        </div>

        <Card className="border-amber-500/20 shadow-soft overflow-hidden">
          <CardHeader className="bg-gradient-to-r from-amber-500/10 to-transparent border-b border-amber-500/10">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span className="w-1.5 h-5 rounded-full bg-gradient-gold" />
              Sales Overview (Last 7 Days)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="day" className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip formatter={(value: number) => formatCurrency(value)} />
                <defs>
                  <linearGradient id="goldBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(45 100% 60%)" />
                    <stop offset="100%" stopColor="hsl(28 90% 45%)" />
                  </linearGradient>
                </defs>
                <Bar dataKey="sales" fill="url(#goldBar)" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};

export default Dashboard;
