-- Stop overselling: a sale now fails (and saves nothing) if any own-stock
-- item doesn't have enough quantity left, instead of clamping stock at 0.
-- Replaces create_sale_atomic from 20261219000002; run that file first.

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
  v_qty NUMERIC;
  v_name TEXT;
  v_have NUMERIC;
BEGIN
  IF v_business IS NULL THEN
    RAISE EXCEPTION 'business_id is required';
  END IF;

  v_sale_id := public._sale_insert_json('sales', p_sale);

  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::JSONB)) LOOP
    PERFORM public._sale_insert_json('sale_items', v_row || jsonb_build_object('sale_id', v_sale_id));
  END LOOP;

  -- Take stock off the shelf inside the database, and only if there is
  -- enough. Two counters selling the last piece at once: the first wins, the
  -- second gets an error and its whole sale is rolled back.
  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_stock, '[]'::JSONB)) LOOP
    v_qty := (v_row->>'quantity')::NUMERIC;
    IF COALESCE(v_qty, 0) <= 0 THEN
      CONTINUE;
    END IF;

    UPDATE public.products
       SET stock_quantity = stock_quantity - v_qty
     WHERE id = (v_row->>'product_id')::UUID
       AND business_id = v_business
       AND stock_quantity >= v_qty;

    IF NOT FOUND THEN
      SELECT name, stock_quantity INTO v_name, v_have
        FROM public.products
       WHERE id = (v_row->>'product_id')::UUID AND business_id = v_business;
      IF v_name IS NULL THEN
        RAISE EXCEPTION 'Sale nahi bani: ek product ab stock mein maujood nahi (shayad delete ho gaya)';
      END IF;
      RAISE EXCEPTION 'Sale nahi bani: "%" ka stock kam hai (maujood %, chahiye %). Shayad kisi aur counter se abhi bik gaya.',
        v_name, trim_scale(v_have), trim_scale(v_qty);
    END IF;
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

GRANT EXECUTE ON FUNCTION public.create_sale_atomic(JSONB, JSONB, JSONB, JSONB, JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';
