import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import AppLayout from "@/components/layout/AppLayout";
import DataTable from "@/components/shared/DataTable";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { ShieldCheck, RotateCcw, CheckCircle2 } from "lucide-react";

// Friendly names for the tables an entry can be deleted from.
const MODULE: Record<string, string> = {
  sales: "Sale", purchases: "Purchase", customers: "Customer", suppliers: "Supplier",
  employees: "Employee", categories: "Category", products: "Product", expenses: "Expense",
  payments: "Payment", ledger_entries: "Ledger entry", salaries: "Salary", gold_rates: "Gold rate",
  chart_of_accounts: "Account", karigars: "Karigar", job_cards: "Job card", custom_orders: "Custom order",
  customer_ledger: "Customer ledger", employee_ledger: "Employee ledger", karigar_ledger: "Karigar ledger",
};

// Plain records that can safely come back. Financial rows (expense, payment,
// ledger, purchase, salary) changed stock/ledger too, so they must be re-entered.
const RESTORABLE = new Set(["products", "customers", "suppliers", "employees", "karigars", "categories", "gold_rates", "chart_of_accounts"]);

const ROLE: Record<string, string> = { super_admin: "Super admin", business_admin: "Shop owner", staff: "Staff" };

const money = (v: any) => (v === undefined || v === null || v === "" ? "" : formatCurrency(Number(v)));

/** One-line description of what the deleted/voided record was. */
const summarize = (table: string, r: Record<string, any>): string => {
  switch (table) {
    case "sales": return [r.invoice_number, money(r.final_amount)].filter(Boolean).join(" · ");
    case "purchases": return [r.invoice_number, money(r.total_amount)].filter(Boolean).join(" · ");
    case "expenses": return [r.description || r.category, money(r.amount)].filter(Boolean).join(" · ");
    case "payments": return [money(r.amount), r.payment_method, r.notes].filter(Boolean).join(" · ");
    case "ledger_entries":
      return [r.description, Number(r.debit) ? `Dr ${money(r.debit)}` : "", Number(r.credit) ? `Cr ${money(r.credit)}` : ""].filter(Boolean).join(" · ");
    case "gold_rates": return [r.rate_date, r.tola_24k ? `24K ${money(r.tola_24k)}` : ""].filter(Boolean).join(" · ");
    case "salaries": return [r.month, money(r.amount ?? r.net_salary)].filter(Boolean).join(" · ");
    default: return r.name || r.product_name || r.title || r.invoice_number || r.description || r.code || "—";
  }
};

const fmtValue = (v: any) => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

