-- Restore a deleted record from the Audit log (shop owner / super admin only).
-- Only for plain master-data tables: restoring a financial row (expense,
-- payment, ledger, purchase, salary) alone would leave stock/ledger wrong, so
-- those must be re-entered instead.

ALTER TABLE public.audit_log
  ADD COLUMN IF NOT EXISTS restored_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS restored_by UUID;

CREATE OR REPLACE FUNCTION public.restore_from_audit(p_log_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_log public.audit_log%ROWTYPE;
  v_cols TEXT;
BEGIN
  SELECT * INTO v_log FROM public.audit_log WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Audit entry nahi mili';
  END IF;

  -- Same rule as reading the log: super admin, or this shop's owner/admin.
  IF NOT public._audit_can_read(v_log.business_id) THEN
    RAISE EXCEPTION 'Restore ki ijazat sirf shop owner ko hai';
  END IF;

  IF v_log.action <> 'delete' THEN
    RAISE EXCEPTION 'Sirf deleted entries restore ho sakti hain';
  END IF;
  IF v_log.restored_at IS NOT NULL THEN
    RAISE EXCEPTION 'Ye entry pehle hi restore ho chuki hai';
  END IF;
  IF v_log.table_name NOT IN (
    'products', 'customers', 'suppliers', 'employees', 'karigars',
    'categories', 'gold_rates', 'chart_of_accounts'
  ) THEN
    RAISE EXCEPTION '% restore nahi ho sakta: dobara entry karein', v_log.table_name;
  END IF;

  -- The shop itself must still exist.
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = v_log.business_id) THEN
    RAISE EXCEPTION 'Shop maujood nahi';
  END IF;

  -- Insert only the columns the table still has, so a column added or
  -- dropped since the delete doesn't break the restore.
  SELECT string_agg(quote_ident(c.column_name), ', ')
    INTO v_cols
    FROM information_schema.columns c
   WHERE c.table_schema = 'public'
     AND c.table_name = v_log.table_name
     AND v_log.record ? c.column_name;

  BEGIN
    EXECUTE format(
      'INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1)',
      v_log.table_name, v_cols
    ) USING v_log.record;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Ye record pehle se maujood hai (shayad already restore ho chuka)';
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION 'Restore nahi ho saka: is ka juda hua record (masalan category) bhi delete ho chuka hai. Pehle usay restore karein.';
  END;

  UPDATE public.audit_log
     SET restored_at = now(), restored_by = auth.uid()
   WHERE id = p_log_id;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_from_audit(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_from_audit(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
