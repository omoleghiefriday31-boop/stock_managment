'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import type {
  AllocationStrategy,
  Category,
  CustomFieldDefinition,
  ProductType,
  UnitOfMeasure,
  Variant,
} from '@/lib/types/inventory';

interface ModalWrapperProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

function ModalWrapper({ title, subtitle, onClose, children }: ModalWrapperProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay-scrim)] p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function CategoryModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: Category | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(editing?.name ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [fieldsText, setFieldsText] = useState(
    editing?.customFieldSchema.map((f) => f.label).join(', ') ?? ''
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const customFieldSchema: CustomFieldDefinition[] = fieldsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((label) => ({
          key: label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
          label,
          type: 'text',
        }));

      const url = editing
        ? `/api/catalogue/categories/${editing.id}`
        : '/api/catalogue/categories';
      const res = await fetch(url, {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: description || null,
          ...(editing ? {} : { customFieldSchema }),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Failed to save category.');
        return;
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalWrapper
      title={editing ? 'Edit Category' : 'New Material Category'}
      subtitle="Configure top-level inventory material groups."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text-strong)]">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
            Category Name *
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Cards, Inks, Packaging Materials"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief description of materials inside this category"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
        {!editing && (
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Custom Variant Fields (comma-separated, optional)
            </label>
            <input
              type="text"
              value={fieldsText}
              onChange={(e) => setFieldsText(e.target.value)}
              placeholder="e.g., Surface Finish, Chip Type, GSM"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Category'}
          </button>
        </div>
      </form>
    </ModalWrapper>
  );
}

export function ProductTypeModal({
  categories,
  defaultCategoryId,
  editing,
  onClose,
  onSaved,
}: {
  categories: Category[];
  defaultCategoryId?: string;
  editing: ProductType | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [categoryId, setCategoryId] = useState(
    editing?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? ''
  );
  const [name, setName] = useState(editing?.name ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const url = editing
        ? `/api/catalogue/product-types/${editing.id}`
        : '/api/catalogue/product-types';
      const res = await fetch(url, {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editing
            ? { name, description: description || null }
            : { categoryId, name, description: description || null }
        ),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Failed to save product type.');
        return;
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalWrapper
      title={editing ? 'Edit Product Type' : 'New Product Type'}
      subtitle="Group related stock variants under a category."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text-strong)]">
            {error}
          </div>
        )}
        {!editing && (
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Parent Category *
            </label>
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {categories
                .filter((c) => c.isActive)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
            Product Type Name *
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., NFC Cards, RFID Cards, Kraft Hardcover A5"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Product Type'}
          </button>
        </div>
      </form>
    </ModalWrapper>
  );
}

export function VariantModal({
  categories,
  productTypes,
  units,
  defaultProductTypeId,
  editing,
  onClose,
  onSaved,
}: {
  categories: Category[];
  productTypes: ProductType[];
  units: UnitOfMeasure[];
  defaultProductTypeId?: string;
  editing: Variant | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initialPt =
    productTypes.find((pt) => pt.id === (editing?.productTypeId ?? defaultProductTypeId)) ??
    productTypes[0];

  const [selectedCategoryId, setSelectedCategoryId] = useState(
    initialPt?.categoryId ?? categories[0]?.id ?? ''
  );
  const [productTypeId, setProductTypeId] = useState(
    editing?.productTypeId ?? initialPt?.id ?? ''
  );
  const [name, setName] = useState(editing?.name ?? '');
  const [sku, setSku] = useState(editing?.sku ?? '');
  const [unitCode, setUnitCode] = useState(editing?.unitCode ?? units[0]?.code ?? 'pieces');
  const [minStock, setMinStock] = useState(String(editing?.minStockThreshold ?? 20));
  const [criticalStock, setCriticalStock] = useState(
    String(editing?.criticalStockThreshold ?? 5)
  );
  const [reorderQty, setReorderQty] = useState(String(editing?.reorderQuantity ?? 200));
  const [openingQty, setOpeningQty] = useState('0');
  const [trackBatches, setTrackBatches] = useState(editing?.trackBatches ?? false);
  const [trackExpiry, setTrackExpiry] = useState(editing?.trackExpiry ?? false);
  const [strategy, setStrategy] = useState<AllocationStrategy>(
    editing?.allocationStrategy ?? 'NONE'
  );
  const [customAttrs, setCustomAttrs] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    if (editing?.customAttributes) {
      for (const [k, v] of Object.entries(editing.customAttributes)) {
        out[k] = String(v);
      }
    }
    return out;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredTypes = productTypes.filter(
    (pt) => pt.categoryId === selectedCategoryId && pt.isActive
  );
  const activeCategory = categories.find((c) => c.id === selectedCategoryId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const url = editing
        ? `/api/catalogue/variants/${editing.id}`
        : '/api/catalogue/variants';
      const res = await fetch(url, {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editing ? {} : { productTypeId, openingQuantity: Number(openingQty || 0) }),
          name,
          sku,
          unitCode,
          minStockThreshold: Number(minStock || 0),
          criticalStockThreshold: Number(criticalStock || 0),
          reorderQuantity: Number(reorderQty || 0),
          trackBatches: trackBatches || trackExpiry,
          trackExpiry,
          allocationStrategy:
            trackBatches || trackExpiry
              ? strategy === 'NONE'
                ? trackExpiry
                  ? 'FEFO'
                  : 'FIFO'
                : strategy
              : 'NONE',
          customAttributes: customAttrs,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Failed to save variant.');
        return;
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalWrapper
      title={editing ? `Edit Variant (${editing.sku})` : 'New Stock-Bearing Variant'}
      subtitle="Each variant maintains an independent SKU, stock balance, threshold, and history."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text-strong)]">
            {error}
          </div>
        )}

        {!editing && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Category *
              </label>
              <select
                value={selectedCategoryId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setSelectedCategoryId(cid);
                  const first = productTypes.find((pt) => pt.categoryId === cid && pt.isActive);
                  setProductTypeId(first?.id ?? '');
                }}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                {categories
                  .filter((c) => c.isActive)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                Product Type *
              </label>
              <select
                required
                value={productTypeId}
                onChange={(e) => setProductTypeId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              >
                {filteredTypes.length === 0 ? (
                  <option value="">No product types in category</option>
                ) : (
                  filteredTypes.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Variant Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Eggshell, Luster, Medium"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Unique SKU *
            </label>
            <input
              type="text"
              required
              value={sku}
              onChange={(e) => setSku(e.target.value.toUpperCase())}
              placeholder="e.g., CRD-NFC-EGG"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Unit *
            </label>
            <select
              value={unitCode}
              onChange={(e) => setUnitCode(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {units.map((u) => (
                <option key={u.code} value={u.code}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Min Stock (%)
            </label>
            <div className="relative">
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 pr-7 text-sm text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-[var(--text-secondary)]">
                %
              </span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Critical (%)
            </label>
            <div className="relative">
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={criticalStock}
                onChange={(e) => setCriticalStock(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 pr-7 text-sm text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-[var(--text-secondary)]">
                %
              </span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Reorder Qty
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={reorderQty}
              onChange={(e) => setReorderQty(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-sm text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        {!editing && (
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Opening Quantity (recorded as ledger entry if &gt; 0)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={openingQty}
              onChange={(e) => setOpeningQty(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        )}

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            Batch & Expiry Controls
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={trackBatches || trackExpiry}
                onChange={(e) => {
                  setTrackBatches(e.target.checked);
                  if (e.target.checked && strategy === 'NONE') {
                    setStrategy('FIFO');
                  }
                }}
                className="rounded border-[var(--border-subtle)] accent-[var(--accent-solid-bg)]"
              />
              Enable batch tracking
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={trackExpiry}
                onChange={(e) => {
                  setTrackExpiry(e.target.checked);
                  if (e.target.checked) {
                    setTrackBatches(true);
                    setStrategy('FEFO');
                  }
                }}
                className="rounded border-[var(--border-subtle)] accent-[var(--accent-solid-bg)]"
              />
              Track expiry dates (FEFO)
            </label>
          </div>
          {(trackBatches || trackExpiry) && (
            <div className="pt-1">
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Stock Issue Allocation Rule
              </label>
              <select
                value={strategy === 'NONE' ? 'FIFO' : strategy}
                onChange={(e) => setStrategy(e.target.value as AllocationStrategy)}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="FIFO">FIFO (First In, First Out)</option>
                <option value="FEFO">FEFO (First Expired, First Out)</option>
              </select>
            </div>
          )}
        </div>

        {activeCategory && activeCategory.customFieldSchema.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Category Custom Fields ({activeCategory.name})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeCategory.customFieldSchema.map((field) => (
                <div key={field.key}>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    value={customAttrs[field.key] ?? ''}
                    onChange={(e) =>
                      setCustomAttrs((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || (!editing && !productTypeId)}
            className="rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Save Variant' : 'Create Variant'}
          </button>
        </div>
      </form>
    </ModalWrapper>
  );
}

export function QuickAddItemModal({
  categories,
  units,
  defaultCategoryId,
  defaultProductTypeName,
  onClose,
  onSaved,
}: {
  categories: Category[];
  units: UnitOfMeasure[];
  defaultCategoryId?: string;
  defaultProductTypeName?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const activeCategories = categories.filter((c) => c.isActive);
  const [createNewCategory, setCreateNewCategory] = useState(
    activeCategories.length === 0
  );
  const [categoryId, setCategoryId] = useState(
    defaultCategoryId ?? activeCategories[0]?.id ?? ''
  );
  const [newCategoryName, setNewCategoryName] = useState('');
  const [productTypeName, setProductTypeName] = useState(
    defaultProductTypeName ?? ''
  );
  const [isStandalone, setIsStandalone] = useState(false);
  const [variantName, setVariantName] = useState('');
  const [customSku, setCustomSku] = useState('');
  const [unitCode, setUnitCode] = useState(units[0]?.code ?? 'pieces');
  const [minStock, setMinStock] = useState('20');
  const [openingQty, setOpeningQty] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categoryLabel = createNewCategory
    ? newCategoryName
    : activeCategories.find((c) => c.id === categoryId)?.name ?? 'ITEM';

  const autoSku = (() => {
    const seg = (txt: string, len: number) =>
      txt
        .replace(/[^a-zA-Z0-9\s]/g, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.slice(0, len))
        .join('')
        .toUpperCase()
        .slice(0, len) || 'ITM';
    const vSeg = isStandalone ? 'STD' : seg(variantName || 'STD', 3);
    return `${seg(categoryLabel, 3)}-${seg(productTypeName || 'PRD', 4)}-${vSeg}`;
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch('/api/catalogue/quick-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(createNewCategory
            ? { newCategoryName: newCategoryName.trim() }
            : { categoryId }),
          productTypeName: productTypeName.trim(),
          isStandalone,
          variantName: isStandalone ? undefined : variantName.trim() || 'Standard',
          sku: customSku.trim() || autoSku,
          unitCode,
          minStockThreshold: Number(minStock || 0),
          openingQuantity: Number(openingQty || 0),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Could not add item.');
        return;
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalWrapper
      title="Add New Item"
      subtitle="Add a standalone product or a new variant in a few simple fields."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text-strong)]">
            {error}
          </div>
        )}

        {/* 1. Select or create category */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-[var(--text-primary)]">
              1. Category *
            </label>
            {activeCategories.length > 0 && (
              <button
                type="button"
                onClick={() => setCreateNewCategory((prev) => !prev)}
                className="text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
              >
                {createNewCategory ? 'Choose existing' : '+ New category'}
              </button>
            )}
          </div>
          {createNewCategory ? (
            <input
              type="text"
              required
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="e.g., Cards, Packaging, Inks"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          ) : (
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* 2. Product type + 3. Variant or Standalone */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              2. Product Name / Type *
            </label>
            <input
              type="text"
              required
              value={productTypeName}
              onChange={(e) => setProductTypeName(e.target.value)}
              placeholder="e.g., RFID, Metal Cards, RFID Dual Chip"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isStandalone}
              onChange={(e) => setIsStandalone(e.target.checked)}
              className="rounded border-[var(--border-subtle)] accent-[var(--accent-solid-bg)]"
            />
            Standalone product (no separate variants needed)
          </label>

          {!isStandalone && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
                3. Variant Name *
              </label>
              <input
                type="text"
                required={!isStandalone}
                value={variantName}
                onChange={(e) => setVariantName(e.target.value)}
                placeholder="e.g., Classic Lustre, Egg Shell, Big Size"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* 4. Auto SKU + 5. Unit + 6. Min Stock + Opening Qty */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              4. SKU (auto-generated)
            </label>
            <input
              type="text"
              value={customSku}
              onChange={(e) => setCustomSku(e.target.value.toUpperCase())}
              placeholder={autoSku}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              5. Unit *
            </label>
            <select
              value={unitCode}
              onChange={(e) => setUnitCode(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {units.map((u) => (
                <option key={u.code} value={u.code}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              6. Minimum Stock Level (%)
            </label>
            <div className="relative">
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 pr-8 text-sm text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--text-secondary)]">
                %
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {Number(openingQty) > 0 && Number(minStock) > 0
                ? `Alerts when stock falls to ≤ ${Math.round(((Number(openingQty) * Number(minStock)) / 100) * 1000) / 1000} ${unitCode}`
                : 'Triggers Running Low when remaining stock falls to this %'}
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-primary)] mb-1">
              Starting Stock (Optional)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={openingQty}
              onChange={(e) => setOpeningQty(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Item'}
          </button>
        </div>
      </form>
    </ModalWrapper>
  );
}
