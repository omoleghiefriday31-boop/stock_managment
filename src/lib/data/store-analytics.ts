import { createHash } from 'node:crypto';
import {
  computePeriodLedgerSummary,
  computeRemainingStockPercent,
  computeStockReferenceQuantity,
  computeStockStatus,
  estimateDaysRemaining,
  resolvePercentThresholds,
  roundQty,
} from '@/lib/ledger/calculator';
import {
  resolveDateRange,
  resolveReportDateRange,
} from '@/lib/ledger/date-ranges';
import type {
  CatalogueItemView,
  Category,
  CategoryBreakdownItem,
  DashboardOverviewData,
  DataEnvironment,
  DateFilterPreset,
  FrequentIssuedMaterial,
  MovementBucketPoint,
  ProductType,
  RecentTransactionView,
  ReportDatePreset,
  ReportFiltersInput,
  ReportReceivedRow,
  ReportStaffRow,
  ReportSummaryData,
  ReportType,
  ReportUsedRow,
  ReportVariantRow,
  StaffMember,
  StockTransaction,
  UnitBreakdownEntry,
  UnitPeriodSummary,
} from '@/lib/types/inventory';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function slugifyName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function deterministicUuid(namespace: string, id: string): string {
  if (UUID_REGEX.test(id)) return id.toLowerCase();
  const h = createHash('sha256').update(`${namespace}:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function generateUniqueSkuFromSet(
  categoryName: string,
  productName: string,
  variantName: string,
  existingSkus: Set<string>
): string {
  const codeOf = (txt: string, len: number) =>
    txt
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.slice(0, len))
      .join('')
      .toUpperCase()
      .slice(0, len) || 'ITM';

  const base = `${codeOf(categoryName, 3)}-${codeOf(productName, 4)}-${codeOf(variantName || productName, 3)}`;
  let candidate = base;
  let suffix = 1;
  while (existingSkus.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
  return candidate;
}

export function buildMovementBucketsFromTxs(
  txs: Array<{ transactionDate: string; transactionType: string; quantity: number }>,
  preset: DateFilterPreset,
  startIso: string,
  endIso: string
): MovementBucketPoint[] {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const diffDays = Math.max(
    1,
    Math.ceil((end.getTime() - start.getTime()) / 86_400_000)
  );
  const useMonthly = preset === 'this_year' || diffDays > 65;

  const buckets = new Map<string, MovementBucketPoint>();

  if (useMonthly) {
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor <= end) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
      buckets.set(key, {
        label: cursor.toLocaleDateString('en-US', { month: 'short' }),
        dateKey: key,
        received: 0,
        issued: 0,
        netChange: 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }
  } else {
    const cursor = new Date(start);
    cursor.setHours(0, 0, 0, 0);
    while (cursor <= end) {
      const key = cursor.toISOString().slice(0, 10);
      const label = cursor.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      buckets.set(key, { label, dateKey: key, received: 0, issued: 0, netChange: 0 });
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  for (const row of txs) {
    const key = useMonthly
      ? row.transactionDate.slice(0, 7)
      : row.transactionDate.slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (row.transactionType === 'stock_in' || row.transactionType === 'opening') {
      bucket.received = roundQty(bucket.received + row.quantity);
    } else if (row.transactionType === 'stock_out') {
      bucket.issued = roundQty(bucket.issued + row.quantity);
    }
    bucket.netChange = roundQty(bucket.received - bucket.issued);
  }

  return Array.from(buckets.values());
}

export function buildCatalogueViewItem(params: {
  variant: CatalogueItemView['variant'];
  productType: ProductType;
  category: Category;
  currentQuantity: number;
  totalReceived: number;
  totalIssued: number;
  netAdjustments: number;
  lastTransactionAt: string | null;
  activeBatchCount: number;
  nearestExpiryDate: string | null;
  txsAsc: StockTransaction[];
}): CatalogueItemView {
  const effectivelyActive =
    params.variant.isActive &&
    params.productType.isActive &&
    params.category.isActive;
  const stockReferenceQuantity = computeStockReferenceQuantity(
    params.txsAsc,
    params.variant.reorderQuantity
  );
  const resolved = resolvePercentThresholds(
    params.variant.minStockThreshold,
    params.variant.criticalStockThreshold,
    stockReferenceQuantity
  );
  const remainingPercent = computeRemainingStockPercent(
    params.currentQuantity,
    stockReferenceQuantity
  );

  return {
    variant: params.variant,
    productType: params.productType,
    category: params.category,
    currentQuantity: roundQty(params.currentQuantity),
    stockReferenceQuantity,
    effectiveMinQuantity: resolved.effectiveMinQuantity,
    effectiveCriticalQuantity: resolved.effectiveCriticalQuantity,
    remainingPercent,
    totalReceived: roundQty(params.totalReceived),
    totalIssued: roundQty(params.totalIssued),
    netAdjustments: roundQty(params.netAdjustments),
    stockStatus: computeStockStatus(
      params.currentQuantity,
      resolved.effectiveMinQuantity,
      resolved.effectiveCriticalQuantity,
      effectivelyActive
    ),
    lastTransactionAt: params.lastTransactionAt,
    activeBatchCount: params.activeBatchCount,
    nearestExpiryDate: params.nearestExpiryDate,
  };
}

export function computeDashboardOverviewFromRecords(params: {
  environment: DataEnvironment;
  preset: DateFilterPreset;
  customStart?: string | null;
  customEnd?: string | null;
  activeItems: CatalogueItemView[];
  allCategoriesCount: number;
  allTransactionsDesc: RecentTransactionView[];
  txByVariantDesc: Map<string, StockTransaction[]>;
}): DashboardOverviewData {
  const dateRange = resolveDateRange(
    params.preset,
    params.customStart,
    params.customEnd
  );
  const startMs = Date.parse(dateRange.startIso);
  const endMs = Date.parse(dateRange.endIso);

  let totalUnitsInStore = 0;
  let lowStockItems = 0;
  let outOfStockItems = 0;
  const unitMap = new Map<string, UnitBreakdownEntry>();

  for (const item of params.activeItems) {
    totalUnitsInStore = roundQty(totalUnitsInStore + item.currentQuantity);
    if (item.stockStatus === 'low_stock' || item.stockStatus === 'critical') {
      lowStockItems += 1;
    } else if (item.stockStatus === 'out_of_stock') {
      outOfStockItems += 1;
    }
    const existing = unitMap.get(item.variant.unitCode) ?? {
      unitCode: item.variant.unitCode,
      totalUnits: 0,
      variantCount: 0,
    };
    existing.totalUnits = roundQty(existing.totalUnits + item.currentQuantity);
    existing.variantCount += 1;
    unitMap.set(item.variant.unitCode, existing);
  }

  let allTimeReceived = 0;
  let allTimeIssued = 0;
  let allTimeAdjustments = 0;
  const periodTxs: RecentTransactionView[] = [];
  let stockReceivedInPeriod = 0;
  let stockIssuedInPeriod = 0;
  const issuedUnitMap = new Map<string, UnitBreakdownEntry>();

  for (const tx of params.allTransactionsDesc) {
    if (tx.transactionType === 'opening' || tx.transactionType === 'stock_in') {
      allTimeReceived = roundQty(allTimeReceived + tx.quantity);
    } else if (tx.transactionType === 'stock_out') {
      allTimeIssued = roundQty(allTimeIssued + tx.quantity);
    } else {
      allTimeAdjustments = roundQty(allTimeAdjustments + tx.signedQuantity);
    }

    const ms = Date.parse(tx.transactionDate);
    if (ms >= startMs && ms <= endMs) {
      periodTxs.push(tx);
      if (tx.transactionType === 'stock_in' || tx.transactionType === 'opening') {
        stockReceivedInPeriod = roundQty(stockReceivedInPeriod + tx.quantity);
      } else if (tx.transactionType === 'stock_out') {
        stockIssuedInPeriod = roundQty(stockIssuedInPeriod + tx.quantity);
        const entry = issuedUnitMap.get(tx.unitCode) ?? {
          unitCode: tx.unitCode,
          totalUnits: 0,
          variantCount: 0,
        };
        entry.totalUnits = roundQty(entry.totalUnits + tx.quantity);
        entry.variantCount += 1;
        issuedUnitMap.set(tx.unitCode, entry);
      }
    }
  }

  const consumablePool = roundQty(allTimeIssued + totalUnitsInStore);
  const usagePercent =
    consumablePool > 0
      ? Math.min(100, Math.round((allTimeIssued / consumablePool) * 1000) / 10)
      : 0;

  const movementChart = buildMovementBucketsFromTxs(
    periodTxs,
    dateRange.preset,
    dateRange.startIso,
    dateRange.endIso
  );

  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
  sixMonthsAgo.setHours(0, 0, 0, 0);
  const sixMonthsMs = sixMonthsAgo.getTime();
  const monthlyMap = new Map<string, MovementBucketPoint>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', {
      month: 'short',
      year: '2-digit',
    });
    monthlyMap.set(key, {
      label,
      dateKey: key,
      received: 0,
      issued: 0,
      netChange: 0,
    });
  }

  for (const row of params.allTransactionsDesc) {
    if (Date.parse(row.transactionDate) < sixMonthsMs) continue;
    const key = row.transactionDate.slice(0, 7);
    const bucket = monthlyMap.get(key);
    if (!bucket) continue;
    if (
      row.transactionType === 'stock_in' ||
      row.transactionType === 'opening'
    ) {
      bucket.received = roundQty(bucket.received + row.quantity);
    } else if (row.transactionType === 'stock_out') {
      bucket.issued = roundQty(bucket.issued + row.quantity);
    }
    bucket.netChange = roundQty(bucket.received - bucket.issued);
  }

  const severityOrder = {
    out_of_stock: 0,
    critical: 1,
    low_stock: 2,
    healthy: 3,
    inactive: 4,
  };
  const lowStockMaterials = params.activeItems
    .filter(
      (i) =>
        i.stockStatus === 'out_of_stock' ||
        i.stockStatus === 'critical' ||
        i.stockStatus === 'low_stock'
    )
    .sort(
      (a, b) =>
        severityOrder[a.stockStatus] - severityOrder[b.stockStatus] ||
        a.currentQuantity - b.currentQuantity
    )
    .slice(0, 8);

  const freqMap = new Map<string, { total: number; count: number }>();
  for (const tx of periodTxs) {
    if (tx.transactionType !== 'stock_out') continue;
    const curr = freqMap.get(tx.variantId) ?? { total: 0, count: 0 };
    curr.total = roundQty(curr.total + tx.quantity);
    curr.count += 1;
    freqMap.set(tx.variantId, curr);
  }

  const mostFrequentlyIssued: FrequentIssuedMaterial[] = Array.from(
    freqMap.entries()
  )
    .map(([variantId, stats]) => {
      const item = params.activeItems.find((i) => i.variant.id === variantId);
      if (!item) return null;
      const txs = params.txByVariantDesc.get(variantId) ?? [];
      const { estimatedDays } = estimateDaysRemaining(
        txs,
        item.currentQuantity
      );
      return {
        variantId,
        variantName: item.variant.name,
        productTypeName: item.productType.name,
        categoryName: item.category.name,
        sku: item.variant.sku,
        unitCode: item.variant.unitCode,
        totalIssuedInPeriod: stats.total,
        issueCount: stats.count,
        currentQuantity: item.currentQuantity,
        estimatedDaysRemaining: estimatedDays,
      };
    })
    .filter((x): x is FrequentIssuedMaterial => x !== null)
    .sort((a, b) => b.totalIssuedInPeriod - a.totalIssuedInPeriod)
    .slice(0, 6);

  const catMap = new Map<string, CategoryBreakdownItem>();
  for (const item of params.activeItems) {
    const existing = catMap.get(item.category.id) ?? {
      categoryId: item.category.id,
      categoryName: item.category.name,
      variantCount: 0,
      totalUnits: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
      sharePercent: 0,
    };
    existing.variantCount += 1;
    existing.totalUnits = roundQty(existing.totalUnits + item.currentQuantity);
    if (item.stockStatus === 'low_stock' || item.stockStatus === 'critical') {
      existing.lowStockCount += 1;
    }
    if (item.stockStatus === 'out_of_stock') existing.outOfStockCount += 1;
    catMap.set(item.category.id, existing);
  }

  const categoryBreakdown = Array.from(catMap.values())
    .map((c) => ({
      ...c,
      sharePercent:
        totalUnitsInStore > 0
          ? Math.round((c.totalUnits / totalUnitsInStore) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.totalUnits - a.totalUnits);

  return {
    environment: params.environment,
    dateRange,
    kpis: {
      totalStockItems: params.activeItems.length,
      totalCategories: params.allCategoriesCount,
      totalUnitsInStore,
      unitBreakdowns: Array.from(unitMap.values()).sort(
        (a, b) => b.totalUnits - a.totalUnits
      ),
      lowStockItems,
      outOfStockItems,
      stockReceivedInPeriod,
      stockIssuedInPeriod,
      issuedUnitBreakdowns: Array.from(issuedUnitMap.values()).sort(
        (a, b) => b.totalUnits - a.totalUnits
      ),
      allTimeReceived,
      allTimeIssued,
      allTimeAdjustments,
      usagePercent,
    },
    movementChart,
    monthlyConsumptionTrend: Array.from(monthlyMap.values()),
    lowStockMaterials,
    recentTransactions: params.allTransactionsDesc.slice(0, 10),
    mostFrequentlyIssued,
    categoryBreakdown,
  };
}

export function computeReportSummaryFromRecords(params: {
  environment: DataEnvironment;
  preset: ReportDatePreset;
  customStart?: string | null;
  customEnd?: string | null;
  filters?: ReportFiltersInput;
  reportType: ReportType;
  allCatalogueItems: CatalogueItemView[];
  staffList: StaffMember[];
  txByVariantDesc: Map<string, StockTransaction[]>;
}): ReportSummaryData {
  const resolved = resolveReportDateRange(
    params.preset,
    params.customStart,
    params.customEnd
  );
  const { startIso, endIso, label } = resolved;
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);

  const catalogueItems = params.allCatalogueItems.filter((item) => {
    if (params.filters?.categoryId && item.category.id !== params.filters.categoryId) {
      return false;
    }
    if (
      params.filters?.productTypeId &&
      item.productType.id !== params.filters.productTypeId
    ) {
      return false;
    }
    if (params.filters?.variantId && item.variant.id !== params.filters.variantId) {
      return false;
    }
    return true;
  });

  const rows: ReportVariantRow[] = [];
  const receivedRows: ReportReceivedRow[] = [];
  const usedRows: ReportUsedRow[] = [];
  const transactionRows: RecentTransactionView[] = [];
  const unitMap = new Map<string, UnitPeriodSummary>();

  const staffAccumMap = new Map<
    string,
    {
      staff: StaffMember;
      receiptsCount: number;
      issuesCount: number;
      adjustmentsCount: number;
      receivedByUnit: Map<string, number>;
      usedByUnit: Map<string, number>;
      lastActivityAt: string | null;
    }
  >();
  for (const s of params.staffList) {
    staffAccumMap.set(s.id, {
      staff: s,
      receiptsCount: 0,
      issuesCount: 0,
      adjustmentsCount: 0,
      receivedByUnit: new Map<string, number>(),
      usedByUnit: new Map<string, number>(),
      lastActivityAt: null,
    });
  }

  let openingStock = 0;
  let received = 0;
  let used = 0;
  let adjustments = 0;
  let closingStock = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const txFilterStaffId = params.filters?.staffId || undefined;
  const txFilterType =
    params.filters?.transactionType && params.filters.transactionType !== 'all'
      ? params.filters.transactionType
      : undefined;

  const periodChartTxs: Array<{
    transactionDate: string;
    transactionType: string;
    quantity: number;
  }> = [];

  for (const item of catalogueItems) {
    const allTxs = params.txByVariantDesc.get(item.variant.id) ?? [];
    const periodSummary = computePeriodLedgerSummary(allTxs, startIso, endIso);
    const cumulativeSummary = computePeriodLedgerSummary(
      allTxs,
      undefined,
      endIso
    );
    const refAtClosing = computeStockReferenceQuantity(
      allTxs,
      item.variant.reorderQuantity,
      endIso
    );
    const resolvedAtClosing = resolvePercentThresholds(
      item.variant.minStockThreshold,
      item.variant.criticalStockThreshold,
      refAtClosing
    );
    const remainingPctAtClosing = computeRemainingStockPercent(
      periodSummary.closingQuantity,
      refAtClosing
    );

    const statusAtClosing = computeStockStatus(
      periodSummary.closingQuantity,
      resolvedAtClosing.effectiveMinQuantity,
      resolvedAtClosing.effectiveCriticalQuantity,
      item.variant.isActive && item.productType.isActive && item.category.isActive
    );

    if (params.filters?.stockStatus && params.filters.stockStatus !== 'all') {
      if (params.filters.stockStatus === 'low_stock') {
        if (statusAtClosing !== 'low_stock' && statusAtClosing !== 'critical') {
          continue;
        }
      } else if (statusAtClosing !== params.filters.stockStatus) {
        continue;
      }
    }

    const itemPeriodTxs = allTxs.filter((tx) => {
      const ms = Date.parse(tx.transactionDate);
      if (ms < startMs || ms > endMs) return false;
      if (txFilterStaffId && tx.performedBy !== txFilterStaffId) return false;
      if (txFilterType && tx.transactionType !== txFilterType) return false;
      return true;
    });

    if ((txFilterStaffId || txFilterType) && itemPeriodTxs.length === 0) {
      continue;
    }

    let rowReceived = periodSummary.stockReceived;
    let rowUsed = periodSummary.stockIssued;
    let rowAdjustments = periodSummary.netAdjustments;
    if (txFilterStaffId || txFilterType) {
      rowReceived = 0;
      rowUsed = 0;
      rowAdjustments = 0;
      for (const tx of itemPeriodTxs) {
        if (tx.transactionType === 'opening' || tx.transactionType === 'stock_in') {
          rowReceived = roundQty(rowReceived + tx.quantity);
        } else if (tx.transactionType === 'stock_out') {
          rowUsed = roundQty(rowUsed + tx.quantity);
        } else {
          rowAdjustments = roundQty(rowAdjustments + tx.signedQuantity);
        }
      }
    }

    openingStock = roundQty(openingStock + periodSummary.openingQuantity);
    received = roundQty(received + rowReceived);
    used = roundQty(used + rowUsed);
    adjustments = roundQty(adjustments + rowAdjustments);
    closingStock = roundQty(closingStock + periodSummary.closingQuantity);

    if (statusAtClosing === 'low_stock' || statusAtClosing === 'critical') {
      lowStockCount += 1;
    } else if (statusAtClosing === 'out_of_stock') {
      outOfStockCount += 1;
    }

    const uSummary = unitMap.get(item.variant.unitCode) ?? {
      unitCode: item.variant.unitCode,
      variantCount: 0,
      openingStock: 0,
      received: 0,
      used: 0,
      adjustments: 0,
      closingStock: 0,
    };
    uSummary.variantCount += 1;
    uSummary.openingStock = roundQty(
      uSummary.openingStock + periodSummary.openingQuantity
    );
    uSummary.received = roundQty(uSummary.received + rowReceived);
    uSummary.used = roundQty(uSummary.used + rowUsed);
    uSummary.adjustments = roundQty(uSummary.adjustments + rowAdjustments);
    uSummary.closingStock = roundQty(
      uSummary.closingStock + periodSummary.closingQuantity
    );
    unitMap.set(item.variant.unitCode, uSummary);

    rows.push({
      variantId: item.variant.id,
      sku: item.variant.sku,
      variantName: item.productType.isStandalone
        ? item.productType.name
        : item.variant.name,
      productTypeName: item.productType.name,
      categoryName: item.category.name,
      isStandalone: item.productType.isStandalone,
      unitCode: item.variant.unitCode,
      minStockThreshold: item.variant.minStockThreshold,
      stockReferenceQuantity: refAtClosing,
      effectiveMinQuantity: resolvedAtClosing.effectiveMinQuantity,
      remainingPercent: remainingPctAtClosing,
      openingStock: periodSummary.openingQuantity,
      received: rowReceived,
      used: rowUsed,
      adjustments: rowAdjustments,
      closingStock: periodSummary.closingQuantity,
      cumulativeReceived: cumulativeSummary.stockReceived,
      cumulativeUsed: cumulativeSummary.stockIssued,
      cumulativeAdjustments: cumulativeSummary.netAdjustments,
      stockStatus: statusAtClosing,
    });

    for (const tx of itemPeriodTxs) {
      periodChartTxs.push(tx);
      transactionRows.push({
        ...tx,
        sku: item.variant.sku,
        variantName: item.productType.isStandalone
          ? item.productType.name
          : item.variant.name,
        productTypeName: item.productType.name,
        categoryName: item.category.name,
        unitCode: item.variant.unitCode,
      });

      if (tx.transactionType === 'stock_in' || tx.transactionType === 'opening') {
        receivedRows.push({
          id: tx.id,
          date: tx.transactionDate,
          categoryName: item.category.name,
          productTypeName: item.productType.name,
          variantName: item.productType.isStandalone
            ? item.productType.name
            : item.variant.name,
          sku: item.variant.sku,
          quantity: tx.quantity,
          unitCode: item.variant.unitCode,
          supplierName: tx.supplierName ?? null,
          performedByName: tx.performedByName,
          referenceNumber: tx.referenceNumber,
          notes: tx.notes,
        });
      } else if (tx.transactionType === 'stock_out') {
        usedRows.push({
          id: tx.id,
          date: tx.transactionDate,
          categoryName: item.category.name,
          productTypeName: item.productType.name,
          variantName: item.productType.isStandalone
            ? item.productType.name
            : item.variant.name,
          sku: item.variant.sku,
          quantity: tx.quantity,
          unitCode: item.variant.unitCode,
          reason: tx.reason,
          performedByName: tx.performedByName,
          referenceNumber: tx.referenceNumber,
          notes: tx.notes,
        });
      }

      const staffEntry = staffAccumMap.get(tx.performedBy);
      if (staffEntry) {
        if (tx.transactionType === 'stock_in' || tx.transactionType === 'opening') {
          staffEntry.receiptsCount += 1;
          staffEntry.receivedByUnit.set(
            item.variant.unitCode,
            roundQty(
              (staffEntry.receivedByUnit.get(item.variant.unitCode) ?? 0) +
                tx.quantity
            )
          );
        } else if (tx.transactionType === 'stock_out') {
          staffEntry.issuesCount += 1;
          staffEntry.usedByUnit.set(
            item.variant.unitCode,
            roundQty(
              (staffEntry.usedByUnit.get(item.variant.unitCode) ?? 0) + tx.quantity
            )
          );
        } else {
          staffEntry.adjustmentsCount += 1;
        }
        if (!staffEntry.lastActivityAt || tx.transactionDate > staffEntry.lastActivityAt) {
          staffEntry.lastActivityAt = tx.transactionDate;
        }
      }
    }
  }

  receivedRows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  usedRows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  transactionRows.sort(
    (a, b) =>
      Date.parse(b.transactionDate) - Date.parse(a.transactionDate) ||
      Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  const staffRows: ReportStaffRow[] = Array.from(staffAccumMap.values())
    .filter((s) => !txFilterStaffId || s.staff.id === txFilterStaffId)
    .map((s) => ({
      staffId: s.staff.id,
      staffName: s.staff.fullName,
      role: s.staff.role,
      receiptsCount: s.receiptsCount,
      issuesCount: s.issuesCount,
      adjustmentsCount: s.adjustmentsCount,
      receivedByUnit: Array.from(s.receivedByUnit.entries()).map(
        ([unitCode, quantity]) => ({ unitCode, quantity })
      ),
      usedByUnit: Array.from(s.usedByUnit.entries()).map(
        ([unitCode, quantity]) => ({ unitCode, quantity })
      ),
      lastActivityAt: s.lastActivityAt,
    }));

  const chartPreset: DateFilterPreset =
    params.preset === 'this_year' ||
    params.preset === 'last_year' ||
    params.preset === 'last_3_months'
      ? 'this_year'
      : 'this_month';

  const chart = buildMovementBucketsFromTxs(
    periodChartTxs,
    chartPreset,
    startIso,
    endIso
  );

  const unitSummaries = Array.from(unitMap.values()).sort(
    (a, b) => b.variantCount - a.variantCount
  );

  return {
    environment: params.environment,
    reportType: params.reportType,
    dateRange: { preset: params.preset, startIso, endIso, label },
    summary: {
      totalUniqueItems: rows.length,
      lowStockCount,
      outOfStockCount,
      unitSummaries,
    },
    totals: {
      openingStock,
      received,
      used,
      adjustments,
      closingStock,
    },
    chart,
    rows,
    receivedRows,
    usedRows,
    staffRows,
    transactionRows,
  };
}
