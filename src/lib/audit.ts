import { supabase } from "@/integrations/supabase/client";

/**
 * Ask why an entry is being deleted. Returns the reason, or null if the user
 * cancelled or left it empty (in which case nothing should be deleted).
 */
export function askDeleteReason(what?: string): string | null {
  const answer = window.prompt(
    `${what ? `${what}\n\n` : ""}Ye entry kyun delete kar rahe hain? (wajah likhein)\n\nOwner ke Audit log mein record hoga.`
  );
  if (answer === null) return null;
  const reason = answer.trim();
  if (!reason) {
    window.alert("Wajah likhna zaroori hai. Delete nahi hui.");
    return null;
  }
  return reason;
}

/**
 * Delete one row and record the reason in the Audit log. Falls back to a plain
 * delete if the audit migration hasn't been run yet.
 */
export async function deleteWithReason(table: string, id: string, reason: string): Promise<{ error: any }> {
  const { error } = await (supabase.rpc as any)("delete_with_reason", { p_table: table, p_id: id, p_reason: reason });
  if (error && (error.code === "PGRST202" || error.code === "42883")) {
    return (supabase.from(table as any) as any).delete().eq("id", id);
  }
  return { error };
}
