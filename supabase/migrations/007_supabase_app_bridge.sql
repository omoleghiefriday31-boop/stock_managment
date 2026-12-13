-- 007_supabase_app_bridge.sql
-- Bridges server-side Vercel / Next.js application runtime with persistent Supabase PostgreSQL:
-- 1) Supports internal staff profiles cleanly alongside cookie/portal selection without requiring prior auth.users signup
-- 2) Permits clearing ONLY is_demo = true transactions during Demo Sandbox reset while keeping Live ledger strictly immutable
-- 3) Updates stock alert threshold calculation to percentage-based thresholds (0-100%)
-- 4) Provides row-locked atomic SECURITY DEFINER RPCs callable from server routes via service_role

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_id_fkey;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS legacy_id TEXT UNIQUE;

INSERT INTO public.profiles (id, legacy_id, full_name, email, role, department, is_active) VALUES
  ('e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'staff-admin-1', 'Adaeze Okafor', 'adaeze.okafor@atelierstock.internal', 'administrator', 'Operations & Governance', true),
  ('7630e6ff-bcdc-46c0-8212-3273a47442a7', 'staff-mgr-1', 'Tunde Balogun', 'tunde.balogun@atelierstock.internal', 'inventory_manager', 'Inventory Control', true),
  ('a9191d74-69f0-4ca4-8997-7dcb5cc19a31', 'staff-off-1', 'Chisom Eze', 'chisom.eze@atelierstock.internal', 'store_officer', 'Main Store Room', true),
  ('84eb8d84-ca56-456a-84e8-3e3a2ace7915', 'staff-off-2', 'Ibrahim Musa', 'ibrahim.musa@atelierstock.internal', 'store_officer', 'Print & Fulfillment Floor', true),
  ('20460559-78c6-4d1d-8a5c-7da96f653de1', 'staff-mgmt-1', 'Ngozi Adeyemi', 'ngozi.adeyemi@atelierstock.internal', 'management', 'Executive Leadership', true)
ON CONFLICT (email) DO UPDATE SET
  legacy_id = EXCLUDED.legacy_id,
  full_name = EXCLUDED.full_name,
  role = EXCLUDED.role,
  department = EXCLUDED.department,
  is_active = true,
  updated_at = now();

-- Keep Live Store transactions strictly immutable while permitting Demo Sandbox resets (is_demo = true)
CREATE OR REPLACE FUNCTION public.prevent_stock_transaction_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.is_demo = true THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'stock_transactions is an append-only immutable ledger; use reversals or approved adjustments instead.';
END;
$$;

-- Helper: resolve staff profile UUID from either UUID string or legacy_id (e.g. 'staff-admin-1')
CREATE OR REPLACE FUNCTION public.resolve_profile_uuid(p_actor TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.profiles
  WHERE is_active = true
    AND (id::text = p_actor OR legacy_id = p_actor)
  LIMIT 1;
$$;

-- Compute percentage baseline reference quantity & sync deduplicated variant notifications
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

  v_eff_min := ROUND(((GREATEST(0, LEAST(100, v_rec.min_stock_threshold)) / 100.0) * v_ref_qty)::numeric, 3);
  v_eff_crit := ROUND(((GREATEST(0, LEAST(100, v_rec.critical_stock_threshold)) / 100.0) * v_ref_qty)::numeric, 3);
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

-- Server-callable atomic Stock In
CREATE OR REPLACE FUNCTION public.app_record_stock_in(
  p_variant_id UUID,
  p_quantity NUMERIC,
  p_performed_by UUID,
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
  v_staff public.profiles;
  v_variant RECORD;
  v_balance public.stock_balances;
  v_batch_id UUID := NULL;
  v_tx public.stock_transactions;
  v_qty NUMERIC(14, 3);
  v_new_balance NUMERIC(14, 3);
  v_tx_type public.transaction_type;
BEGIN
  SELECT * INTO v_staff FROM public.profiles WHERE id = p_performed_by AND is_active = true;
  IF NOT FOUND OR v_staff.role NOT IN ('administrator', 'inventory_manager', 'store_officer') THEN
    RAISE EXCEPTION 'FORBIDDEN: Role cannot record stock receipts.';
  END IF;

  v_qty := ROUND(COALESCE(p_quantity, 0)::numeric, 3);
  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Received quantity must be greater than 0.';
  END IF;

  SELECT v.*, u.allows_decimal, pt.is_active AS pt_active, c.is_active AS cat_active
  INTO v_variant
  FROM public.variants v
  JOIN public.units_of_measure u ON u.code = v.unit_code
  JOIN public.product_types pt ON pt.id = v.product_type_id
  JOIN public.categories c ON c.id = pt.category_id
  WHERE v.id = p_variant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Variant not found in active ledger.';
  END IF;
  IF NOT (v_variant.is_active AND v_variant.pt_active AND v_variant.cat_active) THEN
    RAISE EXCEPTION 'INACTIVE_ITEM: Cannot receive stock into an inactive product or category.';
  END IF;
  IF NOT v_variant.allows_decimal AND v_qty <> TRUNC(v_qty) THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Unit "%" requires a whole number quantity.', v_variant.unit_code;
  END IF;
  IF v_variant.track_batches AND (p_batch_number IS NULL OR length(trim(p_batch_number)) = 0) THEN
    RAISE EXCEPTION 'BATCH_REQUIRED: Batch number is required for SKU %.', v_variant.sku;
  END IF;
  IF v_variant.track_expiry AND p_expiry_date IS NULL THEN
    RAISE EXCEPTION 'EXPIRY_REQUIRED: Expiry date is required for SKU %.', v_variant.sku;
  END IF;

  SELECT * INTO v_balance FROM public.stock_balances WHERE variant_id = p_variant_id FOR UPDATE;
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
      v_qty, v_qty, NULLIF(trim(COALESCE(p_notes, '')), ''), v_variant.is_demo
    )
    ON CONFLICT (variant_id, batch_number, is_demo)
    DO UPDATE SET
      initial_quantity = ROUND((public.batches.initial_quantity + EXCLUDED.initial_quantity)::numeric, 3),
      remaining_quantity = ROUND((public.batches.remaining_quantity + EXCLUDED.remaining_quantity)::numeric, 3),
      expiry_date = COALESCE(EXCLUDED.expiry_date, public.batches.expiry_date),
      updated_at = now()
    RETURNING id INTO v_batch_id;
  END IF;

  v_new_balance := ROUND((v_balance.current_quantity + v_qty)::numeric, 3);
  v_tx_type := CASE WHEN p_is_opening THEN 'opening'::public.transaction_type ELSE 'stock_in'::public.transaction_type END;

  INSERT INTO public.stock_transactions (
    reference_number, variant_id, batch_id, transaction_type,
    quantity, signed_quantity, balance_before, balance_after,
    transaction_date, supplier_id, reason, notes, performed_by, is_demo
  )
  VALUES (
    public.generate_tx_reference(CASE WHEN p_is_opening THEN 'TX-OPN' ELSE 'TX-IN' END),
    p_variant_id, v_batch_id, v_tx_type,
    v_qty, v_qty, v_balance.current_quantity, v_new_balance,
    p_received_date, p_supplier_id,
    CASE WHEN p_is_opening THEN 'Opening Stock Balance' ELSE 'Stock Receipt' END,
    NULLIF(trim(COALESCE(p_notes, '')), ''), v_staff.id, v_variant.is_demo
  )
  RETURNING * INTO v_tx;

  UPDATE public.stock_balances
  SET current_quantity = v_new_balance,
      total_received = ROUND((total_received + v_qty)::numeric, 3),
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, p_received_date), p_received_date),
      updated_at = now()
  WHERE variant_id = p_variant_id;

  PERFORM public.app_sync_variant_stock_alerts(p_variant_id);
  RETURN v_tx;
