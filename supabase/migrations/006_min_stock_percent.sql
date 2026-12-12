-- Convert Minimum Stock Level thresholds to percentage-based thresholds (0-100%)
-- Default: 20% of active stock baseline (and proportional conversion for existing items)

ALTER TABLE public.variants
  ADD COLUMN IF NOT EXISTS threshold_mode TEXT NOT NULL DEFAULT 'percent';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.variants WHERE min_stock_threshold > 100
  ) THEN
    UPDATE public.variants v
    SET
      min_stock_threshold = CASE
        WHEN v.min_stock_threshold <= 0 THEN 0
        ELSE COALESCE(
          LEAST(
            80,
            GREATEST(
              5,
              ROUND(
                (
                  v.min_stock_threshold / NULLIF(
                    GREATEST(COALESCE(sb.total_received, 0), COALESCE(sb.current_quantity, 0), v.reorder_quantity),
                    0
                  )
                ) * 100
              )
            )
          ),
          20
        )
      END,
      critical_stock_threshold = CASE
        WHEN v.critical_stock_threshold <= 0 THEN 0
        ELSE LEAST(25, GREATEST(1, ROUND((v.critical_stock_threshold / NULLIF(v.min_stock_threshold, 0)) * 20)))
      END
    FROM public.stock_balances sb
    WHERE sb.variant_id = v.id;
  END IF;
END $$;
