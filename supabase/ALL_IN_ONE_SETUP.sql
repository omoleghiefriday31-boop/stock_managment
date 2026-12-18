-- ALL_IN_ONE_SETUP.sql
-- For a BRAND-NEW empty Supabase project: copy ALL of this file, paste into Supabase SQL Editor, and click Run once.
-- Generated strictly from supabase/migrations/001 through 016.

-- >>> supabase/migrations/001_core_schema.sql
-- 001_core_schema.sql
-- Premium Enterprise Inventory & Stock Management System
-- PostgreSQL / Supabase Core Schema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
CREATE TYPE public.staff_role AS ENUM (
  'administrator',
  'inventory_manager',
  'store_officer',
  'management'
);

CREATE TYPE public.allocation_strategy AS ENUM (
  'NONE',
  'FIFO',
  'FEFO'
);

CREATE TYPE public.transaction_type AS ENUM (
  'opening',
  'stock_in',
  'stock_out',
  'adjustment_in',
  'adjustment_out',
  'reversal'
);

CREATE TYPE public.adjustment_status AS ENUM (
  'pending',
  'approved',
  'rejected'
);

CREATE TYPE public.alert_type AS ENUM (
  'low_stock',
  'critical_stock',
  'out_of_stock',
  'batch_expiring',
  'batch_expired',
  'adjustment_pending'
);

CREATE TYPE public.alert_severity AS ENUM (
  'info',
  'warning',
  'critical'
);

-- Staff Profiles (extends auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role public.staff_role NOT NULL DEFAULT 'store_officer',
  department TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Configurable Units of Measure
CREATE TABLE public.units_of_measure (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  allows_decimal BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.units_of_measure (code, label, allows_decimal) VALUES
  ('pieces', 'Pieces', false),
  ('bottles', 'Bottles', false),
  ('packs', 'Packs', false),
  ('rolls', 'Rolls', true),
  ('sheets', 'Sheets', false),
  ('litres', 'Litres', true)
ON CONFLICT (code) DO NOTHING;

-- Category -> Product Type -> Variant Hierarchy (Zero hardcoding)
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  custom_field_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (slug, is_demo)
);

CREATE TABLE public.product_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (category_id, slug, is_demo)
);

CREATE TABLE public.variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_type_id UUID NOT NULL REFERENCES public.product_types(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  sku TEXT NOT NULL,
  unit_code TEXT NOT NULL REFERENCES public.units_of_measure(code) ON DELETE RESTRICT,
  min_stock_threshold NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (min_stock_threshold >= 0),
  critical_stock_threshold NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (critical_stock_threshold >= 0),
  reorder_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (reorder_quantity >= 0),
  track_batches BOOLEAN NOT NULL DEFAULT false,
  track_expiry BOOLEAN NOT NULL DEFAULT false,
  allocation_strategy public.allocation_strategy NOT NULL DEFAULT 'NONE',
  custom_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sku, is_demo)
);

CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Batches (optional per variant)
CREATE TABLE public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES public.variants(id) ON DELETE RESTRICT,
  batch_number TEXT NOT NULL,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  received_date DATE NOT NULL,
  expiry_date DATE,
  initial_quantity NUMERIC(14, 3) NOT NULL CHECK (initial_quantity >= 0),
  remaining_quantity NUMERIC(14, 3) NOT NULL CHECK (remaining_quantity >= 0),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (variant_id, batch_number, is_demo)
);

