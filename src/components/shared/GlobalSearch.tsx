import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  Search, Loader2, X, ShoppingCart, Truck, Package, Users, Building2, Hammer, UserCog, ClipboardList,
  type LucideIcon,
} from "lucide-react";

interface Hit {
  key: string;
  group: string;
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  tag?: string;
  path: string;
}

// PostgREST `or(...)` filters break on commas/parentheses; wildcards are ours to add.
const clean = (s: string) => s.replace(/[,()%*"\\]/g, " ").replace(/\s+/g, " ").trim();

const dateOf = (iso?: string) => (iso ? new Date(iso).toLocaleDateString() : "");

/**
 * One search box for the whole shop: invoice numbers, products (name/serial),
 * customers & suppliers (name/phone), purchases, karigars, staff, custom orders.
 * Each table is queried in the database (this shop only, 5 hits each).
 */
const GlobalSearch = ({ className, autoFocus }: { className?: string; autoFocus?: boolean }) => {
  const { businessId } = useAuth();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const runId = useRef(0);

  useEffect(() => {
    const q = clean(text);
    if (!businessId || q.length < 2) { setHits([]); setLoading(false); return; }
    const id = ++runId.current;
    setLoading(true);

    const timer = setTimeout(async () => {
      const like = `%${q}%`;
      const t = (name: string) => (supabase.from(name as any) as any);
      const safe = async (p: PromiseLike<any>) => { try { const r = await p; return r.error ? [] : (r.data || []); } catch { return []; } };

      const [sales, purchases, products, customers, suppliers, karigars, employees, orders] = await Promise.all([
        safe(t("sales").select("id, invoice_number, final_amount, created_at, customer_id, voided_at").eq("business_id", businessId).ilike("invoice_number", like).order("created_at", { ascending: false }).limit(5)),
        safe(t("purchases").select("id, invoice_number, total_amount, created_at").eq("business_id", businessId).ilike("invoice_number", like).order("created_at", { ascending: false }).limit(5)),
        safe(t("products").select("id, name, serial_number, stock_quantity, purity_karat").eq("business_id", businessId).or(`name.ilike."${like}",serial_number.ilike."${like}"`).limit(5)),
        safe(t("customers").select("id, name, phone").eq("business_id", businessId).or(`name.ilike."${like}",phone.ilike."${like}"`).limit(5)),
        safe(t("suppliers").select("id, name, phone").eq("business_id", businessId).or(`name.ilike."${like}",phone.ilike."${like}"`).limit(5)),
        safe(t("karigars").select("id, name, phone, specialty").eq("business_id", businessId).or(`name.ilike."${like}",phone.ilike."${like}"`).limit(5)),
        safe(t("employees").select("id, full_name, phone, position").eq("business_id", businessId).or(`full_name.ilike."${like}",phone.ilike."${like}"`).limit(5)),
        safe(t("custom_orders").select("id, order_number, description, status").eq("business_id", businessId).or(`order_number.ilike."${like}",description.ilike."${like}"`).limit(5)),
      ]);
      if (id !== runId.current) return; // a newer search already started

      const enc = encodeURIComponent;
      const next: Hit[] = [
        ...sales.map((s: any) => ({
          key: `s-${s.id}`, group: "Sales", icon: ShoppingCart, title: s.invoice_number || "Sale",
          subtitle: [formatCurrency(Number(s.final_amount || 0)), dateOf(s.created_at)].filter(Boolean).join(" · "),
          tag: s.voided_at ? "Voided" : undefined, path: `/sales/${s.id}`,
        })),
        ...purchases.map((p: any) => ({
          key: `p-${p.id}`, group: "Purchases", icon: Truck, title: p.invoice_number || "Purchase",
          subtitle: [formatCurrency(Number(p.total_amount || 0)), dateOf(p.created_at)].filter(Boolean).join(" · "),
          path: `/purchases?q=${enc(p.invoice_number || q)}`,
        })),
        ...products.map((p: any) => ({
          key: `pr-${p.id}`, group: "Products", icon: Package, title: p.name,
          subtitle: [p.serial_number && `#${p.serial_number}`, p.purity_karat && `${p.purity_karat}K`, `Stock ${Number(p.stock_quantity || 0)}`].filter(Boolean).join(" · "),
          tag: Number(p.stock_quantity) <= 0 ? "Sold" : undefined,
          path: `/products?q=${enc(p.serial_number || p.name)}`,
        })),
        ...customers.map((c: any) => ({ key: `c-${c.id}`, group: "Customers", icon: Users, title: c.name, subtitle: c.phone, path: `/customers/${c.id}` })),
        ...suppliers.map((c: any) => ({ key: `su-${c.id}`, group: "Suppliers", icon: Building2, title: c.name, subtitle: c.phone, path: `/suppliers/${c.id}` })),
        ...orders.map((o: any) => ({
          key: `o-${o.id}`, group: "Custom orders", icon: ClipboardList, title: o.order_number || "Order",
          subtitle: [o.description, o.status].filter(Boolean).join(" · "), path: `/custom-orders/${o.id}`,
        })),
        ...karigars.map((k: any) => ({ key: `k-${k.id}`, group: "Karigars", icon: Hammer, title: k.name, subtitle: [k.phone, k.specialty].filter(Boolean).join(" · "), path: `/karigars/${k.id}` })),
        ...employees.map((e: any) => ({ key: `e-${e.id}`, group: "Employees", icon: UserCog, title: e.full_name, subtitle: [e.phone, e.position].filter(Boolean).join(" · "), path: `/employees/${e.id}` })),
      ];
      setHits(next);
      setActive(0);
      setLoading(false);
    }, 250);

    return () => clearTimeout(timer);
  }, [text, businessId]);

  // Close when clicking outside.
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const go = (hit: Hit) => { setOpen(false); setText(""); navigate(hit.path); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && hits[active]) { e.preventDefault(); go(hits[active]); }
    else if (e.key === "Escape") { setOpen(false); }
  };

  const q = clean(text);
  const showPanel = open && q.length >= 2;

  return (
    <div ref={boxRef} className={cn("relative print:hidden", className)}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="search"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search: invoice #, product, serial, customer, phone…"
          aria-label="Search everything"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="global-search-results"
          className="w-full h-11 rounded-lg border border-input bg-card pl-9 pr-9 text-sm shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
        />
        {loading ? (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
        ) : text ? (
          <button type="button" aria-label="Clear search" onClick={() => { setText(""); setHits([]); }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {showPanel && (
        <div id="global-search-results" role="listbox"
          className="absolute z-50 mt-1 w-full max-h-[60vh] overflow-y-auto rounded-lg border bg-popover text-popover-foreground shadow-lg">
          {!loading && hits.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">"{q}" se kuch nahi mila</p>
          ) : (
            hits.map((h, i) => (
              <div key={h.key}>
                {(i === 0 || hits[i - 1].group !== h.group) && (
                  <p className="px-3 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{h.group}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(h)}
                  className={cn("w-full flex items-center gap-3 px-3 py-2 text-left", i === active && "bg-accent")}
                >
                  <h.icon className="w-4 h-4 shrink-0 text-bullion" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{h.title}</span>
                    {h.subtitle && <span className="block truncate text-xs text-muted-foreground tabular-nums">{h.subtitle}</span>}
                  </span>
                  {h.tag && <span className="shrink-0 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">{h.tag}</span>}
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
