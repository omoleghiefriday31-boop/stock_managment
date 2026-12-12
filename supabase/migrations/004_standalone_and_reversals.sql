-- 004_standalone_and_reversals.sql
-- Adds standalone product flag (allowing 2-level Category -> Product without forced sub-variants)
-- and atomic reversal / authorized adjustment RPCs.

ALTER TABLE public.product_types
  ADD COLUMN IF NOT EXISTS is_standalone BOOLEAN NOT NULL DEFAULT false;

-- Atomic Authorized Stock Adjustment (Administrator only)
CREATE OR REPLACE FUNCTION public.record_stock_adjustment(
  p_variant_id UUID,
  p_direction TEXT,
  p_quantity NUMERIC(14, 3),
  p_reason TEXT,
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
  v_signed NUMERIC(14, 3);
  v_new_balance NUMERIC(14, 3);
  v_tx_type public.transaction_type;
  v_tx public.stock_transactions;
BEGIN
  v_role := public.current_staff_role();
  IF v_role <> 'administrator' THEN
    RAISE EXCEPTION 'Unauthorized: only Administrators may post direct stock adjustments.';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Adjustment quantity must be strictly positive.';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Adjustment reason is required.';
  END IF;

  SELECT * INTO v_variant FROM public.variants WHERE id = p_variant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variant not found.';
  END IF;

  SELECT * INTO v_balance FROM public.stock_balances WHERE variant_id = p_variant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stock balance record missing.';
  END IF;

  IF p_direction = 'increase' THEN
    v_signed := p_quantity;
    v_tx_type := 'adjustment_in';
  ELSIF p_direction = 'decrease' THEN
    v_signed := -p_quantity;
    v_tx_type := 'adjustment_out';
  ELSE
    RAISE EXCEPTION 'Invalid adjustment direction: %', p_direction;
  END IF;

  v_new_balance := v_balance.current_quantity + v_signed;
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
    p_quantity, v_signed, v_balance.current_quantity, v_new_balance,
    now(), trim(p_reason), p_notes, auth.uid(), auth.uid(), v_variant.is_demo
  )
  RETURNING * INTO v_tx;

  UPDATE public.stock_balances
  SET current_quantity = v_new_balance,
      net_adjustments = net_adjustments + v_signed,
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, now()), now()),
      updated_at = now()
  WHERE variant_id = p_variant_id;

  PERFORM public.sync_variant_stock_alerts(p_variant_id);
  RETURN v_tx;
END;
$$;

-- Atomic Transaction Reversal (Administrator only, prevents double-reversal & negative stock)
CREATE OR REPLACE FUNCTION public.reverse_stock_transaction(
  p_transaction_id UUID,
  p_reason TEXT
)
RETURNS public.stock_transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role public.staff_role;
  v_orig public.stock_transactions;
  v_balance public.stock_balances;
  v_signed NUMERIC(14, 3);
  v_new_balance NUMERIC(14, 3);
  v_tx public.stock_transactions;
BEGIN
  v_role := public.current_staff_role();
  IF v_role <> 'administrator' THEN
    RAISE EXCEPTION 'Unauthorized: only Administrators may reverse completed transactions.';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Reversal reason is required.';
  END IF;

  SELECT * INTO v_orig FROM public.stock_transactions WHERE id = p_transaction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original transaction not found.';
  END IF;

  IF v_orig.transaction_type = 'reversal' THEN
    RAISE EXCEPTION 'Cannot reverse a reversal transaction.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.stock_transactions WHERE reversed_transaction_id = p_transaction_id) THEN
    RAISE EXCEPTION 'Transaction % has already been reversed.', v_orig.reference_number;
  END IF;

  SELECT * INTO v_balance FROM public.stock_balances WHERE variant_id = v_orig.variant_id FOR UPDATE;
  v_signed := -v_orig.signed_quantity;
  v_new_balance := v_balance.current_quantity + v_signed;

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
    v_orig.notes, auth.uid(), auth.uid(), p_transaction_id, v_orig.is_demo
  )
  RETURNING * INTO v_tx;

  UPDATE public.stock_balances
  SET current_quantity = v_new_balance,
      net_adjustments = net_adjustments + v_signed,
      last_transaction_at = GREATEST(COALESCE(last_transaction_at, now()), now()),
      updated_at = now()
  WHERE variant_id = v_orig.variant_id;

  PERFORM public.sync_variant_stock_alerts(v_orig.variant_id);
  RETURN v_tx;
END;
$$;
