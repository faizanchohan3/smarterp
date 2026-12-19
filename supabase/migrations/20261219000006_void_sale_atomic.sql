-- Void a sale in ONE transaction inside the database: mark it voided, put its
-- own-stock items back (stock_quantity + qty, computed in the database so two
-- people working at once can't overwrite each other), and flag its ledger
-- entries as voided. If anything fails, nothing changes.
-- Needs 20261219000001_void_sales.sql (voided_at columns) first.

CREATE OR REPLACE FUNCTION public.void_sale_atomic(p_sale_id UUID, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_business UUID;
  v_invoice TEXT;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF COALESCE(trim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Void ki wajah likhna zaroori hai';
  END IF;

  -- Only a sale that isn't voided yet, so stock is never put back twice.
  UPDATE public.sales
     SET voided_at = v_now, void_reason = trim(p_reason), voided_by = auth.uid()
   WHERE id = p_sale_id AND voided_at IS NULL
  RETURNING business_id, invoice_number INTO v_business, v_invoice;

  IF v_business IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.sales WHERE id = p_sale_id) THEN
      RAISE EXCEPTION 'Ye sale pehle hi void ho chuki hai';
    END IF;
    RAISE EXCEPTION 'Sale nahi mili';
  END IF;

  UPDATE public.products p
     SET stock_quantity = p.stock_quantity + s.qty
    FROM (
      SELECT product_id, SUM(COALESCE(quantity, 0)) AS qty
        FROM public.sale_items
       WHERE sale_id = p_sale_id
         AND product_id IS NOT NULL
         AND COALESCE(in_stock, TRUE)
       GROUP BY product_id
    ) s
   WHERE p.id = s.product_id
     AND p.business_id = v_business;

  -- Every ledger entry the sale created references its invoice number
  -- (sale debit, payments, repayments, drop-ship gold owed).
  IF v_invoice IS NOT NULL AND v_invoice <> '' THEN
    UPDATE public.ledger_entries
       SET voided_at = v_now
     WHERE business_id = v_business
       AND voided_at IS NULL
       AND description ILIKE '%' || v_invoice || '%';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.void_sale_atomic(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_sale_atomic(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
