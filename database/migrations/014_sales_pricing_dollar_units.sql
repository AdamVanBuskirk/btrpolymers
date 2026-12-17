BEGIN;
ALTER TABLE public.sales_pricing_observations
  RENAME COLUMN price_cents_per_lb TO price_dollars_per_lb;
COMMENT ON COLUMN public.sales_pricing_observations.price_dollars_per_lb IS 'Decimal USD per pound; 0.05 represents five cents per pound.';
COMMENT ON COLUMN public.sales_pricing_guidance.buy_low IS 'Decimal USD per pound.';
COMMENT ON COLUMN public.sales_pricing_guidance.buy_high IS 'Decimal USD per pound.';
COMMENT ON COLUMN public.sales_pricing_guidance.sell_low IS 'Decimal USD per pound.';
COMMENT ON COLUMN public.sales_pricing_guidance.sell_high IS 'Decimal USD per pound.';
NOTIFY pgrst, 'reload schema';
COMMIT;
