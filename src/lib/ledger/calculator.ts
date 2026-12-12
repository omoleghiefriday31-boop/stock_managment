import type {
  AllocationStrategy,
  Batch,
  PeriodLedgerSummary,
  StockStatus,
  StockTransaction,
  TransactionType,
} from '@/lib/types/inventory';

export const DEFAULT_MIN_STOCK_PERCENT = 20;

export interface LedgerReferenceTx {
  transactionType: TransactionType;
  quantity: number;
  signedQuantity: number;
  balanceBefore: number;
  transactionDate: string;
  createdAt?: string;
}

/**
 * Round quantities cleanly to 3 decimal places to prevent floating-point drift
 * across integer (pieces, packs) and decimal (litres, rolls) units.
 */
export function roundQty(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error('Quantity must be a finite number.');
  }
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function computeEffectiveCriticalThreshold(
  minThreshold: number,
  criticalThreshold: number
): number {
  if (criticalThreshold > 0) {
    return roundQty(criticalThreshold);
  }
  if (minThreshold <= 0) {
    return 0;
  }
  return Math.max(1, Math.floor(minThreshold * 0.25));
}

export function computeStockStatus(
  currentQuantity: number,
  minThreshold: number,
  criticalThreshold: number,
  isActive: boolean
): StockStatus {
  if (!isActive) return 'inactive';
  const qty = roundQty(currentQuantity);
  if (qty <= 0) return 'out_of_stock';

  const effectiveCritical = computeEffectiveCriticalThreshold(
    minThreshold,
    criticalThreshold
  );
  if (minThreshold > 0 && qty <= effectiveCritical) return 'critical';
  if (qty <= minThreshold) return 'low_stock';
  return 'healthy';
}

/**
 * Computes the 100% active cycle stock baseline from chronological ledger transactions
 * (up to optional cutoff `endIso`). Resets the cycle baseline cleanly on significant
 * restocks after depletion while ignoring tiny rescue top-ups so shortages stay visible.
 */
export function computeStockReferenceQuantity(
  transactions: LedgerReferenceTx[],
  fallbackQuantity = 0,
  endIso?: string
): number {
  const endMs = endIso ? Date.parse(endIso) : Number.POSITIVE_INFINITY;
  const sorted = [...transactions].sort((a, b) => {
    const dt = Date.parse(a.transactionDate) - Date.parse(b.transactionDate);
    if (dt !== 0) return dt;
    return Date.parse(a.createdAt ?? a.transactionDate) - Date.parse(b.createdAt ?? b.transactionDate);
  });

  let runningBalance = 0;
  let cyclePeak = 0;

  for (const tx of sorted) {
    const txMs = Date.parse(tx.transactionDate);
    if (txMs > endMs) continue;

    const prevBalance = runningBalance;
    runningBalance = roundQty(runningBalance + tx.signedQuantity);

    if (tx.signedQuantity > 0) {
      const poolLevel = Math.max(runningBalance, tx.quantity);
      if (cyclePeak <= 0) {
        cyclePeak = poolLevel;
      } else if (
        (tx.transactionType === 'opening' || tx.transactionType === 'stock_in') &&
        (prevBalance <= 0 ||
          (prevBalance <= cyclePeak * 0.35 && tx.quantity >= cyclePeak * 0.25))
      ) {
        cyclePeak = poolLevel;
      } else {
        cyclePeak = Math.max(cyclePeak, runningBalance);
      }
    }
  }

  if (cyclePeak <= 0) {
    return roundQty(Math.max(fallbackQuantity, runningBalance, 0));
  }
  return roundQty(cyclePeak);
}

/**
 * Converts percentage-based Minimum (%) and Critical (%) settings into concrete
 * unit thresholds against the active cycle reference quantity.
 */
export function resolvePercentThresholds(
  minPercent: number,
  criticalPercent: number,
  referenceQuantity: number
): {
  minPercent: number;
  criticalPercent: number;
  effectiveMinQuantity: number;
  effectiveCriticalQuantity: number;
} {
  const clampedMin = Math.min(100, Math.max(0, roundQty(minPercent)));
  const clampedCritInput = Math.min(100, Math.max(0, roundQty(criticalPercent)));
  const effectiveCritPct =
    clampedCritInput > 0
      ? clampedMin > 0
        ? Math.min(clampedMin, clampedCritInput)
        : clampedCritInput
      : clampedMin > 0
        ? roundQty(Math.max(1, clampedMin * 0.25))
        : 0;

  if (referenceQuantity <= 0) {
    return {
      minPercent: clampedMin,
      criticalPercent: effectiveCritPct,
      effectiveMinQuantity: 0,
      effectiveCriticalQuantity: 0,
    };
  }

  return {
    minPercent: clampedMin,
    criticalPercent: effectiveCritPct,
    effectiveMinQuantity: clampedMin > 0 ? roundQty((referenceQuantity * clampedMin) / 100) : 0,
    effectiveCriticalQuantity:
      effectiveCritPct > 0 ? roundQty((referenceQuantity * effectiveCritPct) / 100) : 0,
  };
}