const AuditLog = () => {
  const { role } = useAuth();
  const isSuper = role === "super_admin";
  const [rows, setRows] = useState<any[]>([]);
  const [shops, setShops] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [action, setAction] = useState("all");
  const [module, setModule] = useState("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<any>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { toast } = useToast();

  const restore = async (row: any) => {
    if (!window.confirm(`"${row.summary}" ko wapas laana hai?\n\nYe ${MODULE[row.table_name] || row.table_name} bilkul waisa hi wapas aa jayega jaisa delete se pehle tha.`)) return;
    setBusyId(row.id);
    const { error } = await (supabase.rpc as any)("restore_from_audit", { p_log_id: row.id });
    setBusyId(null);
    if (error) {
      const missing = error.code === "PGRST202" || error.code === "42883";
      toast({
        title: "Restore nahi hua",
        description: missing ? "Supabase SQL Editor mein migration 20261219000004_audit_restore.sql chalayein." : error.message,
        variant: "destructive",
      });
      return;
    }
    const now = new Date().toISOString();
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, restored_at: now } : r)));
    setOpen((o: any) => (o && o.id === row.id ? { ...o, restored_at: now } : o));
    toast({ title: "Wapas aa gaya", description: `${row.summary} restore ho gaya.` });
  };

  const RestoreCell = ({ row }: { row: any }) => {
    if (row.action !== "delete") return <span className="text-xs text-muted-foreground">—</span>;
    if (row.restored_at) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-success whitespace-nowrap" title={new Date(row.restored_at).toLocaleString()}>
          <CheckCircle2 className="w-3.5 h-3.5" /> Restored
        </span>
      );
    }
    if (!RESTORABLE.has(row.table_name)) {
      return <span className="text-xs text-muted-foreground whitespace-nowrap" title="Is ka hisaab bhi badla tha, is liye dobara entry karein">Dobara entry karein</span>;
    }
    return (
      <Button
        size="sm"
        variant="outline"
        className="gap-1.5 h-8"
        disabled={busyId === row.id}
        onClick={(e) => { e.stopPropagation(); restore(row); }}
      >
        <RotateCcw className="w-3.5 h-3.5" /> {busyId === row.id ? "…" : "Restore"}
      </Button>
    );
  };

  useEffect(() => {
    (async () => {
      // RLS returns only what this user may see: own shop for the owner,
      // every shop for the super admin.
      const { data, error } = await (supabase.from("audit_log" as any) as any)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(2000);
      if (error) setMissing(true);
      setRows(data || []);
      if (isSuper) {
        const { data: biz } = await supabase.from("businesses").select("id, shop_name");
        setShops(Object.fromEntries((biz || []).map((b: any) => [b.id, b.shop_name])));
      }
      setLoading(false);
    })();
  }, [isSuper]);

  const modules = useMemo(() => Array.from(new Set(rows.map((r) => r.table_name))).sort(), [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => action === "all" || r.action === action)
      .filter((r) => module === "all" || r.table_name === module)
      .map((r) => ({ ...r, summary: summarize(r.table_name, r.record || {}), shop: shops[r.business_id] || "" }))
      .filter((r) => !q || [r.summary, r.reason, r.actor_name, r.actor_email, r.shop].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [rows, action, module, search, shops]);

  const columns = [
    // First column so it is visible on phones without scrolling sideways.
    { key: "restored_at", label: "Restore", render: (_: any, r: any) => <RestoreCell row={r} /> },
    { key: "created_at", label: "Kab", render: (v: string) => (
      <span className="whitespace-nowrap tabular-nums">{new Date(v).toLocaleString()}</span>
    ) },
    { key: "action", label: "Kya hua", render: (v: string) => (
      <span className={v === "void"
        ? "inline-flex rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400"
        : "inline-flex rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive"}>
        {v === "void" ? "Voided" : "Deleted"}
      </span>
    ) },
    { key: "table_name", label: "Module", render: (v: string) => MODULE[v] || v },
    { key: "summary", label: "Entry", render: (v: string) => <span className="font-medium">{v}</span> },
    { key: "actor_name", label: "Kis ne", render: (_: any, r: any) => (
      <div className="leading-tight">
        <p className="font-medium">{r.actor_name || r.actor_email || "Unknown"}</p>
        <p className="text-xs text-muted-foreground">{[ROLE[r.actor_role] || r.actor_role, r.actor_name ? r.actor_email : ""].filter(Boolean).join(" · ")}</p>
      </div>
    ) },
    { key: "reason", label: "Kyun", render: (v: string) => v
      ? <span className="whitespace-pre-wrap">{v}</span>
      : <span className="text-muted-foreground italic">wajah nahi likhi</span> },
    ...(isSuper ? [{ key: "shop", label: "Shop", render: (v: string) => v || "—" }] : []),
  ];

  return (
    <AppLayout>
      <div className="space-y-5 animate-fade-in">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-7 h-7 text-bullion mt-1 shrink-0" />
          <div>
            <h1 className="text-3xl">Audit log</h1>
            <p className="text-sm text-muted-foreground">
              Har delete aur void ki gayi entry: kis ne, kab, kyun, aur poora record. Sirf {isSuper ? "super admin" : "shop owner"} dekh sakta hai.
            </p>
          </div>
        </div>

        {missing && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            Audit log abhi database mein nahi hai. Supabase SQL Editor mein migration
            <code className="mx-1">20261219000003_audit_log.sql</code> chalayein.
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Input className="w-full sm:w-72" placeholder="Search: naam, wajah, user…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Sab actions</SelectItem>
              <SelectItem value="delete">Deleted</SelectItem>
              <SelectItem value="void">Voided</SelectItem>
            </SelectContent>
          </Select>
          <Select value={module} onValueChange={setModule}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Sab modules</SelectItem>
              {modules.map((m) => <SelectItem key={m} value={m}>{MODULE[m] || m}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="self-center text-sm text-muted-foreground ml-auto">{loading ? "Loading…" : `${shown.length} entries`}</p>
        </div>

        <DataTable columns={columns} data={shown} onRowClick={setOpen} pageSize={50} />

        <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
            {open && (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {open.action === "void" ? "Voided" : "Deleted"} {MODULE[open.table_name] || open.table_name}: {open.summary}
                  </DialogTitle>
                </DialogHeader>
                <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">Kab</dt><dd>{new Date(open.created_at).toLocaleString()}</dd>
                  <dt className="text-muted-foreground">Kis ne</dt>
                  <dd>{open.actor_name || "—"} · {open.actor_email || "—"} · {ROLE[open.actor_role] || open.actor_role || "—"}</dd>
                  <dt className="text-muted-foreground">Kyun</dt><dd className="whitespace-pre-wrap">{open.reason || "—"}</dd>
                  {isSuper && (<><dt className="text-muted-foreground">Shop</dt><dd>{open.shop || "—"}</dd></>)}
                </dl>
                {open.action === "delete" && (
                  <div className="mt-3"><RestoreCell row={open} /></div>
                )}
                <p className="mt-4 mb-1 text-sm font-semibold">Poora record (jaisa delete/void se pehle tha)</p>
                <div className="rounded-md border divide-y text-sm">
                  {Object.entries(open.record || {}).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[10rem_1fr] gap-3 px-3 py-1.5">
                      <span className="text-muted-foreground break-all">{k}</span>
                      <span className="break-all tabular-nums">{fmtValue(v)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
};

export default AuditLog;
