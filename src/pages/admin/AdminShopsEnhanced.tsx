import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import DataTable from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { Trash2, Pencil, KeyRound, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
  approved: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200",
  rejected: "bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200",
};
const STATUS_LABEL: Record<string, string> = { pending: "Waiting", approved: "Approved", rejected: "Rejected" };
const FILTERS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Waiting" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];
import { adminResetPassword } from "@/lib/adminApi";

const AdminShopsEnhanced = () => {
  const [shops, setShops] = useState<any[]>([]);
  const [selectedShop, setSelectedShop] = useState<any>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [filter, setFilter] = useState("all");
  const { toast } = useToast();

  const handleResetPassword = async () => {
    if (!selectedShop?.user_id || !newPassword || newPassword.length < 6) {
      toast({ title: "Error", description: "Enter a password with at least 6 characters", variant: "destructive" });
      return;
    }
    const { error } = await adminResetPassword(selectedShop.user_id, newPassword);
    if (error) {
      toast({ title: "Error", description: error, variant: "destructive" });
      return;
    }
    toast({ title: `Password reset for ${selectedShop.shop_name}` });
    setPasswordOpen(false);
    setNewPassword("");
  };

  const fetchShops = async () => {
    const { data } = await supabase
      .from("businesses")
      .select("*")
      .order("created_at", { ascending: false });

    // Attach the login email for each shop (profiles.user_id -> businesses.user_id)
    const { data: profiles } = await supabase.from("profiles").select("user_id, email");
    const withEmail = (data || []).map((shop: any) => ({
      ...shop,
      login_email: profiles?.find((p: any) => p.user_id === shop.user_id)?.email || "-",
    }));
    setShops(withEmail);
  };

  useEffect(() => {
    fetchShops();
  }, []);

  const updateStatus = async (id: string, status: string) => {
    const { error } = await supabase
      .from("businesses")
      .update({ status })
      .eq("id", id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: `Shop ${status}` });
    fetchShops();
  };

  const updateShop = async () => {
    if (!selectedShop) return;
    const { error } = await supabase
      .from("businesses")
      .update({
        shop_name: editForm.shop_name,
        owner_name: editForm.owner_name,
        phone: editForm.phone,
        address: editForm.address,
      })
      .eq("id", selectedShop.id);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Shop updated successfully" });
    setEditOpen(false);
    fetchShops();
  };

  const deleteShop = async (shopId: string, shopName: string) => {
    if (!confirm(`Are you sure you want to delete ${shopName}? This action cannot be undone.`)) {
      return;
    }

    const { error } = await supabase
      .from("businesses")
      .delete()
      .eq("id", shopId);

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Shop deleted successfully", variant: "destructive" });
    fetchShops();
  };

  const openEdit = (shop: any) => {
    setSelectedShop(shop);
    setEditForm({
      shop_name: shop.shop_name,
      owner_name: shop.owner_name,
      phone: shop.phone || "",
      address: shop.address || "",
    });
    setEditOpen(true);
  };

  const columns = [
    { key: "shop_name", label: "Shop Name" },
    { key: "owner_name", label: "Owner" },
    { key: "login_email", label: "Login Email" },
    { key: "phone", label: "Phone" },
    {
      key: "status",
      label: "Status",
      render: (v: string) => (
        <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLES[v] || "bg-muted text-muted-foreground")}>
          {STATUS_LABEL[v] || v}
        </span>
      ),
    },
    { key: "created_at", label: "Registered", render: (v: string) => new Date(v).toLocaleDateString() },
    {
      key: "id",
      label: "Actions",
      render: (_: any, row: any) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {row.status !== "approved" && (
            <Button size="sm" className="h-8 gap-1" onClick={() => updateStatus(row.id, "approved")}>
              <Check className="w-3.5 h-3.5" /> Approve
            </Button>
          )}
          {row.status === "pending" && (
            <Button size="sm" variant="outline" className="h-8 gap-1 text-destructive hover:text-destructive" onClick={() => updateStatus(row.id, "rejected")}>
              <X className="w-3.5 h-3.5" /> Reject
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-8 w-8" title="Edit shop" aria-label={`Edit ${row.shop_name}`} onClick={() => openEdit(row)}>
            <Pencil className="w-4 h-4" />
          </Button>
          <Button
            size="icon" variant="ghost" className="h-8 w-8" disabled={!row.user_id}
            title="Reset owner password" aria-label={`Reset password for ${row.shop_name}`}
            onClick={() => { setSelectedShop(row); setNewPassword(""); setPasswordOpen(true); }}
          >
            <KeyRound className="w-4 h-4" />
          </Button>
          {row.status === "approved" && (
            <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={() => updateStatus(row.id, "rejected")}>
              Suspend
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" title="Delete shop" aria-label={`Delete ${row.shop_name}`} onClick={() => deleteShop(row.id, row.shop_name)}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <AppLayout>
      <div className="space-y-5">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-4xl">Shops</h1>
            <p className="text-sm text-muted-foreground mt-1">Approve sign-ups, edit shop details and reset owner passwords.</p>
          </div>
          <div role="tablist" aria-label="Filter by status" className="inline-flex rounded-md border bg-card p-0.5 self-start sm:self-auto">
            {FILTERS.map(f => {
              const count = f.key === "all" ? shops.length : shops.filter(s => s.status === f.key).length;
              return (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    filter === f.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {f.label} <span className="tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>
        </header>

        {/* Edit Shop Dialog */}
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Shop</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <Input
                placeholder="Shop Name"
                value={editForm.shop_name || ""}
                onChange={(e) => setEditForm({ ...editForm, shop_name: e.target.value })}
              />
              <Input
                placeholder="Owner Name"
                value={editForm.owner_name || ""}
                onChange={(e) => setEditForm({ ...editForm, owner_name: e.target.value })}
              />
              <Input
                placeholder="Phone"
                value={editForm.phone || ""}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
              <Textarea
                placeholder="Address"
                value={editForm.address || ""}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              />
              <Button className="w-full" onClick={updateShop}>
                Save Changes
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Reset Password Dialog */}
        <Dialog open={passwordOpen} onOpenChange={setPasswordOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset password for {selectedShop?.shop_name}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Login Email: {selectedShop?.login_email}
              </p>
              <Input
                type="password"
                placeholder="New Password (min 6 characters)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Button className="w-full" onClick={handleResetPassword}>
                Reset Password
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <DataTable columns={columns} data={filter === "all" ? shops : shops.filter(s => s.status === filter)} />
      </div>
    </AppLayout>
  );
};

export default AdminShopsEnhanced;
