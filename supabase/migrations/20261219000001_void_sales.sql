-- Void (cancel) a sale instead of deleting it, so the invoice stays on record
-- for the audit trail. A voided sale and its ledger entries are kept but
-- excluded from every total, balance and report by the app.
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS void_reason TEXT,
  ADD COLUMN IF NOT EXISTS voided_by UUID;

ALTER TABLE public.ledger_entries
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS sales_voided_idx
  ON public.sales (business_id) WHERE voided_at IS NOT NULL;