-- Materialized Balance Cache (updated exclusively inside atomic ledger RPCs)
CREATE TABLE public.stock_balances (
  variant_id UUID PRIMARY KEY REFERENCES public.variants(id) ON DELETE CASCADE,
  current_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (current_quantity >= 0),
  total_received NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (total_received >= 0),
  total_issued NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (total_issued >= 0),
  net_adjustments NUMERIC(14, 3) NOT NULL DEFAULT 0,
  last_transaction_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-Only Immutable Stock Transaction Ledger
CREATE TABLE public.stock_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number TEXT NOT NULL UNIQUE,
  variant_id UUID NOT NULL REFERENCES public.variants(id) ON DELETE RESTRICT,
  batch_id UUID REFERENCES public.batches(id) ON DELETE RESTRICT,
  transaction_type public.transaction_type NOT NULL,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  signed_quantity NUMERIC(14, 3) NOT NULL,
  balance_before NUMERIC(14, 3) NOT NULL CHECK (balance_before >= 0),
  balance_after NUMERIC(14, 3) NOT NULL CHECK (balance_after >= 0),
  transaction_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  reason TEXT,
  department_or_project TEXT,
  recipient_name TEXT,
  notes TEXT,
  performed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reversed_transaction_id UUID REFERENCES public.stock_transactions(id) ON DELETE RESTRICT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tx_variant_date ON public.stock_transactions (variant_id, transaction_date DESC);
CREATE INDEX idx_tx_demo_date ON public.stock_transactions (is_demo, transaction_date DESC);
CREATE INDEX idx_tx_performed_by ON public.stock_transactions (performed_by, transaction_date DESC);
CREATE INDEX idx_variants_type_demo ON public.variants (product_type_id, is_demo, is_active);

-- Immutability Trigger on stock_transactions (forbid UPDATE or DELETE)
CREATE OR REPLACE FUNCTION public.prevent_stock_transaction_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'stock_transactions is an append-only immutable ledger; use reversals or approved adjustments instead.';
END;
$$;

CREATE TRIGGER trg_stock_transactions_immutable
  BEFORE UPDATE OR DELETE ON public.stock_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_stock_transaction_mutation();

-- Auto-create balance row when a variant is created
CREATE OR REPLACE FUNCTION public.init_variant_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.stock_balances (variant_id, is_demo)
  VALUES (NEW.id, NEW.is_demo)
  ON CONFLICT (variant_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_variants_init_balance
  AFTER INSERT ON public.variants
  FOR EACH ROW
  EXECUTE FUNCTION public.init_variant_balance();

-- Adjustment Approval Queue
CREATE TABLE public.stock_adjustment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES public.variants(id) ON DELETE RESTRICT,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  direction TEXT NOT NULL CHECK (direction IN ('increase', 'decrease')),
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  reason TEXT NOT NULL,
  notes TEXT,
  status public.adjustment_status NOT NULL DEFAULT 'pending',
  requested_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  resulting_transaction_id UUID REFERENCES public.stock_transactions(id) ON DELETE RESTRICT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Deduplicated Notifications Table
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID REFERENCES public.variants(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE,
  alert_type public.alert_type NOT NULL,
  severity public.alert_severity NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  email_sent BOOLEAN NOT NULL DEFAULT false,
  resolved_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prevent repeated alerts for the same unresolved stock/batch condition
CREATE UNIQUE INDEX idx_notifications_dedupe_active
  ON public.notifications (
    COALESCE(variant_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid),
    alert_type,
    is_demo
  )
  WHERE resolved_at IS NULL;

-- >>> supabase/migrations/002_rls_policies.sql
-- 002_rls_policies.sql
-- Database-level Role-Based Access Control (RBAC) via Supabase Row Level Security

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units_of_measure ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_adjustment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Helper to fetch authenticated active user role safely
CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS public.staff_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true
  LIMIT 1;
$$;

-- Profiles: users read active profiles; only administrator modifies roles/users
CREATE POLICY profiles_select_auth ON public.profiles
  FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY profiles_admin_write ON public.profiles
  FOR ALL TO authenticated
  USING (public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');

-- Catalogue & Reference Read Access: all active staff roles
CREATE POLICY units_read_all ON public.units_of_measure
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY units_admin_write ON public.units_of_measure
  FOR ALL TO authenticated
  USING (public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');

CREATE POLICY categories_read_all ON public.categories
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY categories_manage_write ON public.categories
  FOR ALL TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'inventory_manager'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'inventory_manager'));

CREATE POLICY product_types_read_all ON public.product_types
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY product_types_manage_write ON public.product_types
  FOR ALL TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'inventory_manager'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'inventory_manager'));

CREATE POLICY variants_read_all ON public.variants
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY variants_manage_write ON public.variants
  FOR ALL TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'inventory_manager'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'inventory_manager'));

