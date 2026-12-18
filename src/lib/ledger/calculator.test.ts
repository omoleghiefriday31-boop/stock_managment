import { describe, expect, it } from 'vitest';
import {
  allocateBatchesForIssue,
  computePeriodLedgerSummary,
  computeRemainingStockPercent,
  computeStockReferenceQuantity,
  computeStockStatus,
  convertUnitThresholdToPercent,
  estimateDaysRemaining,
  resolvePercentThresholds,
  roundQty,
  verifyRunningBalances,
} from '@/lib/ledger/calculator';
import { canAccessPage, canRolePerform, isAdminPortalMember } from '@/lib/ledger/permissions';
import { resolveReportDateRange } from '@/lib/ledger/date-ranges';
import { buildReportFilename } from '@/lib/reports/export-helpers';
import type { Batch, ReportDatePreset, StockTransaction } from '@/lib/types/inventory';

function makeTx(
  partial: Partial<StockTransaction> & {
    referenceNumber: string;
    transactionType: StockTransaction['transactionType'];
    quantity: number;
    signedQuantity: number;
    balanceBefore: number;
    balanceAfter: number;
    transactionDate: string;
  }
): StockTransaction {
  return {
    id: partial.id ?? partial.referenceNumber,
    referenceNumber: partial.referenceNumber,
    variantId: partial.variantId ?? 'var-1',
    batchId: partial.batchId ?? null,
    transactionType: partial.transactionType,
    quantity: partial.quantity,
    signedQuantity: partial.signedQuantity,
    balanceBefore: partial.balanceBefore,
    balanceAfter: partial.balanceAfter,
    transactionDate: partial.transactionDate,
    supplierId: null,
    reason: partial.reason ?? null,
    departmentOrProject: null,
    recipientName: null,
    notes: null,
    performedBy: 'user-1',
    performedByName: 'FRIDAY',
    approvedBy: null,
    reversedTransactionId: null,
    isDemo: true,
    createdAt: partial.createdAt ?? partial.transactionDate,
  };
}

