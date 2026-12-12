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
  Minus,
  PackageCheck,
  Plus,
} from 'lucide-react';
import { QuickActionModal } from '@/components/dashboard/quick-action-modal';
import {
  StockStatusBadge,
  TransactionTypeBadge,
} from '@/components/ui/status-badge';
import { canRolePerform } from '@/lib/ledger/permissions';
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
}: {
  initialData: DashboardOverviewData;
  catalogueItems: CatalogueItemView[];
  suppliers: Supplier[];
  units: UnitOfMeasure[];
  activeStaff: StaffMember;
}) {
  const router = useRouter();
  const [data, setData] = useState<DashboardOverviewData>(initialData);
  const [items, setItems] = useState<CatalogueItemView[]>(catalogueItems);
  const [preset, setPreset] = useState<DateFilterPreset>(initialData.dateRange.preset);
  const [quickMode, setQuickMode] = useState<'in' | 'out' | null>(null);

  const canStockIn = canRolePerform(activeStaff.role, 'record_stock_in');
  const canStockOut = canRolePerform(activeStaff.role, 'record_stock_out');
  const canViewReports = canRolePerform(activeStaff.role, 'view_reports');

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
          <h1 className="text-2xl font-semibold tracking-tight text-[#172033]">
            {getGreeting()} 👋
          </h1>
          <p className="mt-1 text-sm text-[#748096]">
            Here&apos;s what&apos;s happening in your store today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canStockIn && (
            <button
              type="button"
              disabled={isEmptyWorkspace}
              onClick={() => setQuickMode('in')}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#168653] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#126F45] transition-all hover:-translate-y-0.5 disabled:opacity-45 disabled:hover:translate-y-0"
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
              className="inline-flex items-center gap-2 rounded-2xl bg-[#D77A27] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#BC691F] transition-all hover:-translate-y-0.5 disabled:opacity-45 disabled:hover:translate-y-0"
            >
              <Minus className="h-4 w-4 stroke-[2.5]" />
              Record Usage
            </button>
          )}
          <Link
            href="/movement"
            className="inline-flex items-center gap-2 rounded-2xl border border-[#E7EAF0] bg-white px-4 py-3 text-sm font-medium text-[#172033] hover:bg-[#F7F8FC] transition-colors"
          >
            <History className="h-4 w-4 text-[#4263EB]" />
            View History
          </Link>
          {canViewReports && (
            <Link
              href="/reports"
              className="inline-flex items-center gap-2 rounded-2xl border border-[#D3DCFA] bg-[#EEF2FF] px-4 py-3 text-sm font-semibold text-[#4263EB] hover:bg-[#E0E7FF] transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Stock Reports &amp; Downloads
            </Link>
          )}
        </div>
      </div>

      {isEmptyWorkspace ? (
        <div className="rounded-2xl border border-[#E7EAF0] bg-white p-12 text-center shadow-2xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4263EB]">
            <Boxes className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-[#172033]">
            Your Live Store is ready
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#748096]">
            Add your first category and product in My Inventory, or switch to Demo Store in the top bar to explore the pre-loaded catalog.
          </p>
          <div className="mt-6 flex justify-center">
            <Link
              href="/inventory"
              className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#3653D0]"
            >
              Open My Inventory
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Period Switcher for Total Used */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#748096]">
              Store Snapshot · {data.dateRange.label}
            </span>
            <div className="inline-flex items-center rounded-xl border border-[#E7EAF0] bg-white p-1 text-xs">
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
                      ? 'bg-[#4263EB] text-white'
                      : 'text-[#748096] hover:text-[#172033]'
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
            <Link
              href="/inventory"
              className="rounded-2xl border border-[#DCE4FF] bg-[#F4F7FF] p-5 transition-all hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#4263EB]">
                  Total Products
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4263EB]/12 text-[#4263EB]">
                  <Boxes className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tracking-tight text-[#172033] tabular-nums">
                  {data.kpis.totalStockItems}
                </span>
                <span className="text-sm font-medium text-[#748096]">
                  unique SKUs
                </span>
              </div>
              <div className="mt-1.5 text-xs text-[#748096]">
                Across {data.kpis.totalCategories} categories
              </div>
            </Link>

            {/* TOTAL QUANTITY (Unit-Safe — never mixes pieces & bottles) */}
            <div className="rounded-2xl border border-[#E4D9FB] bg-[#F8F5FF] p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#8055CC]">
                  Total Quantity
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8055CC]/12 text-[#8055CC]">
                  <PackageCheck className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-[#172033] tabular-nums">
                {qtyDisplay.primary}
              </div>
              <div className="mt-1.5 text-xs text-[#748096] truncate">
                {qtyDisplay.secondary ?? 'Available across active SKUs'}
              </div>
            </div>

            {/* TOTAL USED (Unit-Safe for Selected Period) */}
            <div className="rounded-2xl border border-[#FCE0C6] bg-[#FFF8F1] p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#D77A27]">
                  Total Used ({data.dateRange.label})
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D77A27]/12 text-[#D77A27]">
                  <ArrowUpRight className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-[#172033] tabular-nums">
                {usedDisplay.primary}
              </div>
              <div className="mt-1.5 text-xs text-[#748096] truncate">
                {usedDisplay.secondary ??
                  `+${formatQty(data.kpis.stockReceivedInPeriod)} received in period`}
              </div>
            </div>

            {/* LOW STOCK */}
            <Link
              href="/inventory?status=low_stock"
              className="rounded-2xl border border-[#CBEFD9] bg-[#F2FBF6] p-5 transition-all hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#168653]">
                  Low Stock
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#168653]/12 text-[#168653]">
                  <AlertCircle className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tracking-tight text-[#172033] tabular-nums">
                  {data.kpis.lowStockItems + data.kpis.outOfStockItems}
                </span>
                <span className="text-sm font-medium text-[#748096]">
                  variants
                </span>
              </div>
              <div className="mt-1.5 text-xs text-[#748096]">
                {data.kpis.outOfStockItems > 0
                  ? `${data.kpis.outOfStockItems} out of stock · ${data.kpis.lowStockItems} running low`
                  : 'Items at or below minimum level'}
              </div>
            </Link>
          </div>

          {/* Below Summary Containers: A. Recently Updated + B. Running Low */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* A. Recently Updated */}
            <section className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#E7EAF0] px-6 py-4">
                <div>
                  <h2 className="text-base font-semibold text-[#172033]">
                    Recently Updated
                  </h2>
                  <p className="text-xs text-[#748096]">
                    Latest stock-in and usage entries
                  </p>
                </div>
                <Link
                  href="/movement"
                  className="text-xs font-medium text-[#4263EB] hover:underline"
                >
                  See all
                </Link>
              </div>
              {data.recentTransactions.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#748096]">
                  No recent movements recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-[#F1F4FA]">
                  {data.recentTransactions.slice(0, 6).map((tx) => (
                    <Link
                      key={tx.id}
                      href={`/products/${tx.variantId}`}
                      className="flex items-center justify-between gap-3 px-6 py-3.5 hover:bg-[#F7F8FC] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-[#172033]">
                            {tx.productTypeName} — {tx.variantName}
                          </span>
                          <TransactionTypeBadge type={tx.transactionType} />
                        </div>
                        <div className="mt-0.5 text-xs text-[#748096]">
                          {tx.performedByName} · {formatDateTime(tx.transactionDate)}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 inline-flex items-center gap-1 text-sm font-semibold tabular-nums',
                          tx.signedQuantity >= 0 ? 'text-[#168653]' : 'text-[#D77A27]'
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
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* B. Running Low / Needs Attention */}
            <section className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#E7EAF0] px-6 py-4">
                <div>
                  <h2 className="text-base font-semibold text-[#172033]">
                    Running Low
                  </h2>
                  <p className="text-xs text-[#748096]">
                    Items approaching or below minimum stock
                  </p>
                </div>
                <Link
                  href="/inventory?status=low_stock"
                  className="text-xs font-medium text-[#4263EB] hover:underline"
                >
                  Browse all
                </Link>
              </div>
              {data.lowStockMaterials.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#168653]">
                  Every item is comfortably stocked!
                </div>
              ) : (
                <div className="divide-y divide-[#F1F4FA]">
                  {data.lowStockMaterials.slice(0, 6).map((item) => (
                    <Link
                      key={item.variant.id}
                      href={`/products/${item.variant.id}`}
                      className="flex items-center justify-between gap-3 px-6 py-3.5 hover:bg-[#F7F8FC] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#172033]">
                          {item.productType.isStandalone
                            ? item.productType.name
                            : `${item.productType.name} — ${item.variant.name}`}
                        </div>
                        <div className="mt-0.5 text-xs text-[#748096] tabular-nums">
                          {item.remainingPercent}% left · Min level: {formatQty(item.variant.minStockThreshold)}% ({formatQty(item.effectiveMinQuantity)} {item.variant.unitCode})
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-semibold text-[#172033] tabular-nums">
                          {formatQty(item.currentQuantity)} {item.variant.unitCode}
                        </span>
                        <StockStatusBadge status={item.stockStatus} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Quick Action Modal */}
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
