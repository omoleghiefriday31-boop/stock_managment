'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  PackageCheck,
  RotateCcw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { StockStatusBadge } from '@/components/ui/status-badge';
import { useTheme } from '@/components/theme/theme-provider';
import { canRolePerform, ROLE_LABELS } from '@/lib/ledger/permissions';
import { REPORT_TYPE_META } from '@/lib/reports/export-helpers';
import type {
  CatalogueItemView,
  Category,
  ProductType,
  ReportAuditLogEntry,
  ReportDatePreset,
  ReportSummaryData,
  ReportType,
  StaffMember,
  StockStatus,
  TransactionType,
} from '@/lib/types/inventory';
import { cn, formatDateTime, formatQty, formatShortDate } from '@/lib/utils';

const PERIOD_PRESETS: Array<{ id: ReportDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_3_months', label: 'Last 3 Months' },
  { id: 'this_quarter', label: 'This Quarter' },
  { id: 'this_year', label: 'This Year' },
  { id: 'last_year', label: 'Last Year' },
  { id: 'custom', label: 'Custom Date Range' },
];

const REPORT_TYPES: Array<{ id: ReportType }> = [
  { id: 'stock_usage' },
  { id: 'stock_received' },
  { id: 'current_stock' },
  { id: 'historical_stock' },
  { id: 'annual_inventory' },
  { id: 'staff_usage' },
];

type StatementTab = 'usage' | 'received' | 'used' | 'remaining' | 'staff';

function defaultTabForReport(type: ReportType): StatementTab {
  switch (type) {
    case 'stock_received':
      return 'received';
    case 'current_stock':
    case 'historical_stock':
      return 'remaining';
    case 'staff_usage':
      return 'staff';
    case 'stock_usage':
    case 'annual_inventory':
    default:
      return 'usage';
  }
}

