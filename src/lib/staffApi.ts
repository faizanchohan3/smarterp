import { supabase } from "@/integrations/supabase/client";
import { apiUrl } from "@/lib/platform";

export interface StaffMember {
  user_id: string;
  email: string | null;
  full_name: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
}

// Calls /api/shop-staff, which checks server-side that the caller owns the
// shop and only lets them touch their own shop's staff.
async function call<T = {}>(body: Record<string, any>): Promise<T & { error?: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: "Login nahi hai" } as T & { error?: string };
  try {
    const res = await fetch(apiUrl("/api/shop-staff"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { error: json.error || `Request failed (${res.status})` } as T & { error?: string };
    return json;
  } catch {
    return { error: "Internet ya server se rabta nahi ho saka" } as T & { error?: string };
  }
}

export const listStaff = () => call<{ staff?: StaffMember[] }>({ action: "list" });

export const addStaff = (fullName: string, email: string, password: string) =>
  call({ action: "add", fullName, email, password });

export const resetStaffPassword = (targetUserId: string, password: string) =>
  call({ action: "reset_password", targetUserId, password });

export const removeStaff = (targetUserId: string) =>
  call({ action: "remove", targetUserId });