END;
$$;

-- Server-callable atomic Stock Out (supports batch splitting and returns created ledger entries as SETOF)
CREATE OR REPLACE FUNCTION public.app_record_stock_out(
  p_variant_id UUID,
  p_quantity NUMERIC,
  p_reason TEXT,
  p_performed_by UUID,
  p_department_or_project TEXT DEFAULT NULL,
  p_recipient_name TEXT DEFAULT NULL,
  p_batch_id UUID DEFAULT NULL,
  p_issued_date TIMESTAMPTZ DEFAULT now(),
  p_notes TEXT DEFAULT NULL
)
RETURNS SETOF public.stock_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff public.profiles;
  v_variant RECORD;
  v_balance public.stock_balances;
  v_batch public.batches;
  v_tx public.stock_transactions;
  v_qty NUMERIC(14, 3);
  v_running NUMERIC(14, 3);
  v_before NUMERIC(14, 3);
  v_after NUMERIC(14, 3);
  v_remaining_to_deduct NUMERIC(14, 3);
  v_take NUMERIC(14, 3);
  v_base_ref TEXT;
  v_idx INTEGER := 0;
  v_reason TEXT;
BEGIN
  SELECT * INTO v_staff FROM public.profiles WHERE id = p_performed_by AND is_active = true;
  IF NOT FOUND OR v_staff.role NOT IN ('administrator', 'inventory_manager', 'store_officer') THEN
    RAISE EXCEPTION 'FORBIDDEN: Role cannot issue stock.';
  END IF;

  v_qty := ROUND(COALESCE(p_quantity, 0)::numeric, 3);
  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Issued quantity must be greater than 0.';
  END IF;

  v_reason := trim(COALESCE(p_reason, ''));
  IF length(v_reason) = 0 THEN
    RAISE EXCEPTION 'REASON_REQUIRED: Issuing purpose or reason is required.';
  END IF;

  SELECT v.*, u.allows_decimal, pt.is_active AS pt_active, c.is_active AS cat_active
  INTO v_variant
  FROM public.variants v
  JOIN public.units_of_measure u ON u.code = v.unit_code
  JOIN public.product_types pt ON pt.id = v.product_type_id
  JOIN public.categories c ON c.id = pt.category_id
  WHERE v.id = p_variant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Variant not found in active ledger.';
  END IF;
  IF NOT (v_variant.is_active AND v_variant.pt_active AND v_variant.cat_active) THEN
    RAISE EXCEPTION 'INACTIVE_ITEM: Cannot issue stock from an inactive product or category.';
  END IF;
  IF NOT v_variant.allows_decimal AND v_qty <> TRUNC(v_qty) THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Unit "%" requires a whole number quantity.', v_variant.unit_code;
  END IF;

  SELECT * INTO v_balance FROM public.stock_balances WHERE variant_id = p_variant_id FOR UPDATE;
  IF NOT FOUND OR v_balance.current_quantity < v_qty THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK: Cannot issue % % — only % % available in store (negative stock is disabled).',
      v_qty, v_variant.unit_code, COALESCE(v_balance.current_quantity, 0), v_variant.unit_code;
  END IF;

  v_running := v_balance.current_quantity;
  v_base_ref := public.generate_tx_reference('TX-OUT');

  IF p_batch_id IS NOT NULL THEN
    SELECT * INTO v_batch FROM public.batches WHERE id = p_batch_id AND variant_id = p_variant_id FOR UPDATE;
    IF NOT FOUND OR v_batch.remaining_quantity < v_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_BATCH_STOCK: Selected batch has insufficient remaining quantity.';
    END IF;
    UPDATE public.batches SET remaining_quantity = ROUND((remaining_quantity - v_qty)::numeric, 3), updated_at = now()
    WHERE id = p_batch_id;

    v_after := ROUND((v_running - v_qty)::numeric, 3);
    INSERT INTO public.stock_transactions (
      reference_number, variant_id, batch_id, transaction_type,
      quantity, signed_quantity, balance_before, balance_after,
      transaction_date, reason, department_or_project, recipient_name,
      notes, performed_by, is_demo
    )
    VALUES (
      v_base_ref, p_variant_id, p_batch_id, 'stock_out',
      v_qty, -v_qty, v_running, v_after,
      p_issued_date, v_reason, NULLIF(trim(COALESCE(p_department_or_project, '')), ''),
      NULLIF(trim(COALESCE(p_recipient_name, '')), ''), NULLIF(trim(COALESCE(p_notes, '')), ''),
      v_staff.id, v_variant.is_demo
    )
    RETURNING * INTO v_tx;
    RETURN NEXT v_tx;
    v_running := v_after;
  ELSIF v_variant.track_batches THEN
    v_remaining_to_deduct := v_qty;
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
      v_idx := v_idx + 1;
      v_before := v_running;
      v_after := ROUND((v_before - v_take)::numeric, 3);

      UPDATE public.batches SET remaining_quantity = ROUND((remaining_quantity - v_take)::numeric, 3), updated_at = now()
      WHERE id = v_batch.id;

      INSERT INTO public.stock_transactions (
        reference_number, variant_id, batch_id, transaction_type,
        quantity, signed_quantity, balance_before, balance_after,
        transaction_date, reason, department_or_project, recipient_name,
        notes, performed_by, is_demo
      )
      VALUES (
        v_base_ref || '-' || lpad(v_idx::text, 2, '0'),
        p_variant_id, v_batch.id, 'stock_out',
        v_take, -v_take, v_before, v_after,
        p_issued_date, v_reason, NULLIF(trim(COALESCE(p_department_or_project, '')), ''),
        NULLIF(trim(COALESCE(p_recipient_name, '')), ''), NULLIF(trim(COALESCE(p_notes, '')), ''),
        v_staff.id, v_variant.is_demo
      )
      RETURNING * INTO v_tx;
      RETURN NEXT v_tx;

      v_running := v_after;
      v_remaining_to_deduct := ROUND((v_remaining_to_deduct - v_take)::numeric, 3);
    END LOOP;

    IF v_remaining_to_deduct > 0 THEN
      RAISE EXCEPTION 'INSUFFICIENT_BATCH_STOCK: Batch-tracked inventory lacks sufficient unallocated batch units.';
    END IF;
  ELSE
    v_after := ROUND((v_running - v_qty)::numeric, 3);
    INSERT INTO public.stock_transactions (
      reference_number, variant_id, batch_id, transaction_type,
      quantity, signed_quantity, balance_before, balance_after,
      transaction_date, reason, department_or_project, recipient_name,
      notes, performed_by, is_demo
    )
    VALUES (
      v_base_ref, p_variant_id, NULL, 'stock_out',
      v_qty, -v_qty, v_running, v_after,
      p_issued_date, v_reason, NULLIF(trim(COALESCE(p_department_or_project, '')), ''),
      NULLIF(trim(COALESCE(p_recipient_name, '')), ''), NULLIF(trim(COALESCE(p_notes, '')), ''),
      v_staff.id, v_variant.is_demo
    )
    RETURNING * INTO v_tx;
    RETURN NEXT v_tx;
    v_running := v_after;
  END IF;

  UPDATE public.stock_balances
  SET current_quantity = v_running,
      total_issued = ROUND((total_issued + v_qty)::numeric, 3),
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, p_issued_date), p_issued_date),
      updated_at = now()
  WHERE variant_id = p_variant_id;

  PERFORM public.app_sync_variant_stock_alerts(p_variant_id);