CREATE POLICY suppliers_read_all ON public.suppliers
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY suppliers_manage_write ON public.suppliers
  FOR ALL TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'inventory_manager'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'inventory_manager'));

-- Balances, Batches & Ledger: read-only for clients; mutations ONLY via atomic SECURITY DEFINER RPCs
CREATE POLICY batches_read_all ON public.batches
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY stock_balances_read_all ON public.stock_balances
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY stock_transactions_read_all ON public.stock_transactions
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

-- Adjustment Requests
CREATE POLICY adjustments_read_all ON public.stock_adjustment_requests
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY adjustments_insert_staff ON public.stock_adjustment_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() IN ('administrator', 'inventory_manager')
    AND requested_by = auth.uid()
  );

-- Notifications
CREATE POLICY notifications_read_all ON public.notifications
  FOR SELECT TO authenticated USING (public.current_staff_role() IS NOT NULL);

CREATE POLICY notifications_mark_read ON public.notifications
  FOR UPDATE TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'inventory_manager', 'store_officer'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'inventory_manager', 'store_officer'));

-- >>> supabase/migrations/003_atomic_ledger_rpcs.sql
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

-- >>> supabase/migrations/004_standalone_and_reversals.sql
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

-- >>> supabase/migrations/005_report_audit_logs.sql
-- 005_report_audit_logs.sql
-- Tracks report preview and export activity (user, report type, date range, timestamp)

CREATE TABLE IF NOT EXISTS public.report_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  generated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  report_type TEXT NOT NULL,
  export_format TEXT NOT NULL CHECK (export_format IN ('preview', 'xlsx', 'pdf')),
  date_range_label TEXT NOT NULL,
  filters_summary TEXT NOT NULL DEFAULT 'All inventory',
  is_demo BOOLEAN NOT NULL DEFAULT false,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.report_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY report_logs_read_auth ON public.report_logs
  FOR SELECT TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'management', 'inventory_manager'));

CREATE POLICY report_logs_insert_auth ON public.report_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() IN ('administrator', 'management', 'inventory_manager')
    AND generated_by = auth.uid()
  );

-- >>> supabase/migrations/006_min_stock_percent.sql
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

