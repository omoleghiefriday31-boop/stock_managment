'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BookOpen,
  Box,
  ChevronRight,
  CreditCard,
  Edit3,
  FolderPlus,
  Layers,
  Minus,
  PackagePlus,
  Plus,
  Power,
  Scissors,
  Search,
  WalletCards,
} from 'lucide-react';
import { QuickActionModal } from '@/components/dashboard/quick-action-modal';
import {
  CategoryModal,
  ProductTypeModal,
  QuickAddItemModal,
  VariantModal,
} from '@/components/products/catalogue-modals';
import { StockStatusBadge } from '@/components/ui/status-badge';
import { canRolePerform } from '@/lib/ledger/permissions';
import type {
  CatalogueItemView,
  Category,
  ProductType,
  StaffMember,
  Supplier,
  UnitOfMeasure,
  Variant,
} from '@/lib/types/inventory';
import { cn, formatQty } from '@/lib/utils';

interface CategoryVisualMeta {
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconText: string;
}

function getCategoryVisual(name: string): CategoryVisualMeta {
  const n = name.toLowerCase();
  if (n.includes('holder')) {
    return {
      icon: WalletCards,
      iconBg: 'bg-[var(--status-purple-bg)]',
      iconText: 'text-[var(--status-purple)]',
    };
  }
  if (n.includes('card')) {
    return {
      icon: CreditCard,
      iconBg: 'bg-[var(--accent-soft-bg)]',
      iconText: 'text-[var(--accent-primary)]',
    };
  }
  if (n.includes('craft')) {
    return {
      icon: Scissors,
      iconBg: 'bg-[var(--status-orange-bg)]',
      iconText: 'text-[var(--status-orange)]',
    };
  }
  if (n.includes('notepad') || n.includes('vintage')) {
    return {
      icon: BookOpen,
      iconBg: 'bg-[var(--status-green-bg)]',
      iconText: 'text-[var(--status-green)]',
    };
  }
  return {
    icon: Box,
    iconBg: 'bg-[var(--bg-muted)]',
    iconText: 'text-[var(--text-nav)]',
  };
}

interface CatalogueViewProps {
  categories: Category[];
  productTypes: ProductType[];
  items: CatalogueItemView[];
  suppliers: Supplier[];
  units: UnitOfMeasure[];
  activeStaff: StaffMember;
  initialStatusFilter?: string;
}

