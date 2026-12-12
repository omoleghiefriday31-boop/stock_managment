'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Clock,
  History,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { QuickActionModal } from '@/components/dashboard/quick-action-modal';
import {
  StockStatusBadge,
  TransactionTypeBadge,
} from '@/components/ui/status-badge';
import { canRolePerform } from '@/lib/ledger/permissions';
import type {
  CatalogueItemView,
  DateFilterPreset,
  StaffMember,
  StockTransaction,
  Supplier,
  UnitOfMeasure,
  VariantDetailView,
} from '@/lib/types/inventory';
import { cn, formatDateTime, formatQty, formatShortDate } from '@/lib/utils';

type HistoryPreset = 'all' | DateFilterPreset;

const HISTORY_PRESETS: Array<{ id: HistoryPreset; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom Date' },
];

function activityLabel(tx: StockTransaction): string {
  switch (tx.transactionType) {
    case 'opening':
      return 'Opening stock';
    case 'stock_in':
      return 'Stock received';
    case 'stock_out':
      return tx.reason ? `Stock used (${tx.reason})` : 'Stock used';
    case 'adjustment_in':
      return `Adjusted (+): ${tx.reason || 'Count reconciliation'}`;
    case 'adjustment_out':
      return `Adjusted (−): ${tx.reason || 'Count reconciliation'}`;
    case 'reversal':
      return tx.reason || 'Transaction reversed';
  }
}

