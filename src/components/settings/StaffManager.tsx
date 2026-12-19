import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Users, UserPlus, KeyRound, Trash2, Loader2, Eye, EyeOff } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addStaff, listStaff, removeStaff, resetStaffPassword, setStaffRole, type StaffMember, type TeamRole } from "@/lib/staffApi";

const ROLE_INFO: Record<TeamRole, { label: string; help: string }> = {
  staff: { label: "Staff", help: "Rozana kaam: sales, products, purchases. Audit log, staff aur shop settings nahi." },
  business_admin: { label: "Manager", help: "Owner jaisi ijazat: Audit log, staff banana, shop settings." },
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : "—");

/**
 * Shop owner's staff logins: add, reset password, remove. Staff log in with
 * the email/password given here and work inside this shop. Owner-only: the
 * server re-checks ownership on every call.
 */
const StaffManager = () => {
  const { toast } = useToast();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [form, setForm] = useState<{ name: string; email: string; password: string; role: TeamRole }>({ name: "", email: "", password: "", role: "staff" });
  const [showPw, setShowPw] = useState(false);
  const [adding, setAdding] = useState(false);

  const [pwTarget, setPwTarget] = useState<StaffMember | null>(null);
  const [newPw, setNewPw] = useState("");
  const [removeTarget, setRemoveTarget] = useState<StaffMember | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    const res = await listStaff();
    setLoadError(res.error || null);
    setStaff(res.staff || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const add = async () => {
    setAdding(true);
    const res = await addStaff(form.name.trim(), form.email.trim(), form.password, form.role);
    setAdding(false);
    if (res.error) {
      toast({ title: "Staff add nahi hua", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title: `${form.name.trim()} ${ROLE_INFO[form.role].label} ban gaye`,
      description: `Login: ${form.email.trim().toLowerCase()} aur jo password aap ne rakha. Ye unhein bata dein.`,
    });
    setForm({ name: "", email: "", password: "", role: "staff" });
    load();
  };

  const savePassword = async () => {
    if (!pwTarget) return;
    setBusy(true);
    const res = await resetStaffPassword(pwTarget.user_id, newPw);
    setBusy(false);
    if (res.error) {
      toast({ title: "Password nahi badla", description: res.error, variant: "destructive" });
      return;
    }
    toast({ title: "Password badal gaya", description: `${pwTarget.full_name || pwTarget.email} ab naye password se login karein.` });
    setPwTarget(null);
    setNewPw("");
  };

  const changeRole = async (s: StaffMember, role: TeamRole) => {
    if (role === s.role) return;
    setStaff((list) => list.map((x) => (x.user_id === s.user_id ? { ...x, role } : x)));
    const res = await setStaffRole(s.user_id, role);
    if (res.error) {
      toast({ title: "Role nahi badla", description: res.error, variant: "destructive" });
      load();
      return;
    }
    toast({ title: "Role badal gaya", description: `${s.full_name || s.email} ab ${ROLE_INFO[role].label} hain. Agli dafa login/refresh par lagu hoga.` });
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    setBusy(true);
    const res = await removeStaff(removeTarget.user_id);
    setBusy(false);
    if (res.error) {
      toast({ title: "Staff nahi hata", description: res.error, variant: "destructive" });
      return;
    }
    toast({ title: "Staff hata diya", description: `${removeTarget.full_name || removeTarget.email} ab login nahi kar sakte.` });
    setRemoveTarget(null);
    load();
  };

  const formOk = form.name.trim() && /\S+@\S+\.\S+/.test(form.email.trim()) && form.password.length >= 6;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" />
          Staff / Users (roles)
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Har bande ka alag login banayein aur role dein. Staff rozana kaam karta hai; Manager ko owner jaisi ijazat milti hai (Audit log, staff, settings).
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Add staff */}
        <div className="rounded-lg border p-3 space-y-3">
          <p className="text-sm font-medium flex items-center gap-2"><UserPlus className="w-4 h-4" /> Naya staff</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="staff-name" className="text-sm">Naam</Label>
              <Input id="staff-name" placeholder="Masalan: Ali" value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-email" className="text-sm">Login email</Label>
              <Input id="staff-email" type="email" placeholder="ali@example.com" value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-pw" className="text-sm">Password</Label>
              <div className="relative">
                <Input id="staff-pw" type={showPw ? "text" : "password"} placeholder="Kam az kam 6 characters"
                  value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  autoComplete="new-password" className="pr-9" />
                <button type="button" onClick={() => setShowPw((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={showPw ? "Hide password" : "Show password"}>
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm((f) => ({ ...f, role: v as TeamRole }))}>
                <SelectTrigger aria-label="Role"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="staff">Staff</SelectItem>
                  <SelectItem value="business_admin">Manager</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{ROLE_INFO[form.role].label}: {ROLE_INFO[form.role].help}</p>
          <Button type="button" className="gap-2" onClick={add} disabled={!formOk || adding}>
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            Add staff
          </Button>
        </div>

        {/* Staff list */}
        <div>
          <p className="text-sm font-medium mb-2">Aap ki team</p>
          {loading ? (
            <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
          ) : loadError ? (
            <p className="text-sm text-destructive">{loadError}</p>
          ) : staff.length === 0 ? (
            <p className="text-sm text-muted-foreground">Abhi koi staff nahi. Upar se add karein.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {staff.map((s) => (
                <li key={s.user_id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{s.full_name || "—"}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {s.email} · Bana: {when(s.created_at)} · Aakhri login: {when(s.last_sign_in_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <Select value={s.role} onValueChange={(v) => changeRole(s, v as TeamRole)}>
                      <SelectTrigger className="h-8 w-28" aria-label={`Role of ${s.full_name || s.email}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="staff">Staff</SelectItem>
                        <SelectItem value="business_admin">Manager</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { setPwTarget(s); setNewPw(""); }}>
                      <KeyRound className="w-3.5 h-3.5" /> Password
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setRemoveTarget(s)}>
                      <Trash2 className="w-3.5 h-3.5" /> Hatayein
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>

      {/* Reset password */}
      <Dialog open={!!pwTarget} onOpenChange={(o) => { if (!o && !busy) setPwTarget(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Naya password: {pwTarget?.full_name || pwTarget?.email}</DialogTitle>
            <DialogDescription>Naya password rakh kar staff ko bata dein.</DialogDescription>
          </DialogHeader>
          <Input type="text" placeholder="Kam az kam 6 characters" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwTarget(null)} disabled={busy}>Rehne dein</Button>
            <Button onClick={savePassword} disabled={busy || newPw.length < 6}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Password badlein"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove staff */}
      <Dialog open={!!removeTarget} onOpenChange={(o) => { if (!o && !busy) setRemoveTarget(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{removeTarget?.full_name || removeTarget?.email} ko hatayein?</DialogTitle>
            <DialogDescription>
              Is ka login band ho jayega. Is ki pehle ki gayi sales aur entries shop mein rahengi,
              aur Audit log mein is ka naam mehfooz rahega.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveTarget(null)} disabled={busy}>Rehne dein</Button>
            <Button variant="destructive" onClick={confirmRemove} disabled={busy}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Hatayein"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default StaffManager;