END;
$$;

-- Server-callable atomic Adjustment (Administrator only)
CREATE OR REPLACE FUNCTION public.app_record_stock_adjustment(
  p_variant_id UUID,
  p_direction TEXT,
  p_quantity NUMERIC,
  p_reason TEXT,
  p_performed_by UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.stock_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff public.profiles;
  v_variant public.variants;
  v_balance public.stock_balances;
  v_qty NUMERIC(14, 3);
  v_signed NUMERIC(14, 3);
  v_new_balance NUMERIC(14, 3);
  v_tx_type public.transaction_type;
  v_tx public.stock_transactions;
BEGIN
  SELECT * INTO v_staff FROM public.profiles WHERE id = p_performed_by AND is_active = true;
  IF NOT FOUND OR v_staff.role <> 'administrator' THEN
    RAISE EXCEPTION 'FORBIDDEN: Only Administrators may record authorized stock adjustments.';
  END IF;

  v_qty := ROUND(COALESCE(p_quantity, 0)::numeric, 3);
  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Adjustment quantity must be greater than 0.';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'REASON_REQUIRED: Adjustment reason is required.';
  END IF;

  SELECT * INTO v_variant FROM public.variants WHERE id = p_variant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Variant not found.';
  END IF;

  SELECT * INTO v_balance FROM public.stock_balances WHERE variant_id = p_variant_id FOR UPDATE;
  IF p_direction = 'increase' THEN
    v_signed := v_qty;
    v_tx_type := 'adjustment_in';
  ELSIF p_direction = 'decrease' THEN
    v_signed := -v_qty;
    v_tx_type := 'adjustment_out';
  ELSE
    RAISE EXCEPTION 'INVALID_INPUT: Invalid adjustment direction %', p_direction;
  END IF;

  v_new_balance := ROUND((COALESCE(v_balance.current_quantity, 0) + v_signed)::numeric, 3);
  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK: Adjustment would result in negative stock.';
  END IF;

  INSERT INTO public.stock_transactions (
    reference_number, variant_id, transaction_type,
    quantity, signed_quantity, balance_before, balance_after,
    transaction_date, reason, notes, performed_by, approved_by, is_demo
  )
  VALUES (
    public.generate_tx_reference('TX-ADJ'),
    p_variant_id, v_tx_type,
    v_qty, v_signed, COALESCE(v_balance.current_quantity, 0), v_new_balance,
    now(), trim(p_reason), NULLIF(trim(COALESCE(p_notes, '')), ''), v_staff.id, v_staff.id, v_variant.is_demo
  )
  RETURNING * INTO v_tx;

  UPDATE public.stock_balances
  SET current_quantity = v_new_balance,
      net_adjustments = ROUND((net_adjustments + v_signed)::numeric, 3),
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, now()), now()),
      updated_at = now()
  WHERE variant_id = p_variant_id;

  PERFORM public.app_sync_variant_stock_alerts(p_variant_id);
  RETURN v_tx;
