'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  History,
  Minus,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import {
  StockStatusBadge,
  TransactionTypeBadge,
} from '@/components/ui/status-badge';
import { canRolePerform } from '@/lib/ledger/permissions';
import type {
  CatalogueItemView,
  RecentTransactionView,
  StaffMember,
  StockTransaction,
  Supplier,
  UnitOfMeasure,
} from '@/lib/types/inventory';
import { cn, formatDateTime, formatQty } from '@/lib/utils';

const ISSUE_REASONS = [
  'Production / Printing',
  'Client Order Fulfillment',
  'Internal Operations',
  'Sample / Marketing',
  'Damaged / Spoilage',
  'Other',
];

interface StockMovementViewProps {
  items: CatalogueItemView[];
  suppliers: Supplier[];
  units: UnitOfMeasure[];
  recentTransactions: RecentTransactionView[];
  activeStaff: StaffMember;
  initialMode?: 'in' | 'out';
  initialVariantId?: string;
}

export function StockMovementView({
  items: initialItems,
  suppliers: initialSuppliers,
  units,
  recentTransactions: initialTransactions,
  activeStaff,
  initialMode = 'in',
  initialVariantId,
}: StockMovementViewProps) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [recentTransactions, setRecentTransactions] = useState(initialTransactions);

  const activeItems = useMemo(
    () =>
      items.filter(
        (i) => i.variant.isActive && i.productType.isActive && i.category.isActive
      ),
    [items]
  );

  const initialMatch = useMemo(
    () => activeItems.find((i) => i.variant.id === initialVariantId) ?? activeItems[0] ?? null,
    [activeItems, initialVariantId]
  );

  const [mode, setMode] = useState<'in' | 'out'>(initialMode);
  const [categoryId, setCategoryId] = useState<string>(initialMatch?.category.id ?? '');
  const [productTypeId, setProductTypeId] = useState<string>(
    initialMatch?.productType.id ?? ''
  );
  const [variantId, setVariantId] = useState<string>(initialMatch?.variant.id ?? '');

  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState(ISSUE_REASONS[0]);
  const [showOptional, setShowOptional] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [newSupplierName, setNewSupplierName] = useState('');
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [dateValue, setDateValue] = useState(new Date().toISOString().slice(0, 10));
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');

  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const canAct =
    mode === 'in'
      ? canRolePerform(activeStaff.role, 'record_stock_in')
      : canRolePerform(activeStaff.role, 'record_stock_out');

  const categories = useMemo(() => {
    const map = new Map<string, CatalogueItemView['category']>();
    for (const i of activeItems) {
      if (!map.has(i.category.id)) map.set(i.category.id, i.category);
    }
    return Array.from(map.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }, [activeItems]);

  const productTypesInCat = useMemo(() => {
    const map = new Map<string, CatalogueItemView['productType']>();
    for (const i of activeItems) {
      if (i.category.id === categoryId && !map.has(i.productType.id)) {
        map.set(i.productType.id, i.productType);
      }
    }
    return Array.from(map.values());
  }, [activeItems, categoryId]);

  const selectedType = useMemo(
    () => productTypesInCat.find((pt) => pt.id === productTypeId) ?? null,
    [productTypesInCat, productTypeId]
  );

  const variantsInType = useMemo(
    () => activeItems.filter((i) => i.productType.id === productTypeId),
    [activeItems, productTypeId]
  );

  const selectedItem = useMemo(
    () => activeItems.find((i) => i.variant.id === variantId) ?? null,
    [activeItems, variantId]
  );

  const selectedUnit = useMemo(
    () => units.find((u) => u.code === selectedItem?.variant.unitCode),
    [units, selectedItem]
  );

  function onCategoryChange(nextCatId: string) {
    setCategoryId(nextCatId);
    const firstPt = activeItems.find((i) => i.category.id === nextCatId)?.productType.id ?? '';
    setProductTypeId(firstPt);
    const firstVar = activeItems.find((i) => i.productType.id === firstPt)?.variant.id ?? '';
    setVariantId(firstVar);
    setConfirming(false);
    setError(null);
  }

  function onProductTypeChange(nextPtId: string) {
    setProductTypeId(nextPtId);
    const firstVar = activeItems.find((i) => i.productType.id === nextPtId)?.variant.id ?? '';
    setVariantId(firstVar);
    setConfirming(false);
    setError(null);
  }

  const numQty = Number(quantity);
  const available = selectedItem?.currentQuantity ?? 0;
  const exceedsAvailable =
    mode === 'out' && Number.isFinite(numQty) && numQty > available;
  const wholeInvalid =
    Boolean(selectedUnit && !selectedUnit.allowsDecimal) &&
    Number.isFinite(numQty) &&
    numQty > 0 &&
    !Number.isInteger(numQty);

  const remainingAfter = selectedItem
    ? mode === 'in'
      ? Math.round((available + (Number.isFinite(numQty) && numQty > 0 ? numQty : 0)) * 1000) / 1000
      : Math.round((available - (Number.isFinite(numQty) && numQty > 0 ? numQty : 0)) * 1000) / 1000
    : 0;

  async function refreshData() {
    const [catRes, txRes] = await Promise.all([
      fetch('/api/catalogue'),
      fetch('/api/transactions?limit=25'),
    ]);
    if (catRes.ok) {
      const catJson = (await catRes.json()) as { items: CatalogueItemView[] };
      setItems(catJson.items);
    }
    if (txRes.ok) {
      const txJson = (await txRes.json()) as { transactions: RecentTransactionView[] };
      setRecentTransactions(txJson.transactions);
    }
    router.refresh();
  }

  async function handleAddSupplier() {
    if (!newSupplierName.trim()) return;
    const res = await fetch('/api/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newSupplierName.trim() }),
    });
    if (res.ok) {
      const created = (await res.json()) as Supplier;
      setSuppliers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSupplierId(created.id);
      setNewSupplierName('');
      setShowAddSupplier(false);
    }
  }

  function handleFormAction(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!selectedItem) {
      setError('Please select a material.');
      return;
    }
    if (!Number.isFinite(numQty) || numQty <= 0) {
      setError('Enter a quantity greater than 0.');
      return;
    }
    if (wholeInvalid) {
      setError(`${selectedItem.variant.unitCode} requires a whole number.`);
      return;
    }
    if (exceedsAvailable) {
      setError(
        `Only ${formatQty(available)} ${selectedItem.variant.unitCode} available in store.`
      );
      return;
    }
    if (mode === 'in' && selectedItem.variant.trackBatches && !batchNumber.trim()) {
      setError(`Batch number is required for ${selectedItem.variant.sku}.`);
      return;
    }
    if (mode === 'in' && selectedItem.variant.trackExpiry && !expiryDate) {
      setError(`Expiry date is required for ${selectedItem.variant.sku}.`);
      return;
    }

    if (mode === 'in') {
      void commitTransaction();
    } else {
      setConfirming(true);
    }
  }

  async function commitTransaction() {
    if (!selectedItem) return;
    setSubmitting(true);
    setError(null);
    try {
      const endpoint = mode === 'in' ? '/api/stock/in' : '/api/stock/out';
      const payload =
        mode === 'in'
          ? {
              variantId: selectedItem.variant.id,
              quantity: numQty,
              supplierId: supplierId || null,
              receivedDate: dateValue,
              batchNumber: batchNumber.trim() || null,
              expiryDate: expiryDate || null,
              notes: notes.trim() || null,
            }
          : {
              variantId: selectedItem.variant.id,
              quantity: numQty,
              reason,
              issuedDate: dateValue,
              notes: notes.trim() || null,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        transaction?: StockTransaction;
        transactions?: StockTransaction[];
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? 'Failed to save stock movement.');
        setConfirming(false);
        return;
      }

      const tx = json.transaction ?? json.transactions?.[json.transactions.length - 1];
      const itemLabel = selectedItem.productType.isStandalone
        ? selectedItem.productType.name
        : `${selectedItem.productType.name} ${selectedItem.variant.name}`;

      setSuccessMsg(
        mode === 'in'
          ? `Stock successfully added! ${formatQty(numQty)} ${itemLabel} (${selectedItem.variant.unitCode}) added to inventory.`
          : `Usage successfully recorded. ${formatQty(tx?.balanceAfter ?? remainingAfter)} ${selectedItem.variant.unitCode} remaining.`
      );
      setQuantity('');
      setBatchNumber('');
      setExpiryDate('');
      setNotes('');
      setConfirming(false);
      await refreshData();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#172033]">
          Stock Movement
        </h1>
        <p className="mt-1 text-sm text-[#748096]">
          Select an action, pick your item, enter the quantity, and save.
        </p>
      </div>

      {/* Mode Switch Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setMode('in');
            setConfirming(false);
            setError(null);
            setSuccessMsg(null);
          }}
          className={cn(
            'flex items-center gap-4 rounded-2xl border p-4 text-left transition-all',
            mode === 'in'
              ? 'border-[#168653] bg-[#F2FBF6] shadow-2xs'
              : 'border-[#E7EAF0] bg-white hover:border-[#CBEFD9]'
          )}
        >
          <span
            className={cn(
              'flex h-11 w-11 items-center justify-center rounded-2xl',
              mode === 'in'
                ? 'bg-[#168653] text-white'
                : 'bg-[#ECFDF5] text-[#168653]'
            )}
          >
            <Plus className="h-5 w-5" />
          </span>
          <div>
            <div className="text-sm font-semibold text-[#172033]">
              Add Stock (Stock In)
            </div>
            <div className="text-xs text-[#748096]">
              Record new materials received into the store
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('out');
            setConfirming(false);
            setError(null);
            setSuccessMsg(null);
          }}
          className={cn(
            'flex items-center gap-4 rounded-2xl border p-4 text-left transition-all',
            mode === 'out'
              ? 'border-[#D77A27] bg-[#FFF8F1] shadow-2xs'
              : 'border-[#E7EAF0] bg-white hover:border-[#FCE0C6]'
          )}
        >
          <span
            className={cn(
              'flex h-11 w-11 items-center justify-center rounded-2xl',
              mode === 'out'
                ? 'bg-[#D77A27] text-white'
                : 'bg-[#FFF7ED] text-[#D77A27]'
            )}
          >
            <Minus className="h-5 w-5" />
          </span>
          <div>
            <div className="text-sm font-semibold text-[#172033]">
              Record Usage (Stock Out)
            </div>
            <div className="text-xs text-[#748096]">
              Deduct materials used with negative-stock protection
            </div>
          </div>
        </button>
      </div>

      {!canAct ? (
        <div className="rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-[#D77A27] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-[#172033]">
                View-only role ({activeStaff.fullName})
              </div>
              <p className="mt-1 text-xs text-[#748096]">
                Switch to Store Officer, Inventory Manager, or Administrator in the header to record stock movements.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleFormAction}
            className="lg:col-span-2 rounded-2xl border border-[#E7EAF0] bg-white p-6 shadow-2xs space-y-5"
          >
            {successMsg && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#BDE8D3] bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#168653] animate-fade-up">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#C82828]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Cascading Selectors: Category -> Product -> [Variant if not standalone] */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Category *
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => onCategoryChange(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4263EB] focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Product *
                </label>
                <select
                  value={productTypeId}
                  onChange={(e) => onProductTypeChange(e.target.value)}
                  className="w-full rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4263EB] focus:outline-none"
                >
                  {productTypesInCat.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedType && !selectedType.isStandalone ? (
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Variant *
                  </label>
                  <select
                    value={variantId}
                    onChange={(e) => {
                      setVariantId(e.target.value);
                      setConfirming(false);
                      setError(null);
                    }}
                    className="w-full rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4263EB] focus:outline-none"
                  >
                    {variantsInType.map((v) => (
                      <option key={v.variant.id} value={v.variant.id}>
                        {v.variant.name} ({formatQty(v.currentQuantity)} {v.variant.unitCode})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex flex-col justify-end">
                  <div className="rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-3 py-2 text-xs text-[#748096]">
                    Standalone item (no variant needed)
                  </div>
                </div>
              )}
            </div>

            {/* Available Quantity Banner for Record Usage */}
            {selectedItem && mode === 'out' && (
              <div className="flex items-center justify-between rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-4 py-3 text-sm">
                <span className="font-medium text-[#172033]">
                  {selectedItem.productType.isStandalone
                    ? selectedItem.productType.name
                    : `${selectedItem.productType.name} → ${selectedItem.variant.name}`}
                </span>
                <span className="font-semibold text-[#4263EB] tabular-nums">
                  Available stock: {formatQty(available)} {selectedItem.variant.unitCode}
                </span>
              </div>
            )}

            {/* Quantity & Purpose */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  {mode === 'in' ? 'Quantity Received' : 'Quantity Used'} (
                  {selectedItem?.variant.unitCode ?? 'pieces'}) *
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
                    setError(null);
                  }}
                  placeholder="e.g. 500"
                  className={cn(
                    'w-full rounded-xl border px-3 py-2 text-sm font-semibold text-[#172033] tabular-nums focus:outline-none',
                    exceedsAvailable
                      ? 'border-[#DC4444] bg-[#FEF2F2]'
                      : 'border-[#E7EAF0] focus:border-[#4263EB]'
                  )}
                />
              </div>

              {mode === 'out' && (
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Reason / Purpose
                  </label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4263EB] focus:outline-none"
                  >
                    {ISSUE_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {exceedsAvailable && selectedItem && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#C82828]">
                Insufficient stock: you cannot remove more than the available {formatQty(available)} {selectedItem.variant.unitCode}.
              </div>
            )}

            {/* Optional details collapsible */}
            <div>
              <button
                type="button"
                onClick={() => setShowOptional((prev) => !prev)}
                className="text-xs font-medium text-[#748096] hover:text-[#172033]"
              >
                {showOptional
                  ? '− Hide optional supplier, date & notes'
                  : '+ Add optional supplier, date or notes'}
              </button>

              {showOptional && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-4">
                  {mode === 'in' && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-[#748096]">
                          Supplier (Optional)
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowAddSupplier((p) => !p)}
                          className="text-[11px] font-medium text-[#4263EB] hover:underline"
                        >
                          + Add new
                        </button>
                      </div>
                      <select
                        value={supplierId}
                        onChange={(e) => setSupplierId(e.target.value)}
                        className="w-full rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
                      >
                        <option value="">None</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      {showAddSupplier && (
                        <div className="mt-2 flex gap-1.5">
                          <input
                            type="text"
                            value={newSupplierName}
                            onChange={(e) => setNewSupplierName(e.target.value)}
                            placeholder="Supplier name..."
                            className="flex-1 rounded-lg border border-[#E7EAF0] bg-white px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={handleAddSupplier}
                            className="rounded-lg bg-[#4263EB] px-2.5 py-1 text-xs text-white"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-[#748096] mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={dateValue}
                      onChange={(e) => setDateValue(e.target.value)}
                      className="w-full rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
                    />
                  </div>

                  {mode === 'in' && selectedItem?.variant.trackBatches && (
                    <div>
                      <label className="block text-[11px] font-medium text-[#748096] mb-1">
                        Batch Number
                      </label>
                      <input
                        type="text"
                        value={batchNumber}
                        onChange={(e) => setBatchNumber(e.target.value)}
                        className="w-full rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#748096] mb-1">
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional delivery or job note..."
                      className="w-full rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Action / Confirmation */}
            {confirming && selectedItem ? (
              <div className="rounded-2xl border border-[#FED7AA] bg-[#FFF8F1] p-4 space-y-2.5 animate-fade-up">
                <p className="text-sm font-medium text-[#172033]">
                  You are about to remove{' '}
                  <strong className="tabular-nums">
                    {formatQty(numQty)} {selectedItem.variant.unitCode}
                  </strong>{' '}
                  of{' '}
                  <strong>
                    {selectedItem.productType.isStandalone
                      ? selectedItem.productType.name
                      : `${selectedItem.productType.name} ${selectedItem.variant.name}`}
                  </strong>{' '}
                  from inventory.
                </p>
                <p className="text-xs text-[#748096]">
                  Remaining after this transaction:{' '}
                  <strong className="text-[#172033] tabular-nums">
                    {formatQty(remainingAfter)} {selectedItem.variant.unitCode}
                  </strong>
                  {selectedItem.variant.minStockThreshold > 0 &&
                    remainingAfter <= selectedItem.effectiveMinQuantity && (
                      <span className="ml-2 inline-block rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-medium text-[#92400E]">
                        At/below min level ({formatQty(selectedItem.variant.minStockThreshold)}% /{' '}
                        {formatQty(selectedItem.effectiveMinQuantity)} {selectedItem.variant.unitCode})
                      </span>
                    )}
                </p>
                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={commitTransaction}
                    className="rounded-xl bg-[#D77A27] px-4 py-2 text-xs font-semibold text-white hover:bg-[#BC691F] disabled:opacity-50"
                  >
                    {submitting ? 'Saving...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setConfirming(false)}
                    className="rounded-xl border border-[#E7EAF0] bg-white px-3.5 py-2 text-xs font-medium text-[#748096] hover:text-[#172033]"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !selectedItem ||
                    !Number.isFinite(numQty) ||
                    numQty <= 0 ||
                    exceedsAvailable ||
                    wholeInvalid
                  }
                  className={cn(
                    'rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-45',
                    mode === 'in'
                      ? 'bg-[#168653] hover:bg-[#126F45]'
                      : 'bg-[#D77A27] hover:bg-[#BC691F]'
                  )}
                >
                  {mode === 'in'
                    ? submitting
                      ? 'Saving...'
                      : 'Save Stock'
                    : 'Confirm Usage'}
                </button>
              </div>
            )}
          </form>

          {/* Live Balance Preview */}
          <aside className="rounded-2xl border border-[#E7EAF0] bg-white p-5 shadow-2xs h-fit space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#748096]">
              Balance Preview
            </div>
            {selectedItem && (
              <>
                <div>
                  <div className="text-sm font-semibold text-[#172033]">
                    {selectedItem.productType.isStandalone
                      ? selectedItem.productType.name
                      : `${selectedItem.productType.name} — ${selectedItem.variant.name}`}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="font-mono text-xs text-[#748096]">
                      {selectedItem.variant.sku}
                    </span>
                    <StockStatusBadge status={selectedItem.stockStatus} />
                  </div>
                </div>

                <div className="rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#748096]">Available now</span>
                    <span className="font-semibold text-[#172033] tabular-nums">
                      {formatQty(available)} {selectedItem.variant.unitCode}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#748096]">
                      {mode === 'in' ? 'Adding' : 'Removing'}
                    </span>
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        mode === 'in' ? 'text-[#168653]' : 'text-[#D77A27]'
                      )}
                    >
                      {mode === 'in' ? '+' : '−'}
                      {Number.isFinite(numQty) && numQty > 0 ? formatQty(numQty) : 0}{' '}
                      {selectedItem.variant.unitCode}
                    </span>
                  </div>
                  <div className="border-t border-[#E7EAF0] pt-2.5 flex justify-between">
                    <span className="font-semibold text-[#172033]">
                      Remaining after
                    </span>
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        exceedsAvailable ? 'text-[#DC4444]' : 'text-[#8055CC]'
                      )}
                    >
                      {exceedsAvailable
                        ? 'Insufficient'
                        : `${formatQty(remainingAfter)} ${selectedItem.variant.unitCode}`}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-[#748096]">
                  <div className="flex justify-between">
                    <span>Min Level (%)</span>
                    <span className="font-medium text-[#172033] tabular-nums">
                      {formatQty(selectedItem.variant.minStockThreshold)}% ({formatQty(selectedItem.effectiveMinQuantity)} {selectedItem.variant.unitCode})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Staff</span>
                    <span className="font-medium text-[#172033]">
                      {activeStaff.fullName}
                    </span>
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* Recent Accountability Log */}
      <section className="rounded-2xl border border-[#E7EAF0] bg-white shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E7EAF0] px-6 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#748096]" />
            <div>
              <h2 className="text-base font-semibold text-[#172033]">
                Recent Movements & History
              </h2>
              <p className="text-xs text-[#748096]">
                Every recorded addition, usage, and balance update
              </p>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E7EAF0] bg-[#F7F8FC] text-xs font-medium text-[#748096]">
                <th className="px-6 py-3">Date & Ref</th>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3 text-right">Remaining</th>
                <th className="px-6 py-3">Staff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F4FA]">
              {recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-sm text-[#748096]">
                    No movements recorded yet.
                  </td>
                </tr>
              ) : (
                recentTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F7F8FC]">
                    <td className="px-6 py-3">
                      <div className="text-xs font-medium text-[#172033]">
                        {formatDateTime(tx.transactionDate)}
                      </div>
                      <div className="font-mono text-[11px] text-[#748096]">
                        {tx.referenceNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <TransactionTypeBadge type={tx.transactionType} />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/products/${tx.variantId}`}
                        className="font-medium text-[#172033] hover:text-[#4263EB]"
                      >
                        {tx.productTypeName} — {tx.variantName}
                      </Link>
                      <div className="text-xs text-[#748096]">
                        {tx.reason || tx.supplierName || tx.categoryName}
                      </div>
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3 text-right font-semibold tabular-nums',
                        tx.signedQuantity >= 0 ? 'text-[#168653]' : 'text-[#D77A27]'
                      )}
                    >
                      <span className="inline-flex items-center gap-1">
                        {tx.signedQuantity >= 0 ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                        {tx.signedQuantity >= 0 ? '+' : ''}
                        {formatQty(tx.signedQuantity)} {tx.unitCode}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[#172033] tabular-nums">
                      {formatQty(tx.balanceAfter)}
                    </td>
                    <td className="px-6 py-3 text-xs text-[#172033]">
                      {tx.performedByName}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
