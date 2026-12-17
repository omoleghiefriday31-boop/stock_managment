'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpFromLine,
  CheckCircle2,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { CriticalAlertBanner } from '@/components/notifications/critical-alert-banner';
import { StockStatusBadge } from '@/components/ui/status-badge';
import { canRolePerform } from '@/lib/ledger/permissions';
import type {
  Batch,
  CatalogueItemView,
  CriticalAlertDispatchSummary,
  StaffMember,
  StockTransaction,
  UnitOfMeasure,
} from '@/lib/types/inventory';
import { cn, formatQty, formatShortDate } from '@/lib/utils';

const ISSUE_REASONS = [
  'Production / Printing',
  'Client Order Fulfillment',
  'Internal Operations',
  'Sample / Marketing',
  'Damaged / Spoilage',
  'Other',
];

interface StockOutFormProps {
  items: CatalogueItemView[];
  units: UnitOfMeasure[];
  activeStaff: StaffMember;
  preselectedVariantId?: string;
}

export function StockOutForm({
  items,
  units,
  activeStaff,
  preselectedVariantId,
}: StockOutFormProps) {
  const router = useRouter();
  const canIssue = canRolePerform(activeStaff.role, 'record_stock_out');

  const activeItems = useMemo(
    () =>
      items.filter(
        (i) => i.variant.isActive && i.productType.isActive && i.category.isActive
      ),
    [items]
  );

  const [materialSearch, setMaterialSearch] = useState('');
  const [variantId, setVariantId] = useState<string>(() => {
    if (preselectedVariantId && activeItems.some((i) => i.variant.id === preselectedVariantId)) {
      return preselectedVariantId;
    }
    return activeItems.find((i) => i.currentQuantity > 0)?.variant.id ?? activeItems[0]?.variant.id ?? '';
  });

  const matchingItems = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    if (!q) return activeItems;
    return activeItems.filter((i) =>
      `${i.category.name} ${i.productType.name} ${i.variant.name} ${i.variant.sku}`
        .toLowerCase()
        .includes(q)
    );
  }, [activeItems, materialSearch]);

  const selectedItem = useMemo(
    () => activeItems.find((i) => i.variant.id === variantId) ?? null,
    [activeItems, variantId]
  );

  const selectedUnit = useMemo(
    () => units.find((u) => u.code === selectedItem?.variant.unitCode),
    [units, selectedItem]
  );

  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('');
  const [reason, setReason] = useState<string>(ISSUE_REASONS[0]);
  const [departmentOrProject, setDepartmentOrProject] = useState<string>('');
  const [recipientName, setRecipientName] = useState<string>('');
  const [issuedDate, setIssuedDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState<string>('');

  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receiptTxs, setReceiptTxs] = useState<StockTransaction[] | null>(null);
  const [alertDispatch, setAlertDispatch] =
    useState<CriticalAlertDispatchSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadBatches() {
      if (!selectedItem || !selectedItem.variant.trackBatches) {
        setBatches([]);
        setBatchId('');
        return;
      }
      const res = await fetch(`/api/catalogue/variants/${selectedItem.variant.id}`);
      if (res.ok && !cancelled) {
        const json = (await res.json()) as { batches?: Batch[] };
        setBatches((json.batches ?? []).filter((b) => b.remainingQuantity > 0));
        setBatchId('');
      }
    }
    loadBatches();
    return () => {
      cancelled = true;
    };
  }, [selectedItem]);

  const numericQty = Number(quantity);
  const available = selectedItem?.currentQuantity ?? 0;
  const exceedsAvailable =
    Number.isFinite(numericQty) && numericQty > available;
  const isWholeUnitInvalid =
    Boolean(selectedUnit && !selectedUnit.allowsDecimal) &&
    Number.isFinite(numericQty) &&
    numericQty > 0 &&
    !Number.isInteger(numericQty);

  const projectedRemaining =
    selectedItem && Number.isFinite(numericQty) && numericQty > 0
      ? Math.round((available - numericQty) * 1000) / 1000
      : available;

  const dropsBelowMinimum =
    selectedItem &&
    selectedItem.variant.minStockThreshold > 0 &&
    !exceedsAvailable &&
    Number.isFinite(numericQty) &&
    numericQty > 0 &&
    projectedRemaining <= selectedItem.effectiveMinQuantity;

  function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selectedItem) {
      setError('Select a material variant first.');
      return;
    }
    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      setError('Enter a valid quantity greater than 0.');
      return;
    }
    if (isWholeUnitInvalid) {
      setError(`Unit "${selectedUnit?.code}" requires a whole number quantity.`);
      return;
    }
    if (exceedsAvailable) {
      setError(
        `Cannot issue ${formatQty(numericQty)} ${selectedItem.variant.unitCode}: only ${formatQty(available)} available (negative stock is disabled).`
      );
      return;
    }
    setConfirming(true);
  }

  async function handleFinalCommit() {
    if (!selectedItem) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/stock/out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: selectedItem.variant.id,
          quantity: numericQty,
          reason,
          departmentOrProject: departmentOrProject.trim() || null,
          recipientName: recipientName.trim() || null,
          batchId: batchId || null,
          issuedDate,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        transactions?: StockTransaction[];
        alertDispatch?: CriticalAlertDispatchSummary | null;
        error?: string;
      };
      if (!res.ok || !json.transactions) {
        setError(json.error ?? 'Failed to issue stock.');
        setConfirming(false);
        return;
      }
      setReceiptTxs(json.transactions);
      setAlertDispatch(json.alertDispatch ?? null);
      setConfirming(false);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  function resetFormForAnother() {
    setReceiptTxs(null);
    setAlertDispatch(null);
    setQuantity('');
    setDepartmentOrProject('');
    setRecipientName('');
    setNotes('');
    setConfirming(false);
    setError(null);
  }

  if (!canIssue) {
    return (
      <div className="rounded-xl border border-[var(--status-amber-border)] bg-[var(--status-amber-bg)] p-6 max-w-2xl">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-[var(--status-amber-text)] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--status-amber-text)]">
              Read-Only Role ({activeStaff.fullName})
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Management accounts cannot directly deduct or issue stock. Switch to Store Officer, Inventory Manager, or Administrator in the header to test Stock Out.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (receiptTxs && receiptTxs.length > 0 && selectedItem) {
    const first = receiptTxs[0];
    const last = receiptTxs[receiptTxs.length - 1];
    const totalIssued = receiptTxs.reduce((sum, tx) => sum + tx.quantity, 0);

    return (
      <div className="max-w-2xl rounded-xl border border-[var(--status-green-border)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-5">
        <div className="flex items-start gap-3">
          <div className="rounded-full bg-[var(--status-green-bg)] p-2 text-[var(--status-green)]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Stock Issued Successfully
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Reference:{' '}
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {receiptTxs.map((t) => t.referenceNumber).join(', ')}
              </span>
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-[var(--text-secondary)]">Material</div>
            <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
              {selectedItem.productType.name} — {selectedItem.variant.name}
            </div>
            <div className="font-mono text-[11px] text-[var(--text-secondary)]">
              {selectedItem.variant.sku}
            </div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">Quantity Issued</div>
            <div className="mt-0.5 font-semibold text-[var(--status-orange)] tabular-nums">
              -{formatQty(totalIssued)} {selectedItem.variant.unitCode}
            </div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">Remaining Balance</div>
            <div className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
              {formatQty(last.balanceAfter)} {selectedItem.variant.unitCode}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Before: {formatQty(first.balanceBefore)}
            </div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">Issued By</div>
            <div className="mt-0.5 font-medium text-[var(--text-primary)]">
              {first.performedByName}
            </div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">Reason</div>
            <div className="mt-0.5 font-medium text-[var(--text-primary)]">
              {first.reason}
            </div>
          </div>
          <div>
            <div className="text-[var(--text-secondary)]">Recipient / Dept</div>
            <div className="mt-0.5 font-medium text-[var(--text-primary)]">
              {[first.departmentOrProject, first.recipientName]
                .filter(Boolean)
                .join(' · ') || '—'}
            </div>
          </div>
        </div>

        {alertDispatch && <CriticalAlertBanner dispatch={alertDispatch} />}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={resetFormForAnother}
            className="rounded-lg bg-[var(--status-orange-solid)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--status-orange-solid-hover)]"
          >
            Issue Another Material
          </button>
          <Link
            href={`/products/${selectedItem.variant.id}`}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            View Variant Ledger
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Guided Issuing Form */}
      <form
        onSubmit={handleReviewSubmit}
        className="lg:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-6"
      >
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger-text-strong)]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Steps 1–2: Search & Exact Variant */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            1. Search &amp; Select Exact Variant
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Quick Search (Name or SKU)
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  type="search"
                  value={materialSearch}
                  onChange={(e) => {
                    const nextQ = e.target.value;
                    setMaterialSearch(nextQ);
                    const qLower = nextQ.trim().toLowerCase();
                    if (qLower) {
                      const firstMatch = activeItems.find((i) =>
                        `${i.category.name} ${i.productType.name} ${i.variant.name} ${i.variant.sku}`
                          .toLowerCase()
                          .includes(qLower)
                      );
                      if (firstMatch) setVariantId(firstMatch.variant.id);
                    }
                  }}
                  placeholder="Type e.g. NFC, Eggshell, UV-WHT..."
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-card)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Exact Variant *
              </label>
              <select
                required
                value={variantId}
                onChange={(e) => {
                  setVariantId(e.target.value);
                  setConfirming(false);
                }}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                {matchingItems.length === 0 ? (
                  <option value="">No matching materials</option>
                ) : (
                  matchingItems.map((i) => (
                    <option key={i.variant.id} value={i.variant.id}>
                      {i.productType.name} — {i.variant.name} ({i.variant.sku}) ·{' '}
                      {formatQty(i.currentQuantity)} {i.variant.unitCode}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </div>

        {/* Steps 3–5: Quantity, Negative Guard, Reason & Batch */}
        <div className="space-y-4 pt-2 border-t border-[var(--border-row)]">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            2. Quantity &amp; Issuing Purpose
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Quantity to Issue ({selectedItem?.variant.unitCode ?? 'units'}) *
              </label>
              <input
                type="number"
                required
                min={selectedUnit?.allowsDecimal ? '0.001' : '1'}
                step={selectedUnit?.allowsDecimal ? 'any' : '1'}
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setConfirming(false);
                }}
                placeholder="0"
                className={cn(
                  'w-full rounded-lg border px-3 py-2 text-sm text-[var(--text-primary)] tabular-nums focus:outline-none',
                  exceedsAvailable
                    ? 'border-[var(--status-danger)] bg-[var(--status-danger-bg)] focus:border-[var(--status-danger)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] focus:border-[var(--accent-primary)]'
                )}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Purpose / Reason *
              </label>
              <select
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                {ISSUE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Date Issued *
              </label>
              <input
                type="date"
                required
                value={issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          {exceedsAvailable && selectedItem && (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger-text-strong)]">
              <AlertTriangle className="h-4 w-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <span>
                <strong>Insufficient stock:</strong> Requested{' '}
                <strong>{formatQty(numericQty)}</strong> exceeds available balance of{' '}
                <strong>
                  {formatQty(available)} {selectedItem.variant.unitCode}
                </strong>
                . Negative stock is disabled by default.
              </span>
            </div>
          )}

          {dropsBelowMinimum && selectedItem && (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--status-amber-border)] bg-[var(--status-amber-bg)] px-3.5 py-2.5 text-xs text-[var(--status-amber-text)]">
              <AlertTriangle className="h-4 w-4 text-[var(--status-amber)] shrink-0 mt-0.5" />
              <span>
                Issuing this quantity will leave{' '}
                <strong>
                  {formatQty(projectedRemaining)} {selectedItem.variant.unitCode}
                </strong>
                , which is at or below the minimum stock level (
                {formatQty(selectedItem.variant.minStockThreshold)}% /{' '}
                {formatQty(selectedItem.effectiveMinQuantity)} {selectedItem.variant.unitCode}).
              </span>
            </div>
          )}

          {selectedItem?.variant.trackBatches && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Batch Allocation ({selectedItem.variant.allocationStrategy} automatic by default)
              </label>
              <select
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                <option value="">
                  Auto-allocate ({selectedItem.variant.allocationStrategy}) across available batches
                </option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchNumber} · {formatQty(b.remainingQuantity)} {selectedItem.variant.unitCode}{' '}
                    {b.expiryDate ? `(Exp: ${formatShortDate(b.expiryDate)})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Steps 6–7: Department, Recipient & Notes */}
        <div className="space-y-4 pt-2 border-t border-[var(--border-row)]">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            3. Attribution &amp; Notes
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Department, Machine or Project (Optional)
              </label>
              <input
                type="text"
                value={departmentOrProject}
                onChange={(e) => setDepartmentOrProject(e.target.value)}
                placeholder="e.g., UV Flatbed 1, Card Personalization, Order #450"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Received By / Staff Recipient (Optional)
              </label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Name of floor operator or recipient"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Job ticket number or additional dispatch remarks..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        {/* Step 8: Explicit Confirmation Gate */}
        {confirming && selectedItem ? (
          <div className="rounded-xl border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] p-4 space-y-3">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Confirm Stock Issue Before Posting
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-[var(--text-secondary)]">Variant</div>
                <div className="font-medium text-[var(--text-primary)]">
                  {selectedItem.variant.name} ({selectedItem.variant.sku})
                </div>
              </div>
              <div>
                <div className="text-[var(--text-secondary)]">Balance Change</div>
                <div className="font-semibold text-[var(--status-orange)] tabular-nums">
                  {formatQty(available)} → {formatQty(projectedRemaining)}{' '}
                  {selectedItem.variant.unitCode}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-secondary)]">Reason</div>
                <div className="font-medium text-[var(--text-primary)]">{reason}</div>
              </div>
              <div>
                <div className="text-[var(--text-secondary)]">Issued By</div>
                <div className="font-medium text-[var(--text-primary)]">
                  {activeStaff.fullName}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalCommit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--status-orange-solid)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--status-orange-solid-hover)] disabled:opacity-60"
              >
                <ArrowUpFromLine className="h-3.5 w-3.5" />
                {submitting ? 'Posting to Ledger...' : 'Confirm & Issue Stock'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirming(false)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Edit Details
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={
                !selectedItem ||
                !Number.isFinite(numericQty) ||
                numericQty <= 0 ||
                exceedsAvailable ||
                isWholeUnitInvalid
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--status-orange-solid)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--status-orange-solid-hover)] disabled:opacity-50"
            >
              Review Issue Confirmation
            </button>
          </div>
        )}
      </form>

      {/* Live Availability & Safety Guard Sidebar */}
      <aside className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xs h-fit space-y-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Live Store Availability
        </div>
        {selectedItem ? (
          <>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {selectedItem.productType.name} — {selectedItem.variant.name}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono text-xs text-[var(--text-secondary)]">
                  {selectedItem.variant.sku}
                </span>
                <StockStatusBadge status={selectedItem.stockStatus} />
              </div>
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Available in Store</span>
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatQty(available)} {selectedItem.variant.unitCode}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Quantity to Issue</span>
                <span className="font-semibold text-[var(--status-orange)] tabular-nums">
                  -{Number.isFinite(numericQty) && numericQty > 0 ? formatQty(numericQty) : 0}{' '}
                  {selectedItem.variant.unitCode}
                </span>
              </div>
              <div className="border-t border-[var(--border-subtle)] pt-2 flex justify-between">
                <span className="font-semibold text-[var(--text-primary)]">Remaining After</span>
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    exceedsAvailable ? 'text-[var(--status-danger)]' : 'text-[var(--status-purple)]'
                  )}
                >
                  {exceedsAvailable ? 'Blocked (< 0)' : `${formatQty(projectedRemaining)} ${selectedItem.variant.unitCode}`}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-[var(--text-secondary)]">
              <div className="flex justify-between">
                <span>Minimum Level (%)</span>
                <span className="tabular-nums text-[var(--text-primary)]">
                  {formatQty(selectedItem.variant.minStockThreshold)}% ({formatQty(selectedItem.effectiveMinQuantity)} {selectedItem.variant.unitCode})
                </span>
              </div>
              <div className="flex justify-between">
                <span>Issuing Staff</span>
                <span className="text-[var(--text-primary)]">{activeStaff.fullName}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="text-xs text-[var(--text-secondary)]">
            Select a variant to inspect live availability.
          </div>
        )}
      </aside>
    </div>
  );
}