END;
$$;

-- Server-callable atomic Transaction Reversal (Administrator only)
CREATE OR REPLACE FUNCTION public.app_reverse_stock_transaction(
  p_transaction_id UUID,
  p_reason TEXT,
  p_performed_by UUID
)
RETURNS public.stock_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff public.profiles;
  v_orig public.stock_transactions;
  v_balance public.stock_balances;
  v_signed NUMERIC(14, 3);
  v_new_balance NUMERIC(14, 3);
  v_tx public.stock_transactions;
BEGIN
  SELECT * INTO v_staff FROM public.profiles WHERE id = p_performed_by AND is_active = true;
  IF NOT FOUND OR v_staff.role <> 'administrator' THEN
    RAISE EXCEPTION 'FORBIDDEN: Only Administrators may reverse completed transactions.';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'REASON_REQUIRED: Reversal reason is required.';
  END IF;

  SELECT * INTO v_orig FROM public.stock_transactions WHERE id = p_transaction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Transaction not found.';
  END IF;
  IF v_orig.transaction_type = 'reversal' THEN
    RAISE EXCEPTION 'INVALID_OPERATION: Cannot reverse a reversal entry.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.stock_transactions WHERE reversed_transaction_id = p_transaction_id) THEN
    RAISE EXCEPTION 'ALREADY_REVERSED: Transaction % has already been reversed.', v_orig.reference_number;
  END IF;

  SELECT * INTO v_balance FROM public.stock_balances WHERE variant_id = v_orig.variant_id FOR UPDATE;
  v_signed := ROUND((-v_orig.signed_quantity)::numeric, 3);
  v_new_balance := ROUND((v_balance.current_quantity + v_signed)::numeric, 3);
  IF v_new_balance < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK: Reversing % would cause negative stock.', v_orig.reference_number;
  END IF;

  INSERT INTO public.stock_transactions (
    reference_number, variant_id, batch_id, transaction_type,
    quantity, signed_quantity, balance_before, balance_after,
    transaction_date, reason, notes, performed_by, approved_by,
    reversed_transaction_id, is_demo
  )
  VALUES (
    public.generate_tx_reference('TX-REV'),
    v_orig.variant_id, v_orig.batch_id, 'reversal',
    abs(v_signed), v_signed, v_balance.current_quantity, v_new_balance,
    now(), format('Reversal of %s: %s', v_orig.reference_number, trim(p_reason)),
    v_orig.notes, v_staff.id, v_staff.id, p_transaction_id, v_orig.is_demo
  )
  RETURNING * INTO v_tx;

  UPDATE public.stock_balances
  SET current_quantity = v_new_balance,
      net_adjustments = ROUND((net_adjustments + v_signed)::numeric, 3),
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, now()), now()),
      updated_at = now()
  WHERE variant_id = v_orig.variant_id;

  PERFORM public.app_sync_variant_stock_alerts(v_orig.variant_id);
  RETURN v_tx;
END;
$$;

-- Demo sandbox reset helper callable by service_role
CREATE OR REPLACE FUNCTION public.app_clear_demo_sandbox()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.notifications WHERE is_demo = true;
  DELETE FROM public.report_logs WHERE is_demo = true;
  DELETE FROM public.stock_adjustment_requests WHERE is_demo = true;
  DELETE FROM public.stock_transactions WHERE is_demo = true;
  DELETE FROM public.batches WHERE is_demo = true;
  DELETE FROM public.stock_balances WHERE is_demo = true;
  DELETE FROM public.variants WHERE is_demo = true;
  DELETE FROM public.product_types WHERE is_demo = true;
  DELETE FROM public.categories WHERE is_demo = true;
  DELETE FROM public.suppliers WHERE is_demo = true;
END;
$$;
