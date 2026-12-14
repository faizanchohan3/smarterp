import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import DataTable from "@/components/shared/DataTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, KeyRound, UserCog } from "lucide-react";

const ROLE_LABEL: Record<string, string> = { super_admin: "Super admin", business_admin: "Shop owner", staff: "Staff" };
import { adminResetPassword, adminDeleteUser } from "@/lib/adminApi";

const AdminUsersEnhanced = () => {
  const [users, setUsers] = useState<any[]>([]);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [changeRoleDialogOpen, setChangeRoleDialogOpen] = useState(false);
  const [newRole, setNewRole] = useState("");
  const { toast } = useToast();

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    const { data: profiles } = await supabase.from("profiles").select("*");
    const { data: roles } = await supabase.from("user_roles").select("*");

    const merged = (profiles || []).map((p) => {
      const userRole = roles?.find((r) => r.user_id === p.user_id);
      return { ...p, role: userRole?.role || "business_admin" };
    });
    setUsers(merged);
  };

  const changePassword = async () => {
    if (!selectedUser || !newPassword || newPassword.length < 6) {
      toast({ title: "Error", description: "Enter a password with at least 6 characters", variant: "destructive" });
      return;
    }

    const { error } = await adminResetPassword(selectedUser.user_id, newPassword);

    if (error) {
      toast({ title: "Error", description: error, variant: "destructive" });
      return;
    }

    toast({ title: "Password changed successfully" });
    setPasswordDialogOpen(false);
    setNewPassword("");
  };

  const changeUserRole = async () => {
    if (!selectedUser || !newRole) {
      toast({ title: "Error", description: "Please select a role", variant: "destructive" });
      return;
    }

    // Delete old role
    await supabase.from("user_roles").delete().eq("user_id", selectedUser.user_id);

    // Insert new role
    const { error } = await supabase.from("user_roles").insert({
      user_id: selectedUser.user_id,
      business_id: selectedUser.business_id || null,
      role: newRole,
    });

    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }

    toast({ title: "Role changed successfully" });
    setChangeRoleDialogOpen(false);
    fetchUsers();
  };

  const deleteUser = async (userId: string, userName: string) => {
    if (
      !confirm(
        `Are you sure you want to delete ${userName}? This action cannot be undone.`
      )
    ) {
      return;
    }

    const { error } = await adminDeleteUser(userId);

    if (error) {
      toast({ title: "Error", description: error, variant: "destructive" });
      return;
    }

    toast({ title: "User deleted successfully", variant: "destructive" });
    fetchUsers();
  };

  const columns = [
    { key: "full_name", label: "Name" },
    { key: "email", label: "Email" },
    { key: "phone", label: "Phone" },
    {
      key: "role",
      label: "Role",
      render: (v: string) => (
        <span className={
          v === "super_admin"
            ? "inline-flex rounded-full px-2 py-0.5 text-xs font-medium bg-primary text-primary-foreground"
            : v === "staff"
              ? "inline-flex rounded-full px-2 py-0.5 text-xs font-medium bg-secondary text-secondary-foreground"
              : "inline-flex rounded-full px-2 py-0.5 text-xs font-medium bg-bullion-pale text-[hsl(43_59%_26%)] dark:text-bullion"
        }>
          {ROLE_LABEL[v] || v}
        </span>
      ),
    },
    {
      key: "created_at",
      label: "Joined",
      render: (v: string) => new Date(v).toLocaleDateString(),
    },
    {
      key: "user_id",
      label: "Actions",
      render: (_: any, row: any) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm" variant="ghost" className="h-8 gap-1.5"
            onClick={() => { setSelectedUser(row); setNewPassword(""); setPasswordDialogOpen(true); }}
          >
            <KeyRound className="w-4 h-4" /> Password
          </Button>
          <Button
            size="sm" variant="ghost" className="h-8 gap-1.5"
            onClick={() => { setSelectedUser(row); setNewRole(row.role); setChangeRoleDialogOpen(true); }}
          >
            <UserCog className="w-4 h-4" /> Role
          </Button>
          <Button
            size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive"
            title="Delete user" aria-label={`Delete ${row.full_name || row.email}`}
            onClick={() => deleteUser(row.user_id, row.full_name)}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <AppLayout>
      <div className="space-y-5">
        <header>
          <h1 className="text-4xl">Users</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {users.length} people can sign in. Change their role, reset a password, or remove access.
          </p>
        </header>

        {/* Change Password Dialog */}
        <Dialog open={passwordDialogOpen} onOpenChange={setPasswordDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset password for {selectedUser?.full_name || selectedUser?.email}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Email: {selectedUser?.email}
              </p>
              <Input
                type="password"
                placeholder="New Password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Button className="w-full" onClick={changePassword}>
                Change Password
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Change Role Dialog */}
        <Dialog open={changeRoleDialogOpen} onOpenChange={setChangeRoleDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Change role for {selectedUser?.full_name || selectedUser?.email}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <Select value={newRole} onValueChange={setNewRole}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="super_admin">Super admin</SelectItem>
                  <SelectItem value="business_admin">Shop owner</SelectItem>
                  <SelectItem value="staff">Staff</SelectItem>
                </SelectContent>
              </Select>
              <Button className="w-full" onClick={changeUserRole}>
                Update Role
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <DataTable columns={columns} data={users} />
      </div>
    </AppLayout>
  );
};

export default AdminUsersEnhanced;
