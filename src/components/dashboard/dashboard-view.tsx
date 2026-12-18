'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  FileSpreadsheet,
  History,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
} from 'lucide-react';
import { QuickActionModal } from '@/components/dashboard/quick-action-modal';
import {
  StockStatusBadge,
  TransactionTypeBadge,
} from '@/components/ui/status-badge';
import { canAccessPage, canRolePerform } from '@/lib/ledger/permissions';
import {
  buildStockAlertWhatsAppText,
  buildWhatsAppShareUrl,
  resolveAlertRecipients,
} from '@/lib/notifications/whatsapp-links';
import type {
  CatalogueItemView,
  DashboardOverviewData,
  DateFilterPreset,
  StaffMember,
  Supplier,
  UnitBreakdownEntry,
  UnitOfMeasure,
} from '@/lib/types/inventory';
import { cn, formatDateTime, formatQty } from '@/lib/utils';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatUnitAwareHeadline(
  breakdowns: UnitBreakdownEntry[],
  fallbackZeroLabel = '0 pieces'
): { primary: string; secondary: string | null } {
  if (breakdowns.length === 0) {
    return { primary: fallbackZeroLabel, secondary: null };
  }
  const [first, ...rest] = breakdowns;
  const primary = `${formatQty(first.totalUnits)} ${first.unitCode}`;
  const secondary =
    rest.length > 0
      ? rest.map((u) => `${formatQty(u.totalUnits)} ${u.unitCode}`).join(' · ')
      : null;
  return { primary, secondary };
}

