-- 016_critical_alert_dispatch.sql
-- Adds whatsapp_sent deduplication column on notifications and aligns
-- app_sync_variant_stock_alerts critical threshold fallback (25% of minimum level).

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS whatsapp_sent BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.app_sync_variant_stock_alerts(p_variant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
  v_bal NUMERIC(14, 3);
  v_open_sum NUMERIC(14, 3) := 0;
  v_first_in NUMERIC(14, 3) := 0;
  v_ref_qty NUMERIC(14, 3) := 0;
  v_min_pct NUMERIC(14, 3) := 0;
  v_crit_pct NUMERIC(14, 3) := 0;
  v_eff_min NUMERIC(14, 3) := 0;
  v_eff_crit NUMERIC(14, 3) := 0;
  v_rem_pct NUMERIC(14, 1) := 0;
  v_target_alert public.alert_type;
  v_severity public.alert_severity;
  v_title TEXT;
  v_msg TEXT;
BEGIN
  SELECT
    v.*,
    pt.name AS product_type_name,
    pt.is_active AS pt_active,
    c.is_active AS cat_active,
    COALESCE(sb.current_quantity, 0) AS current_quantity,
    COALESCE(sb.total_received, 0) AS total_received
  INTO v_rec
  FROM public.variants v
  JOIN public.product_types pt ON pt.id = v.product_type_id
  JOIN public.categories c ON c.id = pt.category_id
  LEFT JOIN public.stock_balances sb ON sb.variant_id = v.id
  WHERE v.id = p_variant_id;

  IF NOT FOUND OR NOT (v_rec.is_active AND v_rec.pt_active AND v_rec.cat_active) THEN
    RETURN;
  END IF;

  v_bal := ROUND(COALESCE(v_rec.current_quantity, 0)::numeric, 3);

  SELECT COALESCE(SUM(quantity), 0) INTO v_open_sum
  FROM public.stock_transactions
  WHERE variant_id = p_variant_id AND transaction_type = 'opening';

  IF v_open_sum > 0 THEN
    v_ref_qty := ROUND(v_open_sum::numeric, 3);
  ELSE
    SELECT COALESCE(quantity, 0) INTO v_first_in
    FROM public.stock_transactions
    WHERE variant_id = p_variant_id AND transaction_type = 'stock_in'
    ORDER BY transaction_date ASC, created_at ASC
    LIMIT 1;

    IF v_first_in > 0 THEN
      v_ref_qty := ROUND(v_first_in::numeric, 3);
    ELSE
      v_ref_qty := ROUND(GREATEST(COALESCE(v_rec.total_received, 0), v_bal, COALESCE(v_rec.reorder_quantity, 0), 0)::numeric, 3);
    END IF;
  END IF;

  v_min_pct := GREATEST(0, LEAST(100, v_rec.min_stock_threshold));
  IF v_rec.critical_stock_threshold > 0 THEN
    v_crit_pct := GREATEST(0, LEAST(100, v_rec.critical_stock_threshold));
  ELSIF v_min_pct > 0 THEN
    v_crit_pct := ROUND((v_min_pct * 0.25)::numeric, 3);
  ELSE
    v_crit_pct := 0;
  END IF;

  v_eff_min := ROUND(((v_min_pct / 100.0) * v_ref_qty)::numeric, 3);
  v_eff_crit := ROUND(((v_crit_pct / 100.0) * v_ref_qty)::numeric, 3);

  IF v_ref_qty > 0 THEN
    v_rem_pct := LEAST(100, GREATEST(0, ROUND(((v_bal / v_ref_qty) * 100.0)::numeric, 1)));
  ELSIF v_bal > 0 THEN
    v_rem_pct := 100;
  ELSE
    v_rem_pct := 0;
  END IF;

  IF v_bal <= 0 THEN
    v_target_alert := 'out_of_stock';
    v_severity := 'critical';
  ELSIF v_eff_crit > 0 AND v_bal <= v_eff_crit THEN
    v_target_alert := 'critical_stock';
    v_severity := 'critical';
  ELSIF v_eff_min > 0 AND v_bal <= v_eff_min THEN
    v_target_alert := 'low_stock';
    v_severity := 'warning';
  ELSE
    v_target_alert := NULL;
  END IF;

  UPDATE public.notifications
  SET resolved_at = now()
  WHERE variant_id = p_variant_id
    AND batch_id IS NULL
    AND alert_type IN ('low_stock', 'critical_stock', 'out_of_stock')
    AND resolved_at IS NULL
    AND (v_target_alert IS NULL OR alert_type <> v_target_alert);

  IF v_target_alert IS NOT NULL THEN
    v_title := format('%s — %s (%s) — %s', v_rec.product_type_name, v_rec.name, v_rec.sku, replace(v_target_alert::text, '_', ' '));
    v_msg := format('Current balance is %s %s (%s%% remaining; min level: %s%% / %s %s).',
      v_bal, v_rec.unit_code, v_rem_pct, v_rec.min_stock_threshold, v_eff_min, v_rec.unit_code);
    INSERT INTO public.notifications (
      variant_id, alert_type, severity, title, message, is_demo
    )
    VALUES (
      p_variant_id, v_target_alert, v_severity, v_title, v_msg, v_rec.is_demo
    )
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;
