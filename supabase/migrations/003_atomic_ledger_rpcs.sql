-- 003_atomic_ledger_rpcs.sql
-- Atomic Stock Movement RPCs with Row-Level Locking, Negative Stock Prevention,
-- FIFO/FEFO Batch Consumption, and Deduplicated Threshold Alerts

CREATE OR REPLACE FUNCTION public.generate_tx_reference(prefix TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN prefix || '-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6));
END;
$$;

-- Evaluate & deduplicate stock threshold notifications for a variant
CREATE OR REPLACE FUNCTION public.sync_variant_stock_alerts(p_variant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
  v_bal NUMERIC(14, 3);
  v_target_alert public.alert_type;
  v_severity public.alert_severity;
  v_title TEXT;
  v_msg TEXT;
BEGIN
  SELECT v.*, pt.name AS product_type_name, sb.current_quantity
  INTO v_rec
  FROM public.variants v
  JOIN public.product_types pt ON pt.id = v.product_type_id
  JOIN public.stock_balances sb ON sb.variant_id = v.id
  WHERE v.id = p_variant_id;

  IF NOT FOUND OR NOT v_rec.is_active THEN
    RETURN;
  END IF;

  v_bal := v_rec.current_quantity;

  IF v_bal <= 0 THEN
    v_target_alert := 'out_of_stock';
    v_severity := 'critical';
    v_title := format('%s — %s is out of stock', v_rec.product_type_name, v_rec.name);
    v_msg := format('SKU %s reached 0 %s. Immediate replenishment recommended.', v_rec.sku, v_rec.unit_code);
  ELSIF v_rec.critical_stock_threshold > 0 AND v_bal <= v_rec.critical_stock_threshold THEN
    v_target_alert := 'critical_stock';
    v_severity := 'critical';
    v_title := format('%s — %s critically low', v_rec.product_type_name, v_rec.name);
    v_msg := format('SKU %s has %s %s remaining (critical threshold: %s).', v_rec.sku, v_bal, v_rec.unit_code, v_rec.critical_stock_threshold);
  ELSIF v_bal <= v_rec.min_stock_threshold THEN
    v_target_alert := 'low_stock';
    v_severity := 'warning';
    v_title := format('%s — %s below minimum stock', v_rec.product_type_name, v_rec.name);
    v_msg := format('SKU %s has %s %s remaining (minimum: %s).', v_rec.sku, v_bal, v_rec.unit_code, v_rec.min_stock_threshold);
  ELSE
    v_target_alert := NULL;
  END IF;

  -- Resolve prior alerts that no longer match the current stock state
  UPDATE public.notifications
  SET resolved_at = now()
  WHERE variant_id = p_variant_id
    AND batch_id IS NULL
    AND alert_type IN ('low_stock', 'critical_stock', 'out_of_stock')
    AND resolved_at IS NULL
    AND (v_target_alert IS NULL OR alert_type <> v_target_alert);

  -- Insert active alert only if one isn't already unresolved for this exact condition
  IF v_target_alert IS NOT NULL THEN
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

-- Atomic Stock In
CREATE OR REPLACE FUNCTION public.record_stock_in(
  p_variant_id UUID,
  p_quantity NUMERIC(14, 3),
  p_supplier_id UUID DEFAULT NULL,
  p_received_date TIMESTAMPTZ DEFAULT now(),
  p_batch_number TEXT DEFAULT NULL,
  p_expiry_date DATE DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_is_opening BOOLEAN DEFAULT false
)
RETURNS public.stock_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role public.staff_role;
  v_variant public.variants;
  v_balance public.stock_balances;
  v_batch_id UUID := NULL;
  v_tx public.stock_transactions;
  v_new_balance NUMERIC(14, 3);
  v_tx_type public.transaction_type;
BEGIN
  v_role := public.current_staff_role();
  IF v_role NOT IN ('administrator', 'inventory_manager', 'store_officer') THEN
    RAISE EXCEPTION 'Unauthorized: role % cannot record stock receipts.', v_role;
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be strictly positive.';
  END IF;

  SELECT * INTO v_variant FROM public.variants WHERE id = p_variant_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variant not found or inactive.';
  END IF;

  IF v_variant.track_batches AND (p_batch_number IS NULL OR length(trim(p_batch_number)) = 0) THEN
    RAISE EXCEPTION 'Batch number is required for batch-tracked variant %.', v_variant.sku;
  END IF;

  IF v_variant.track_expiry AND p_expiry_date IS NULL THEN
    RAISE EXCEPTION 'Expiry date is required for expiry-tracked variant %.', v_variant.sku;
  END IF;

  -- Lock balance row for atomic update
  SELECT * INTO v_balance
  FROM public.stock_balances
  WHERE variant_id = p_variant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.stock_balances (variant_id, is_demo)
    VALUES (p_variant_id, v_variant.is_demo)
    RETURNING * INTO v_balance;
  END IF;

  IF p_batch_number IS NOT NULL AND length(trim(p_batch_number)) > 0 THEN
    INSERT INTO public.batches (
      variant_id, batch_number, supplier_id, received_date, expiry_date,
      initial_quantity, remaining_quantity, notes, is_demo
    )
    VALUES (
      p_variant_id, trim(p_batch_number), p_supplier_id, p_received_date::date, p_expiry_date,
      p_quantity, p_quantity, p_notes, v_variant.is_demo
    )
    ON CONFLICT (variant_id, batch_number, is_demo)
    DO UPDATE SET
      initial_quantity = public.batches.initial_quantity + EXCLUDED.initial_quantity,
      remaining_quantity = public.batches.remaining_quantity + EXCLUDED.remaining_quantity,
      expiry_date = COALESCE(EXCLUDED.expiry_date, public.batches.expiry_date),
      updated_at = now()
    RETURNING id INTO v_batch_id;
  END IF;

  v_new_balance := v_balance.current_quantity + p_quantity;
  v_tx_type := CASE WHEN p_is_opening THEN 'opening'::public.transaction_type ELSE 'stock_in'::public.transaction_type END;

  INSERT INTO public.stock_transactions (
    reference_number, variant_id, batch_id, transaction_type,
    quantity, signed_quantity, balance_before, balance_after,
    transaction_date, supplier_id, reason, notes, performed_by, is_demo
  )
  VALUES (
    public.generate_tx_reference(CASE WHEN p_is_opening THEN 'TX-OPN' ELSE 'TX-IN' END),
    p_variant_id, v_batch_id, v_tx_type,
    p_quantity, p_quantity, v_balance.current_quantity, v_new_balance,
    p_received_date, p_supplier_id,
    CASE WHEN p_is_opening THEN 'Opening Stock' ELSE 'Stock Receipt' END,
    p_notes, auth.uid(), v_variant.is_demo
  )
  RETURNING * INTO v_tx;

  UPDATE public.stock_balances
  SET current_quantity = v_new_balance,
      total_received = total_received + p_quantity,
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, p_received_date), p_received_date),
      updated_at = now()
  WHERE variant_id = p_variant_id;

  PERFORM public.sync_variant_stock_alerts(p_variant_id);

  RETURN v_tx;