export function computeRemainingStockPercent(
  currentQuantity: number,
  referenceQuantity: number
): number {
  if (currentQuantity <= 0) return 0;
  if (referenceQuantity <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((currentQuantity / referenceQuantity) * 1000) / 10));
}

export function convertUnitThresholdToPercent(
  unitThreshold: number,
  unitCriticalThreshold: number,
  referenceQuantity: number,
  defaultPercent = DEFAULT_MIN_STOCK_PERCENT
): { minPercent: number; criticalPercent: number } {
  if (unitThreshold <= 0) {
    return { minPercent: 0, criticalPercent: 0 };
  }
  const minPercent =
    referenceQuantity > 0 && unitThreshold <= referenceQuantity
      ? Math.min(80, Math.max(5, Math.round((unitThreshold / referenceQuantity) * 100)))
      : defaultPercent;

  const criticalPercent =
    unitCriticalThreshold > 0 && unitThreshold > 0
      ? Math.max(1, Math.min(minPercent, Math.round((unitCriticalThreshold / unitThreshold) * minPercent)))
      : 0;

  return { minPercent, criticalPercent };
}

/**
 * Deterministic ledger calculation for any time interval [startIso, endIso].
 * Enforces the accounting identity:
 *   Closing Stock = Opening Stock + Stock Received - Stock Issued + Net Adjustments
 */
export function computePeriodLedgerSummary(
  transactions: StockTransaction[],
  startIso?: string,
  endIso?: string
): PeriodLedgerSummary {
  const startMs = startIso ? Date.parse(startIso) : Number.NEGATIVE_INFINITY;
  const endMs = endIso ? Date.parse(endIso) : Number.POSITIVE_INFINITY;

  let openingQuantity = 0;
  let stockReceived = 0;
  let stockIssued = 0;
  let netAdjustments = 0;

  const sorted = [...transactions].sort((a, b) => {
    const dt = Date.parse(a.transactionDate) - Date.parse(b.transactionDate);
    if (dt !== 0) return dt;
    return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  });

  for (const tx of sorted) {
    const txMs = Date.parse(tx.transactionDate);
    if (txMs > endMs) {
      continue;
    }

    if (txMs < startMs) {
      openingQuantity = roundQty(openingQuantity + tx.signedQuantity);
      continue;
    }

    switch (tx.transactionType) {
      case 'opening':
      case 'stock_in':
        stockReceived = roundQty(stockReceived + tx.quantity);
        break;
      case 'stock_out':
        stockIssued = roundQty(stockIssued + tx.quantity);
        break;
      case 'adjustment_in':
      case 'adjustment_out':
      case 'reversal':
        netAdjustments = roundQty(netAdjustments + tx.signedQuantity);
        break;
    }
  }

  const closingQuantity = roundQty(
    openingQuantity + stockReceived - stockIssued + netAdjustments
  );

  return {
    openingQuantity,
    stockReceived,
    stockIssued,
    netAdjustments,
    closingQuantity,
  };
}

/**
 * Validates that a variant's chronological transaction log has zero negative balances,
 * no missing chain links between consecutive transactions, and consistent signed quantities.
 */
export function verifyRunningBalances(transactions: StockTransaction[]): {
  valid: boolean;
  errors: string[];
  finalBalance: number;
} {
  const errors: string[] = [];
  const sorted = [...transactions].sort((a, b) => {
    const dt = Date.parse(a.transactionDate) - Date.parse(b.transactionDate);
    if (dt !== 0) return dt;
    const ct = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (ct !== 0) return ct;
    return a.referenceNumber.localeCompare(b.referenceNumber);
  });

  let running = 0;
  for (const tx of sorted) {
    if (tx.quantity <= 0) {
      errors.push(`${tx.referenceNumber}: quantity must be > 0`);
    }
    if (roundQty(tx.balanceBefore) !== running) {
      errors.push(
        `${tx.referenceNumber}: expected balanceBefore=${running}, got ${tx.balanceBefore}`
      );
    }
    const expectedAfter = roundQty(running + tx.signedQuantity);
    if (expectedAfter < 0) {
      errors.push(
        `${tx.referenceNumber}: negative balance detected (${expectedAfter})`
      );
    }
    if (roundQty(tx.balanceAfter) !== expectedAfter) {
      errors.push(
        `${tx.referenceNumber}: expected balanceAfter=${expectedAfter}, got ${tx.balanceAfter}`
      );
    }
    running = expectedAfter;
  }

  return {
    valid: errors.length === 0,
    errors,
    finalBalance: running,
  };
}

