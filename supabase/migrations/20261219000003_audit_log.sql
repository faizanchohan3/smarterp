-- Audit log: every delete and every sale void, with who did it, when, why and
-- the full record as it was. Only the shop owner (business_admin) can read
-- their shop's log; the super admin can read every shop's. Nobody can edit or
-- delete log rows from the app: they are written only by the triggers below.

-- Needed by the void trigger below (also added by 20261219000001; safe to repeat).
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS void_reason TEXT,
  ADD COLUMN IF NOT EXISTS voided_by UUID;

CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID,
  action TEXT NOT NULL,              -- 'delete' | 'void'
  table_name TEXT NOT NULL,
  record_id UUID,
  record JSONB NOT NULL,             -- the row as it was before the action
  reason TEXT,
  actor_id UUID,
  actor_name TEXT,
  actor_email TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_log_business_idx ON public.audit_log (business_id, created_at DESC);

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- Who may read a shop's log: the super admin (any shop), or that shop's owner
-- (owner_id) / business_admin. Self-contained, so it doesn't depend on other
-- helper functions that may differ between databases.
CREATE OR REPLACE FUNCTION public._audit_can_read(p_business UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.user_roles
             WHERE user_id = auth.uid() AND role::TEXT = 'super_admin')
    OR EXISTS (SELECT 1 FROM public.businesses
                WHERE id = p_business AND owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.user_roles
                WHERE user_id = auth.uid() AND role::TEXT = 'business_admin'
                  AND business_id = p_business);
$$;

DROP POLICY IF EXISTS "Owners and super admin read audit log" ON public.audit_log;
CREATE POLICY "Owners and super admin read audit log" ON public.audit_log
  FOR SELECT USING (public._audit_can_read(business_id));
-- No INSERT/UPDATE/DELETE policies: the log is append-only, written by triggers.

-- Writes one log row, snapshotting who the current user is.
CREATE OR REPLACE FUNCTION public._audit_write(
  p_action TEXT, p_table TEXT, p_record JSONB, p_reason TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_name TEXT;
  v_email TEXT;
  v_role TEXT;
  v_business UUID;
BEGIN
  SELECT full_name INTO v_name FROM public.profiles WHERE user_id = v_uid;
  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;
  SELECT string_agg(role::TEXT, ', ') INTO v_role FROM public.user_roles WHERE user_id = v_uid;

  v_business := NULLIF(p_record->>'business_id', '')::UUID;

  -- A whole shop being deleted cascades to all its rows; don't log each one.
  IF v_business IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = v_business) THEN
    RETURN;
  END IF;

  INSERT INTO public.audit_log
    (business_id, action, table_name, record_id, record, reason, actor_id, actor_name, actor_email, actor_role)
  VALUES
    (v_business, p_action, p_table, NULLIF(p_record->>'id', '')::UUID, p_record,
     NULLIF(p_reason, ''), v_uid, v_name, v_email, v_role);
END;
$$;

-- Trigger: any DELETE on a business table.
CREATE OR REPLACE FUNCTION public._audit_on_delete() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._audit_write('delete', TG_TABLE_NAME, to_jsonb(OLD),
                              current_setting('app.audit_reason', true));
  RETURN OLD;
END;
$$;

-- Trigger: a sale being voided.
CREATE OR REPLACE FUNCTION public._audit_on_sale_void() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.voided_at IS NULL AND NEW.voided_at IS NOT NULL THEN
    PERFORM public._audit_write('void', 'sales', to_jsonb(NEW), NEW.void_reason);
  END IF;
  RETURN NEW;
END;
$$;

-- Attach the delete trigger to every business table that exists and has a
-- business_id column (child item tables are covered by their parent).
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'customers', 'suppliers', 'employees', 'categories', 'products', 'sales',
    'purchases', 'expenses', 'payments', 'ledger_entries', 'salaries',
    'gold_rates', 'chart_of_accounts', 'karigars', 'job_cards', 'custom_orders',
    'customer_ledger', 'employee_ledger', 'karigar_ledger'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = t AND column_name = 'business_id')
       AND EXISTS (SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'public' AND table_name = t AND table_type = 'BASE TABLE') THEN
      EXECUTE format('DROP TRIGGER IF EXISTS audit_delete ON public.%I', t);
      EXECUTE format('CREATE TRIGGER audit_delete BEFORE DELETE ON public.%I
                      FOR EACH ROW EXECUTE FUNCTION public._audit_on_delete()', t);
    END IF;
  END LOOP;
END;
$$;

DROP TRIGGER IF EXISTS audit_sale_void ON public.sales;
CREATE TRIGGER audit_sale_void AFTER UPDATE OF voided_at ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public._audit_on_sale_void();

-- Delete one row with a reason that lands in the audit log. Runs as the
-- logged-in user (SECURITY INVOKER), so RLS still decides what they may delete.
CREATE OR REPLACE FUNCTION public.delete_with_reason(p_table TEXT, p_id UUID, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_count INT;
BEGIN
  IF p_table NOT IN (
    'customers', 'suppliers', 'employees', 'categories', 'products', 'sales',
    'purchases', 'expenses', 'payments', 'ledger_entries', 'salaries',
    'sale_items', 'purchase_items', 'gold_rates', 'chart_of_accounts', 'karigars',
    'job_cards', 'custom_orders', 'customer_ledger', 'employee_ledger', 'karigar_ledger'
  ) THEN
    RAISE EXCEPTION 'Table % not allowed', p_table;
  END IF;

  PERFORM set_config('app.audit_reason', COALESCE(p_reason, ''), true);
  EXECUTE format('DELETE FROM public.%I WHERE id = $1', p_table) USING p_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'Record nahi mila ya delete ki ijazat nahi';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._audit_write(TEXT, TEXT, JSONB, TEXT) FROM PUBLIC, authenticated, anon;
GRANT EXECUTE ON FUNCTION public.delete_with_reason(TEXT, UUID, TEXT) TO authenticated;
GRANT SELECT ON public.audit_log TO authenticated;

NOTIFY pgrst, 'reload schema';