-- >>> supabase/migrations/007_supabase_app_bridge.sql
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
  ('e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'staff-admin-1', 'FRIDAY', 'omoleghiefriday31@gmail.com', 'administrator', 'Operations & Governance', true),
  ('7630e6ff-bcdc-46c0-8212-3273a47442a7', 'staff-mgr-1', 'Favour', 'ifeoluwamichael448@gmail.com', 'inventory_manager', 'Inventory Control', true),
  ('a9191d74-69f0-4ca4-8997-7dcb5cc19a31', 'staff-off-1', 'LOVE', 'loveolaoye2@gmail.com', 'store_officer', 'Main Store Room', true),
  ('20460559-78c6-4d1d-8a5c-7da96f653de1', 'staff-mgmt-1', 'Mr Paul', 'mr.paul@xtremecardz.internal', 'management', 'Executive Leadership', true)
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

-- >>> supabase/migrations/008_localhost_live_data.sql
-- 008_localhost_live_data.sql
-- Migrates your Live Store records from local .local-data/inventory.db into Supabase PostgreSQL.
-- Safe & idempotent: uses ON CONFLICT DO NOTHING and preserves newer stock balances if already populated.

BEGIN;

-- Categories (Live Store)
INSERT INTO public.categories (id, name, slug, description, custom_field_schema, sort_order, is_active, is_demo, created_at, updated_at) VALUES ('5a39c7e3-fe5d-4e3f-8092-f91ad29793a4', 'CARD', 'card', 'RFID, NFC, Mifare, Metal, Acrylic, Gold, Dual member Chip, and Normal card ,bamboo card, fiber card', '[{"key":"eggshell","label":"EGGSHELL","type":"text"}]'::jsonb, 1, true, false, '2026-12-05T08:48:24.238Z'::timestamptz, '2026-12-10T11:31:48.611Z'::timestamptz) ON CONFLICT (slug, is_demo) DO NOTHING;

-- Product Types (Live Store)
INSERT INTO public.product_types (id, category_id, name, slug, description, is_standalone, is_active, is_demo, created_at, updated_at) VALUES ('9fbf48a9-4d41-44f2-81c8-2c75e4de2d56', '5a39c7e3-fe5d-4e3f-8092-f91ad29793a4', 'RFID', 'rfid', NULL, false, true, false, '2026-12-11T15:21:32.026Z'::timestamptz, '2026-12-11T15:21:32.026Z'::timestamptz) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_types (id, category_id, name, slug, description, is_standalone, is_active, is_demo, created_at, updated_at) VALUES ('50b82006-db1d-4117-89df-84a79dff8032', '5a39c7e3-fe5d-4e3f-8092-f91ad29793a4', 'NFC', 'nfc', NULL, false, true, false, '2026-12-11T15:29:28.763Z'::timestamptz, '2026-12-11T15:29:28.763Z'::timestamptz) ON CONFLICT (id) DO NOTHING;

-- Variants / Stock Items (Live Store)
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('ce9426d7-4396-4bcf-8850-70c7d3f06399', '9fbf48a9-4d41-44f2-81c8-2c75e4de2d56', 'Classic Lustre', 'CAR-RFID-CLA', 'pieces', 10, 0, 'percent', 2680, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:21:32.068Z'::timestamptz, '2026-12-11T15:25:39.164Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('032129eb-64bd-4a48-8e20-36d84c7be685', '9fbf48a9-4d41-44f2-81c8-2c75e4de2d56', 'Egg shell', 'CAR-RFID-EGG', 'pieces', 10, 0, 'percent', 2250, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:23:23.081Z'::timestamptz, '2026-12-11T15:23:23.081Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('4b399481-62de-44c3-8ef4-493d4192078c', '9fbf48a9-4d41-44f2-81c8-2c75e4de2d56', 'Translux', 'CAR-RFID-TRA', 'pieces', 10, 0, 'percent', 970, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:25:14.257Z'::timestamptz, '2026-12-11T15:25:14.257Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('4da1ead6-53d9-448f-865e-4fdeb079544c', '9fbf48a9-4d41-44f2-81c8-2c75e4de2d56', 'Nubis', 'CAR-RFID-NUB', 'pieces', 10, 0, 'percent', 980, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:26:12.815Z'::timestamptz, '2026-12-11T15:26:12.815Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('1aeef4cb-9d14-47fc-8ef4-9f3a1329d302', '9fbf48a9-4d41-44f2-81c8-2c75e4de2d56', 'Dual Chip (eggshell)', 'CAR-RFID-DUA', 'pieces', 10, 0, 'percent', 1492, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:27:48.115Z'::timestamptz, '2026-12-11T15:43:06.120Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('ccfbaeac-3b0d-4df9-807f-0532ce6a0798', '50b82006-db1d-4117-89df-84a79dff8032', 'Classic Lustre', 'CAR-NFC-CLA', 'pieces', 10, 0, 'percent', 100, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:29:28.804Z'::timestamptz, '2026-12-11T15:29:28.804Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('5b6bb1a3-cba5-4f4b-85fa-6efb23034295', '50b82006-db1d-4117-89df-84a79dff8032', 'Translux', 'CAR-NFC-TRA', 'pieces', 10, 0, 'percent', 300, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:30:33.407Z'::timestamptz, '2026-12-11T15:30:33.407Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('5a3b3043-e37b-4511-8be5-13d0350d3ae0', '50b82006-db1d-4117-89df-84a79dff8032', 'Egg Shell', 'CAR-NFC-EGG', 'pieces', 10, 0, 'percent', 480, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:34:57.906Z'::timestamptz, '2026-12-11T15:34:57.906Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('80e04da5-08ea-4450-895f-13ad2f5e7cff', '50b82006-db1d-4117-89df-84a79dff8032', 'Nubis', 'CAR-NFC-NUB', 'pieces', 10, 0, 'percent', 650, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:35:33.691Z'::timestamptz, '2026-12-11T15:35:33.691Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;
INSERT INTO public.variants (id, product_type_id, name, sku, unit_code, min_stock_threshold, critical_stock_threshold, threshold_mode, reorder_quantity, track_batches, track_expiry, allocation_strategy, custom_attributes, is_active, is_demo, created_at, updated_at) VALUES ('8971f651-bbd5-4979-88b3-e08f4e26f97f', '50b82006-db1d-4117-89df-84a79dff8032', 'Metal cards', 'CAR-NFC-MET', 'pieces', 10, 0, 'percent', 188, false, false, 'NONE'::public.allocation_strategy, '{}'::jsonb, true, false, '2026-12-11T15:37:04.355Z'::timestamptz, '2026-12-11T15:37:04.355Z'::timestamptz) ON CONFLICT (sku, is_demo) DO NOTHING;

-- Immutable Ledger Transactions (Live Store)
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('f588bcdc-ac86-4e34-81d2-01543fba13fc', 'TX-OPN-20261211-0EF881', 'ce9426d7-4396-4bcf-8850-70c7d3f06399', NULL, 'opening'::public.transaction_type, 2680, 2680, 0, 2680, '2026-12-11T15:21:32.068Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:21:32.068Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('bb6deb86-3399-49b1-8a73-add58f47d4ad', 'TX-OPN-20261211-E76724', '032129eb-64bd-4a48-8e20-36d84c7be685', NULL, 'opening'::public.transaction_type, 2250, 2250, 0, 2250, '2026-12-11T15:23:23.081Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:23:23.081Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('e6bd4ad1-2643-48a3-8009-aab28d4d4c9c', 'TX-OPN-20261211-D3EB6A', '4b399481-62de-44c3-8ef4-493d4192078c', NULL, 'opening'::public.transaction_type, 970, 970, 0, 970, '2026-12-11T15:25:14.257Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:25:14.257Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('7d6476c2-f4b9-4669-89a0-8a9b84988e20', 'TX-OPN-20261211-099591', '4da1ead6-53d9-448f-865e-4fdeb079544c', NULL, 'opening'::public.transaction_type, 980, 980, 0, 980, '2026-12-11T15:26:12.815Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:26:12.815Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('52ee8ecb-7ac9-427e-80c7-5969456785b6', 'TX-OPN-20261211-34D373', '1aeef4cb-9d14-47fc-8ef4-9f3a1329d302', NULL, 'opening'::public.transaction_type, 1492, 1492, 0, 1492, '2026-12-11T15:27:48.115Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:27:48.115Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('e79ae1e0-4858-4c2f-8a44-3203166befa9', 'TX-OPN-20261211-4F6F0E', 'ccfbaeac-3b0d-4df9-807f-0532ce6a0798', NULL, 'opening'::public.transaction_type, 1, 1, 0, 1, '2026-12-11T15:29:28.804Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:29:28.804Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('9525a3ca-57d7-4d94-8123-cdd7408ba2bc', 'TX-OPN-20261211-EC9CA5', '5b6bb1a3-cba5-4f4b-85fa-6efb23034295', NULL, 'opening'::public.transaction_type, 300, 300, 0, 300, '2026-12-11T15:30:33.407Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:30:33.407Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('99c66407-313d-4591-80da-59f7076a8d3a', 'TX-OPN-20261211-B6ECFE', '5a3b3043-e37b-4511-8be5-13d0350d3ae0', NULL, 'opening'::public.transaction_type, 480, 480, 0, 480, '2026-12-11T15:34:57.906Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:34:57.906Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('2b38ab1f-f347-4d01-853c-a3f685f82c58', 'TX-OPN-20261211-AA57B0', '80e04da5-08ea-4450-895f-13ad2f5e7cff', NULL, 'opening'::public.transaction_type, 650, 650, 0, 650, '2026-12-11T15:35:33.691Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:35:33.691Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;
INSERT INTO public.stock_transactions (id, reference_number, variant_id, batch_id, transaction_type, quantity, signed_quantity, balance_before, balance_after, transaction_date, supplier_id, reason, department_or_project, recipient_name, notes, performed_by, approved_by, reversed_transaction_id, is_demo, created_at) VALUES ('0da896a7-e85e-4c03-82de-5fd53d733451', 'TX-OPN-20261211-A610F2', '8971f651-bbd5-4979-88b3-e08f4e26f97f', NULL, 'opening'::public.transaction_type, 188, 188, 0, 188, '2026-12-11T15:37:04.355Z'::timestamptz, NULL, 'Opening Stock Balance', NULL, NULL, 'Opening balance recorded upon SKU creation', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', NULL, NULL, false, '2026-12-11T15:37:04.355Z'::timestamptz) ON CONFLICT (reference_number) DO NOTHING;

-- Synchronize Balances (only when empty / uninitialized)
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('ce9426d7-4396-4bcf-8850-70c7d3f06399', 2680, 2680, 0, 0, '2026-12-11T15:21:32.068Z'::timestamptz, false, '2026-12-11T15:21:32.068Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('032129eb-64bd-4a48-8e20-36d84c7be685', 2250, 2250, 0, 0, '2026-12-11T15:23:23.081Z'::timestamptz, false, '2026-12-11T15:23:23.081Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('4b399481-62de-44c3-8ef4-493d4192078c', 970, 970, 0, 0, '2026-12-11T15:25:14.257Z'::timestamptz, false, '2026-12-11T15:25:14.257Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('4da1ead6-53d9-448f-865e-4fdeb079544c', 980, 980, 0, 0, '2026-12-11T15:26:12.815Z'::timestamptz, false, '2026-12-11T15:26:12.815Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('1aeef4cb-9d14-47fc-8ef4-9f3a1329d302', 1492, 1492, 0, 0, '2026-12-11T15:27:48.115Z'::timestamptz, false, '2026-12-11T15:27:48.115Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('ccfbaeac-3b0d-4df9-807f-0532ce6a0798', 1, 1, 0, 0, '2026-12-11T15:29:28.804Z'::timestamptz, false, '2026-12-11T15:29:28.804Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('5b6bb1a3-cba5-4f4b-85fa-6efb23034295', 300, 300, 0, 0, '2026-12-11T15:30:33.407Z'::timestamptz, false, '2026-12-11T15:30:33.407Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('5a3b3043-e37b-4511-8be5-13d0350d3ae0', 480, 480, 0, 0, '2026-12-11T15:34:57.906Z'::timestamptz, false, '2026-12-11T15:34:57.906Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('80e04da5-08ea-4450-895f-13ad2f5e7cff', 650, 650, 0, 0, '2026-12-11T15:35:33.691Z'::timestamptz, false, '2026-12-11T15:35:33.691Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;
INSERT INTO public.stock_balances (variant_id, current_quantity, total_received, total_issued, net_adjustments, last_transaction_at, is_demo, updated_at) VALUES ('8971f651-bbd5-4979-88b3-e08f4e26f97f', 188, 188, 0, 0, '2026-12-11T15:37:04.355Z'::timestamptz, false, '2026-12-11T15:37:04.355Z'::timestamptz) ON CONFLICT (variant_id) DO UPDATE SET current_quantity = EXCLUDED.current_quantity, total_received = EXCLUDED.total_received, total_issued = EXCLUDED.total_issued, net_adjustments = EXCLUDED.net_adjustments, last_transaction_at = EXCLUDED.last_transaction_at, updated_at = EXCLUDED.updated_at WHERE public.stock_balances.last_transaction_at IS NULL;

-- Report Audit Logs (Live Store)
INSERT INTO public.report_logs (id, generated_by, report_type, export_format, date_range_label, filters_summary, is_demo, generated_at) VALUES ('595edd3a-306e-4e5a-8a39-29455b3f980b', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'stock_usage', 'preview', 'Today (Dec 11, 2026)', 'All inventory', false, '2026-12-11T15:31:09.336Z'::timestamptz) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.report_logs (id, generated_by, report_type, export_format, date_range_label, filters_summary, is_demo, generated_at) VALUES ('4b6d9051-fe23-4ddf-8d0b-69955256f8e5', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'stock_usage', 'preview', '2026 Year-to-Date', 'All inventory', false, '2026-12-11T15:31:16.528Z'::timestamptz) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.report_logs (id, generated_by, report_type, export_format, date_range_label, filters_summary, is_demo, generated_at) VALUES ('17dd90a7-8f07-406d-8d8f-bf75d4aaed44', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'stock_usage', 'xlsx', '2026 Year-to-Date', 'All inventory', false, '2026-12-11T15:31:29.720Z'::timestamptz) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.report_logs (id, generated_by, report_type, export_format, date_range_label, filters_summary, is_demo, generated_at) VALUES ('0ffb0276-556b-4cae-8361-dfe37225ec37', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'staff_usage', 'preview', '2026 Year-to-Date', 'All inventory', false, '2026-12-11T15:32:18.358Z'::timestamptz) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.report_logs (id, generated_by, report_type, export_format, date_range_label, filters_summary, is_demo, generated_at) VALUES ('341ea1be-53b3-4ccd-8279-96d1b7ccd6e9', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'staff_usage', 'preview', '2026 Year-to-Date', 'All inventory', false, '2026-12-11T15:32:44.485Z'::timestamptz) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.report_logs (id, generated_by, report_type, export_format, date_range_label, filters_summary, is_demo, generated_at) VALUES ('b9c077d4-7d14-4d20-8104-b91ba5f9ac35', 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9', 'annual_inventory', 'preview', '2026 Year-to-Date', 'All inventory', false, '2026-12-12T08:04:21.615Z'::timestamptz) ON CONFLICT (id) DO NOTHING;

COMMIT;

-- >>> supabase/migrations/009_rename_admin_friday.sql
-- 009_rename_admin_friday.sql
-- Renames the default administrator profile from the initial sample name to FRIDAY.

UPDATE public.profiles
SET
  full_name = 'FRIDAY',
  email = CASE
    WHEN email IN ('adaeze.okafor@atelierstock.internal', 'adaeze.okafor@xtremecardz.internal')
      THEN 'friday@xtremecardz.internal'
    ELSE email
  END,
  updated_at = now()
WHERE (legacy_id = 'staff-admin-1' OR id = 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9')
  AND full_name = 'Adaeze Okafor';

-- >>> supabase/migrations/010_remove_ibrahim_musa.sql
-- 010_remove_ibrahim_musa.sql
-- Deactivates sample Store Officer Ibrahim Musa (staff-off-2) from active staff directories
-- while preserving historical ledger foreign-key integrity if previously referenced.

UPDATE public.profiles
SET
  is_active = false,
  updated_at = now()
WHERE (
    legacy_id = 'staff-off-2'
    OR id = '84eb8d84-ca56-456a-84e8-3e3a2ace7915'
    OR email IN ('ibrahim.musa@atelierstock.internal', 'ibrahim.musa@xtremecardz.internal')
  )
  AND is_active = true;

-- >>> supabase/migrations/011_update_inventory_manager_favour.sql
-- 011_update_inventory_manager_favour.sql
-- Adds optional phone column on profiles and updates Inventory Manager to Favour.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT;

UPDATE public.profiles
SET
  full_name = 'Favour',
  email = 'ifeoluwamichael448@gmail.com',
  phone = '09064373491',
  updated_at = now()
WHERE (
    legacy_id = 'staff-mgr-1'
    OR id = '7630e6ff-bcdc-46c0-8212-3273a47442a7'
    OR email IN ('tunde.balogun@atelierstock.internal', 'tunde.balogun@xtremecardz.internal')
  )
  AND (
    full_name = 'Tunde Balogun'
    OR phone IS DISTINCT FROM '09064373491'
  );

-- >>> supabase/migrations/012_rename_management_mr_paul.sql
-- 012_rename_management_mr_paul.sql
-- Updates the Management profile display name to Mr Paul on existing Supabase databases.

UPDATE public.profiles
SET
  full_name = 'Mr Paul',
  email = CASE
    WHEN email IN ('ngozi.adeyemi@atelierstock.internal', 'ngozi.adeyemi@xtremecardz.internal')
      THEN 'mr.paul@xtremecardz.internal'
    ELSE email
  END,
  updated_at = now()
WHERE (
    legacy_id = 'staff-mgmt-1'
    OR id = '20460559-78c6-4d1d-8a5c-7da96f653de1'
    OR email IN ('ngozi.adeyemi@atelierstock.internal', 'ngozi.adeyemi@xtremecardz.internal')
  )
  AND (full_name = 'Ngozi Adeyemi' OR email LIKE 'ngozi.adeyemi@%');

-- >>> supabase/migrations/013_promote_chisom_love_admin.sql
-- 013_promote_chisom_love_admin.sql
-- Updates Chisom Eze (staff-off-1) to LOVE with updated contact details and administrator role.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT;

UPDATE public.profiles
SET
  full_name = 'LOVE',
  email = 'loveolaoye2@gmail.com',
  phone = '+234 814 970 6739',
  role = 'administrator'::public.staff_role,
  department = 'Operations & Governance',
  updated_at = now()
WHERE (
    legacy_id = 'staff-off-1'
    OR id = 'a9191d74-69f0-4ca4-8997-7dcb5cc19a31'
    OR email IN ('chisom.eze@atelierstock.internal', 'chisom.eze@xtremecardz.internal')
  )
  AND (
    full_name = 'Chisom Eze'
    OR email LIKE 'chisom.eze@%'
    OR role <> 'administrator'::public.staff_role
    OR phone IS DISTINCT FROM '+234 814 970 6739'
  );

-- >>> supabase/migrations/014_love_store_officer_role.sql
-- 014_love_store_officer_role.sql
-- Sets LOVE (staff-off-1) role to Store Officer while keeping her contact details intact.

UPDATE public.profiles
SET
  full_name = 'LOVE',
  email = 'loveolaoye2@gmail.com',
  phone = '+234 814 970 6739',
  role = 'store_officer'::public.staff_role,
  department = 'Main Store Room',
  updated_at = now()
WHERE (
    legacy_id = 'staff-off-1'
    OR id = 'a9191d74-69f0-4ca4-8997-7dcb5cc19a31'
    OR email IN ('loveolaoye2@gmail.com', 'chisom.eze@atelierstock.internal', 'chisom.eze@xtremecardz.internal')
  )
  AND (
    role <> 'store_officer'::public.staff_role
    OR department IS DISTINCT FROM 'Main Store Room'
    OR phone IS DISTINCT FROM '+234 814 970 6739'
  );

-- >>> supabase/migrations/015_update_friday_contact.sql
-- 015_update_friday_contact.sql
-- Updates FRIDAY (staff-admin-1) email and contact phone number.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT;

UPDATE public.profiles
SET
  full_name = 'FRIDAY',
  email = 'omoleghiefriday31@gmail.com',
  phone = '07081041603',
  updated_at = now()
WHERE (
    legacy_id = 'staff-admin-1'
    OR id = 'e3c8b11d-c890-4dc2-82aa-3a165b3dadb9'
    OR email IN ('friday@xtremecardz.internal', 'adaeze.okafor@atelierstock.internal', 'adaeze.okafor@xtremecardz.internal')
  )
  AND (
    full_name <> 'FRIDAY'
    OR email IS DISTINCT FROM 'omoleghiefriday31@gmail.com'
    OR phone IS DISTINCT FROM '07081041603'
  );

-- >>> supabase/migrations/016_critical_alert_dispatch.sql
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

-- >>> supabase/migrations/017_staff_pin_security.sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pin_hash TEXT;
