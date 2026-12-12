'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import { StockStatusBadge } from '@/components/ui/status-badge';
import { canRolePerform } from '@/lib/ledger/permissions';
import type {
  CatalogueItemView,
  Category,
  ProductType,
  StaffMember,
  StockTransaction,
  Supplier,
  UnitOfMeasure,
} from '@/lib/types/inventory';
import { cn, formatQty } from '@/lib/utils';

interface StockInFormProps {
  categories: Category[];
  productTypes: ProductType[];
  items: CatalogueItemView[];
  suppliers: Supplier[];
  units: UnitOfMeasure[];
  activeStaff: StaffMember;
  preselectedVariantId?: string;
}

export function StockInForm({
  categories,
  productTypes,
  items,
  suppliers: initialSuppliers,
  units,
  activeStaff,
  preselectedVariantId,
}: StockInFormProps) {
  const router = useRouter();
  const canReceive = canRolePerform(activeStaff.role, 'record_stock_in');

  const activeItems = useMemo(
    () =>
      items.filter(
        (i) => i.variant.isActive && i.productType.isActive && i.category.isActive
      ),
    [items]
  );

  const preselected = useMemo(
    () => activeItems.find((i) => i.variant.id === preselectedVariantId),
    [activeItems, preselectedVariantId]
  );

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories]
  );

  const [categoryId, setCategoryId] = useState<string>(
    preselected?.category.id ?? activeCategories[0]?.id ?? ''
  );

  const filteredTypes = useMemo(
    () => productTypes.filter((pt) => pt.isActive && pt.categoryId === categoryId),
    [productTypes, categoryId]
  );

  const [productTypeId, setProductTypeId] = useState<string>(
    preselected?.productType.id ??
      productTypes.find((pt) => pt.isActive && pt.categoryId === (preselected?.category.id ?? activeCategories[0]?.id))?.id ??
      ''
  );

  const filteredVariants = useMemo(
    () => activeItems.filter((i) => i.productType.id === productTypeId),
    [activeItems, productTypeId]
  );

  const [variantId, setVariantId] = useState<string>(
    preselected?.variant.id ??
      activeItems.find((i) => i.productType.id === productTypeId)?.variant.id ??
      ''
  );

  const selectedItem = useMemo(
    () => activeItems.find((i) => i.variant.id === variantId) ?? null,
    [activeItems, variantId]
  );

  const selectedUnit = useMemo(
    () => units.find((u) => u.code === selectedItem?.variant.unitCode),
    [units, selectedItem]
  );

  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers);
  const [supplierId, setSupplierId] = useState<string>(initialSuppliers[0]?.id ?? '');
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState('');

  const [quantity, setQuantity] = useState<string>('');
  const [receivedDate, setReceivedDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [batchNumber, setBatchNumber] = useState<string>('');
  const [expiryDate, setExpiryDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<StockTransaction | null>(null);

  const numericQty = Number(quantity);
  const isValidQty =
    Number.isFinite(numericQty) &&
    numericQty > 0 &&
    (selectedUnit?.allowsDecimal ? true : Number.isInteger(numericQty));

  const projectedBalance =
    selectedItem && Number.isFinite(numericQty) && numericQty > 0
      ? Math.round((selectedItem.currentQuantity + numericQty) * 1000) / 1000
      : selectedItem?.currentQuantity ?? 0;

  function handleCategoryChange(nextCatId: string) {
    setCategoryId(nextCatId);
    const nextPt = productTypes.find((pt) => pt.isActive && pt.categoryId === nextCatId);
    const nextPtId = nextPt?.id ?? '';
    setProductTypeId(nextPtId);
    const nextVar = activeItems.find((i) => i.productType.id === nextPtId);
    setVariantId(nextVar?.variant.id ?? '');
    setConfirming(false);
  }

  function handleProductTypeChange(nextPtId: string) {
    setProductTypeId(nextPtId);
    const nextVar = activeItems.find((i) => i.productType.id === nextPtId);
    setVariantId(nextVar?.variant.id ?? '');
    setConfirming(false);
  }

  async function handleCreateSupplier() {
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

  function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!selectedItem) {
      setError('Select a valid stock variant before continuing.');
      return;
    }
    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      setError('Enter a received quantity greater than zero.');
      return;
    }
    if (selectedUnit && !selectedUnit.allowsDecimal && !Number.isInteger(numericQty)) {
      setError(`Unit "${selectedUnit.code}" requires a whole number quantity.`);
      return;
    }
    if (selectedItem.variant.trackBatches && !batchNumber.trim()) {
      setError(`Batch number is required for ${selectedItem.variant.sku}.`);
      return;
    }
    if (selectedItem.variant.trackExpiry && !expiryDate) {
      setError(`Expiry date is required for ${selectedItem.variant.sku}.`);
      return;
    }
    setConfirming(true);
  }

  async function handleFinalCommit() {
    if (!selectedItem) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/stock/in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: selectedItem.variant.id,
          quantity: numericQty,
          supplierId: supplierId || null,
          receivedDate,
          batchNumber: batchNumber.trim() || null,
          expiryDate: expiryDate || null,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        transaction?: StockTransaction;
        error?: string;
      };
      if (!res.ok || !json.transaction) {
        setError(json.error ?? 'Failed to record stock receipt.');
        setConfirming(false);
        return;
      }
      setReceipt(json.transaction);
      setConfirming(false);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  function resetFormForAnother() {
    setReceipt(null);
    setQuantity('');
    setBatchNumber('');
    setExpiryDate('');
    setNotes('');
    setConfirming(false);
    setError(null);
  }

  if (!canReceive) {
    return (
      <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-6 max-w-2xl">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-[#92400E]">
              Read-Only Role ({activeStaff.fullName})
            </h2>
            <p className="mt-1 text-xs text-[#92400E]/90">
              Management accounts have visibility into inventory, dashboard metrics, and reports but cannot directly post stock receipts. Switch to Store Officer, Inventory Manager, or Administrator in the header to test Stock In.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (receipt && selectedItem) {
    return (
      <div className="max-w-2xl rounded-xl border border-[#BBF7D0] bg-white p-6 shadow-2xs space-y-5">
        <div className="flex items-start gap-3">
          <div className="rounded-full bg-[#ECFDF5] p-2 text-[#16A36A]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#172033]">
              Stock Receipt Recorded
            </h2>
            <p className="text-xs text-[#64748B]">
              Ledger updated atomically under reference{' '}
              <span className="font-mono font-semibold text-[#172033]">
                {receipt.referenceNumber}
              </span>
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-[#64748B]">Material</div>
            <div className="mt-0.5 font-semibold text-[#172033]">
              {selectedItem.productType.name} — {selectedItem.variant.name}
            </div>
            <div className="font-mono text-[11px] text-[#64748B]">
              {selectedItem.variant.sku}
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">Quantity Received</div>
            <div className="mt-0.5 font-semibold text-[#16A36A] tabular-nums">
              +{formatQty(receipt.quantity)} {selectedItem.variant.unitCode}
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">New Balance</div>
            <div className="mt-0.5 font-semibold text-[#172033] tabular-nums">
              {formatQty(receipt.balanceAfter)} {selectedItem.variant.unitCode}
            </div>
            <div className="text-[11px] text-[#64748B]">
              Before: {formatQty(receipt.balanceBefore)}
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">Recorded By</div>
            <div className="mt-0.5 font-medium text-[#172033]">
              {receipt.performedByName}
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">Supplier</div>
            <div className="mt-0.5 font-medium text-[#172033]">
              {receipt.supplierName || 'Not specified'}
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">Batch</div>
            <div className="mt-0.5 font-mono text-[#172033]">
              {receipt.batchNumber || '—'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={resetFormForAnother}
            className="rounded-lg bg-[#8D1435] px-4 py-2 text-xs font-medium text-white hover:bg-[#73102B]"
          >
            Record Another Receipt
          </button>
          <Link
            href={`/products/${selectedItem.variant.id}`}
            className="rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F8FAFC]"
          >
            View Variant Ledger
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Guided Receiving Form */}
      <form
        onSubmit={handleReviewSubmit}
        className="lg:col-span-2 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-2xs space-y-6"
      >
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Steps 1–3: Category -> Product Type -> Exact Variant */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            1. Select Material & Exact Variant
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Category *
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Product Type *
              </label>
              <select
                required
                value={productTypeId}
                onChange={(e) => handleProductTypeChange(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
              >
                {filteredTypes.length === 0 ? (
                  <option value="">No types available</option>
                ) : (
                  filteredTypes.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Variant (SKU) *
              </label>
              <select
                required
                value={variantId}
                onChange={(e) => {
                  setVariantId(e.target.value);
                  setConfirming(false);
                }}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
              >
                {filteredVariants.length === 0 ? (
                  <option value="">No variants available</option>
                ) : (
                  filteredVariants.map((v) => (
                    <option key={v.variant.id} value={v.variant.id}>
                      {v.variant.name} ({v.variant.sku})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </div>

        {/* Steps 4–6: Quantity, Supplier, Date */}
        <div className="space-y-4 pt-2 border-t border-[#F1F5F9]">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            2. Receipt Details
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Quantity Received ({selectedItem?.variant.unitCode ?? 'units'}) *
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
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#172033] tabular-nums focus:border-[#8D1435] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[#172033]">
                  Supplier
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddSupplier((prev) => !prev)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#8D1435] hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  Add Supplier
                </button>
              </div>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
              >
                <option value="">Not specified / Internal</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Date Received *
              </label>
              <input
                type="date"
                required
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
              />
            </div>
          </div>

          {showAddSupplier && (
            <div className="flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <input
                type="text"
                value={newSupplierName}
                onChange={(e) => setNewSupplierName(e.target.value)}
                placeholder="Enter new supplier name..."
                className="flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs text-[#172033] focus:border-[#8D1435] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCreateSupplier}
                className="rounded-lg bg-[#8D1435] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#73102B]"
              >
                Save
              </button>
            </div>
          )}
        </div>

        {/* Steps 7–8: Batch, Expiry & Notes */}
        <div className="space-y-4 pt-2 border-t border-[#F1F5F9]">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              3. Batch, Expiry & Notes
            </div>
            {selectedItem?.variant.trackBatches && (
              <span className="rounded bg-[#FDF2F5] px-2 py-0.5 text-[11px] font-medium text-[#8D1435]">
                Batch Tracking Required ({selectedItem.variant.allocationStrategy})
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Batch / Lot Number{' '}
                {selectedItem?.variant.trackBatches ? '*' : '(Optional)'}
              </label>
              <input
                type="text"
                required={Boolean(selectedItem?.variant.trackBatches)}
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="e.g., LOT-2026-12A"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 font-mono text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Expiry Date{' '}
                {selectedItem?.variant.trackExpiry ? '*' : '(Optional)'}
              </label>
              <input
                type="date"
                required={Boolean(selectedItem?.variant.trackExpiry)}
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172033] mb-1">
              Receiving Notes / Waybill Reference
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery note number, packaging condition, or inspection notes..."
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#172033] focus:border-[#8D1435] focus:outline-none"
            />
          </div>
        </div>

        {/* Step 9: Explicit Confirmation Gate */}
        {confirming && selectedItem ? (
          <div className="rounded-xl border border-[#F3C6D2] bg-[#FDF2F5]/60 p-4 space-y-3">
            <div className="text-xs font-semibold text-[#172033]">
              Confirm Stock Receipt Before Posting
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-[#64748B]">Variant</div>
                <div className="font-medium text-[#172033]">
                  {selectedItem.variant.name} ({selectedItem.variant.sku})
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Balance Change</div>
                <div className="font-semibold text-[#16A36A] tabular-nums">
                  {formatQty(selectedItem.currentQuantity)} → {formatQty(projectedBalance)}{' '}
                  {selectedItem.variant.unitCode}
                </div>
              </div>
              <div>
                <div className="text-[#64748B]">Received Date</div>
                <div className="font-medium text-[#172033]">{receivedDate}</div>
              </div>
              <div>
                <div className="text-[#64748B]">Staff Member</div>
                <div className="font-medium text-[#172033]">
                  {activeStaff.fullName}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalCommit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#15803D] disabled:opacity-60"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                {submitting ? 'Posting to Ledger...' : 'Confirm & Update Stock Balance'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirming(false)}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#64748B] hover:text-[#172033]"
              >
                Edit Details
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={!selectedItem || !isValidQty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#8D1435] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#73102B] disabled:opacity-50"
            >
              Review Receipt Confirmation
            </button>
          </div>
        )}
      </form>

      {/* Live Stock Impact Preview Sidebar */}
      <aside className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-2xs h-fit space-y-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          Live Ledger Preview
        </div>
        {selectedItem ? (
          <>
            <div>
              <div className="text-sm font-semibold text-[#172033]">
                {selectedItem.productType.name} — {selectedItem.variant.name}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono text-xs text-[#64748B]">
                  {selectedItem.variant.sku}
                </span>
                <StockStatusBadge status={selectedItem.stockStatus} />
              </div>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Current Balance</span>
                <span className="font-medium text-[#172033] tabular-nums">
                  {formatQty(selectedItem.currentQuantity)} {selectedItem.variant.unitCode}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Incoming Quantity</span>
                <span className="font-semibold text-[#16A36A] tabular-nums">
                  +{Number.isFinite(numericQty) && numericQty > 0 ? formatQty(numericQty) : 0}{' '}
                  {selectedItem.variant.unitCode}
                </span>
              </div>
              <div className="border-t border-[#E5E7EB] pt-2 flex justify-between">
                <span className="font-semibold text-[#172033]">Projected Balance</span>
                <span className="font-semibold text-[#8D1435] tabular-nums">
                  {formatQty(projectedBalance)} {selectedItem.variant.unitCode}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-[#64748B]">
              <div className="flex justify-between">
                <span>Minimum Level (%)</span>
                <span className="tabular-nums text-[#172033]">
                  {formatQty(selectedItem.variant.minStockThreshold)}% ({formatQty(selectedItem.effectiveMinQuantity)} {selectedItem.variant.unitCode})
                </span>
              </div>
              <div className="flex justify-between">
                <span>Suggested Reorder Qty</span>
                <span className="tabular-nums text-[#172033]">
                  {formatQty(selectedItem.variant.reorderQuantity)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Recorded By</span>
                <span className="text-[#172033]">{activeStaff.fullName}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="text-xs text-[#64748B]">
            Select a category, product type, and variant to preview balance impact.
          </div>
        )}
      </aside>
    </div>
  );
}
