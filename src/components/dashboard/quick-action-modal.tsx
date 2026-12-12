'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { StockStatusBadge } from '@/components/ui/status-badge';
import type {
  CatalogueItemView,
  StaffMember,
  StockTransaction,
  Supplier,
  UnitOfMeasure,
} from '@/lib/types/inventory';
import { cn, formatQty } from '@/lib/utils';

const USAGE_REASONS = [
  'Production / Printing',
  'Client Order Fulfillment',
  'Internal Operations',
  'Sample / Marketing',
  'Damaged / Spoilage',
  'Other',
];

interface QuickActionModalProps {
  mode: 'in' | 'out';
  items: CatalogueItemView[];
  suppliers: Supplier[];
  units: UnitOfMeasure[];
  activeStaff: StaffMember;
  initialVariantId?: string;
  onClose: () => void;
  onCompleted: () => void;
}

export function QuickActionModal({
  mode,
  items,
  suppliers,
  units,
  activeStaff,
  initialVariantId,
  onClose,
  onCompleted,
}: QuickActionModalProps) {
  const activeItems = useMemo(
    () =>
      items.filter(
        (i) => i.variant.isActive && i.productType.isActive && i.category.isActive
      ),
    [items]
  );

  const initialMatch = useMemo(
    () => activeItems.find((i) => i.variant.id === initialVariantId) ?? null,
    [activeItems, initialVariantId]
  );

  // Step state: 'category' | 'product' | 'variant' | 'quantity' | 'confirm'
  const [step, setStep] = useState<'category' | 'product' | 'variant' | 'quantity' | 'confirm'>(
    initialMatch ? 'quantity' : 'category'
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    initialMatch?.category.id ?? ''
  );
  const [selectedTypeId, setSelectedTypeId] = useState<string>(
    initialMatch?.productType.id ?? ''
  );
  const [variantId, setVariantId] = useState<string>(initialMatch?.variant.id ?? '');

  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState(USAGE_REASONS[0]);
  const [showOptional, setShowOptional] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [dateValue, setDateValue] = useState(new Date().toISOString().slice(0, 10));
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultTx, setResultTx] = useState<StockTransaction | null>(null);

  // Distinct active categories
  const categories = useMemo(() => {
    const map = new Map<string, CatalogueItemView['category']>();
    for (const item of activeItems) {
      if (!map.has(item.category.id)) map.set(item.category.id, item.category);
    }
    return Array.from(map.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }, [activeItems]);

  // Distinct product types inside selected category
  const productTypes = useMemo(() => {
    const map = new Map<
      string,
      { pt: CatalogueItemView['productType']; items: CatalogueItemView[] }
    >();
    for (const item of activeItems) {
      if (item.category.id !== selectedCategoryId) continue;
      const entry = map.get(item.productType.id) ?? {
        pt: item.productType,
        items: [],
      };
      entry.items.push(item);
      map.set(item.productType.id, entry);
    }
    return Array.from(map.values());
  }, [activeItems, selectedCategoryId]);

  // Variants inside selected product type
  const variantsInType = useMemo(() => {
    return activeItems.filter((i) => i.productType.id === selectedTypeId);
  }, [activeItems, selectedTypeId]);

  const selected = useMemo(
    () => activeItems.find((i) => i.variant.id === variantId) ?? null,
    [activeItems, variantId]
  );

  const unit = useMemo(
    () => units.find((u) => u.code === selected?.variant.unitCode),
    [units, selected]
  );

  const numQty = Number(quantity);
  const available = selected?.currentQuantity ?? 0;
  const exceedsAvailable =
    mode === 'out' && Number.isFinite(numQty) && numQty > available;
  const wholeInvalid =
    Boolean(unit && !unit.allowsDecimal) &&
    Number.isFinite(numQty) &&
    numQty > 0 &&
    !Number.isInteger(numQty);

  const remainingAfter = selected
    ? mode === 'in'
      ? Math.round((available + (Number.isFinite(numQty) && numQty > 0 ? numQty : 0)) * 1000) / 1000
      : Math.round((available - (Number.isFinite(numQty) && numQty > 0 ? numQty : 0)) * 1000) / 1000
    : 0;

  const displayName = selected
    ? selected.productType.isStandalone
      ? selected.productType.name
      : `${selected.productType.name} ${selected.variant.name}`
    : '';

  const canSubmit =
    Boolean(selected) &&
    Number.isFinite(numQty) &&
    numQty > 0 &&
    !exceedsAvailable &&
    !wholeInvalid &&
    (mode === 'out' ||
      ((!selected?.variant.trackBatches || batchNumber.trim().length > 0) &&
        (!selected?.variant.trackExpiry || expiryDate.length > 0)));

  async function submitTransaction() {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      const endpoint = mode === 'in' ? '/api/stock/in' : '/api/stock/out';
      const payload =
        mode === 'in'
          ? {
              variantId: selected.variant.id,
              quantity: numQty,
              supplierId: supplierId || null,
              receivedDate: dateValue,
              batchNumber: batchNumber.trim() || null,
              expiryDate: expiryDate || null,
              notes: notes.trim() || null,
            }
          : {
              variantId: selected.variant.id,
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
        setError(json.error ?? 'Could not record stock movement.');
        return;
      }
      setResultTx(json.transaction ?? json.transactions?.[0] ?? null);
      onCompleted();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#172033]/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-[#E7EAF0] bg-white shadow-xl overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E7EAF0] px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-xl',
                mode === 'in'
                  ? 'bg-[#ECFDF5] text-[#168653]'
                  : 'bg-[#FFF7ED] text-[#D77A27]'
              )}
            >
              {mode === 'in' ? <Plus className="h-5 w-5" /> : <Minus className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#172033]">
                {mode === 'in' ? 'Add Stock' : 'Record Usage'}
              </h3>
              <p className="text-xs text-[#748096]">
                {resultTx
                  ? 'Completed'
                  : step === 'category'
                    ? 'Step 1 · Select category'
                    : step === 'product'
                      ? 'Step 2 · Select product'
                      : step === 'variant'
                        ? 'Step 3 · Select variant'
                        : step === 'quantity'
                          ? 'Enter quantity'
                          : 'Confirm usage'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#748096] hover:bg-[#F7F8FC] hover:text-[#172033]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          {resultTx && selected ? (
            <div className="space-y-5 text-center py-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] text-[#168653]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h4 className="text-base font-semibold text-[#172033]">
                  {mode === 'in' ? 'Stock successfully added!' : 'Usage successfully recorded.'}
                </h4>
                <p className="mt-1.5 text-sm text-[#748096]">
                  {mode === 'in' ? (
                    <>
                      <strong className="text-[#172033] tabular-nums">
                        {formatQty(resultTx.quantity)}
                      </strong>{' '}
                      {displayName} ({resultTx.quantity === 1 ? 'item' : selected.variant.unitCode}) added to inventory.
                    </>
                  ) : (
                    <>
                      <strong className="text-[#172033] tabular-nums">
                        {formatQty(resultTx.balanceAfter)} {selected.variant.unitCode}
                      </strong>{' '}
                      remaining for {displayName}.
                    </>
                  )}
                </p>
                <div className="mt-2 text-xs font-mono text-[#748096]">
                  Ref: {resultTx.referenceNumber} · Recorded by {activeStaff.fullName}
                </div>
              </div>
              <div className="flex justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setResultTx(null);
                    setQuantity('');
                    setNotes('');
                    setStep('category');
                  }}
                  className="rounded-xl border border-[#E7EAF0] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F7F8FC]"
                >
                  {mode === 'in' ? 'Add More Stock' : 'Record More Usage'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-[#4263EB] px-4 py-2 text-xs font-medium text-white hover:bg-[#3653D0]"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#C82828]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* STEP 1: Select Category */}
              {step === 'category' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(cat.id);
                        setSelectedTypeId('');
                        setVariantId('');
                        setStep('product');
                      }}
                      className="flex items-center justify-between rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-4 py-3.5 text-left hover:border-[#4263EB] hover:bg-white transition-all"
                    >
                      <span className="text-sm font-semibold text-[#172033]">
                        {cat.name}
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#748096]" />
                    </button>
                  ))}
                </div>
              )}

              {/* STEP 2: Select Product */}
              {step === 'product' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setStep('category')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#4263EB] hover:underline"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Back to Categories
                  </button>
                  <div className="max-h-[300px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {productTypes.map(({ pt, items: ptItems }) => {
                      const standalone = pt.isStandalone && ptItems.length === 1 ? ptItems[0] : null;
                      const blockedOut =
                        mode === 'out' &&
                        ptItems.every((i) => i.currentQuantity <= 0);
                      return (
                        <button
                          key={pt.id}
                          type="button"
                          disabled={blockedOut}
                          onClick={() => {
                            setSelectedTypeId(pt.id);
                            if (standalone) {
                              setVariantId(standalone.variant.id);
                              setStep('quantity');
                            } else {
                              setVariantId('');
                              setStep('variant');
                            }
                          }}
                          className="flex items-center justify-between rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-4 py-3 text-left hover:border-[#4263EB] hover:bg-white transition-all disabled:opacity-45"
                        >
                          <div>
                            <div className="text-sm font-semibold text-[#172033]">
                              {pt.name}
                            </div>
                            <div className="text-[11px] text-[#748096]">
                              {standalone
                                ? `${formatQty(standalone.currentQuantity)} ${standalone.variant.unitCode} available`
                                : `${ptItems.length} variants`}
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-[#748096]" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 3: Select Variant */}
              {step === 'variant' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setStep('product')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#4263EB] hover:underline"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Back to Products
                  </button>
                  <div className="max-h-[300px] overflow-y-auto divide-y divide-[#F1F4FA] rounded-xl border border-[#E7EAF0]">
                    {variantsInType.map((item) => {
                      const disabledOut = mode === 'out' && item.currentQuantity <= 0;
                      return (
                        <button
                          key={item.variant.id}
                          type="button"
                          disabled={disabledOut}
                          onClick={() => {
                            setVariantId(item.variant.id);
                            setStep('quantity');
                          }}
                          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F7F8FC] transition-colors disabled:opacity-45"
                        >
                          <div>
                            <div className="text-sm font-semibold text-[#172033]">
                              {item.variant.name}
                            </div>
                            <div className="font-mono text-[11px] text-[#748096]">
                              {item.variant.sku}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-xs font-semibold text-[#172033] tabular-nums">
                              {formatQty(item.currentQuantity)} {item.variant.unitCode}
                            </span>
                            <StockStatusBadge status={item.stockStatus} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 4: Quantity Entry */}
              {step === 'quantity' && selected && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold text-[#172033]">
                        {selected.productType.isStandalone
                          ? selected.productType.name
                          : `${selected.productType.name} → ${selected.variant.name}`}
                      </div>
                      <div className="text-xs text-[#748096] mt-0.5">
                        Available stock:{' '}
                        <strong className="text-[#172033] tabular-nums">
                          {formatQty(available)} {selected.variant.unitCode}
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep('category')}
                      className="text-xs font-medium text-[#4263EB] hover:underline"
                    >
                      Change
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1">
                      {mode === 'in' ? 'Quantity Received' : 'Quantity Used'} (
                      {selected.variant.unitCode}) *
                    </label>
                    <input
                      type="number"
                      autoFocus
                      min={unit?.allowsDecimal ? '0.001' : '1'}
                      step={unit?.allowsDecimal ? 'any' : '1'}
                      value={quantity}
                      onChange={(e) => {
                        setQuantity(e.target.value);
                        setError(null);
                      }}
                      placeholder="e.g. 500"
                      className={cn(
                        'w-full rounded-xl border px-3.5 py-2.5 text-base font-semibold text-[#172033] tabular-nums focus:outline-none',
                        exceedsAvailable
                          ? 'border-[#DC4444] bg-[#FEF2F2]'
                          : 'border-[#E7EAF0] focus:border-[#4263EB]'
                      )}
                    />
                  </div>

                  {mode === 'out' && (
                    <div>
                      <label className="block text-xs font-medium text-[#172033] mb-1">
                        Purpose / Reason
                      </label>
                      <select
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="w-full rounded-xl border border-[#E7EAF0] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#4263EB] focus:outline-none"
                      >
                        {USAGE_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {exceedsAvailable && (
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#C82828]">
                      Insufficient stock: only {formatQty(available)} {selected.variant.unitCode} available. You cannot issue more than available stock.
                    </div>
                  )}

                  {wholeInvalid && (
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#C82828]">
                      {selected.variant.unitCode} requires a whole number.
                    </div>
                  )}

                  {mode === 'in' && selected.variant.trackBatches && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#172033] mb-1">
                          Batch Number *
                        </label>
                        <input
                          type="text"
                          value={batchNumber}
                          onChange={(e) => setBatchNumber(e.target.value)}
                          className="w-full rounded-xl border border-[#E7EAF0] px-3 py-2 font-mono text-sm focus:border-[#4263EB] focus:outline-none"
                        />
                      </div>
                      {selected.variant.trackExpiry && (
                        <div>
                          <label className="block text-xs font-medium text-[#172033] mb-1">
                            Expiry Date *
                          </label>
                          <input
                            type="date"
                            value={expiryDate}
                            onChange={(e) => setExpiryDate(e.target.value)}
                            className="w-full rounded-xl border border-[#E7EAF0] px-3 py-2 text-sm focus:border-[#4263EB] focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Optional fields tucked away cleanly so normal entry takes 1 click */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowOptional((prev) => !prev)}
                      className="text-xs font-medium text-[#748096] hover:text-[#172033]"
                    >
                      {showOptional ? '− Hide optional details' : '+ Add optional supplier, date, or note'}
                    </button>

                    {showOptional && (
                      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-3">
                        {mode === 'in' && (
                          <div>
                            <label className="block text-[11px] font-medium text-[#748096] mb-1">
                              Supplier (Optional)
                            </label>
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
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-[#748096] mb-1">
                            Note (Optional)
                          </label>
                          <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Optional note..."
                            className="w-full rounded-lg border border-[#E7EAF0] bg-white px-2.5 py-1.5 text-xs text-[#172033]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2.5 pt-1">
                    {mode === 'in' ? (
                      <button
                        type="button"
                        disabled={!canSubmit || submitting}
                        onClick={submitTransaction}
                        className="rounded-xl bg-[#168653] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#126F45] disabled:opacity-45"
                      >
                        {submitting ? 'Saving...' : 'Save Stock'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canSubmit}
                        onClick={() => setStep('confirm')}
                        className="rounded-xl bg-[#D77A27] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#BC691F] disabled:opacity-45"
                      >
                        Confirm Usage
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 5: Record Usage Confirmation Message */}
              {step === 'confirm' && selected && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[#FED7AA] bg-[#FFF8F1] p-4 space-y-2 text-sm">
                    <p className="font-medium text-[#172033]">
                      You are about to remove{' '}
                      <strong className="tabular-nums">
                        {formatQty(numQty)} {selected.variant.unitCode}
                      </strong>{' '}
                      of <strong>{displayName}</strong> from inventory.
                    </p>
                    <p className="text-xs text-[#748096]">
                      Remaining after this transaction:{' '}
                      <strong className="text-[#172033] tabular-nums">
                        {formatQty(remainingAfter)} {selected.variant.unitCode}
                      </strong>
                    </p>
                  </div>

                  <div className="flex justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setStep('quantity')}
                      className="rounded-xl border border-[#E7EAF0] px-4 py-2 text-xs font-medium text-[#748096] hover:text-[#172033]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={submitTransaction}
                      className="rounded-xl bg-[#D77A27] px-5 py-2 text-xs font-semibold text-white hover:bg-[#BC691F] disabled:opacity-50"
                    >
                      {submitting ? 'Recording...' : 'Confirm'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
