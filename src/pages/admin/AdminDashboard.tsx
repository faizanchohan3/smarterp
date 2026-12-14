import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Check, X, Phone, Mail, Store } from "lucide-react";

const daysAgo = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

const AdminDashboard = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [shops, setShops] = useState<any[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    const [{ data: businesses }, { data: profiles }, { count }] = await Promise.all([
      supabase.from("businesses").select("*").order("created_at", { ascending: false }),
      // profiles.email exists in the DB but not in the generated types
      (supabase.from("profiles") as any).select("user_id, email"),
      supabase.from("profiles").select("user_id", { count: "exact", head: true }),
    ]);
    setShops((businesses || []).map((b: any) => ({
      ...b,
      login_email: profiles?.find((p: any) => p.user_id === b.user_id)?.email || null,
    })));
    setTotalUsers(count || 0);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const setStatus = async (shop: any, status: "approved" | "rejected") => {
    setBusyId(shop.id);
    const { error } = await supabase.from("businesses").update({ status }).eq("id", shop.id);
    setBusyId(null);
    if (error) {
      toast({ title: "Couldn't update shop", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: `${shop.shop_name} ${status}` });
    load();
  };

  const pending = shops.filter(s => s.status === "pending");
  const approved = shops.filter(s => s.status === "approved");
  const recent = approved.slice(0, 5);

  const figures = [
    { label: "Waiting for approval", value: pending.length },
    { label: "Approved shops", value: approved.length },
    { label: "All shops", value: shops.length },
    { label: "Users", value: totalUsers },
  ];

  return (
    <AppLayout>
      <div className="space-y-8">
        <header className="space-y-4">
          <h1 className="text-4xl">Overview</h1>
          <dl className="grid grid-cols-2 sm:grid-cols-4 rounded-lg border bg-card shadow-soft">
            {figures.map((f, i) => (
              <div key={f.label} className={`px-4 py-3 ${["", "border-l", "border-t sm:border-t-0 sm:border-l", "border-l border-t sm:border-t-0"][i]}`}>
                <dt className="text-sm text-muted-foreground">{f.label}</dt>
                <dd className={`text-2xl font-semibold tabular-nums ${i === 0 && f.value > 0 ? "text-warning" : ""}`}>
                  {loading ? "–" : f.value}
                </dd>
              </div>
            ))}
          </dl>
        </header>

        <section aria-labelledby="queue-title" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="queue-title" className="font-display text-2xl font-bold">Approval queue</h2>
            <button onClick={() => navigate("/admin/shops")} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
              Manage all shops
            </button>
          </div>

          {!loading && pending.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-card/60 px-5 py-8 text-center">
              <p className="font-medium">No shops are waiting.</p>
              <p className="text-sm text-muted-foreground mt-1">New sign-ups show up here so you can approve them.</p>
            </div>
          ) : (
            <ul className="rounded-lg border bg-card shadow-soft divide-y">
              {pending.map(shop => (
                <li key={shop.id} className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span className="mt-0.5 p-2 rounded-md bg-bullion-pale text-[hsl(43_59%_30%)] dark:text-bullion shrink-0">
                      <Store className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-xl font-bold leading-tight truncate">{shop.shop_name || "Unnamed shop"}</p>
                      <p className="text-sm text-muted-foreground">
                        {shop.owner_name || "Owner not given"}, signed up {daysAgo(shop.created_at)}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                        {shop.login_email && <span className="inline-flex items-center gap-1"><Mail className="w-3 h-3" />{shop.login_email}</span>}
                        {shop.phone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" />{shop.phone}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 sm:shrink-0">
                    <Button size="sm" className="gap-1.5 flex-1 sm:flex-none" disabled={busyId === shop.id} onClick={() => setStatus(shop, "approved")}>
                      <Check className="w-4 h-4" /> Approve
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none text-destructive hover:text-destructive" disabled={busyId === shop.id} onClick={() => setStatus(shop, "rejected")}>
                      <X className="w-4 h-4" /> Reject
                    </Button>
                  </div>
                </li>
              ))}
              {loading && <li className="px-4 py-6 text-sm text-muted-foreground">Loading shops…</li>}
            </ul>
          )}
        </section>

        {recent.length > 0 && (
          <section aria-labelledby="recent-title" className="space-y-3">
            <h2 id="recent-title" className="font-display text-2xl font-bold">Recently approved</h2>
            <ul className="rounded-lg border bg-card divide-y">
              {recent.map(shop => (
                <li key={shop.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="font-medium truncate">{shop.shop_name}</span>
                  <span className="text-muted-foreground shrink-0">{shop.owner_name}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </AppLayout>
  );
};

export default AdminDashboard;