export function CatalogueView({
  categories: initialCategories,
  productTypes: initialProductTypes,
  items: initialItems,
  suppliers,
  units,
  activeStaff,
  initialStatusFilter,
}: CatalogueViewProps) {
  const router = useRouter();
  const [categories, setCategories] = useState(initialCategories);
  const [productTypes, setProductTypes] = useState(initialProductTypes);
  const [items, setItems] = useState(initialItems);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter ?? 'all');

  const [quickModal, setQuickModal] = useState<{
    mode: 'in' | 'out';
    variantId: string;
  } | null>(null);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [categoryModal, setCategoryModal] = useState<{ open: boolean; editing: Category | null }>({
    open: false,
    editing: null,
  });
  const [typeModal, setTypeModal] = useState<{
    open: boolean;
    editing: ProductType | null;
    defaultCategoryId?: string;
  }>({ open: false, editing: null });
  const [variantModal, setVariantModal] = useState<{
    open: boolean;
    editing: Variant | null;
    defaultProductTypeId?: string;
  }>({ open: false, editing: null });

  const canManage = canRolePerform(activeStaff.role, 'manage_catalogue');
  const canStockIn = canRolePerform(activeStaff.role, 'record_stock_in');
  const canStockOut = canRolePerform(activeStaff.role, 'record_stock_out');

  async function refreshCatalogue() {
    const res = await fetch('/api/catalogue');
    if (res.ok) {
      const json = (await res.json()) as {
        categories: Category[];
        productTypes: ProductType[];
        items: CatalogueItemView[];
      };
      setCategories(json.categories);
      setProductTypes(json.productTypes);
      setItems(json.items);
    }
    router.refresh();
  }

  async function toggleEntityActive(
    kind: 'categories' | 'product-types' | 'variants',
    id: string,
    currentActive: boolean
  ) {
    const res = await fetch(`/api/catalogue/${kind}/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !currentActive }),
    });
    if (res.ok) {
      await refreshCatalogue();
    }
  }

  const isSearchingOrFiltering =
    search.trim().length > 0 || statusFilter !== 'all';

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId]
  );

  const selectedType = useMemo(
    () => productTypes.find((pt) => pt.id === selectedTypeId) ?? null,
    [productTypes, selectedTypeId]
  );

  const categorySummaries = useMemo(() => {
    return categories.map((cat) => {
      const catItems = items.filter((i) => i.category.id === cat.id);
      const catTypes = productTypes.filter((pt) => pt.categoryId === cat.id);
      const totalQty = catItems.reduce((sum, i) => sum + i.currentQuantity, 0);
      const lowCount = catItems.filter(
        (i) =>
          i.stockStatus === 'low_stock' ||
          i.stockStatus === 'critical' ||
          i.stockStatus === 'out_of_stock'
      ).length;
      const outCount = catItems.filter((i) => i.stockStatus === 'out_of_stock').length;

      return {
        category: cat,
        typeCount: catTypes.length,
        variantCount: catItems.length,
        totalQty: Math.round(totalQty * 1000) / 1000,
        lowCount,
        outCount,
      };
    });
  }, [categories, productTypes, items]);

  const typeSummaries = useMemo(() => {
    if (!selectedCategoryId) return [];
    return productTypes
      .filter((pt) => pt.categoryId === selectedCategoryId)
      .map((pt) => {
        const ptItems = items.filter((i) => i.productType.id === pt.id);
        const totalQty = ptItems.reduce((sum, i) => sum + i.currentQuantity, 0);
        const lowCount = ptItems.filter(
          (i) =>
            i.stockStatus === 'low_stock' ||
            i.stockStatus === 'critical' ||
            i.stockStatus === 'out_of_stock'
        ).length;
        const standaloneItem =
          pt.isStandalone && ptItems.length === 1 ? ptItems[0] : null;
        return {
          productType: pt,
          variantCount: ptItems.length,
          totalQty: Math.round(totalQty * 1000) / 1000,
          lowCount,
          standaloneItem,
        };
      });
  }, [selectedCategoryId, productTypes, items]);

  const filteredVariants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!isSearchingOrFiltering && selectedTypeId) {
        if (item.productType.id !== selectedTypeId) return false;
      } else if (!isSearchingOrFiltering && selectedCategoryId) {
        if (item.category.id !== selectedCategoryId) return false;
      }

      if (statusFilter === 'low_stock') {
        if (item.stockStatus !== 'low_stock' && item.stockStatus !== 'critical') {
          return false;
        }
      } else if (statusFilter !== 'all' && item.stockStatus !== statusFilter) {
        return false;
      }

      if (q) {
        const hay = `${item.category.name} ${item.productType.name} ${item.variant.name} ${item.variant.sku}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [items, isSearchingOrFiltering, selectedTypeId, selectedCategoryId, statusFilter, search]);

  return (
    <div className="space-y-6">
      {/* Header & Simple Add New Item CTA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            My Inventory
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Select a category to browse products and variants, or search any SKU instantly.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-[var(--accent-solid-hover)] transition-colors"
            >
              <PackagePlus className="h-4 w-4" />
              Add New Item
            </button>
          </div>
        )}
      </div>

      {/* Search & Simple Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 shadow-2xs">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search RFID, NFC, Metal Cards, Acrylic Cards, Craft items, or SKU..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-10 pr-4 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:bg-[var(--bg-card)] focus:outline-none transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'All' },
            { id: 'healthy', label: 'In Stock' },
            { id: 'low_stock', label: 'Running Low' },
            { id: 'out_of_stock', label: 'Out of Stock' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-medium transition-colors',
                statusFilter === pill.id
                  ? 'bg-[var(--accent-solid-bg)] text-white'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Breadcrumb Navigation */}
      {!isSearchingOrFiltering && (selectedCategory || selectedType) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-1.5 text-sm">
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId(null);
                setSelectedTypeId(null);
              }}
              className="font-medium text-[var(--accent-primary)] hover:underline"
            >
              All Categories
            </button>
            {selectedCategory && (
              <>
                <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                <button
                  type="button"
                  onClick={() => setSelectedTypeId(null)}
                  className={cn(
                    selectedType
                      ? 'font-medium text-[var(--accent-primary)] hover:underline'
                      : 'font-semibold text-[var(--text-primary)]'
                  )}
                >
                  {selectedCategory.name}
                </button>
              </>
            )}
            {selectedType && (
              <>
                <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                <span className="font-semibold text-[var(--text-primary)]">
                  {selectedType.name}
                </span>
              </>
            )}
          </nav>

          {canManage && selectedCategory && !selectedType && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCategoryModal({ open: true, editing: selectedCategory })
                }
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Rename Category
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Browser View */}
      {categories.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-12 text-center shadow-2xs">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            No items in inventory yet
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Add your first category and product to start tracking inventory.
          </p>
          {canManage && (
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
            >
              <FolderPlus className="h-4 w-4" />
              Add First Item
            </button>
          )}
        </div>
      ) : isSearchingOrFiltering ? (
        <VariantCompactTable
          title="Matching Items"
          subtitle={`${filteredVariants.length} ${filteredVariants.length === 1 ? 'item' : 'items'
            } found`}
          rows={filteredVariants}
          showHierarchyPath
          canManage={canManage}
          canStockIn={canStockIn}
          canStockOut={canStockOut}
          onQuickIn={(id) => setQuickModal({ mode: 'in', variantId: id })}
          onQuickOut={(id) => setQuickModal({ mode: 'out', variantId: id })}
          onEdit={(v) => setVariantModal({ open: true, editing: v })}
          onToggle={(v) => toggleEntityActive('variants', v.id, v.isActive)}
        />
      ) : !selectedCategoryId ? (
        /* Level 1: Category Cards */
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 animate-fade-up">
          {categorySummaries.map(
            ({ category, typeCount, variantCount, totalQty, lowCount, outCount }) => {
              const vis = getCategoryVisual(category.name);
              const Icon = vis.icon;
              return (
                <div
                  key={category.id}
                  onClick={() => {
                    setSelectedCategoryId(category.id);
                    setSelectedTypeId(null);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCategoryId(category.id);
                      setSelectedTypeId(null);
                    }
                  }}
                  className={cn(
                    'group cursor-pointer rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xs transition-all duration-150 hover:border-[var(--accent-primary)]/50 hover:shadow-md hover:-translate-y-0.5',
                    !category.isActive && 'opacity-60'
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={cn(
                        'flex h-11 w-11 items-center justify-center rounded-2xl transition-transform group-hover:scale-105',
                        vis.iconBg,
                        vis.iconText
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>

                    {lowCount > 0 ? (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                          outCount > 0
                            ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text-strong)]'
                            : 'border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] text-[var(--status-orange)]'
                        )}
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {lowCount} low
                      </span>
                    ) : (
                      <span className="rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--status-green)]">
                        In Stock
                      </span>
                    )}
                  </div>

                  <div className="mt-4">
                    <h2 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors">
                      {category.name}
                    </h2>
                    <div className="mt-1 text-xs text-[var(--text-secondary)]">
                      {typeCount} {typeCount === 1 ? 'product' : 'products'} ·{' '}
                      {variantCount} {variantCount === 1 ? 'item' : 'items'}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border-row)] pt-3">
                    <div>
                      <div className="text-[11px] text-[var(--text-secondary)]">Available</div>
                      <div className="text-base font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatQty(totalQty)} pieces
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              );
            }
          )}
        </div>
      ) : !selectedTypeId ? (
        /* Level 2: Product Types & Standalone Items inside Selected Category */
        <div className="space-y-4 animate-fade-up">
          {typeSummaries.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-10 text-center">
              <p className="text-sm text-[var(--text-secondary)]">
                No products in {selectedCategory?.name} yet.
              </p>
              {canManage && selectedCategory && (
                <button
                  type="button"
                  onClick={() => setQuickAddOpen(true)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Add Item to {selectedCategory.name}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {typeSummaries.map(
                ({ productType, variantCount, totalQty, lowCount, standaloneItem }) => {
                  const openProduct = () => {
                    if (standaloneItem) {
                      router.push(`/products/${standaloneItem.variant.id}`);
                    } else {
                      setSelectedTypeId(productType.id);
                    }
                  };

                  return (
                    <div
                      key={productType.id}
                      onClick={openProduct}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openProduct();
                        }
                      }}
                      className="group cursor-pointer rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xs transition-all duration-150 hover:border-[var(--accent-primary)]/50 hover:shadow-md hover:-translate-y-0.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors">
                              {productType.name}
                            </h3>
                            {standaloneItem && (
                              <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                                Standalone
                              </span>
                            )}
                          </div>
                          {standaloneItem ? (
                            <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                              SKU: {standaloneItem.variant.sku}
                            </p>
                          ) : (
                            <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-2">
                              {productType.description || 'Click to view variants'}
                            </p>
                          )}
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTypeModal({ open: true, editing: productType });
                            }}
                            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            title="Edit product"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[var(--border-row)] pt-3">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                            {formatQty(totalQty)}{' '}
                            {standaloneItem?.variant.unitCode ?? 'pieces'}
                          </span>
                          {!standaloneItem && (
                            <span className="text-[var(--text-secondary)]">
                              · {variantCount}{' '}
                              {variantCount === 1 ? 'variant' : 'variants'}
                            </span>
                          )}
                        </div>
                        {standaloneItem ? (
                          <StockStatusBadge status={standaloneItem.stockStatus} />
                        ) : lowCount > 0 ? (
                          <span className="rounded-full border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-orange)]">
                            {lowCount} low
                          </span>
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)]" />
                        )}
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </div>
      ) : (
        /* Level 3: Clean Compact Variant Table */
        <VariantCompactTable
          title={selectedType?.name ?? 'Variants'}
          subtitle={`${filteredVariants.length} stock-bearing ${filteredVariants.length === 1 ? 'variant' : 'variants'
            } · Independent SKUs`}
          rows={filteredVariants}
          canManage={canManage}
          canStockIn={canStockIn}
          canStockOut={canStockOut}
          onQuickIn={(id) => setQuickModal({ mode: 'in', variantId: id })}
          onQuickOut={(id) => setQuickModal({ mode: 'out', variantId: id })}
          onEdit={(v) => setVariantModal({ open: true, editing: v })}
          onToggle={(v) => toggleEntityActive('variants', v.id, v.isActive)}
        />
      )}

      {/* Quick Action Modal from Variant Rows */}
      {quickModal && (
        <QuickActionModal
          mode={quickModal.mode}
          items={items}
          suppliers={suppliers}
          units={units}
          activeStaff={activeStaff}
          initialVariantId={quickModal.variantId}
          onClose={() => setQuickModal(null)}
          onCompleted={refreshCatalogue}
        />
      )}

      {/* Simple Add New Item Modal */}
      {quickAddOpen && (
        <QuickAddItemModal
          categories={categories}
          units={units}
          defaultCategoryId={selectedCategoryId ?? undefined}
          defaultProductTypeName={selectedType?.name}
          onClose={() => setQuickAddOpen(false)}
          onSaved={refreshCatalogue}
        />
      )}

      {/* Edit Modals */}
      {categoryModal.open && (
        <CategoryModal
          editing={categoryModal.editing}
          onClose={() => setCategoryModal({ open: false, editing: null })}
          onSaved={refreshCatalogue}
        />
      )}
      {typeModal.open && (
        <ProductTypeModal
          categories={categories}
          defaultCategoryId={typeModal.defaultCategoryId}
          editing={typeModal.editing}
          onClose={() => setTypeModal({ open: false, editing: null })}
          onSaved={refreshCatalogue}
        />
      )}
      {variantModal.open && (
        <VariantModal
          categories={categories}
          productTypes={productTypes}
          units={units}
          defaultProductTypeId={variantModal.defaultProductTypeId}
          editing={variantModal.editing}
          onClose={() => setVariantModal({ open: false, editing: null })}
          onSaved={refreshCatalogue}
        />
      )}
    </div>
  );
}

