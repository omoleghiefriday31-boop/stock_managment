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

const REPORT_TYPES: Array<{ id: ReportType; badgeColor: string }> = [
  { id: 'stock_usage', badgeColor: 'text-[#D77A27] bg-[#FFF7ED]' },
  { id: 'stock_received', badgeColor: 'text-[#168653] bg-[#ECFDF5]' },
  { id: 'current_stock', badgeColor: 'text-[#8055CC] bg-[#F3EFFE]' },
  { id: 'historical_stock', badgeColor: 'text-[#4263EB] bg-[#EEF2FF]' },
  { id: 'annual_inventory', badgeColor: 'text-[#4263EB] bg-[#EEF2FF]' },
  { id: 'staff_usage', badgeColor: 'text-[#168653] bg-[#ECFDF5]' },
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
      <div className="max-w-2xl rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-[#D77A27] shrink-0 mt-0.5" />
          <div>
            <h1 className="text-base font-semibold text-[#172033]">
              Reports Restricted for {ROLE_LABELS[activeStaff.role]}
            </h1>
            <p className="mt-1 text-sm text-[#748096]">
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
          <h1 className="text-2xl font-semibold tracking-tight text-[#172033]">
            Stock Reports
          </h1>
          <p className="mt-1 text-sm text-[#748096]">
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
              className="inline-flex items-center gap-2 rounded-xl bg-[#168653] px-4 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#126F45] disabled:opacity-50 transition-colors"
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
              className="inline-flex items-center gap-2 rounded-xl bg-[#8055CC] px-4 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#6D44B8] disabled:opacity-50 transition-colors"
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
        <div className="text-xs font-semibold uppercase tracking-wider text-[#748096]">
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
                    ? 'border-[#4263EB] bg-[#F4F7FF] shadow-2xs'
                    : 'border-[#E7EAF0] bg-white hover:border-[#D3DCFA]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#172033]">
                    {meta.title}
                  </span>
                  {selected && (
                    <span className="rounded-full bg-[#4263EB] px-2 py-0.5 text-[10px] font-semibold text-white">
                      Selected
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#748096]">{meta.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 2 & 3: Select Period + Filters + Generate Report */}
      <section className="rounded-2xl border border-[#E7EAF0] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#748096]">
            2. Select Period &amp; Filters
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#4263EB] hover:underline"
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
                  ? 'border-[#4263EB] bg-[#4263EB] text-white'
                  : 'border-[#E7EAF0] bg-[#F7F8FC] text-[#526077] hover:text-[#172033]'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Custom Start & End Date Inputs */}
        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-3 text-xs">
            <Calendar className="h-4 w-4 text-[#4263EB]" />
            <label className="flex items-center gap-2">
              <span className="font-medium text-[#748096]">Start Date</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1 text-[#172033] focus:border-[#4263EB] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="font-medium text-[#748096]">
                {reportType === 'historical_stock' ? 'Snapshot End Date' : 'End Date'}
              </span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1 text-[#172033] focus:border-[#4263EB] focus:outline-none"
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
            className="rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#4263EB] focus:outline-none"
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
            className="rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#4263EB] focus:outline-none"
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
            className="rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#4263EB] focus:outline-none"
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
            className="rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#4263EB] focus:outline-none"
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
            className="rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#4263EB] focus:outline-none"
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
            className="rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#4263EB] focus:outline-none"
          >
            <option value="all">All Stock Statuses</option>
            <option value="healthy">In Stock</option>
            <option value="low_stock">Running Low</option>
            <option value="critical">Critical</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#F1F4FA]">
          <div className="text-xs text-[#748096]">
            Showing <strong className="text-[#172033]">{REPORT_TYPE_META[report.reportType].title}</strong> · Period:{' '}
            <strong className="text-[#172033]">{report.dateRange.label}</strong>
          </div>
          <button
            type="button"
            disabled={generating}
            onClick={() => runGenerateReport()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#3653D0] disabled:opacity-60 transition-colors"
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
                ? 'border-[#BDE8D3] bg-[#ECFDF5] text-[#168653]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#C82828]'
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

      {/* A. Inventory Summary (Unit-Safe — Never mixes incompatible units) */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#DCE4FF] bg-[#F4F7FF] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#4263EB]">
                Total Unique Stock Items
              </span>
              <Boxes className="h-4 w-4 text-[#4263EB]" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-[#172033] tabular-nums">
              {report.summary.totalUniqueItems} SKUs
            </div>
            <div className="mt-0.5 text-xs text-[#748096]">
              Distinct variants matching filters
            </div>
          </div>

          <div className="rounded-2xl border border-[#FCE0C6] bg-[#FFF8F1] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#D77A27]">
                Low Stock Items (At Period End)
              </span>
              <AlertCircle className="h-4 w-4 text-[#D77A27]" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-[#172033] tabular-nums">
              {report.summary.lowStockCount} SKUs
            </div>
            <div className="mt-0.5 text-xs text-[#748096]">
              At or below minimum stock level
            </div>
          </div>

          <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#C82828]">
                Out of Stock Items
              </span>
              <PackageCheck className="h-4 w-4 text-[#C82828]" />
            </div>
            <div className="mt-2 text-2xl font-semibold text-[#172033] tabular-nums">
              {report.summary.outOfStockCount} SKUs
            </div>
            <div className="mt-0.5 text-xs text-[#748096]">
              Zero closing balance at {report.dateRange.endIso.slice(0, 10)}
            </div>
          </div>
        </div>

        {/* Unit-Grouped Physical Totals Table */}
        {report.summary.unitSummaries.length > 0 && (
          <div className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden">
            <div className="border-b border-[#E7EAF0] px-6 py-3.5 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#172033]">
                  Summary by Unit of Measurement
                </h2>
                <p className="text-xs text-[#748096]">
                  Physical quantities grouped separately by unit · Closing = Opening + Received − Used + Adjustments
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
                    <th className="px-6 py-2.5">Unit</th>
                    <th className="px-4 py-2.5 text-right">Unique SKUs</th>
                    <th className="px-4 py-2.5 text-right">Opening Stock</th>
                    <th className="px-4 py-2.5 text-right">Received</th>
                    <th className="px-4 py-2.5 text-right">Used</th>
                    <th className="px-4 py-2.5 text-right">Adjustments</th>
                    <th className="px-6 py-2.5 text-right">Closing / Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F4FA]">
                  {report.summary.unitSummaries.map((u) => (
                    <tr key={u.unitCode} className="hover:bg-[#F7F8FC]">
                      <td className="px-6 py-3 font-semibold text-[#172033] capitalize">
                        {u.unitCode}
                      </td>
                      <td className="px-4 py-3 text-right text-[#748096] tabular-nums">
                        {u.variantCount}
                      </td>
                      <td className="px-4 py-3 text-right text-[#748096] tabular-nums">
                        {formatQty(u.openingStock)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#168653] tabular-nums">
                        +{formatQty(u.received)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#D77A27] tabular-nums">
                        {formatQty(u.used)}
                      </td>
                      <td className="px-4 py-3 text-right text-[#748096] tabular-nums">
                        {u.adjustments >= 0
                          ? `+${formatQty(u.adjustments)}`
                          : formatQty(u.adjustments)}
                      </td>
                      <td className="px-6 py-3 text-right font-semibold text-[#8055CC] tabular-nums">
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
      <section className="rounded-2xl border border-[#E7EAF0] bg-white p-6 shadow-2xs">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#172033]">
            Received vs. Used ({report.dateRange.label})
          </h2>
          <p className="text-xs text-[#748096]">
            Transaction activity across the selected period
          </p>
        </div>
        {!mounted ? (
          <div className="h-[240px] w-full rounded-xl bg-[#F7F8FC]" />
        ) : !report.chart.some((d) => d.received > 0 || d.issued > 0) ? (
          <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-[#E7EAF0] bg-[#F7F8FC] text-sm text-[#748096]">
            No movements recorded during this period.
          </div>
        ) : (
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report.chart}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E7EAF0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#748096', fontSize: 11 }}
                  axisLine={{ stroke: '#E7EAF0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#748096', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E7EAF0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#172033',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  dataKey="received"
                  name="Stock Received"
                  fill="#168653"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="issued"
                  name="Stock Used"
                  fill="#D77A27"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Statement Tabs Preview (B, C, D, E + Staff) */}
      <section className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7EAF0] px-6 py-3.5 bg-[#F7F8FC]/60">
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
                    ? 'bg-[#4263EB] text-white'
                    : 'bg-white text-[#748096] border border-[#E7EAF0] hover:text-[#172033]'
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
                <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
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
              <tbody className="divide-y divide-[#F1F4FA]">
                {materialUsageRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-8 text-center text-sm text-[#748096]">
                      No material movements match your filters for this period.
                    </td>
                  </tr>
                ) : (
                  materialUsageRows.map((r) => (
                    <tr key={r.variantId} className="hover:bg-[#F7F8FC]">
                      <td className="px-6 py-3 text-xs text-[#748096]">{r.categoryName}</td>
                      <td className="px-4 py-3 font-medium text-[#172033]">{r.productTypeName}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/products/${r.variantId}`}
                          className="font-medium text-[#4263EB] hover:underline"
                        >
                          {r.variantName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#748096]">{r.sku}</td>
                      <td className="px-4 py-3 text-right text-[#748096] tabular-nums">
                        {formatQty(r.openingStock)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-[#168653] tabular-nums">
                        +{formatQty(r.received)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-[#D77A27] tabular-nums">
                        {formatQty(r.used)}
                      </td>
                      <td className="px-4 py-3 text-right text-[#748096] tabular-nums">
                        {r.adjustments >= 0 ? `+${formatQty(r.adjustments)}` : formatQty(r.adjustments)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#172033] tabular-nums">
                        {formatQty(r.closingStock)}
                      </td>
                      <td className="px-6 py-3 text-xs text-[#748096]">{r.unitCode}</td>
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
                <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
                  <th className="px-6 py-3">Date Received</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Variant</th>
                  <th className="px-4 py-3 text-right">Qty Received</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-6 py-3">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4FA]">
                {report.receivedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-sm text-[#748096]">
                      No stock receipts recorded in this period.
                    </td>
                  </tr>
                ) : (
                  report.receivedRows.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F7F8FC]">
                      <td className="px-6 py-3 text-xs text-[#172033]">
                        {formatShortDate(r.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#172033]">
                        {r.productTypeName}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#526077]">
                        {r.variantName}{' '}
                        <span className="font-mono text-[#748096]">({r.sku})</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#168653] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                          +{formatQty(r.quantity)} {r.unitCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#748096]">
                        {r.supplierName ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#172033]">
                        {r.performedByName}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-[#748096]">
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
                <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
                  <th className="px-6 py-3">Date Used</th>
                  <th className="px-4 py-3">Category / Product</th>
                  <th className="px-4 py-3">Variant / SKU</th>
                  <th className="px-4 py-3 text-right">Qty Used</th>
                  <th className="px-4 py-3">Reason / Purpose</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-6 py-3">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4FA]">
                {report.usedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-sm text-[#748096]">
                      No stock usage recorded in this period.
                    </td>
                  </tr>
                ) : (
                  report.usedRows.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F7F8FC]">
                      <td className="px-6 py-3 text-xs text-[#172033]">
                        {formatShortDate(u.date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#172033]">{u.productTypeName}</div>
                        <div className="text-xs text-[#748096]">{u.categoryName}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#526077]">
                        <div>{u.variantName}</div>
                        <div className="font-mono text-[#748096]">{u.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#D77A27] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <ArrowUpRight className="h-3.5 w-3.5" />
                          {formatQty(u.quantity)} {u.unitCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#748096]">
                        {u.reason ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#172033]">
                        {u.performedByName}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-[#748096]">
                        {u.referenceNumber}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab E: Remaining Stock Statement (Snapshot at endIso) */}
        {activeTab === 'remaining' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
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
              <tbody className="divide-y divide-[#F1F4FA]">
                {report.rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-8 text-center text-sm text-[#748096]">
                      No items match your filters.
                    </td>
                  </tr>
                ) : (
                  report.rows.map((r) => (
                    <tr key={r.variantId} className="hover:bg-[#F7F8FC]">
                      <td className="px-6 py-3 text-xs text-[#748096]">{r.categoryName}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/products/${r.variantId}`}
                          className="font-medium text-[#172033] hover:text-[#4263EB]"
                        >
                          {r.isStandalone
                            ? r.productTypeName
                            : `${r.productTypeName} — ${r.variantName}`}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#748096]">{r.sku}</td>
                      <td className="px-4 py-3 text-right text-[#168653] tabular-nums">
                        +{formatQty(r.cumulativeReceived)}
                      </td>
                      <td className="px-4 py-3 text-right text-[#D77A27] tabular-nums">
                        {formatQty(r.cumulativeUsed)}
                      </td>
                      <td className="px-4 py-3 text-right text-[#748096] tabular-nums">
                        {r.cumulativeAdjustments >= 0
                          ? `+${formatQty(r.cumulativeAdjustments)}`
                          : formatQty(r.cumulativeAdjustments)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#8055CC] tabular-nums">
                        {formatQty(r.closingStock)} {r.unitCode}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-[#748096] tabular-nums">
                        <div className="font-medium text-[#172033]">
                          {formatQty(r.minStockThreshold)}%
                        </div>
                        <div className="text-[11px] text-[#748096]">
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
                <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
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
              <tbody className="divide-y divide-[#F1F4FA]">
                {report.staffRows.map((s) => (
                  <tr key={s.staffId} className="hover:bg-[#F7F8FC]">
                    <td className="px-6 py-3 font-medium text-[#172033]">
                      <span className="inline-flex items-center gap-2">
                        <Users className="h-3.5 w-3.5 text-[#4263EB]" />
                        {s.staffName}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#748096]">
                      {ROLE_LABELS[s.role]}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#172033]">
                      {s.receiptsCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#168653] tabular-nums">
                      {s.receivedByUnit
                        .map((u) => `+${formatQty(u.quantity)} ${u.unitCode}`)
                        .join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#172033]">
                      {s.issuesCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#D77A27] tabular-nums">
                      {s.usedByUnit
                        .map((u) => `${formatQty(u.quantity)} ${u.unitCode}`)
                        .join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#748096]">
                      {s.adjustmentsCount}
                    </td>
                    <td className="px-6 py-3 text-xs text-[#748096]">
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
      <section className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[#E7EAF0] px-6 py-4">
          <Clock className="h-4 w-4 text-[#748096]" />
          <div>
            <h2 className="text-sm font-semibold text-[#172033]">
              Recent Report Activity Log
            </h2>
            <p className="text-xs text-[#748096]">
              Audit trail of generated previews and Excel/PDF exports
            </p>
          </div>
        </div>
        {logs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#748096]">
            No report generation events recorded yet. Click Generate Report or download an Excel/PDF statement above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] font-medium text-[#748096]">
                  <th className="px-6 py-2.5">Generated At</th>
                  <th className="px-4 py-2.5">Staff Member</th>
                  <th className="px-4 py-2.5">Report Type</th>
                  <th className="px-4 py-2.5">Format</th>
                  <th className="px-4 py-2.5">Date Range</th>
                  <th className="px-6 py-2.5">Filters</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4FA]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-6 py-2.5 text-[#172033]">
                      {formatDateTime(l.generatedAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#172033]">
                      {l.generatedByName}
                    </td>
                    <td className="px-4 py-2.5 text-[#526077]">
                      {REPORT_TYPE_META[l.reportType]?.title ?? l.reportType}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                          l.format === 'xlsx'
                            ? 'bg-[#ECFDF5] text-[#168653]'
                            : l.format === 'pdf'
                              ? 'bg-[#F3EFFE] text-[#8055CC]'
                              : 'bg-[#F1F4FA] text-[#748096]'
                        )}
                      >
                        {l.format}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[#748096]">{l.dateRangeLabel}</td>
                    <td className="px-6 py-2.5 text-[#748096] max-w-[200px] truncate">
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