END;
$$;

-- Atomic Stock Out (Negative Stock Guard + FIFO/FEFO Batch Deduction)
CREATE OR REPLACE FUNCTION public.record_stock_out(
  p_variant_id UUID,
  p_quantity NUMERIC(14, 3),
  p_reason TEXT,
  p_department_or_project TEXT DEFAULT NULL,
  p_recipient_name TEXT DEFAULT NULL,
  p_batch_id UUID DEFAULT NULL,
  p_issued_date TIMESTAMPTZ DEFAULT now(),
  p_notes TEXT DEFAULT NULL
)
RETURNS public.stock_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role public.staff_role;
  v_variant public.variants;
  v_balance public.stock_balances;
  v_batch public.batches;
  v_tx public.stock_transactions;
  v_new_balance NUMERIC(14, 3);
  v_selected_batch_id UUID := p_batch_id;
  v_remaining_to_deduct NUMERIC(14, 3) := p_quantity;
  v_take NUMERIC(14, 3);
BEGIN
  v_role := public.current_staff_role();
  IF v_role NOT IN ('administrator', 'inventory_manager', 'store_officer') THEN
    RAISE EXCEPTION 'Unauthorized: role % cannot issue stock.', v_role;
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Issue quantity must be strictly positive.';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Issuing reason is required.';
  END IF;

  SELECT * INTO v_variant FROM public.variants WHERE id = p_variant_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variant not found or inactive.';
  END IF;

  SELECT * INTO v_balance
  FROM public.stock_balances
  WHERE variant_id = p_variant_id
  FOR UPDATE;

  IF NOT FOUND OR v_balance.current_quantity < p_quantity THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK: Requested % % exceeds available % % for SKU %.',
      p_quantity, v_variant.unit_code, COALESCE(v_balance.current_quantity, 0), v_variant.unit_code, v_variant.sku;
  END IF;

  -- Deduct from specified batch or FIFO/FEFO ordered batches if tracked
  IF p_batch_id IS NOT NULL THEN
    SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id AND variant_id = p_variant_id FOR UPDATE;
    IF NOT FOUND OR v_batch.remaining_quantity < p_quantity THEN
      RAISE EXCEPTION 'Selected batch has insufficient remaining quantity.';
    END IF;
    UPDATE public.batches SET remaining_quantity = remaining_quantity - p_quantity, updated_at = now()
    WHERE id = p_batch_id;
  ELSIF v_variant.track_batches THEN
    FOR v_batch IN
      SELECT * FROM public.batches
      WHERE variant_id = p_variant_id AND remaining_quantity > 0
      ORDER BY
        CASE WHEN v_variant.allocation_strategy = 'FEFO' THEN expiry_date END ASC NULLS LAST,
        received_date ASC,
        created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining_to_deduct <= 0;
      v_take := LEAST(v_batch.remaining_quantity, v_remaining_to_deduct);
      IF v_selected_batch_id IS NULL THEN
        v_selected_batch_id := v_batch.id;
      END IF;
      UPDATE public.batches SET remaining_quantity = remaining_quantity - v_take, updated_at = now()
      WHERE id = v_batch.id;
      v_remaining_to_deduct := v_remaining_to_deduct - v_take;
    END LOOP;

    IF v_remaining_to_deduct > 0 THEN
      RAISE EXCEPTION 'INSUFFICIENT_BATCH_STOCK: Batch-tracked inventory lacks sufficient unallocated batch units.';
    END IF;
  END IF;

  v_new_balance := v_balance.current_quantity - p_quantity;

  INSERT INTO public.stock_transactions (
    reference_number, variant_id, batch_id, transaction_type,
    quantity, signed_quantity, balance_before, balance_after,
    transaction_date, reason, department_or_project, recipient_name,
    notes, performed_by, is_demo
  )
  VALUES (
    public.generate_tx_reference('TX-OUT'),
    p_variant_id, v_selected_batch_id, 'stock_out',
    p_quantity, -p_quantity, v_balance.current_quantity, v_new_balance,
    p_issued_date, trim(p_reason), p_department_or_project, p_recipient_name,
    p_notes, auth.uid(), v_variant.is_demo
  )
  RETURNING * INTO v_tx;

  UPDATE public.stock_balances
  SET current_quantity = v_new_balance,
      total_issued = total_issued + p_quantity,
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, p_issued_date), p_issued_date),
      updated_at = now()
  WHERE variant_id = p_variant_id;

  PERFORM public.sync_variant_stock_alerts(p_variant_id);

  RETURN v_tx;
END;
$$;