function VariantCompactTable({
  title,
  subtitle,
  rows,
  showHierarchyPath,
  canManage,
  canStockIn,
  canStockOut,
  onQuickIn,
  onQuickOut,
  onEdit,
  onToggle,
}: {
  title: string;
  subtitle: string;
  rows: CatalogueItemView[];
  showHierarchyPath?: boolean;
  canManage: boolean;
  canStockIn: boolean;
  canStockOut: boolean;
  onQuickIn: (id: string) => void;
  onQuickOut: (id: string) => void;
  onEdit: (v: Variant) => void;
  onToggle: (v: Variant) => void;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xs overflow-hidden animate-fade-up">
      <div className="border-b border-[var(--border-subtle)] px-6 py-4">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
        <p className="text-xs text-[var(--text-secondary)]">{subtitle}</p>
      </div>

      {rows.length === 0 ? (
        <div className="p-10 text-center text-sm text-[var(--text-secondary)]">
          No items found matching this selection.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                <th className="px-6 py-3">Item / Variant</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3 text-right">Available</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-right">Min Level (%)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-row)]">
              {rows.map((item) => (
                <tr
                  key={item.variant.id}
                  className="hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <td className="px-6 py-3.5">
                    <Link
                      href={`/products/${item.variant.id}`}
                      className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] transition-colors"
                    >
                      {showHierarchyPath
                        ? item.productType.isStandalone
                          ? item.productType.name
                          : `${item.productType.name} — ${item.variant.name}`
                        : item.variant.name}
                    </Link>
                    {showHierarchyPath && (
                      <div className="text-xs text-[var(--text-secondary)]">
                        {item.category.name}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    {item.variant.sku}
                  </td>
                  <td className="px-4 py-3.5 text-right tabular-nums">
                    <div className="font-semibold text-[var(--text-primary)]">
                      {formatQty(item.currentQuantity)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {item.remainingPercent}% left
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[var(--text-secondary)]">
                    {item.variant.unitCode}
                  </td>
                  <td className="px-4 py-3.5 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                    <div className="font-medium text-[var(--text-primary)]">
                      {formatQty(item.variant.minStockThreshold)}%
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {formatQty(item.effectiveMinQuantity)} {item.variant.unitCode}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <StockStatusBadge status={item.stockStatus} />
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {canStockIn && item.variant.isActive && (
                        <button
                          type="button"
                          onClick={() => onQuickIn(item.variant.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-green)] hover:bg-[var(--status-green-bg-hover)] transition-colors"
                        >
                          <Plus className="h-3 w-3" />
                          Add
                        </button>
                      )}
                      {canStockOut &&
                        item.variant.isActive &&
                        item.currentQuantity > 0 && (
                          <button
                            type="button"
                            onClick={() => onQuickOut(item.variant.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-orange)] hover:opacity-90 transition-colors"
                          >
                            <Minus className="h-3 w-3" />
                            Use
                          </button>
                        )}
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(item.variant)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            title="Edit item"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggle(item.variant)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            title={
                              item.variant.isActive
                                ? 'Deactivate item'
                                : 'Activate item'
                            }
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
