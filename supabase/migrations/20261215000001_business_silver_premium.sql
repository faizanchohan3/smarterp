-- Local (e.g. Rawalpindi Sarafa) silver runs a few % above the national
-- association silver rate the SarafaRate feed provides. The shop calibrates
-- this % once from its local board rate; auto-update applies it to silver.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS silver_premium_pct NUMERIC NOT NULL DEFAULT 0;
