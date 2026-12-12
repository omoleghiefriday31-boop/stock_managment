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
