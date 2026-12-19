-- Save a whole sale in ONE transaction: the sale, its items, stock decrements,
-- customer/supplier ledger entries and Chart of Accounts postings. If any step
-- fails, nothing is saved, so a dropped connection can no longer leave a sale
-- without its stock or ledger updates.
--
-- SECURITY INVOKER: runs as the logged-in user, so every RLS policy still applies.

-- Insert one JSON object into a table, setting only the keys it contains so
-- column defaults (id, created_at, ...) still apply. Returns the new row's id.
CREATE OR REPLACE FUNCTION public._sale_insert_json(p_table TEXT, p_row JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_cols TEXT;
  v_id UUID;
BEGIN
  IF p_table NOT IN ('sales', 'sale_items', 'ledger_entries') THEN
    RAISE EXCEPTION 'Table % not allowed', p_table;
  END IF;

  SELECT string_agg(quote_ident(k), ', ')
    INTO v_cols
    FROM jsonb_object_keys(p_row) AS k;

  EXECUTE format(
    'INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, $1) RETURNING id',
    p_table, v_cols
  ) INTO v_id USING p_row;

  RETURN v_id;
END;
$$;

-- p_sale     : sales row (must include business_id)
-- p_items    : array of sale_items rows (sale_id is filled in here)
-- p_stock    : array of { product_id, quantity } to take off the shelf
-- p_ledger   : array of ledger_entries rows (customer / supplier)
-- p_accounts : array of { code, name, type, description, debit, credit }
CREATE OR REPLACE FUNCTION public.create_sale_atomic(
  p_sale JSONB,
  p_items JSONB,
  p_stock JSONB,
  p_ledger JSONB,
  p_accounts JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_business UUID := (p_sale->>'business_id')::UUID;
  v_sale_id UUID;
  v_row JSONB;
  v_account UUID;
BEGIN
  IF v_business IS NULL THEN
    RAISE EXCEPTION 'business_id is required';
  END IF;

  v_sale_id := public._sale_insert_json('sales', p_sale);

  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::JSONB)) LOOP
    PERFORM public._sale_insert_json('sale_items', v_row || jsonb_build_object('sale_id', v_sale_id));
  END LOOP;

  -- Decrement in the database itself (not from a stale copy in the browser),
  -- so two counters selling at once can't overwrite each other's count.
  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_stock, '[]'::JSONB)) LOOP
    UPDATE public.products
       SET stock_quantity = GREATEST(0, stock_quantity - (v_row->>'quantity')::NUMERIC)
     WHERE id = (v_row->>'product_id')::UUID
       AND business_id = v_business;
  END LOOP;

  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_ledger, '[]'::JSONB)) LOOP
    PERFORM public._sale_insert_json('ledger_entries', v_row || jsonb_build_object('business_id', v_business));
  END LOOP;

  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_accounts, '[]'::JSONB)) LOOP
    IF COALESCE((v_row->>'debit')::NUMERIC, 0) <= 0 AND COALESCE((v_row->>'credit')::NUMERIC, 0) <= 0 THEN
      CONTINUE;
    END IF;

    SELECT id INTO v_account
      FROM public.chart_of_accounts
     WHERE business_id = v_business AND code = v_row->>'code'
     LIMIT 1;

    IF v_account IS NULL THEN
      INSERT INTO public.chart_of_accounts (business_id, code, name, type)
      VALUES (v_business, v_row->>'code', v_row->>'name', v_row->>'type')
      RETURNING id INTO v_account;
    END IF;

    INSERT INTO public.ledger_entries
      (business_id, entry_type, account_id, reference_id, description, debit, credit, balance)
    VALUES
      (v_business, 'account', v_account, v_account, v_row->>'description',
       COALESCE((v_row->>'debit')::NUMERIC, 0), COALESCE((v_row->>'credit')::NUMERIC, 0), 0);
  END LOOP;

  RETURN v_sale_id;
END;
$$;

REVOKE ALL ON FUNCTION public._sale_insert_json(TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_sale_atomic(JSONB, JSONB, JSONB, JSONB, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._sale_insert_json(TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_sale_atomic(JSONB, JSONB, JSONB, JSONB, JSONB) TO authenticated;

-- Make PostgREST see the new function right away.
NOTIFY pgrst, 'reload schema';
