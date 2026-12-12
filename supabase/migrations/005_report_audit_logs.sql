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