export function ReportsView({
  initialReport,
  initialLogs,
  categories,
  productTypes,
  items,
  staffList,
  activeStaff,
}: {
  initialReport: ReportSummaryData;
  initialLogs: ReportAuditLogEntry[];
  categories: Category[];
  productTypes: ProductType[];
  items: CatalogueItemView[];
  staffList: StaffMember[];
  activeStaff: StaffMember;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const canViewReports = canRolePerform(activeStaff.role, 'view_reports');
  const canExportReports = canRolePerform(activeStaff.role, 'export_reports');

  const [report, setReport] = useState<ReportSummaryData>(initialReport);
  const [logs, setLogs] = useState<ReportAuditLogEntry[]>(initialLogs);
  const [reportType, setReportType] = useState<ReportType>(initialReport.reportType);
  const [preset, setPreset] = useState<ReportDatePreset>(initialReport.dateRange.preset);
  const [customStart, setCustomStart] = useState(
    initialReport.dateRange.startIso.slice(0, 10)
  );
  const [customEnd, setCustomEnd] = useState(
    initialReport.dateRange.endIso.slice(0, 10)
  );

  // Filters
  const [categoryId, setCategoryId] = useState('');
  const [productTypeId, setProductTypeId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [transactionType, setTransactionType] = useState<TransactionType | 'all'>('all');
  const [stockStatus, setStockStatus] = useState<StockStatus | 'all'>('all');

  const [activeTab, setActiveTab] = useState<StatementTab>('usage');
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState<'xlsx' | 'pdf' | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const availableTypes = useMemo(() => {
    if (!categoryId) return productTypes;
    return productTypes.filter((pt) => pt.categoryId === categoryId);
  }, [categoryId, productTypes]);

  const availableVariants = useMemo(() => {
    return items.filter((i) => {
      if (categoryId && i.category.id !== categoryId) return false;
      if (productTypeId && i.productType.id !== productTypeId) return false;
      return true;
    });
  }, [items, categoryId, productTypeId]);

  function buildQueryString(overrides?: {
    nextReportType?: ReportType;
    nextPreset?: ReportDatePreset;
    nextStart?: string;
    nextEnd?: string;
    nextCategoryId?: string;
    nextProductTypeId?: string;
    nextVariantId?: string;
    nextStaffId?: string;
    nextTxType?: TransactionType | 'all';
    nextStatus?: StockStatus | 'all';
    recordLog?: boolean;
  }): string {
    const rt = overrides?.nextReportType ?? reportType;
    const pr = overrides?.nextPreset ?? preset;
    const s = overrides?.nextStart ?? customStart;
    const e = overrides?.nextEnd ?? customEnd;
    const c = overrides?.nextCategoryId ?? categoryId;
    const pt = overrides?.nextProductTypeId ?? productTypeId;
    const v = overrides?.nextVariantId ?? variantId;
    const st = overrides?.nextStaffId ?? staffId;
    const tt = overrides?.nextTxType ?? transactionType;
    const ss = overrides?.nextStatus ?? stockStatus;

    const qs = new URLSearchParams({
      reportType: rt,
      preset: pr,
    });
    if (pr === 'custom' && s && e) {
      qs.set('start', s);
      qs.set('end', e);
    }
    if (c) qs.set('categoryId', c);
    if (pt) qs.set('productTypeId', pt);
    if (v) qs.set('variantId', v);
    if (st) qs.set('staffId', st);
    if (tt && tt !== 'all') qs.set('transactionType', tt);
    if (ss && ss !== 'all') qs.set('stockStatus', ss);
    if (overrides?.recordLog) qs.set('recordLog', '1');
    return qs.toString();
  }

  async function runGenerateReport(overrides?: Parameters<typeof buildQueryString>[0]) {
    setFeedback(null);
    const activePreset = overrides?.nextPreset ?? preset;
    const activeStart = overrides?.nextStart ?? customStart;
    const activeEnd = overrides?.nextEnd ?? customEnd;

    if (activePreset === 'custom' && (!activeStart || !activeEnd || activeStart > activeEnd)) {
      setFeedback({
        type: 'error',
        message: 'Select a valid Start Date and End Date (Start Date cannot be after End Date).',
      });
      return;
    }

    setGenerating(true);
    try {
      const qs = buildQueryString({ ...overrides, recordLog: true });
      const res = await fetch(`/api/reports?${qs}`);
      const json = (await res.json()) as ReportSummaryData & {
        logs?: ReportAuditLogEntry[];
        error?: string;
      };
      if (!res.ok) {
        setFeedback({
          type: 'error',
          message: json.error ?? 'Could not generate report.',
        });
        return;
      }
      setReport(json);
      if (json.logs) setLogs(json.logs);
      const nextType = overrides?.nextReportType ?? reportType;
      setActiveTab(defaultTabForReport(nextType));
      setFeedback({
        type: 'success',
        message: `Generated ${REPORT_TYPE_META[nextType].title} for ${json.dateRange.label}.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Network error generating report.',
      });
    } finally {
      setGenerating(false);
    }
  }

  function handleSelectReportType(nextType: ReportType) {
    setReportType(nextType);
    let nextPreset = preset;
    if (nextType === 'annual_inventory' && preset !== 'this_year' && preset !== 'last_year') {
      nextPreset = 'this_year';
      setPreset('this_year');
    } else if (nextType === 'current_stock') {
      nextPreset = 'this_month';
      setPreset('this_month');
    } else if (nextType === 'historical_stock' && preset === 'this_month') {
      nextPreset = 'last_month';
      setPreset('last_month');
    }
    setActiveTab(defaultTabForReport(nextType));
    void runGenerateReport({ nextReportType: nextType, nextPreset });
  }

  function handleClearFilters() {
    setCategoryId('');
    setProductTypeId('');
    setVariantId('');
    setStaffId('');
    setTransactionType('all');
    setStockStatus('all');
    void runGenerateReport({
      nextCategoryId: '',
      nextProductTypeId: '',
      nextVariantId: '',
      nextStaffId: '',
      nextTxType: 'all',
      nextStatus: 'all',
    });
  }

  async function handleDownload(format: 'xlsx' | 'pdf') {
    setFeedback(null);
    setDownloading(format);
    try {
      const qs = buildQueryString();
      const endpoint =
        format === 'xlsx'
          ? `/api/reports/export/excel?${qs}`
          : `/api/reports/export/pdf?${qs}`;

      const res = await fetch(endpoint);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedback({
          type: 'error',
          message: err.error ?? `Failed to download ${format.toUpperCase()} file.`,
        });
        return;
      }

      const disposition = res.headers.get('Content-Disposition') ?? '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] ?? `Inventory_Report.${format}`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      // Refresh audit log
      const logRes = await fetch(`/api/reports?${buildQueryString()}`);
      if (logRes.ok) {
        const logJson = (await logRes.json()) as { logs?: ReportAuditLogEntry[] };
        if (logJson.logs) setLogs(logJson.logs);
      }

      setFeedback({
        type: 'success',
        message: `Downloaded ${filename} successfully.`,
      });
    } finally {
      setDownloading(null);
    }
  }

  if (!canViewReports) {
    return (
      <div className="max-w-2xl rounded-2xl border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-[var(--status-orange)] shrink-0 mt-0.5" />
          <div>
            <h1 className="text-base font-semibold text-[var(--text-primary)]">
              Reports Restricted for {ROLE_LABELS[activeStaff.role]}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Stock Reports &amp; Downloads are available to Administrators, Management, and Inventory Managers. Switch your acting profile in the top bar if you are testing permissions.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const materialUsageRows =
    report.reportType === 'stock_usage'
      ? report.rows.filter((r) => r.used > 0 || r.received > 0 || r.adjustments !== 0)
      : report.rows;

  const hasActiveFilters = Boolean(
    categoryId ||
      productTypeId ||
      variantId ||
      staffId ||
      transactionType !== 'all' ||
      stockStatus !== 'all'
  );

  return (
    <div className="space-y-6">
      {/* Page Heading */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Stock Reports
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track what comes in, what goes out, and what remains in your store.
          </p>
        </div>

        {/* Download Buttons */}
        {canExportReports && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('xlsx')}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--status-green-solid)] px-4 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-[var(--status-green-solid-hover)] disabled:opacity-50 transition-colors"
            >
              {downloading === 'xlsx' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" />
              )}
              Download Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload('pdf')}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--status-purple-solid)] hover:bg-[var(--status-purple-solid-hover)] px-4 py-2.5 text-xs font-semibold text-white shadow-2xs disabled:opacity-50 transition-colors"
            >
              {downloading === 'pdf' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              Download PDF (.pdf)
            </button>
          </div>
        )}
      </div>

      {/* Step 1: Choose Report Type */}
      <section className="space-y-2.5">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          1. Choose Report Type
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {REPORT_TYPES.map((rt) => {
            const meta = REPORT_TYPE_META[rt.id];
            const selected = reportType === rt.id;
            return (
              <button
                key={rt.id}
                type="button"
                onClick={() => handleSelectReportType(rt.id)}
                className={cn(
                  'rounded-2xl border p-4 text-left transition-all',
                  selected
                    ? 'border-[var(--accent-primary)] bg-[var(--kpi-blue-bg)] shadow-2xs'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--accent-soft-border)]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {meta.title}
                  </span>
                  {selected && (
                    <span className="rounded-full bg-[var(--accent-solid-bg)] px-2 py-0.5 text-[10px] font-semibold text-white">
                      Selected
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{meta.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 2 & 3: Select Period + Filters + Generate Report */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            2. Select Period &amp; Filters
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              Clear Filters
            </button>
          )}
        </div>

        {/* All 11 Period Presets */}
        <div className="flex flex-wrap gap-1.5">
          {PERIOD_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setPreset(p.id);
                if (p.id !== 'custom') {
                  void runGenerateReport({ nextPreset: p.id });
                }
              }}
              className={cn(
                'rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors',
                preset === p.id
                  ? 'border-[var(--accent-solid-bg)] bg-[var(--accent-solid-bg)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-nav)] hover:text-[var(--text-primary)]'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Custom Start & End Date Inputs */}
        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <Calendar className="h-4 w-4 text-[var(--accent-primary)]" />
            <label className="flex items-center gap-2">
              <span className="font-medium text-[var(--text-secondary)]">Start Date</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="font-medium text-[var(--text-secondary)]">
                {reportType === 'historical_stock' ? 'Snapshot End Date' : 'End Date'}
              </span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </label>
          </div>
        )}

        {/* Filter Controls */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 pt-1">
          <select
            aria-label="Category filter"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setProductTypeId('');
              setVariantId('');
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Product type filter"
            value={productTypeId}
            onChange={(e) => {
              setProductTypeId(e.target.value);
              setVariantId('');
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="">All Product Types</option>
            {availableTypes.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Variant filter"
            value={variantId}
            onChange={(e) => setVariantId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="">All Variants</option>
            {availableVariants.map((i) => (
              <option key={i.variant.id} value={i.variant.id}>
                {i.productType.isStandalone
                  ? i.productType.name
                  : `${i.productType.name} — ${i.variant.name}`}
              </option>
            ))}
          </select>

          <select
            aria-label="Staff member filter"
            value={staffId}
            onChange={(e) => setStaffId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="">All Staff Members</option>
            {staffList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>

          <select
            aria-label="Transaction type filter"
            value={transactionType}
            onChange={(e) =>
              setTransactionType(e.target.value as TransactionType | 'all')
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="all">All Activity Types</option>
            <option value="stock_in">Stock Received</option>
            <option value="stock_out">Stock Used</option>
            <option value="opening">Opening Stock</option>
            <option value="adjustment_in">Adjustment (+)</option>
            <option value="adjustment_out">Adjustment (−)</option>
            <option value="reversal">Reversal</option>
          </select>

          <select
            aria-label="Stock status filter"
            value={stockStatus}
            onChange={(e) => setStockStatus(e.target.value as StockStatus | 'all')}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="all">All Stock Statuses</option>
            <option value="healthy">In Stock</option>
            <option value="low_stock">Running Low</option>
            <option value="critical">Critical</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--border-row)]">
          <div className="text-xs text-[var(--text-secondary)]">
            Showing <strong className="text-[var(--text-primary)]">{REPORT_TYPE_META[report.reportType].title}</strong> · Period:{' '}
            <strong className="text-[var(--text-primary)]">{report.dateRange.label}</strong>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => runGenerateReport()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-60 transition-colors"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Filter className="h-3.5 w-3.5" />
            )}
            {generating ? 'Generating Report...' : 'Generate Report'}
          </button>
        </div>

        {feedback && (
          <div
            className={cn(
              'flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium animate-fade-up',
              feedback.type === 'success'
                ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
                : 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text-strong)]'
            )}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </section>

      {/* A. Inventory Summary */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[var(--kpi-blue-border)] bg-[var(--kpi-blue-bg)] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--accent-primary)]">
                Total Unique Stock Items
              </span>
              <Boxes className="h-4 w-4 text-[var(--accent-primary)]" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
              {report.summary.totalUniqueItems} SKUs
            </div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Distinct variants matching filters
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--kpi-orange-border)] bg-[var(--kpi-orange-bg)] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--status-orange)]">
                Low Stock Items (At Period End)
              </span>
              <AlertCircle className="h-4 w-4 text-[var(--status-orange)]" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
              {report.summary.lowStockCount} SKUs
            </div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
              At or below minimum stock level
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--status-danger-text-strong)]">
                Out of Stock Items
              </span>
              <PackageCheck className="h-4 w-4 text-[var(--status-danger-text-strong)]" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
              {report.summary.outOfStockCount} SKUs
            </div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Zero closing balance at {report.dateRange.endIso.slice(0, 10)}
            </div>
          </div>
        </div>

        {/* Unit-Grouped Physical Totals Table */}
        {report.summary.unitSummaries.length > 0 && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xs overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] px-6 py-3.5 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Summary by Unit of Measurement
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Physical quantities grouped separately by unit · Closing = Opening + Received − Used + Adjustments
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                    <th className="px-6 py-2.5">Unit</th>
                    <th className="px-4 py-2.5 text-right">Unique SKUs</th>
                    <th className="px-4 py-2.5 text-right">Opening Stock</th>
                    <th className="px-4 py-2.5 text-right">Received</th>
                    <th className="px-4 py-2.5 text-right">Used</th>
                    <th className="px-4 py-2.5 text-right">Adjustments</th>
                    <th className="px-6 py-2.5 text-right">Closing / Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-row)]">
                  {report.summary.unitSummaries.map((u) => (
                    <tr key={u.unitCode} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-6 py-3 font-semibold text-[var(--text-primary)] capitalize">
                        {u.unitCode}
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--text-secondary)] tabular-nums">
                        {u.variantCount}
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--text-secondary)] tabular-nums">
                        {formatQty(u.openingStock)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--status-green)] tabular-nums">
                        +{formatQty(u.received)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--status-orange)] tabular-nums">
                        {formatQty(u.used)}
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--text-secondary)] tabular-nums">
                        {u.adjustments >= 0
                          ? `+${formatQty(u.adjustments)}`
                          : formatQty(u.adjustments)}
                      </td>
                      <td className="px-6 py-3 text-right font-semibold text-[var(--status-purple)] tabular-nums">
                        {formatQty(u.closingStock)} {u.unitCode}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Clean Visual Chart */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Received vs. Used ({report.dateRange.label})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Transaction activity across the selected period
          </p>
        </div>
        {!mounted ? (
          <div className="h-[240px] w-full rounded-xl bg-[var(--bg-elevated)]" />
        ) : !report.chart.some((d) => d.received > 0 || d.issued > 0) ? (
          <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-sm text-[var(--text-secondary)]">
            No movements recorded during this period.
          </div>
        ) : (
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report.chart}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={isDark ? '#242D3D' : '#E7EAF0'}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: isDark ? '#9AA6B7' : '#748096', fontSize: 11 }}
                  axisLine={{ stroke: isDark ? '#242D3D' : '#E7EAF0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: isDark ? '#9AA6B7' : '#748096', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#1A2230' : '#FFFFFF',
                    borderColor: isDark ? '#293241' : '#E7EAF0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: isDark ? '#F1F5F9' : '#172033',
                    boxShadow: isDark
                      ? '0 10px 28px rgba(0, 0, 0, 0.45)'
                      : '0 6px 18px rgba(15, 23, 42, 0.08)',
                  }}
                />
                <Legend
                  wrapperStyle={{
                    fontSize: '12px',
                    paddingTop: '8px',
                    color: isDark ? '#9AA6B7' : '#748096',
                  }}
                />
                <Bar
                  dataKey="received"
                  name="Stock Received"
                  fill={isDark ? '#42C98A' : '#168653'}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="issued"
                  name="Stock Used"
                  fill={isDark ? '#F0B45D' : '#D77A27'}
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Statement Tabs Preview */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-3.5 bg-[var(--bg-elevated)]">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'usage', label: `Material Usage (${materialUsageRows.length})` },
                { id: 'received', label: `Stock Received (${report.receivedRows.length})` },
                { id: 'used', label: `Stock Used (${report.usedRows.length})` },
                { id: 'remaining', label: `Remaining Stock (${report.rows.length})` },
                { id: 'staff', label: `Staff Activity (${report.staffRows.length})` },
              ] as Array<{ id: StatementTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors',
                  activeTab === tab.id
                    ? 'bg-[var(--accent-solid-bg)] text-white'
                    : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab B: Material Usage Statement */}
        {activeTab === 'usage' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-6 py-3">Category</th>
                  <th className="px-4 py-3">Product Type</th>
                  <th className="px-4 py-3">Variant</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3 text-right">Opening</th>
                  <th className="px-4 py-3 text-right">Received</th>
                  <th className="px-4 py-3 text-right">Used</th>
                  <th className="px-4 py-3 text-right">Adjustments</th>
                  <th className="px-4 py-3 text-right">Closing</th>
                  <th className="px-6 py-3">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-row)]">
                {materialUsageRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-8 text-center text-sm text-[var(--text-secondary)]">
                      No material movements match your filters for this period.
                    </td>
                  </tr>
                ) : (
                  materialUsageRows.map((r) => (
                    <tr key={r.variantId} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-6 py-3 text-xs text-[var(--text-secondary)]">{r.categoryName}</td>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{r.productTypeName}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/products/${r.variantId}`}
                          className="font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          {r.variantName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">{r.sku}</td>
                      <td className="px-4 py-3 text-right text-[var(--text-secondary)] tabular-nums">
                        {formatQty(r.openingStock)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-[var(--status-green)] tabular-nums">
                        +{formatQty(r.received)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-[var(--status-orange)] tabular-nums">
                        {formatQty(r.used)}
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--text-secondary)] tabular-nums">
                        {r.adjustments >= 0 ? `+${formatQty(r.adjustments)}` : formatQty(r.adjustments)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatQty(r.closingStock)}
                      </td>
                      <td className="px-6 py-3 text-xs text-[var(--text-secondary)]">{r.unitCode}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab C: Stock Received Statement */}
        {activeTab === 'received' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-6 py-3">Date Received</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Variant</th>
                  <th className="px-4 py-3 text-right">Qty Received</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-6 py-3">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-row)]">
                {report.receivedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-sm text-[var(--text-secondary)]">
                      No stock receipts recorded in this period.
                    </td>
                  </tr>
                ) : (
                  report.receivedRows.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-6 py-3 text-xs text-[var(--text-primary)]">
                        {formatShortDate(r.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                        {r.productTypeName}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-nav)]">
                        {r.variantName}{' '}
                        <span className="font-mono text-[var(--text-secondary)]">({r.sku})</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--status-green)] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                          +{formatQty(r.quantity)} {r.unitCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {r.supplierName ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-primary)]">
                        {r.performedByName}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-[var(--text-secondary)]">
                        {r.referenceNumber}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab D: Stock Used Statement */}
        {activeTab === 'used' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-6 py-3">Date Used</th>
                  <th className="px-4 py-3">Category / Product</th>
                  <th className="px-4 py-3">Variant / SKU</th>
                  <th className="px-4 py-3 text-right">Qty Used</th>
                  <th className="px-4 py-3">Reason / Purpose</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-6 py-3">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-row)]">
                {report.usedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-sm text-[var(--text-secondary)]">
                      No stock usage recorded in this period.
                    </td>
                  </tr>
                ) : (
                  report.usedRows.map((u) => (
                    <tr key={u.id} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-6 py-3 text-xs text-[var(--text-primary)]">
                        {formatShortDate(u.date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{u.productTypeName}</div>
                        <div className="text-xs text-[var(--text-secondary)]">{u.categoryName}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-nav)]">
                        <div>{u.variantName}</div>
                        <div className="font-mono text-[var(--text-secondary)]">{u.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--status-orange)] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          {formatQty(u.quantity)} {u.unitCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {u.reason ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-primary)]">
                        {u.performedByName}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-[var(--text-secondary)]">
                        {u.referenceNumber}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab E: Remaining Stock Statement */}
        {activeTab === 'remaining' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-6 py-3">Category</th>
                  <th className="px-4 py-3">Product / Variant</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3 text-right">Total Received</th>
                  <th className="px-4 py-3 text-right">Total Used</th>
                  <th className="px-4 py-3 text-right">Adjustments</th>
                  <th className="px-4 py-3 text-right">Remaining Qty</th>
                  <th className="px-4 py-3 text-right">Min Level (%)</th>
                  <th className="px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-row)]">
                {report.rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-8 text-center text-sm text-[var(--text-secondary)]">
                      No items match your filters.
                    </td>
                  </tr>
                ) : (
                  report.rows.map((r) => (
                    <tr key={r.variantId} className="hover:bg-[var(--bg-hover)]">
                      <td className="px-6 py-3 text-xs text-[var(--text-secondary)]">{r.categoryName}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/products/${r.variantId}`}
                          className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                        >
                          {r.isStandalone
                            ? r.productTypeName
                            : `${r.productTypeName} — ${r.variantName}`}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">{r.sku}</td>
                      <td className="px-4 py-3 text-right text-[var(--status-green)] tabular-nums">
                        +{formatQty(r.cumulativeReceived)}
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--status-orange)] tabular-nums">
                        {formatQty(r.cumulativeUsed)}
                      </td>
                      <td className="px-4 py-3 text-right text-[var(--text-secondary)] tabular-nums">
                        {r.cumulativeAdjustments >= 0
                          ? `+${formatQty(r.cumulativeAdjustments)}`
                          : formatQty(r.cumulativeAdjustments)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--status-purple)] tabular-nums">
                        {formatQty(r.closingStock)} {r.unitCode}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                        <div className="font-medium text-[var(--text-primary)]">
                          {formatQty(r.minStockThreshold)}%
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {r.remainingPercent}% left ({formatQty(r.effectiveMinQuantity)})
                        </div>
                      </td>
                      <td className="px-6 py-3">
                        <StockStatusBadge status={r.stockStatus} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Staff Activity Summary Tab */}
        {activeTab === 'staff' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                  <th className="px-6 py-3">Staff Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3 text-right">Receipts</th>
                  <th className="px-4 py-3">Total Received</th>
                  <th className="px-4 py-3 text-right">Usages</th>
                  <th className="px-4 py-3">Total Used</th>
                  <th className="px-4 py-3 text-right">Adjustments</th>
                  <th className="px-6 py-3">Last Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-row)]">
                {report.staffRows.map((s) => (
                  <tr key={s.staffId} className="hover:bg-[var(--bg-hover)]">
                    <td className="px-6 py-3 font-medium text-[var(--text-primary)]">
                      <span className="inline-flex items-center gap-2">
                        <Users className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                        {s.staffName}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {ROLE_LABELS[s.role]}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--text-primary)]">
                      {s.receiptsCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[var(--status-green)] tabular-nums">
                      {s.receivedByUnit
                        .map((u) => `+${formatQty(u.quantity)} ${u.unitCode}`)
                        .join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--text-primary)]">
                      {s.issuesCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[var(--status-orange)] tabular-nums">
                      {s.usedByUnit
                        .map((u) => `${formatQty(u.quantity)} ${u.unitCode}`)
                        .join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {s.adjustmentsCount}
                    </td>
                    <td className="px-6 py-3 text-xs text-[var(--text-secondary)]">
                      {s.lastActivityAt ? formatDateTime(s.lastActivityAt) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Report Generation Activity Audit Log */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xs overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-6 py-4">
          <Clock className="h-4 w-4 text-[var(--text-secondary)]" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Recent Report Activity Log
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Audit trail of generated previews and Excel/PDF exports
            </p>
          </div>
        </div>
        {logs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
            No report generation events recorded yet. Click Generate Report or download an Excel/PDF statement above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-medium text-[var(--text-secondary)]">
                  <th className="px-6 py-2.5">Generated At</th>
                  <th className="px-4 py-2.5">Staff Member</th>
                  <th className="px-4 py-2.5">Report Type</th>
                  <th className="px-4 py-2.5">Format</th>
                  <th className="px-4 py-2.5">Date Range</th>
                  <th className="px-6 py-2.5">Filters</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-row)]">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-[var(--bg-hover)]">
                    <td className="px-6 py-2.5 text-[var(--text-primary)]">
                      {formatDateTime(l.generatedAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">
                      {l.generatedByName}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--text-nav)]">
                      {REPORT_TYPE_META[l.reportType]?.title ?? l.reportType}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase',
                          l.format === 'xlsx'
                            ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
                            : l.format === 'pdf'
                              ? 'border-[var(--status-purple-border)] bg-[var(--status-purple-bg)] text-[var(--status-purple)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                        )}
                      >
                        {l.format}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[var(--text-secondary)]">{l.dateRangeLabel}</td>
                    <td className="px-6 py-2.5 text-[var(--text-secondary)] max-w-[200px] truncate">
                      {l.filtersSummary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
