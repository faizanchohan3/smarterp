-- "Delete permanently" from the Audit log (recycle bin) — shop OWNER or super
-- admin only (not managers, so nobody below the owner can erase the trail).
--   * a deleted record: its saved copy and log entry are erased for good;
--   * a voided sale: the sale itself, its items/payments and its (voided)
--     ledger entries are erased for good, along with the log entry.
-- Needs 20261219000003 (audit_log) and 20261219000007 (_is_super_admin).

-- Let trusted code skip the delete trigger (so a purge doesn't log itself).
CREATE OR REPLACE FUNCTION public._audit_on_delete() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.audit_skip', true) = 'on' THEN
    RETURN OLD;
  END IF;
  PERFORM public._audit_write('delete', TG_TABLE_NAME, to_jsonb(OLD),
                              current_setting('app.audit_reason', true));
  RETURN OLD;
END;
$$;

-- The shop's real owner (the account that created it).
CREATE OR REPLACE FUNCTION public._is_shop_owner(p_business UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.businesses
     WHERE id = p_business AND (owner_id = auth.uid() OR user_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.purge_audit_entry(p_log_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_log public.audit_log%ROWTYPE;
  v_invoice TEXT;
BEGIN
  SELECT * INTO v_log FROM public.audit_log WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Audit entry nahi mili';
  END IF;

  IF NOT (public._is_shop_owner(v_log.business_id) OR public._is_super_admin()) THEN
    RAISE EXCEPTION 'Permanently delete sirf shop owner kar sakta hai';
  END IF;

  PERFORM set_config('app.audit_skip', 'on', true);

  IF v_log.action = 'void' AND v_log.table_name = 'sales' AND v_log.record_id IS NOT NULL THEN
    SELECT invoice_number INTO v_invoice
      FROM public.sales
     WHERE id = v_log.record_id AND business_id = v_log.business_id AND voided_at IS NOT NULL;

    IF FOUND THEN
      IF v_invoice IS NOT NULL AND v_invoice <> '' THEN
        DELETE FROM public.ledger_entries
         WHERE business_id = v_log.business_id
           AND voided_at IS NOT NULL
           AND description ILIKE '%' || v_invoice || '%';
      END IF;
      DELETE FROM public.sale_items WHERE sale_id = v_log.record_id;
      DELETE FROM public.payments WHERE sale_id = v_log.record_id;
      DELETE FROM public.sales WHERE id = v_log.record_id;
    END IF;
  END IF;

  DELETE FROM public.audit_log WHERE id = p_log_id;
END;
$$;

REVOKE ALL ON FUNCTION public._is_shop_owner(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._is_shop_owner(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.purge_audit_entry(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purge_audit_entry(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