describe('Stock Ledger Calculation Engine', () => {
  it('enforces Closing = Opening + Received - Issued + Net Adjustments across date boundaries', () => {
    const txs: StockTransaction[] = [
      // Before November -> belongs to Opening Stock of November
      makeTx({
        referenceNumber: 'TX-OPN-001',
        transactionType: 'opening',
        quantity: 500,
        signedQuantity: 500,
        balanceBefore: 0,
        balanceAfter: 500,
        transactionDate: '2026-10-15T09:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-OUT-001',
        transactionType: 'stock_out',
        quantity: 120,
        signedQuantity: -120,
        balanceBefore: 500,
        balanceAfter: 380,
        transactionDate: '2026-10-25T14:00:00.000Z',
      }),
      // Inside November window
      makeTx({
        referenceNumber: 'TX-IN-002',
        transactionType: 'stock_in',
        quantity: 300,
        signedQuantity: 300,
        balanceBefore: 380,
        balanceAfter: 680,
        transactionDate: '2026-11-05T10:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-OUT-003',
        transactionType: 'stock_out',
        quantity: 210,
        signedQuantity: -210,
        balanceBefore: 680,
        balanceAfter: 470,
        transactionDate: '2026-11-12T15:30:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-ADJ-004',
        transactionType: 'adjustment_out',
        quantity: 15,
        signedQuantity: -15,
        balanceBefore: 470,
        balanceAfter: 455,
        transactionDate: '2026-11-20T11:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-REV-005',
        transactionType: 'reversal',
        quantity: 10,
        signedQuantity: 10,
        balanceBefore: 455,
        balanceAfter: 465,
        transactionDate: '2026-11-28T16:00:00.000Z',
      }),
      // After November -> excluded from historical November snapshot
      makeTx({
        referenceNumber: 'TX-IN-006',
        transactionType: 'stock_in',
        quantity: 200,
        signedQuantity: 200,
        balanceBefore: 465,
        balanceAfter: 665,
        transactionDate: '2026-12-03T09:00:00.000Z',
      }),
    ];

    const novSummary = computePeriodLedgerSummary(
      txs,
      '2026-11-01T00:00:00.000Z',
      '2026-11-30T23:59:59.999Z'
    );

    expect(novSummary.openingQuantity).toBe(380);
    expect(novSummary.stockReceived).toBe(300);
    expect(novSummary.stockIssued).toBe(210);
    expect(novSummary.netAdjustments).toBe(-5); // -15 adjustment_out + 10 reversal
    expect(novSummary.closingQuantity).toBe(465);
    expect(
      roundQty(
        novSummary.openingQuantity +
          novSummary.stockReceived -
          novSummary.stockIssued +
          novSummary.netAdjustments
      )
    ).toBe(novSummary.closingQuantity);

    // Chain verification across all transactions
    const chain = verifyRunningBalances(txs);
    expect(chain.valid).toBe(true);
    expect(chain.errors).toEqual([]);
    expect(chain.finalBalance).toBe(665);
  });

  it('handles floating point decimal quantities cleanly without precision drift (litres & rolls)', () => {
    const txs: StockTransaction[] = [
      makeTx({
        referenceNumber: 'TX-IN-DEC-1',
        transactionType: 'stock_in',
        quantity: 2.5,
        signedQuantity: 2.5,
        balanceBefore: 0,
        balanceAfter: 2.5,
        transactionDate: '2026-11-01T09:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-OUT-DEC-2',
        transactionType: 'stock_out',
        quantity: 0.75,
        signedQuantity: -0.75,
        balanceBefore: 2.5,
        balanceAfter: 1.75,
        transactionDate: '2026-11-02T09:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-OUT-DEC-3',
        transactionType: 'stock_out',
        quantity: 1.1,
        signedQuantity: -1.1,
        balanceBefore: 1.75,
        balanceAfter: 0.65,
        transactionDate: '2026-11-03T09:00:00.000Z',
      }),
    ];

    const summary = computePeriodLedgerSummary(txs);
    expect(summary.closingQuantity).toBe(0.65);
    expect(verifyRunningBalances(txs).valid).toBe(true);
  });

  it('detects negative stock violations or corrupted balance chains', () => {
    const broken: StockTransaction[] = [
      makeTx({
        referenceNumber: 'TX-IN-1',
        transactionType: 'stock_in',
        quantity: 50,
        signedQuantity: 50,
        balanceBefore: 0,
        balanceAfter: 50,
        transactionDate: '2026-11-01T08:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-OUT-2',
        transactionType: 'stock_out',
        quantity: 60,
        signedQuantity: -60,
        balanceBefore: 50,
        balanceAfter: -10,
        transactionDate: '2026-11-02T08:00:00.000Z',
      }),
    ];

    const check = verifyRunningBalances(broken);
    expect(check.valid).toBe(false);
    expect(check.errors.some((e) => e.includes('negative balance'))).toBe(true);
  });

  it('computes stock status thresholds accurately', () => {
    expect(computeStockStatus(0, 100, 25, true)).toBe('out_of_stock');
    expect(computeStockStatus(20, 100, 25, true)).toBe('critical');
    expect(computeStockStatus(60, 100, 25, true)).toBe('low_stock');
    expect(computeStockStatus(101, 100, 25, true)).toBe('healthy');
    expect(computeStockStatus(500, 100, 25, false)).toBe('inactive');
  });

  it('allocates batches in FEFO order and rejects insufficient batch quantities', () => {
    const batches: Batch[] = [
      {
        id: 'b-later-exp',
        variantId: 'var-ink',
        batchNumber: 'LOT-2026-B',
        supplierId: null,
        receivedDate: '2026-09-01',
        expiryDate: '2027-06-30',
        initialQuantity: 10,
        remainingQuantity: 10,
        notes: null,
        isDemo: true,
        createdAt: '2026-09-01T08:00:00.000Z',
      },
      {
        id: 'b-sooner-exp',
        variantId: 'var-ink',
        batchNumber: 'LOT-2026-A',
        supplierId: null,
        receivedDate: '2026-10-01',
        expiryDate: '2027-01-15',
        initialQuantity: 4,
        remainingQuantity: 4,
        notes: null,
        isDemo: true,
        createdAt: '2026-10-01T08:00:00.000Z',
      },
    ];

    const okResult = allocateBatchesForIssue(batches, 7, 'FEFO');
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.allocations).toEqual([
        {
          batchId: 'b-sooner-exp',
          batchNumber: 'LOT-2026-A',
          allocatedQuantity: 4,
          remainingAfter: 0,
          expiryDate: '2027-01-15',
        },
        {
          batchId: 'b-later-exp',
          batchNumber: 'LOT-2026-B',
          allocatedQuantity: 3,
          remainingAfter: 7,
          expiryDate: '2027-06-30',
        },
      ]);
    }

    const overflowResult = allocateBatchesForIssue(batches, 20, 'FEFO');
    expect(overflowResult.ok).toBe(false);
    if (!overflowResult.ok) {
      expect(overflowResult.code).toBe('INSUFFICIENT_BATCH_STOCK');
    }
  });

  it('estimates days of inventory remaining from 30-day stock-out consumption', () => {
    const now = new Date('2026-12-04T12:00:00.000Z');
    const txs: StockTransaction[] = [
      makeTx({
        referenceNumber: 'TX-OUT-A',
        transactionType: 'stock_out',
        quantity: 150,
        signedQuantity: -150,
        balanceBefore: 600,
        balanceAfter: 450,
        transactionDate: '2026-11-20T12:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-OUT-B',
        transactionType: 'stock_out',
        quantity: 150,
        signedQuantity: -150,
        balanceBefore: 450,
        balanceAfter: 300,
        transactionDate: '2026-12-01T12:00:00.000Z',
      }),
    ];

    const result = estimateDaysRemaining(txs, 300, now, 30);
    expect(result.averageDailyIssue).toBe(10); // 300 / 30
    expect(result.estimatedDays).toBe(30);
  });

  it('enforces RBAC role boundaries accurately', () => {
    expect(canRolePerform('management', 'view_dashboard')).toBe(true);
    expect(canRolePerform('management', 'record_stock_in')).toBe(false);
    expect(canRolePerform('management', 'record_stock_out')).toBe(false);

    expect(canRolePerform('store_officer', 'record_stock_in')).toBe(true);
    expect(canRolePerform('store_officer', 'record_stock_out')).toBe(true);
    expect(canRolePerform('store_officer', 'manage_catalogue')).toBe(false);
    expect(canRolePerform('store_officer', 'approve_adjustment')).toBe(false);

    expect(canRolePerform('inventory_manager', 'manage_catalogue')).toBe(true);
    expect(canRolePerform('inventory_manager', 'approve_adjustment')).toBe(false);

    expect(canRolePerform('administrator', 'approve_adjustment')).toBe(true);
    expect(canRolePerform('administrator', 'manage_users')).toBe(true);
    expect(canRolePerform('store_officer', 'view_reports')).toBe(true);
    expect(canRolePerform('store_officer', 'export_reports')).toBe(true);
    expect(canRolePerform('management', 'view_reports')).toBe(true);
    expect(canRolePerform('management', 'export_reports')).toBe(true);

    // Page-level separation for Admin Login vs Staff Login
    expect(canAccessPage('administrator', 'overview')).toBe(true);
    expect(canAccessPage('administrator', 'inventory')).toBe(true);
    expect(canAccessPage('administrator', 'movement')).toBe(true);
    expect(canAccessPage('administrator', 'reports')).toBe(true);
    expect(canAccessPage('administrator', 'staff')).toBe(true);
    expect(canAccessPage('administrator', 'settings')).toBe(true);

    expect(canAccessPage('inventory_manager', 'inventory')).toBe(true);
    expect(canAccessPage('inventory_manager', 'movement')).toBe(true);
    expect(canAccessPage('inventory_manager', 'reports')).toBe(true);
    expect(canAccessPage('inventory_manager', 'staff')).toBe(false);
    expect(canAccessPage('inventory_manager', 'settings')).toBe(false);

    expect(canAccessPage('store_officer', 'inventory')).toBe(true);
    expect(canAccessPage('store_officer', 'movement')).toBe(true);
    expect(canAccessPage('store_officer', 'reports')).toBe(true);
    expect(canAccessPage('store_officer', 'staff')).toBe(false);
    expect(canAccessPage('store_officer', 'settings')).toBe(false);

    expect(canAccessPage('management', 'overview')).toBe(true);
    expect(canAccessPage('management', 'reports')).toBe(true);
    expect(canAccessPage('management', 'inventory')).toBe(false);
    expect(canAccessPage('management', 'movement')).toBe(false);
    expect(canAccessPage('management', 'staff')).toBe(false);
    expect(canAccessPage('management', 'settings')).toBe(false);

    expect(
      isAdminPortalMember({
        id: 'staff-off-1',
        role: 'store_officer',
        email: 'loveolaoye2@gmail.com',
      })
    ).toBe(true);
    expect(
      isAdminPortalMember({
        id: 'staff-mgmt-1',
        role: 'management',
        email: 'mr.paul@xtremecardz.internal',
      })
    ).toBe(false);
  });

  it('resolves all 11 report date range presets and builds consistent export filenames', () => {
    const ref = new Date(2026, 9, 15, 14, 30, 0); // Oct 15, 2026 local time
    const presets: ReportDatePreset[] = [
      'today',
      'yesterday',
      'this_week',
      'last_week',
      'this_month',
      'last_month',
      'last_3_months',
      'this_quarter',
      'this_year',
      'last_year',
    ];

    for (const preset of presets) {
      const resolved = resolveReportDateRange(preset, null, null, ref);
      expect(resolved.preset).toBe(preset);
      expect(new Date(resolved.startIso).getTime()).toBeLessThanOrEqual(
        new Date(resolved.endIso).getTime()
      );
      expect(resolved.label.length).toBeGreaterThan(3);
    }

    const custom = resolveReportDateRange('custom', '2026-01-01', '2026-01-31', ref);
    expect(custom.preset).toBe('custom');
    expect(new Date(custom.startIso).getFullYear()).toBe(2026);
    expect(new Date(custom.startIso).getMonth()).toBe(0);
    expect(new Date(custom.endIso).getDate()).toBe(31);

    expect(buildReportFilename('stock_usage', 'Jan 1 - Jan 31, 2026', 'xlsx')).toBe(
      'Inventory_Usage_Report_Jan_1_Jan_31_2026.xlsx'
    );
    expect(buildReportFilename('annual_inventory', '2026', 'pdf')).toBe(
      'Inventory_Statement_2026.pdf'
    );
  });

  it('computes percentage-based minimum stock thresholds and replenishment cycle baselines accurately', () => {
    const txs: StockTransaction[] = [
      makeTx({
        referenceNumber: 'TX-OPN-PCT-1',
        transactionType: 'opening',
        quantity: 500,
        signedQuantity: 500,
        balanceBefore: 0,
        balanceAfter: 500,
        transactionDate: '2026-10-01T08:00:00.000Z',
      }),
      makeTx({
        referenceNumber: 'TX-OUT-PCT-1',
        transactionType: 'stock_out',
        quantity: 400,
        signedQuantity: -400,
        balanceBefore: 500,
        balanceAfter: 100,
        transactionDate: '2026-10-05T08:00:00.000Z',
      }),
    ];

    const baseline = computeStockReferenceQuantity(txs);
    expect(baseline).toBe(500);
    expect(computeRemainingStockPercent(100, baseline)).toBe(20);

    const resolved = resolvePercentThresholds(20, 0, baseline);
    expect(resolved.effectiveMinQuantity).toBe(100);
    expect(resolved.effectiveCriticalQuantity).toBe(25);
    expect(
      computeStockStatus(100, resolved.effectiveMinQuantity, resolved.effectiveCriticalQuantity, true)
    ).toBe('low_stock');
    expect(
      computeStockStatus(25, resolved.effectiveMinQuantity, resolved.effectiveCriticalQuantity, true)
    ).toBe('critical');
    expect(
      computeStockStatus(150, resolved.effectiveMinQuantity, resolved.effectiveCriticalQuantity, true)
    ).toBe('healthy');

    // Full restock after running low updates active baseline cleanly
    const withRestock: StockTransaction[] = [
      ...txs,
      makeTx({
        referenceNumber: 'TX-IN-PCT-2',
        transactionType: 'stock_in',
        quantity: 400,
        signedQuantity: 400,
        balanceBefore: 100,
        balanceAfter: 500,
        transactionDate: '2026-10-10T08:00:00.000Z',
      }),
    ];
    expect(computeStockReferenceQuantity(withRestock)).toBe(500);
    expect(computeRemainingStockPercent(500, 500)).toBe(100);

    // Proportional migration helper
    expect(convertUnitThresholdToPercent(200, 50, 800)).toEqual({
      minPercent: 25,
      criticalPercent: 6,
    });
    expect(convertUnitThresholdToPercent(50, 0, 0)).toEqual({
      minPercent: 20,
      criticalPercent: 0,
    });
  });
});
