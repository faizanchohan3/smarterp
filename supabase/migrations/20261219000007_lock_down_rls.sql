-- SECURITY FIX: every table had an "Enable all" policy (role public, USING true),
-- so anyone with the public anon key — no login — could read, change or delete
-- every shop's data, and even make themselves super_admin.
--
-- This replaces ALL existing policies on these tables with:
--   * shop data: only logged-in members of that shop (owner, business_admin,
--     staff), plus the super admin;
--   * businesses: owner/members see their shop; owner/business_admin edit it
--     (but cannot approve it or change its owner); super admin everything;
--   * user_roles: you see your own; you may only give yourself business_admin
--     on a shop you own (signup); super admin everything;
--   * profiles: your own; super admin everything.
-- Logged-out visitors (anon) get nothing.

-- Signup writes businesses.user_id; older schemas only had owner_id.
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS user_id UUID;

-- ── helpers (SECURITY DEFINER so policies don't recurse through RLS) ─────────
CREATE OR REPLACE FUNCTION public._is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles
                  WHERE user_id = auth.uid() AND role::TEXT = 'super_admin');
$$;

-- Shops the current user belongs to (as owner, business_admin or staff).
CREATE OR REPLACE FUNCTION public._my_business_ids()
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT business_id FROM public.user_roles
   WHERE user_id = auth.uid() AND business_id IS NOT NULL
  UNION
  SELECT id FROM public.businesses
   WHERE auth.uid() IS NOT NULL AND (owner_id = auth.uid() OR user_id = auth.uid());
$$;

-- Shops the current user may manage (owner or business_admin, not staff).
CREATE OR REPLACE FUNCTION public._my_owned_business_ids()
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT business_id FROM public.user_roles
   WHERE user_id = auth.uid() AND role::TEXT = 'business_admin' AND business_id IS NOT NULL
  UNION
  SELECT id FROM public.businesses
   WHERE auth.uid() IS NOT NULL AND (owner_id = auth.uid() OR user_id = auth.uid());
$$;

REVOKE ALL ON FUNCTION public._is_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._my_business_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._my_owned_business_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public._my_business_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public._my_owned_business_ids() TO authenticated;

-- ── drop every existing policy on the tables we secure ───────────────────────
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tablename, policyname FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename IN (
         'businesses', 'user_roles', 'profiles',
         'categories', 'chart_of_accounts', 'custom_orders', 'customer_ledger',
         'customers', 'employee_ledger', 'employees', 'expenses', 'gold_rates',
         'job_cards', 'karigar_ledger', 'karigars', 'ledger_entries', 'payments',
         'products', 'purchases', 'salaries', 'sales', 'suppliers',
         'sale_items', 'purchase_items'
       )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END;
$$;

-- ── shop data tables (have business_id) ──────────────────────────────────────
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'categories', 'chart_of_accounts', 'custom_orders', 'customer_ledger',
    'customers', 'employee_ledger', 'employees', 'expenses', 'gold_rates',
    'job_cards', 'karigar_ledger', 'karigars', 'ledger_entries', 'payments',
    'products', 'purchases', 'salaries', 'sales', 'suppliers'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format(
        'CREATE POLICY "Shop members only" ON public.%I FOR ALL TO authenticated
           USING (business_id IN (SELECT public._my_business_ids()) OR public._is_super_admin())
           WITH CHECK (business_id IN (SELECT public._my_business_ids()) OR public._is_super_admin())', t);
    END IF;
  END LOOP;
END;
$$;

-- ── child item tables (belong to a sale / purchase) ──────────────────────────
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop members only" ON public.sale_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sales s WHERE s.id = sale_items.sale_id
                  AND (s.business_id IN (SELECT public._my_business_ids()) OR public._is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.sales s WHERE s.id = sale_items.sale_id
                  AND (s.business_id IN (SELECT public._my_business_ids()) OR public._is_super_admin())));

ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop members only" ON public.purchase_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.purchases p WHERE p.id = purchase_items.purchase_id
                  AND (p.business_id IN (SELECT public._my_business_ids()) OR public._is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.purchases p WHERE p.id = purchase_items.purchase_id
                  AND (p.business_id IN (SELECT public._my_business_ids()) OR public._is_super_admin())));

-- ── businesses ───────────────────────────────────────────────────────────────
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members see their shop" ON public.businesses FOR SELECT TO authenticated
  USING (id IN (SELECT public._my_business_ids()) OR public._is_super_admin());

-- Signup: a new shop for yourself, always starting as pending.
CREATE POLICY "Create own shop" ON public.businesses FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid() OR owner_id = auth.uid()) AND status = 'pending');

CREATE POLICY "Owner edits own shop" ON public.businesses FOR UPDATE TO authenticated
  USING (id IN (SELECT public._my_owned_business_ids()) OR public._is_super_admin())
  WITH CHECK (id IN (SELECT public._my_owned_business_ids()) OR public._is_super_admin());

CREATE POLICY "Super admin deletes shops" ON public.businesses FOR DELETE TO authenticated
  USING (public._is_super_admin());

-- Only the super admin may approve/reject a shop or change who owns it.
-- (auth.uid() IS NULL = server/SQL editor, which RLS already doesn't let anon reach.)
CREATE OR REPLACE FUNCTION public._guard_business_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public._is_super_admin() THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Shop ka status sirf super admin badal sakta hai';
    END IF;
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Shop ka owner nahi badla ja sakta';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_business_update ON public.businesses;
CREATE TRIGGER guard_business_update BEFORE UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public._guard_business_update();

-- ── user_roles ───────────────────────────────────────────────────────────────
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "See own roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public._is_super_admin());

-- Signup: make yourself business_admin of the shop you just created. Nothing else.
CREATE POLICY "Owner role at signup" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (
    public._is_super_admin()
    OR (
      user_id = auth.uid()
      AND role::TEXT = 'business_admin'
      AND business_id IN (SELECT id FROM public.businesses
                           WHERE owner_id = auth.uid() OR user_id = auth.uid())
    )
  );

CREATE POLICY "Super admin manages roles" ON public.user_roles FOR UPDATE TO authenticated
  USING (public._is_super_admin()) WITH CHECK (public._is_super_admin());

CREATE POLICY "Super admin removes roles" ON public.user_roles FOR DELETE TO authenticated
  USING (public._is_super_admin());

-- ── profiles ─────────────────────────────────────────────────────────────────
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "See own profile" ON public.profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public._is_super_admin());

CREATE POLICY "Create own profile" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public._is_super_admin());

CREATE POLICY "Edit own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public._is_super_admin())
  WITH CHECK (user_id = auth.uid() OR public._is_super_admin());

CREATE POLICY "Super admin deletes profiles" ON public.profiles FOR DELETE TO authenticated
  USING (public._is_super_admin());

NOTIFY pgrst, 'reload schema';
