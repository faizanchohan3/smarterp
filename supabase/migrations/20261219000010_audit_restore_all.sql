-- Restore EVERYTHING from the Audit log (shop owner / manager / super admin):
--   * any deleted record comes back exactly as it was;
--   * a deleted PURCHASE also gets back its items, the stock it had added, and
--     the ledger / resale entries that were deleted with it;
--   * a VOIDED sale becomes active again: stock is taken off the shelf again
--     (only if enough is left), and its ledger entries count again.
-- Replaces restore_from_audit from 20261219000004.
-- Needs 20261219000003, 0004, 0007 and 0009 first.

-- From now on, a deleted purchase/sale also keeps a copy of its items
-- (they are removed automatically with it and weren't saved before).
CREATE OR REPLACE FUNCTION public._audit_on_delete() RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec JSONB := to_jsonb(OLD);
BEGIN
  IF current_setting('app.audit_skip', true) = 'on' THEN
    RETURN OLD;
  END IF;
  IF TG_TABLE_NAME = 'purchases' THEN
    v_rec := v_rec || jsonb_build_object('_items',
      COALESCE((SELECT jsonb_agg(to_jsonb(pi)) FROM public.purchase_items pi WHERE pi.purchase_id = OLD.id), '[]'::JSONB));
  ELSIF TG_TABLE_NAME = 'sales' THEN
    v_rec := v_rec || jsonb_build_object('_items',
      COALESCE((SELECT jsonb_agg(to_jsonb(si)) FROM public.sale_items si WHERE si.sale_id = OLD.id), '[]'::JSONB));
  END IF;
  PERFORM public._audit_write('delete', TG_TABLE_NAME, v_rec, current_setting('app.audit_reason', true));
  RETURN OLD;
END;
$$;

-- Insert a saved row back, using only columns the table still has.
CREATE OR REPLACE FUNCTION public._audit_reinsert(p_table TEXT, p_record JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cols TEXT;
BEGIN
  SELECT string_agg(quote_ident(c.column_name), ', ')
    INTO v_cols
    FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.table_name = p_table AND p_record ? c.column_name;

  IF v_cols IS NULL THEN
    RAISE EXCEPTION 'Restore nahi ho saka: % ka record khali hai', p_table;
  END IF;

  EXECUTE format(
    'INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1)',
    p_table, v_cols
  ) USING p_record;
END;
$$;
REVOKE ALL ON FUNCTION public._audit_reinsert(TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.restore_from_audit(p_log_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_log public.audit_log%ROWTYPE;
  v_rel public.audit_log%ROWTYPE;
  v_item JSONB;
  v_sale RECORD;
  v_row RECORD;
  v_name TEXT;
  v_have NUMERIC;
  v_invoice TEXT;
BEGIN
  SELECT * INTO v_log FROM public.audit_log WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Audit entry nahi mili';
  END IF;
  IF NOT public._audit_can_read(v_log.business_id) THEN
    RAISE EXCEPTION 'Restore ki ijazat sirf shop owner / manager ko hai';
  END IF;
  IF v_log.restored_at IS NOT NULL THEN
    RAISE EXCEPTION 'Ye entry pehle hi restore ho chuki hai';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = v_log.business_id) THEN
    RAISE EXCEPTION 'Shop maujood nahi';
  END IF;

  -- ── voided sale → active again ────────────────────────────────────────────
  IF v_log.action = 'void' THEN
    SELECT id, business_id, invoice_number, voided_at INTO v_sale
      FROM public.sales WHERE id = v_log.record_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sale ab maujood nahi (shayad permanently delete ho chuki)';
    END IF;
    IF v_sale.voided_at IS NULL THEN
      RAISE EXCEPTION 'Ye sale pehle se active hai';
    END IF;

    -- Take the stock off the shelf again, only if enough is left.
    FOR v_row IN
      SELECT product_id, SUM(COALESCE(quantity, 0)) AS qty
        FROM public.sale_items
       WHERE sale_id = v_sale.id AND product_id IS NOT NULL AND COALESCE(in_stock, TRUE)
       GROUP BY product_id
    LOOP
      UPDATE public.products SET stock_quantity = stock_quantity - v_row.qty
       WHERE id = v_row.product_id AND business_id = v_sale.business_id AND stock_quantity >= v_row.qty;
      IF NOT FOUND THEN
        SELECT name, stock_quantity INTO v_name, v_have FROM public.products WHERE id = v_row.product_id;
        RAISE EXCEPTION 'Restore nahi hua: "%" ka stock kam hai (maujood %, chahiye %). Ye item shayad dobara bik chuka hai.',
          COALESCE(v_name, 'product'), COALESCE(v_have, 0), v_row.qty;
      END IF;
    END LOOP;

    -- Ledger entries voided together with the sale count again.
    UPDATE public.ledger_entries SET voided_at = NULL
     WHERE business_id = v_sale.business_id
       AND voided_at = v_sale.voided_at
       AND description ILIKE '%' || v_sale.invoice_number || '%';

    UPDATE public.sales SET voided_at = NULL, void_reason = NULL, voided_by = NULL WHERE id = v_sale.id;

  -- ── deleted record → back as it was ───────────────────────────────────────
  ELSIF v_log.action = 'delete' THEN
    BEGIN
      PERFORM public._audit_reinsert(v_log.table_name, v_log.record);
    EXCEPTION
      WHEN unique_violation THEN
        RAISE EXCEPTION 'Ye record pehle se maujood hai (shayad already restore ho chuka)';
      WHEN foreign_key_violation THEN
        RAISE EXCEPTION 'Restore nahi ho saka: is ka juda hua record (masalan customer/category) bhi delete ho chuka hai. Pehle usay restore karein.';
    END;

    -- Items saved with a deleted purchase/sale.
    IF v_log.table_name IN ('purchases', 'sales') AND jsonb_typeof(v_log.record->'_items') = 'array' THEN
      FOR v_item IN SELECT * FROM jsonb_array_elements(v_log.record->'_items') LOOP
        BEGIN
          PERFORM public._audit_reinsert(
            CASE WHEN v_log.table_name = 'purchases' THEN 'purchase_items' ELSE 'sale_items' END, v_item);
        EXCEPTION WHEN unique_violation THEN
          NULL; -- already there
        END;
      END LOOP;
    END IF;

    IF v_log.table_name = 'purchases' THEN
      v_invoice := v_log.record->>'invoice_number';

      -- Deleting the purchase took its items off the shelf; put them back.
      IF jsonb_typeof(v_log.record->'_items') = 'array' THEN
        FOR v_row IN
          SELECT (i->>'product_id')::UUID AS product_id, SUM(COALESCE((i->>'quantity')::NUMERIC, 0)) AS qty
            FROM jsonb_array_elements(v_log.record->'_items') i
           WHERE i->>'product_id' IS NOT NULL
           GROUP BY 1
        LOOP
          UPDATE public.products SET stock_quantity = stock_quantity + v_row.qty
           WHERE id = v_row.product_id AND business_id = v_log.business_id;
        END LOOP;
      END IF;

      -- Ledger entries and the resale record deleted along with the purchase
      -- (within a few minutes of it, not restored yet).
      FOR v_rel IN
        SELECT * FROM public.audit_log
         WHERE business_id = v_log.business_id
           AND action = 'delete'
           AND restored_at IS NULL
           AND id <> v_log.id
           AND created_at BETWEEN v_log.created_at - INTERVAL '10 minutes' AND v_log.created_at + INTERVAL '10 minutes'
           AND (
             (table_name = 'ledger_entries' AND (
                (v_invoice IS NOT NULL AND v_invoice <> '' AND record->>'description' ILIKE '%' || v_invoice || '%')
                OR record->>'description' = 'CUST_PURCHASE:' || (v_log.record->>'id')))
             OR (table_name = 'expenses' AND record->>'category' = 'purchase_resale'
                 AND record->>'description' ILIKE '%' || (v_log.record->>'id') || '%')
           )
         FOR UPDATE
      LOOP
        BEGIN
          PERFORM public._audit_reinsert(v_rel.table_name, v_rel.record);
        EXCEPTION WHEN unique_violation THEN
          NULL;
        END;
        UPDATE public.audit_log SET restored_at = now(), restored_by = auth.uid() WHERE id = v_rel.id;
      END LOOP;
    END IF;
  ELSE
    RAISE EXCEPTION 'Ye entry restore nahi ho sakti';
  END IF;

  UPDATE public.audit_log SET restored_at = now(), restored_by = auth.uid() WHERE id = p_log_id;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_from_audit(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_from_audit(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
