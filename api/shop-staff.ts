import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Vercel serverless function — runs server-side only.
// Lets a SHOP OWNER (or a manager = business_admin) manage their shop's team
// logins: list, add (as Staff or Manager), change role, reset password, remove. Creating/deleting logins needs the Supabase service role key, which
// never reaches the browser. Every action is limited to the caller's own shop,
// and only staff/manager accounts can be touched (never the shop's owner,
// yourself, or anyone from another shop).

const SUPABASE_URL = process.env.VITE_SUPABASE_URL as string;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SECRET_KEY as string;

// Android app (Capacitor) origins; the website itself is same-origin.
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The shop this user owns, or null. Checks owner_id/user_id and business_admin role. */
async function ownedBusinessId(admin: SupabaseClient, userId: string): Promise<string | null> {
  // Different databases name the owner column differently; try both, ignore a missing column.
  for (const col of ['owner_id', 'user_id']) {
    const { data, error } = await admin.from('businesses').select('id').eq(col, userId).limit(1);
    if (!error && data && data.length > 0) return data[0].id as string;
  }
  const { data: roles } = await admin
    .from('user_roles')
    .select('business_id')
    .eq('user_id', userId)
    .eq('role', 'business_admin')
    .not('business_id', 'is', null)
    .limit(1);
  return (roles && roles[0]?.business_id) || null;
}

const TEAM_ROLES = ['staff', 'business_admin'];

/** The shop's actual owner (the account that created it) — never manageable here. */
async function isShopOwner(admin: SupabaseClient, userId: string, businessId: string): Promise<boolean> {
  for (const col of ['owner_id', 'user_id']) {
    const { data, error } = await admin.from('businesses').select('id').eq('id', businessId).eq(col, userId).limit(1);
    if (!error && data && data.length > 0) return true;
  }
  return false;
}

/** True if target is a team member (staff or manager) of this shop only, and not its owner. */
async function isTeamMemberOf(admin: SupabaseClient, targetUserId: string, businessId: string): Promise<boolean> {
  const { data } = await admin.from('user_roles').select('role, business_id').eq('user_id', targetUserId);
  if (!data || data.length === 0) return false;
  if (!data.every((r: any) => TEAM_ROLES.includes(r.role) && r.business_id === businessId)) return false;
  return !(await isShopOwner(admin, targetUserId, businessId));
}

export default async function handler(req: any, res: any) {
  const origin = req.headers.origin;
  if (origin && APP_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: 'Server not configured: missing SUPABASE_SECRET_KEY env var on Vercel' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing Authorization header' });

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  const { data: callerData, error: callerErr } = await admin.auth.getUser(token);
  if (callerErr || !callerData?.user) return res.status(401).json({ error: 'Session khatam ho gaya, dobara login karein' });
  const caller = callerData.user;

  const businessId = await ownedBusinessId(admin, caller.id);
  if (!businessId) return res.status(403).json({ error: 'Sirf shop owner staff manage kar sakta hai' });

  const { action, email, password, fullName, targetUserId, role } = req.body || {};
  const teamRole = role === 'business_admin' ? 'business_admin' : 'staff';

  try {
    if (action === 'list') {
      const { data: roles, error } = await admin
        .from('user_roles')
        .select('user_id, role')
        .eq('business_id', businessId)
        .in('role', TEAM_ROLES);
      if (error) return res.status(400).json({ error: error.message });

      const roleOf = new Map((roles || []).map((r: any) => [r.user_id, r.role]));
      const candidates = Array.from(roleOf.keys()).filter((id) => id !== caller.id);
      // Leave out the shop's owner account itself.
      const ids: string[] = [];
      for (const id of candidates) if (!(await isShopOwner(admin, id, businessId))) ids.push(id);
      const { data: profiles } = ids.length
        ? await admin.from('profiles').select('user_id, full_name').in('user_id', ids)
        : { data: [] as any[] };

      const staff = await Promise.all(ids.map(async (id: string) => {
        const { data } = await admin.auth.admin.getUserById(id);
        return {
          user_id: id,
          email: data?.user?.email || null,
          role: roleOf.get(id) || 'staff',
          full_name: profiles?.find((p: any) => p.user_id === id)?.full_name || data?.user?.user_metadata?.full_name || null,
          created_at: data?.user?.created_at || null,
          last_sign_in_at: data?.user?.last_sign_in_at || null,
        };
      }));
      staff.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      return res.status(200).json({ staff });
    }

    if (action === 'add') {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const name = String(fullName || '').trim();
      if (!EMAIL_RE.test(cleanEmail)) return res.status(400).json({ error: 'Sahi email likhein' });
      if (!name) return res.status(400).json({ error: 'Staff ka naam likhein' });
      if (String(password || '').length < 6) return res.status(400).json({ error: 'Password kam az kam 6 characters ka ho' });

      const { data: created, error } = await admin.auth.admin.createUser({
        email: cleanEmail,
        password: String(password),
        email_confirm: true,
        user_metadata: { full_name: name },
      });
      if (error || !created?.user) {
        const taken = /already|registered|exists/i.test(error?.message || '');
        return res.status(400).json({
          error: taken
            ? 'Ye email pehle se kisi account par hai. Staff ke liye nayi email use karein.'
            : (error?.message || 'User nahi bana'),
        });
      }

      const newId = created.user.id;
      // Profile name (the signup trigger may already have created the row).
      await admin.from('profiles').upsert({ user_id: newId, full_name: name }, { onConflict: 'user_id' });

      const { error: roleErr } = await admin
        .from('user_roles')
        .insert({ user_id: newId, role: teamRole, business_id: businessId });
      if (roleErr) {
        await admin.auth.admin.deleteUser(newId); // don't leave a half-made login behind
        return res.status(400).json({ error: `Staff role set nahi hua: ${roleErr.message}` });
      }
      return res.status(200).json({ success: true, user_id: newId });
    }

    if (action === 'reset_password' || action === 'remove' || action === 'set_role') {
      if (!targetUserId) return res.status(400).json({ error: 'targetUserId is required' });
      if (targetUserId === caller.id) return res.status(403).json({ error: 'Apna role ya login yahan se nahi badal sakte' });
      if (!(await isTeamMemberOf(admin, targetUserId, businessId))) {
        return res.status(403).json({ error: 'Ye user aap ki shop ka staff nahi' });
      }

      if (action === 'set_role') {
        const { error } = await admin.from('user_roles').update({ role: teamRole })
          .eq('user_id', targetUserId).eq('business_id', businessId);
        if (error) return res.status(400).json({ error: error.message });
        return res.status(200).json({ success: true });
      }

      if (action === 'reset_password') {
        if (String(password || '').length < 6) return res.status(400).json({ error: 'Password kam az kam 6 characters ka ho' });
        const { error } = await admin.auth.admin.updateUserById(targetUserId, { password: String(password) });
        if (error) return res.status(400).json({ error: error.message });
        return res.status(200).json({ success: true });
      }

      // remove: delete the login itself; their past work stays in the shop's
      // records and the Audit log keeps their name as it was.
      const { error } = await admin.auth.admin.deleteUser(targetUserId);
      if (error) return res.status(400).json({ error: error.message });
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Unexpected server error' });
  }
}