export function VariantDetailClient({
  detail: initialDetail,
  suppliers,
  units,
  activeStaff,
}: {
  detail: VariantDetailView;
  suppliers: Supplier[];
  units: UnitOfMeasure[];
  activeStaff: StaffMember;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<VariantDetailView>(initialDetail);
  const [preset, setPreset] = useState<HistoryPreset>('all');
  const [customStart, setCustomStart] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10)
  );
  const [customEnd, setCustomEnd] = useState(new Date().toISOString().slice(0, 10));
  const [loadingFilter, setLoadingFilter] = useState(false);

  const [quickMode, setQuickMode] = useState<'in' | 'out' | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustDirection, setAdjustDirection] = useState<'increase' | 'decrease'>('increase');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjustSaving, setAdjustSaving] = useState(false);

  const [reverseTarget, setReverseTarget] = useState<StockTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [reverseSaving, setReverseSaving] = useState(false);

  const canStockIn = canRolePerform(activeStaff.role, 'record_stock_in');
  const canStockOut = canRolePerform(activeStaff.role, 'record_stock_out');
  const canAdjust = canRolePerform(activeStaff.role, 'approve_adjustment');
  const canReverse = canRolePerform(activeStaff.role, 'reverse_transaction');

  const itemAsList: CatalogueItemView[] = [
    {
      variant: detail.variant,
      productType: detail.productType,
      category: detail.category,
      currentQuantity: detail.currentQuantity,
      stockReferenceQuantity: detail.stockReferenceQuantity,
      effectiveMinQuantity: detail.effectiveMinQuantity,
      effectiveCriticalQuantity: detail.effectiveCriticalQuantity,
      remainingPercent: detail.remainingPercent,
      totalReceived: detail.totalReceived,
      totalIssued: detail.totalIssued,
      netAdjustments: detail.netAdjustments,
      stockStatus: detail.stockStatus,
      lastTransactionAt: detail.lastTransactionAt,
      activeBatchCount: detail.activeBatchCount,
      nearestExpiryDate: detail.nearestExpiryDate,
    },
  ];

  async function refreshDetail(
    nextPreset: HistoryPreset = preset,
    startOverride?: string,
    endOverride?: string
  ) {
    setLoadingFilter(true);
    try {
      const qs = new URLSearchParams();
      if (nextPreset !== 'all') {
        qs.set('preset', nextPreset);
        if (nextPreset === 'custom') {
          qs.set('start', startOverride ?? customStart);
          qs.set('end', endOverride ?? customEnd);
        }
      }
      const query = qs.toString();
      const res = await fetch(
        `/api/catalogue/variants/${detail.variant.id}${query ? `?${query}` : ''}`
      );
      if (res.ok) {
        setDetail((await res.json()) as VariantDetailView);
      }
      router.refresh();
    } finally {
      setLoadingFilter(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    setAdjustError(null);
    setAdjustSaving(true);
    try {
      const res = await fetch('/api/stock/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: detail.variant.id,
          direction: adjustDirection,
          quantity: Number(adjustQty),
          reason: adjustReason.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAdjustError(json.error ?? 'Failed to post adjustment.');
        return;
      }
      setAdjustOpen(false);
      setAdjustQty('');
      setAdjustReason('');
      await refreshDetail();
    } finally {
      setAdjustSaving(false);
    }
  }

  async function submitReversal(e: React.FormEvent) {
    e.preventDefault();
    if (!reverseTarget) return;
    setReverseError(null);
    setReverseSaving(true);
    try {
      const res = await fetch('/api/stock/reverse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transactionId: reverseTarget.id,
          reason: reverseReason.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setReverseError(json.error ?? 'Failed to reverse transaction.');
        return;
      }
      setReverseTarget(null);
      setReverseReason('');
      await refreshDetail();
    } finally {
      setReverseSaving(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Product Header */}
      <div className="rounded-2xl border border-[#E7EAF0] bg-white p-6 shadow-2xs space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#748096] hover:text-[#172033]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to My Inventory
            </Link>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-[#172033]">
                {detail.productType.isStandalone
                  ? detail.productType.name
                  : `${detail.productType.name} — ${detail.variant.name}`}
              </h1>
              <StockStatusBadge status={detail.stockStatus} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-[#748096]">
              <span>{detail.category.name}</span>
              <span>·</span>
              <span className="font-mono text-[#172033]">
                SKU: {detail.variant.sku}
              </span>
              <span>·</span>
              <span>
                Min level: {formatQty(detail.variant.minStockThreshold)}% ({formatQty(detail.effectiveMinQuantity)} {detail.variant.unitCode}) · {detail.remainingPercent}% left
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4D9FB] bg-[#F8F5FF] px-5 py-3 text-left sm:text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8055CC]">
              Available Quantity
            </div>
            <div className="mt-0.5 text-2xl font-semibold text-[#172033] tabular-nums">
              {formatQty(detail.currentQuantity)} {detail.variant.unitCode}
            </div>
          </div>
        </div>

        {/* Three Primary Action Buttons + Admin Adjustment */}
        <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[#F1F4FA]">
          {canStockIn && detail.variant.isActive && (
            <button
              type="button"
              onClick={() => setQuickMode('in')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#168653] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#126F45] transition-colors"
            >
              <Plus className="h-4 w-4" />
              Add Stock
            </button>
          )}
          {canStockOut && detail.variant.isActive && detail.currentQuantity > 0 && (
            <button
              type="button"
              onClick={() => setQuickMode('out')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D77A27] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#BC691F] transition-colors"
            >
              <Minus className="h-4 w-4" />
              Record Usage
            </button>
          )}
          <a
            href="#history"
            className="inline-flex items-center gap-2 rounded-xl border border-[#E7EAF0] bg-white px-4 py-2.5 text-xs font-semibold text-[#172033] hover:bg-[#F7F8FC] transition-colors"
          >
            <History className="h-4 w-4 text-[#4263EB]" />
            View History
          </a>
          {canAdjust && (
            <button
              type="button"
              onClick={() => {
                setAdjustError(null);
                setAdjustOpen(true);
              }}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-3.5 py-2 text-xs font-medium text-[#526077] hover:text-[#172033] transition-colors"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Adjust Stock
            </button>
          )}
        </div>
      </div>

      {/* Simple Stock Summary: Opening Stock | Received | Used | Adjustments | Remaining */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <SummaryTile
          label="Opening Stock"
          value={formatQty(detail.ledgerSummary.openingQuantity)}
          tone="neutral"
        />
        <SummaryTile
          label="Received"
          value={`+${formatQty(detail.ledgerSummary.stockReceived)}`}
          tone="green"
        />
        <SummaryTile
          label="Used"
          value={formatQty(detail.ledgerSummary.stockIssued)}
          tone="orange"
        />
        <SummaryTile
          label="Adjustments"
          value={
            detail.ledgerSummary.netAdjustments >= 0
              ? `+${formatQty(detail.ledgerSummary.netAdjustments)}`
              : formatQty(detail.ledgerSummary.netAdjustments)
          }
          tone="neutral"
        />
        <SummaryTile
          label="Remaining"
          value={`${formatQty(detail.ledgerSummary.closingQuantity)} ${detail.variant.unitCode}`}
          tone="purple"
        />
      </div>

      {/* Batches (only shown if batch tracking enabled or lots exist) */}
      {(detail.variant.trackBatches || detail.batches.length > 0) && (
        <section className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E7EAF0] px-6 py-4">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#748096]" />
              <h2 className="text-sm font-semibold text-[#172033]">
                Batch & Lot Breakdown
              </h2>
            </div>
            <span className="text-xs text-[#748096]">
              {detail.batches.length} lots
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] font-medium text-[#748096]">
                  <th className="px-6 py-2.5">Batch #</th>
                  <th className="px-4 py-2.5">Received</th>
                  <th className="px-4 py-2.5">Expiry</th>
                  <th className="px-6 py-2.5 text-right">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4FA]">
                {detail.batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-6 py-3 font-mono font-medium text-[#172033]">
                      {b.batchNumber}
                    </td>
                    <td className="px-4 py-3 text-[#748096]">
                      {formatShortDate(b.receivedDate)}
                    </td>
                    <td className="px-4 py-3 text-[#748096]">
                      {formatShortDate(b.expiryDate)}
                    </td>
                    <td className="px-6 py-3 text-right font-semibold text-[#172033] tabular-nums">
                      {formatQty(b.remainingQuantity)} {detail.variant.unitCode}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Stock History Timeline with Date Filters */}
      <section
        id="history"
        className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden"
      >
        <div className="flex flex-col gap-3 border-b border-[#E7EAF0] px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#748096]" />
            <div>
              <h2 className="text-base font-semibold text-[#172033]">
                Stock History
              </h2>
              <p className="text-xs text-[#748096]">
                Current available quantity:{' '}
                <strong className="text-[#172033] tabular-nums">
                  {formatQty(detail.currentQuantity)} {detail.variant.unitCode}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-1 text-xs">
              {HISTORY_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setPreset(p.id);
                    if (p.id !== 'custom') {
                      void refreshDetail(p.id);
                    }
                  }}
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

            {preset === 'custom' && (
              <div className="flex items-center gap-2 rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-2.5 py-1 text-xs">
                <Calendar className="h-3.5 w-3.5 text-[#748096]" />
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="bg-transparent text-[#172033] focus:outline-none"
                />
                <span className="text-[#748096]">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="bg-transparent text-[#172033] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => refreshDetail('custom', customStart, customEnd)}
                  className="rounded-lg bg-[#4263EB] px-2.5 py-1 text-white font-medium hover:bg-[#3653D0]"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          className={cn(
            'overflow-x-auto transition-opacity',
            loadingFilter && 'opacity-65'
          )}
        >
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
                <th className="px-6 py-3">Date</th>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3 text-right">Remaining</th>
                <th className="px-4 py-3">Staff</th>
                {canReverse && <th className="px-6 py-3 text-right">Correction</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F4FA]">
              {detail.transactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={canReverse ? 6 : 5}
                    className="px-6 py-8 text-center text-sm text-[#748096]"
                  >
                    No transactions recorded in this selected period.
                  </td>
                </tr>
              ) : (
                detail.transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F7F8FC]">
                    <td className="px-6 py-3.5">
                      <div className="text-xs font-medium text-[#172033]">
                        {formatDateTime(tx.transactionDate)}
                      </div>
                      <div className="font-mono text-[11px] text-[#748096]">
                        {tx.referenceNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <TransactionTypeBadge type={tx.transactionType} />
                        <span className="text-xs font-medium text-[#172033]">
                          {activityLabel(tx)}
                        </span>
                      </div>
                      {tx.notes && (
                        <div className="mt-0.5 text-xs text-[#748096]">
                          {tx.notes}
                        </div>
                      )}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3.5 text-right font-semibold tabular-nums',
                        tx.signedQuantity >= 0 ? 'text-[#168653]' : 'text-[#D77A27]'
                      )}
                    >
                      {tx.signedQuantity >= 0 ? '+' : ''}
                      {formatQty(tx.signedQuantity)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-[#172033] tabular-nums">
                      {formatQty(tx.balanceAfter)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#172033]">
                      {tx.performedByName}
                    </td>
                    {canReverse && (
                      <td className="px-6 py-3.5 text-right">
                        {tx.isReversed ? (
                          <span className="text-[11px] font-medium text-[#94A3B8]">
                            Reversed
                          </span>
                        ) : tx.transactionType === 'reversal' ? (
                          <span className="text-[11px] text-[#94A3B8]">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseError(null);
                              setReverseTarget(tx);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#748096] hover:text-[#172033]"
                            title="Reverse this transaction cleanly via ledger entry"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reverse
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Action Modal (Add Stock / Record Usage preselected to this item) */}
      {quickMode && (
        <QuickActionModal
          mode={quickMode}
          items={itemAsList}
          suppliers={suppliers}
          units={units}
          activeStaff={activeStaff}
          initialVariantId={detail.variant.id}
          onClose={() => setQuickMode(null)}
          onCompleted={() => refreshDetail()}
        />
      )}

      {/* Authorized Stock Adjustment Modal (Admin only) */}
      {adjustOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#172033]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-[#E7EAF0] bg-white shadow-xl overflow-hidden animate-fade-up">
            <div className="flex items-center justify-between border-b border-[#E7EAF0] px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#172033]">
                  Authorised Stock Adjustment
                </h3>
                <p className="text-xs text-[#748096]">
                  Recorded permanently in the ledger with your attribution.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustOpen(false)}
                className="rounded-lg p-1 text-[#748096] hover:bg-[#F7F8FC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitAdjustment} className="p-5 space-y-4">
              {adjustError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#C82828]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{adjustError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setAdjustDirection('increase')}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-xs font-semibold',
                    adjustDirection === 'increase'
                      ? 'border-[#168653] bg-[#ECFDF5] text-[#168653]'
                      : 'border-[#E7EAF0] text-[#748096]'
                  )}
                >
                  + Increase Stock
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustDirection('decrease')}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-xs font-semibold',
                    adjustDirection === 'decrease'
                      ? 'border-[#D77A27] bg-[#FFF7ED] text-[#D77A27]'
                      : 'border-[#E7EAF0] text-[#748096]'
                  )}
                >
                  − Decrease Stock
                </button>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Quantity ({detail.variant.unitCode}) *
                </label>
                <input
                  type="number"
                  required
                  min="0.001"
                  step="any"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EAF0] px-3 py-2 text-sm tabular-nums focus:border-[#4263EB] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Reason *
                </label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g., Physical stock count variance"
                  className="w-full rounded-xl border border-[#E7EAF0] px-3 py-2 text-sm focus:border-[#4263EB] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAdjustOpen(false)}
                  className="rounded-xl border border-[#E7EAF0] px-4 py-2 text-xs font-medium text-[#748096]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustSaving}
                  className="rounded-xl bg-[#4263EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3653D0] disabled:opacity-60"
                >
                  {adjustSaving ? 'Saving...' : 'Post Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transaction Reversal Modal (Admin only) */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#172033]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-[#E7EAF0] bg-white shadow-xl overflow-hidden animate-fade-up">
            <div className="flex items-center justify-between border-b border-[#E7EAF0] px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#172033]">
                  Reverse Transaction
                </h3>
                <p className="text-xs font-mono text-[#748096]">
                  {reverseTarget.referenceNumber} ({reverseTarget.signedQuantity >= 0 ? '+' : ''}
                  {formatQty(reverseTarget.signedQuantity)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="rounded-lg p-1 text-[#748096] hover:bg-[#F7F8FC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submitReversal} className="p-5 space-y-4">
              {reverseError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#C82828]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{reverseError}</span>
                </div>
              )}
              <p className="text-xs text-[#748096]">
                Original records are never deleted. Confirming posts an offsetting reversal entry to keep your audit trail intact.
              </p>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Reason for Reversal *
                </label>
                <input
                  type="text"
                  required
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="e.g., Duplicate entry or wrong quantity typed"
                  className="w-full rounded-xl border border-[#E7EAF0] px-3 py-2 text-sm focus:border-[#4263EB] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReverseTarget(null)}
                  className="rounded-xl border border-[#E7EAF0] px-4 py-2 text-xs font-medium text-[#748096]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reverseSaving}
                  className="rounded-xl bg-[#4263EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3653D0] disabled:opacity-60"
                >
                  {reverseSaving ? 'Reversing...' : 'Confirm Reversal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'green' | 'orange' | 'purple' | 'neutral';
}) {
  const styles = {
    green: 'border-[#CBEFD9] bg-[#F2FBF6] text-[#168653]',
    orange: 'border-[#FCE0C6] bg-[#FFF8F1] text-[#D77A27]',
    purple: 'border-[#E4D9FB] bg-[#F8F5FF] text-[#8055CC]',
    neutral: 'border-[#E7EAF0] bg-white text-[#172033]',
  }[tone];

  return (
    <div className={cn('rounded-2xl border p-4 shadow-2xs', styles)}>
      <div className="text-[11px] font-medium text-[#748096]">{label}</div>
      <div className="mt-1.5 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
