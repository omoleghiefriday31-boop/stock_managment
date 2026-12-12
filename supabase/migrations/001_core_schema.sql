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