export function DashboardView({
  initialData,
  catalogueItems,
  suppliers,
  units,
  activeStaff,
  staffList = [],
}: {
  initialData: DashboardOverviewData;
  catalogueItems: CatalogueItemView[];
  suppliers: Supplier[];
  units: UnitOfMeasure[];
  activeStaff: StaffMember;
  staffList?: StaffMember[];
}) {
  const router = useRouter();
  const [data, setData] = useState<DashboardOverviewData>(initialData);
  const [items, setItems] = useState<CatalogueItemView[]>(catalogueItems);
  const [preset, setPreset] = useState<DateFilterPreset>(initialData.dateRange.preset);
  const [quickMode, setQuickMode] = useState<'in' | 'out' | null>(null);

  const canStockIn = canRolePerform(activeStaff.role, 'record_stock_in');
  const canStockOut = canRolePerform(activeStaff.role, 'record_stock_out');
  const canViewReports = canAccessPage(activeStaff.role, 'reports');
  const canAccessInventory = canAccessPage(activeStaff.role, 'inventory');
  const canAccessMovement = canAccessPage(activeStaff.role, 'movement');
  const alertRecipients = React.useMemo(
    () => resolveAlertRecipients(staffList),
    [staffList]
  );

  async function refreshDashboardData(nextPreset: DateFilterPreset = preset) {
    const [dashRes, catRes] = await Promise.all([
      fetch(`/api/dashboard?preset=${nextPreset}`),
      fetch('/api/catalogue'),
    ]);
    if (dashRes.ok) {
      setData((await dashRes.json()) as DashboardOverviewData);
    }
    if (catRes.ok) {
      const catJson = (await catRes.json()) as { items: CatalogueItemView[] };
      setItems(catJson.items);
    }
    router.refresh();
  }

  async function changePeriod(nextPreset: DateFilterPreset) {
    setPreset(nextPreset);
    await refreshDashboardData(nextPreset);
  }

  const isEmptyWorkspace = data.kpis.totalStockItems === 0;
  const qtyDisplay = formatUnitAwareHeadline(data.kpis.unitBreakdowns);
  const usedDisplay = formatUnitAwareHeadline(data.kpis.issuedUnitBreakdowns);

  return (
    <div className="space-y-7">
      {/* Friendly Welcome Header + Quick Actions */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {getGreeting()} 👋
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Here&apos;s what&apos;s happening in your store today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canStockIn && (
            <button
              type="button"
              disabled={isEmptyWorkspace}
              onClick={() => setQuickMode('in')}
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--status-green-solid)] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[var(--status-green-solid-hover)] transition-all hover:-translate-y-0.5 disabled:opacity-45 disabled:hover:translate-y-0"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Add Stock
            </button>
          )}
          {canStockOut && (
            <button
              type="button"
              disabled={isEmptyWorkspace}
              onClick={() => setQuickMode('out')}
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--status-orange-solid)] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[var(--status-orange-solid-hover)] transition-all hover:-translate-y-0.5 disabled:opacity-45 disabled:hover:translate-y-0"
            >
              <Minus className="h-4 w-4 stroke-[2.5]" />
              Record Usage
            </button>
          )}
          {canAccessMovement && (
            <Link
              href="/movement"
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <History className="h-4 w-4 text-[var(--accent-primary)]" />
              View History
            </Link>
          )}
          {canViewReports && (
            <Link
              href="/reports"
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-4 py-3 text-sm font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-soft-hover)] transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Stock Reports &amp; Downloads
            </Link>
          )}
        </div>
      </div>

      {isEmptyWorkspace ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-12 text-center shadow-2xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft-bg)] text-[var(--accent-primary)]">
            <Boxes className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
            Your Live Store is ready
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
            {canAccessInventory
              ? 'Add your first category and product in My Inventory to start tracking your live store inventory.'
              : 'Live store stock items will appear here once an Administrator or Inventory Manager adds products.'}
          </p>
          {canAccessInventory && (
            <div className="mt-6 flex justify-center">
              <Link
                href="/inventory"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-solid-hover)]"
              >
                Open My Inventory
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Period Switcher for Total Used */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Store Snapshot · {data.dateRange.label}
            </span>
            <div className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1 text-xs">
              {(
                [
                  { id: 'today', label: 'Today' },
                  { id: 'this_week', label: 'This Week' },
                  { id: 'this_month', label: 'This Month' },
                  { id: 'this_year', label: 'This Year' },
                ] as Array<{ id: DateFilterPreset; label: string }>
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => changePeriod(p.id)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 font-medium transition-colors',
                    preset === p.id
                      ? 'bg-[var(--accent-solid-bg)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4 Main Containers (Unit-Safe) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* TOTAL PRODUCTS */}
            {canAccessInventory ? (
              <Link
                href="/inventory"
                className="rounded-2xl border border-[var(--kpi-blue-border)] bg-[var(--kpi-blue-bg)] p-5 transition-all hover:shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-primary)]">
                    Total Products
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--kpi-blue-icon-bg)] text-[var(--accent-primary)]">
                    <Boxes className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                    {data.kpis.totalStockItems}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-secondary)]">
                    unique SKUs
                  </span>
                </div>
                <div className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  Across {data.kpis.totalCategories} categories
                </div>
              </Link>
            ) : (
              <div className="rounded-2xl border border-[var(--kpi-blue-border)] bg-[var(--kpi-blue-bg)] p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-primary)]">
                    Total Products
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--kpi-blue-icon-bg)] text-[var(--accent-primary)]">
                    <Boxes className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                    {data.kpis.totalStockItems}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-secondary)]">
                    unique SKUs
                  </span>
                </div>
                <div className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  Across {data.kpis.totalCategories} categories
                </div>
              </div>
            )}

            {/* TOTAL QUANTITY (Unit-Safe) */}
            <div className="rounded-2xl border border-[var(--kpi-purple-border)] bg-[var(--kpi-purple-bg)] p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--status-purple)]">
                  Total Quantity
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--kpi-purple-icon-bg)] text-[var(--status-purple)]">
                  <PackageCheck className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {qtyDisplay.primary}
              </div>
              <div className="mt-1.5 text-xs text-[var(--text-secondary)] truncate">
                {qtyDisplay.secondary ?? 'Available across active SKUs'}
              </div>
            </div>

            {/* TOTAL USED */}
            <div className="rounded-2xl border border-[var(--kpi-orange-border)] bg-[var(--kpi-orange-bg)] p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--status-orange)]">
                  Total Used ({data.dateRange.label})
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--kpi-orange-icon-bg)] text-[var(--status-orange)]">
                  <ArrowUpRight className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {usedDisplay.primary}
              </div>
              <div className="mt-1.5 text-xs text-[var(--text-secondary)] truncate">
                {usedDisplay.secondary ??
                  `+${formatQty(data.kpis.stockReceivedInPeriod)} received in period`}
              </div>
            </div>

            {/* LOW STOCK */}
            {canAccessInventory ? (
              <Link
                href="/inventory?status=low_stock"
                className="rounded-2xl border border-[var(--kpi-green-border)] bg-[var(--kpi-green-bg)] p-5 transition-all hover:shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--status-green)]">
                    Low Stock
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--kpi-green-icon-bg)] text-[var(--status-green)]">
                    <AlertCircle className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                    {data.kpis.lowStockItems + data.kpis.outOfStockItems}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-secondary)]">
                    variants
                  </span>
                </div>
                <div className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  {data.kpis.outOfStockItems > 0
                    ? `${data.kpis.outOfStockItems} out of stock · ${data.kpis.lowStockItems} running low`
                    : 'Items at or below minimum level'}
                </div>
              </Link>
            ) : (
              <div className="rounded-2xl border border-[var(--kpi-green-border)] bg-[var(--kpi-green-bg)] p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--status-green)]">
                    Low Stock
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--kpi-green-icon-bg)] text-[var(--status-green)]">
                    <AlertCircle className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                    {data.kpis.lowStockItems + data.kpis.outOfStockItems}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-secondary)]">
                    variants
                  </span>
                </div>
                <div className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  {data.kpis.outOfStockItems > 0
                    ? `${data.kpis.outOfStockItems} out of stock · ${data.kpis.lowStockItems} running low`
                    : 'Items at or below minimum level'}
                </div>
              </div>
            )}
          </div>

          {/* Below Summary Containers: A. Recently Updated + B. Running Low */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* A. Recently Updated */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Recently Updated
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Latest stock-in and usage entries
                  </p>
                </div>
                {canAccessMovement && (
                  <Link
                    href="/movement"
                    className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    See all
                  </Link>
                )}
              </div>
              {data.recentTransactions.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                  No recent movements recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-row)]">
                  {data.recentTransactions.slice(0, 6).map((tx) => {
                    const rowInner = (
                      <>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                              {tx.productTypeName} — {tx.variantName}
                            </span>
                            <TransactionTypeBadge type={tx.transactionType} />
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            {tx.performedByName} · {formatDateTime(tx.transactionDate)}
                          </div>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 inline-flex items-center gap-1 text-sm font-semibold tabular-nums',
                            tx.signedQuantity >= 0
                              ? 'text-[var(--status-green)]'
                              : 'text-[var(--status-orange)]'
                          )}
                        >
                          {tx.signedQuantity >= 0 ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                          {tx.signedQuantity >= 0 ? '+' : ''}
                          {formatQty(tx.signedQuantity)} {tx.unitCode}
                        </span>
                      </>
                    );

                    return canAccessInventory ? (
                      <Link
                        key={tx.id}
                        href={`/products/${tx.variantId}`}
                        className="flex items-center justify-between gap-3 px-6 py-3.5 hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        {rowInner}
                      </Link>
                    ) : (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-3 px-6 py-3.5"
                      >
                        {rowInner}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* B. Running Low / Needs Attention */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Running Low
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Items approaching or below minimum stock
                  </p>
                </div>
                {canAccessInventory && (
                  <Link
                    href="/inventory?status=low_stock"
                    className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    Browse all
                  </Link>
                )}
              </div>
              {data.lowStockMaterials.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--status-green)]">
                  Every item is comfortably stocked!
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-row)]">
                  {data.lowStockMaterials.slice(0, 6).map((item) => {
                    const waText = buildStockAlertWhatsAppText(item);
                    const rowSummary = (
                      <>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {item.productType.isStandalone
                              ? item.productType.name
                              : `${item.productType.name} — ${item.variant.name}`}
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                            {item.remainingPercent}% left · Min level: {formatQty(item.variant.minStockThreshold)}% ({formatQty(item.effectiveMinQuantity)} {item.variant.unitCode})
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                            {formatQty(item.currentQuantity)} {item.variant.unitCode}
                          </span>
                          <StockStatusBadge status={item.stockStatus} />
                        </div>
                      </>
                    );
                    return (
                      <div
                        key={item.variant.id}
                        className="px-6 py-3.5 hover:bg-[var(--bg-hover)] transition-colors space-y-2"
                      >
                        {canAccessInventory ? (
                          <Link
                            href={`/products/${item.variant.id}`}
                            className="flex items-center justify-between gap-3"
                          >
                            {rowSummary}
                          </Link>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            {rowSummary}
                          </div>
                        )}
                        {alertRecipients.some((r) => Boolean(r.whatsappE164)) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-medium text-[var(--text-muted)]">
                              Send WhatsApp:
                            </span>
                            {alertRecipients.map((recipient) =>
                              recipient.whatsappE164 ? (
                                <a
                                  key={recipient.id}
                                  href={buildWhatsAppShareUrl(
                                    recipient.whatsappE164,
                                    waText
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--status-green-border)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)] transition-colors"
                                >
                                  <MessageCircle className="h-2.5 w-2.5" />
                                  {recipient.fullName}
                                </a>
                              ) : null
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {quickMode && (
        <QuickActionModal
          mode={quickMode}
          items={items}
          suppliers={suppliers}
          units={units}
          activeStaff={activeStaff}
          onClose={() => setQuickMode(null)}
          onCompleted={() => refreshDashboardData(preset)}
        />
      )}
    </div>
  );
}