export interface BatchAllocationSlice {
  batchId: string;
  batchNumber: string;
  allocatedQuantity: number;
  remainingAfter: number;
  expiryDate: string | null;
}

export interface BatchAllocationResult {
  ok: true;
  allocations: BatchAllocationSlice[];
}

export interface BatchAllocationError {
  ok: false;
  code: 'INVALID_QUANTITY' | 'INSUFFICIENT_BATCH_STOCK' | 'BATCH_NOT_FOUND';
  message: string;
}

/**
 * Allocates issue quantities across available batches respecting FEFO or FIFO order,
 * or from an explicitly selected batch.
 */
export function allocateBatchesForIssue(
  batches: Batch[],
  requestedQty: number,
  strategy: AllocationStrategy,
  preferredBatchId?: string | null
): BatchAllocationResult | BatchAllocationError {
  const qty = roundQty(requestedQty);
  if (qty <= 0) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      message: 'Issue quantity must be greater than zero.',
    };
  }

  if (preferredBatchId) {
    const target = batches.find((b) => b.id === preferredBatchId);
    if (!target) {
      return {
        ok: false,
        code: 'BATCH_NOT_FOUND',
        message: 'Selected batch does not exist for this variant.',
      };
    }
    if (roundQty(target.remainingQuantity) < qty) {
      return {
        ok: false,
        code: 'INSUFFICIENT_BATCH_STOCK',
        message: `Batch ${target.batchNumber} only has ${target.remainingQuantity} available.`,
      };
    }
    return {
      ok: true,
      allocations: [
        {
          batchId: target.id,
          batchNumber: target.batchNumber,
          allocatedQuantity: qty,
          remainingAfter: roundQty(target.remainingQuantity - qty),
          expiryDate: target.expiryDate,
        },
      ],
    };
  }

  const ordered = [...batches]
    .filter((b) => roundQty(b.remainingQuantity) > 0)
    .sort((a, b) => {
      if (strategy === 'FEFO') {
        if (a.expiryDate && b.expiryDate) {
          const expDiff = Date.parse(a.expiryDate) - Date.parse(b.expiryDate);
          if (expDiff !== 0) return expDiff;
        } else if (a.expiryDate && !b.expiryDate) {
          return -1;
        } else if (!a.expiryDate && b.expiryDate) {
          return 1;
        }
      }
      const recDiff = Date.parse(a.receivedDate) - Date.parse(b.receivedDate);
      if (recDiff !== 0) return recDiff;
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    });

  let remainingToAllocate = qty;
  const allocations: BatchAllocationSlice[] = [];

  for (const batch of ordered) {
    if (remainingToAllocate <= 0) break;
    const take = Math.min(roundQty(batch.remainingQuantity), remainingToAllocate);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      allocatedQuantity: roundQty(take),
      remainingAfter: roundQty(batch.remainingQuantity - take),
      expiryDate: batch.expiryDate,
    });
    remainingToAllocate = roundQty(remainingToAllocate - take);
  }

  if (remainingToAllocate > 0) {
    const available = roundQty(qty - remainingToAllocate);
    return {
      ok: false,
      code: 'INSUFFICIENT_BATCH_STOCK',
      message: `Requested ${qty} exceeds total available batch stock (${available}).`,
    };
  }

  return { ok: true, allocations };
}

/**
 * Estimates days of inventory remaining based on average daily stock-out rate
 * across the lookback window (default 30 days).
 */
export function estimateDaysRemaining(
  transactions: StockTransaction[],
  currentQuantity: number,
  referenceNow: Date = new Date(),
  lookbackDays = 30
): { estimatedDays: number | null; averageDailyIssue: number } {
  if (currentQuantity <= 0) {
    return { estimatedDays: 0, averageDailyIssue: 0 };
  }
  const cutoffMs = referenceNow.getTime() - lookbackDays * 86_400_000;
  const nowMs = referenceNow.getTime();

  let issuedTotal = 0;
  for (const tx of transactions) {
    if (tx.transactionType !== 'stock_out') continue;
    const txMs = Date.parse(tx.transactionDate);
    if (txMs >= cutoffMs && txMs <= nowMs) {
      issuedTotal = roundQty(issuedTotal + tx.quantity);
    }
  }

  if (issuedTotal <= 0) {
    return { estimatedDays: null, averageDailyIssue: 0 };
  }

  const averageDailyIssue = Math.round((issuedTotal / lookbackDays) * 100) / 100;
  const estimatedDays =
    averageDailyIssue > 0 ? Math.max(1, Math.round(currentQuantity / averageDailyIssue)) : null;

  return { estimatedDays, averageDailyIssue };
}
