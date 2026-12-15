import { supabase } from "@/integrations/supabase/client";
import { apiUrl } from "@/lib/platform";

// Calls the /api/admin-action serverless function, which uses the
// service role key server-side (never exposed to the browser) after
// verifying the caller is a super_admin.
async function callAdminAction(body: Record<string, any>): Promise<{ error?: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: "Not logged in" };

  const res = await fetch(apiUrl("/api/admin-action"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { error: json.error || `Request failed (${res.status})` };
  return {};
}

export const adminResetPassword = (targetUserId: string, newPassword: string) =>
  callAdminAction({ action: "reset_password", targetUserId, newPassword });

export const adminDeleteUser = (targetUserId: string) =>
  callAdminAction({ action: "delete_user", targetUserId });
