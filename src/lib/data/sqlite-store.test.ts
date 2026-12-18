import { describe, expect, it } from 'vitest';
import {
  computePeriodLedgerSummary,
  verifyRunningBalances,
} from '@/lib/ledger/calculator';
import { InventorySqliteStore, LedgerOperationError } from '@/lib/data/sqlite-store';

describe('InventorySqliteStore Atomic Ledger & Demo/Production Isolation', () => {
  it('validates every demo variant ledger chain and Closing = Opening + Received - Issued + Net Adjustments', () => {
    const store = new InventorySqliteStore(':memory:');
    const items = store.listCatalogueItems('demo', true);
    expect(items.length).toBeGreaterThanOrEqual(20);

    for (const item of items) {
      const detail = store.getVariantDetail(item.variant.id, 'demo');
      expect(detail).not.toBeNull();
      if (!detail) continue;

      const chain = verifyRunningBalances(detail.transactions);
      expect(chain.valid).toBe(true);
      expect(chain.finalBalance).toBe(item.currentQuantity);

      const summary = computePeriodLedgerSummary(detail.transactions);
      expect(summary.closingQuantity).toBe(item.currentQuantity);
    }
  });

  it('strictly isolates Demo data from Production records and preserves Production on Demo reset', () => {
    const store = new InventorySqliteStore(':memory:');

    // Production starts completely empty
    expect(store.listCatalogueItems('production', true)).toHaveLength(0);
    expect(store.listCategories('production', true)).toHaveLength(0);

    // Create real Production hierarchy & variant
    const prodCat = store.createCategory(
      { name: 'Production Cards' },
      'production',
      'administrator'
    );
    const prodType = store.createProductType(
      { categoryId: prodCat.id, name: 'NFC Production' },
      'production',
      'administrator'
    );
    const prodVariant = store.createVariant(
      {
        productTypeId: prodType.id,
        name: 'Eggshell',
        sku: 'PROD-NFC-EGG',
        unitCode: 'pieces',
        minStockThreshold: 20,
        reorderQuantity: 500,
        openingQuantity: 250,
      },
      'production',
      'administrator'
    );

    expect(store.listCatalogueItems('production', true)).toHaveLength(1);
    const demoCountBefore = store.listCatalogueItems('demo', true).length;

    // Reset Demo Sandbox must NEVER affect Production records
    store.resetDemoSandbox();
    expect(store.listCatalogueItems('demo', true)).toHaveLength(demoCountBefore);

    const prodDetail = store.getVariantDetail(prodVariant.id, 'production');
    expect(prodDetail?.currentQuantity).toBe(250);
  });

  it('enforces negative stock guard, whole-unit validation, and FEFO batch allocation', () => {
    const store = new InventorySqliteStore(':memory:');

    const cat = store.createCategory({ name: 'Special Inks' }, 'production', 'administrator');
    const pt = store.createProductType(
      { categoryId: cat.id, name: 'UV Batch Inks' },
      'production',
      'administrator'
    );
    const inkVar = store.createVariant(
      {
        productTypeId: pt.id,
        name: 'Magenta 1L',
        sku: 'INK-MAG-1L',
        unitCode: 'bottles',
        minStockThreshold: 20,
        reorderQuantity: 10,
        trackBatches: true,
        trackExpiry: true,
        allocationStrategy: 'FEFO',
      },
      'production',
      'inventory_manager'
    );

    // Missing batch fails on batch-tracked variant
    expect(() =>
      store.recordStockIn(
        {
          variantId: inkVar.id,
          quantity: 5,
          receivedDate: '2026-11-01',
          performedBy: 'staff-mgr-1',
        },
        'production',
        'inventory_manager'
      )
    ).toThrowError(LedgerOperationError);

    // Receive Batch B (later expiry) then Batch A (earlier expiry)
    store.recordStockIn(
      {
        variantId: inkVar.id,
        quantity: 6,
        receivedDate: '2026-11-01',
        batchNumber: 'LOT-LATER',
        expiryDate: '2027-08-01',
        performedBy: 'staff-mgr-1',
      },
      'production',
      'inventory_manager'
    );

    store.recordStockIn(
      {
        variantId: inkVar.id,
        quantity: 4,
        receivedDate: '2026-11-10',
        batchNumber: 'LOT-SOONER',
        expiryDate: '2027-02-01',
        performedBy: 'staff-mgr-1',
      },
      'production',
      'inventory_manager'
    );

    // Fractional quantity rejected for bottles
    expect(() =>
      store.recordStockOut(
        {
          variantId: inkVar.id,
          quantity: 1.5,
          reason: 'Production / Printing',
          issuedDate: '2026-11-15',
          performedBy: 'staff-off-1',
        },
        'production',
        'store_officer'
      )
    ).toThrowError(/whole number/i);

    // Negative stock guard blocks issuing 15 when 10 available
    expect(() =>
      store.recordStockOut(
        {
          variantId: inkVar.id,
          quantity: 15,
          reason: 'Production / Printing',
          issuedDate: '2026-11-15',
          performedBy: 'staff-off-1',
        },
        'production',
        'store_officer'
      )
    ).toThrowError(/negative stock is disabled/i);

    // Issue 6 bottles -> FEFO consumes all 4 of LOT-SOONER first, then 2 of LOT-LATER
    const txs = store.recordStockOut(
      {
        variantId: inkVar.id,
        quantity: 6,
        reason: 'Production / Printing',
        departmentOrProject: 'UV Line 1',
        recipientName: 'Operator B',
        issuedDate: '2026-11-15',
        performedBy: 'staff-off-1',
      },
      'production',
      'store_officer'
    );

    expect(txs).toHaveLength(2);
    const detail = store.getVariantDetail(inkVar.id, 'production');
    expect(detail?.currentQuantity).toBe(4);
    expect(detail?.batches.find((b) => b.batchNumber === 'LOT-SOONER')?.remainingQuantity).toBe(0);
    expect(detail?.batches.find((b) => b.batchNumber === 'LOT-LATER')?.remainingQuantity).toBe(4);
    expect(verifyRunningBalances(detail?.transactions ?? []).valid).toBe(true);
  });

  it('blocks unauthorized roles at data layer', () => {
    const store = new InventorySqliteStore(':memory:');
    const demoItem = store.listCatalogueItems('demo', false)[0];

    expect(() =>
      store.recordStockIn(
        {
          variantId: demoItem.variant.id,
          quantity: 10,
          receivedDate: '2026-12-01',
          performedBy: 'staff-mgmt-1',
        },
        'demo',
        'management'
      )
    ).toThrowError(/not authorized/i);

    expect(() =>
      store.createCategory({ name: 'Unauthorized Cat' }, 'demo', 'store_officer')
    ).toThrowError(/Administrator|Inventory Manager/i);
  });

  it('prevents adjustments or reversals by non-administrators and validates ledger math', () => {
    const store = new InventorySqliteStore(':memory:');
    const target = store.listCatalogueItems('demo', false)[0];

    expect(() =>
      store.recordAdjustment(
        {
          variantId: target.variant.id,
          direction: 'increase',
          quantity: 10,
          reason: 'Test',
          performedBy: 'staff-mgr-1',
        },
        'demo',
        'inventory_manager'
      )
    ).toThrowError(/Administrators/i);

    const adj = store.recordAdjustment(
      {
        variantId: target.variant.id,
        direction: 'increase',
        quantity: 25,
        reason: 'Physical audit count',
        performedBy: 'staff-admin-1',
      },
      'demo',
      'administrator'
    );
    expect(adj.balanceAfter).toBe(target.currentQuantity + 25);

    const detail = store.getVariantDetail(target.variant.id, 'demo');
    expect(verifyRunningBalances(detail?.transactions ?? []).valid).toBe(true);
    expect(detail?.ledgerSummary.closingQuantity).toBe(target.currentQuantity + 25);
  });

  it('triggers low_stock and critical status at percentage thresholds and rejects invalid >100% inputs', () => {
    const store = new InventorySqliteStore(':memory:');
    const { variant } = store.createQuickItem(
      {
        newCategoryName: 'Threshold Test',
        productTypeName: 'PVC Blank',
        isStandalone: true,
        unitCode: 'pieces',
        minStockThreshold: 20,
        openingQuantity: 500,
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );

    const startItem = store.getVariantDetail(variant.id, 'production');
    expect(startItem?.effectiveMinQuantity).toBe(100);
    expect(startItem?.remainingPercent).toBe(100);
    expect(startItem?.stockStatus).toBe('healthy');

    // Issue 400 => 100 left (20% of 500) -> low_stock
    store.recordStockOut(
      {
        variantId: variant.id,
        quantity: 400,
        reason: 'Production / Printing',
        issuedDate: '2026-12-09',
        performedBy: 'staff-off-1',
      },
      'production',
      'store_officer'
    );
    const lowItem = store.getVariantDetail(variant.id, 'production');
    expect(lowItem?.remainingPercent).toBe(20);
    expect(lowItem?.stockStatus).toBe('low_stock');

    // Issue 75 => 25 left (5% of 500) -> critical
    store.recordStockOut(
      {
        variantId: variant.id,
        quantity: 75,
        reason: 'Production / Printing',
        issuedDate: '2026-12-09',
        performedBy: 'staff-off-1',
      },
      'production',
      'store_officer'
    );
    const critItem = store.getVariantDetail(variant.id, 'production');
    expect(critItem?.remainingPercent).toBe(5);
    expect(critItem?.stockStatus).toBe('critical');

    expect(() =>
      store.updateVariant(variant.id, { minStockThreshold: 120 }, 'production', 'administrator')
    ).toThrowError(/0 and 100/i);
  });

  it('uses writable tmpdir path on serverless Vercel runtime and falls back to :memory: if unwritable', () => {
    const prevVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    try {
      const vercelStore = new InventorySqliteStore();
      expect(vercelStore.dbPath).toContain('xtremecardz-inventory');
      expect(vercelStore.listStaff().length).toBeGreaterThanOrEqual(4);
      expect(vercelStore.listCatalogueItems('demo').length).toBeGreaterThanOrEqual(50);
    } finally {
      if (prevVercel === undefined) {
        delete process.env.VERCEL;
      } else {
        process.env.VERCEL = prevVercel;
      }
    }

    const fallbackStore = new InventorySqliteStore('\0invalid-unwritable-path');
    expect(fallbackStore.listStaff().length).toBeGreaterThanOrEqual(4);
    const admin = fallbackStore.listStaff().find((m) => m.id === 'staff-admin-1');
    expect(admin?.fullName).toBe('FRIDAY');
    expect(admin?.email).toBe('omoleghiefriday31@gmail.com');
    expect(admin?.phone).toBe('07081041603');
    expect(fallbackStore.listStaff().some((m) => m.id === 'staff-off-2')).toBe(false);
    const mgr = fallbackStore.listStaff().find((m) => m.id === 'staff-mgr-1');
    expect(mgr?.fullName).toBe('Favour');
    expect(mgr?.email).toBe('ifeoluwamichael448@gmail.com');
    expect(mgr?.phone).toBe('09064373491');
    const mgmt = fallbackStore.listStaff().find((m) => m.id === 'staff-mgmt-1');
    expect(mgmt?.fullName).toBe('Mr Paul');
    expect(mgmt?.role).toBe('management');
    const loveOfficer = fallbackStore.listStaff().find((m) => m.id === 'staff-off-1');
    expect(loveOfficer?.fullName).toBe('LOVE');
    expect(loveOfficer?.email).toBe('loveolaoye2@gmail.com');
    expect(loveOfficer?.phone).toBe('+234 814 970 6739');
    expect(loveOfficer?.role).toBe('store_officer');
  });

  it('enforces personal 4-digit PINs per member and restricts PIN updates to Administrator', () => {
    const store = new InventorySqliteStore(':memory:');

    const assignedPins: Record<string, string> = {
      'staff-admin-1': '2288', // FRIDAY
      'staff-mgr-1': '2211',   // Favour
      'staff-off-1': '2266',   // LOVE
      'staff-mgmt-1': '2244',  // Mr Paul
    };

    // Assigned personal PINs work for every active team member initially, and wrong PINs fail
    for (const member of store.listStaff()) {
      expect(member.hasCustomPin).toBe(false);
      const expectedPin = assignedPins[member.id];
      expect(expectedPin).toBeDefined();
      expect(store.verifyStaffPin(member.id, expectedPin).ok).toBe(true);
      expect(store.verifyStaffPin(member.id, '1234').ok).toBe(false);
      expect(store.verifyStaffPin(member.id, '9999').ok).toBe(false);
    }

    // Portal separation: LOVE (Admin Login) cannot sign in via Staff Login and Mr Paul cannot sign in via Admin Login
    expect(store.verifyStaffPin('staff-off-1', '2266', 'admin').ok).toBe(true);
    expect(store.verifyStaffPin('staff-off-1', '2266', 'staff')).toMatchObject({
      ok: false,
      reason: 'wrong_portal',
    });
    expect(store.verifyStaffPin('staff-mgmt-1', '2244', 'staff').ok).toBe(true);
    expect(store.verifyStaffPin('staff-mgmt-1', '2244', 'admin')).toMatchObject({
      ok: false,
      reason: 'wrong_portal',
    });

    // Non-administrator roles cannot set team PINs
    expect(() =>
      store.setStaffPin('staff-mgmt-1', '4321', 'inventory_manager')
    ).toThrowError(/Only administrators/i);
    expect(() =>
      store.setStaffPin('staff-mgmt-1', '4321', 'management')
    ).toThrowError(/Only administrators/i);

    // Invalid PIN format rejected
    expect(() =>
      store.setStaffPin('staff-mgmt-1', '12', 'administrator')
    ).toThrowError(/4 digits/i);

    // Administrator sets custom PIN for Mr Paul & LOVE independently
    const updatedPaul = store.setStaffPin('staff-mgmt-1', '4821', 'administrator');
    expect(updatedPaul.hasCustomPin).toBe(true);
    expect(store.verifyStaffPin('staff-mgmt-1', '2244').ok).toBe(false);
    expect(store.verifyStaffPin('staff-mgmt-1', '4821').ok).toBe(true);
    expect(store.verifyStaffPin('staff-off-1', '2266').ok).toBe(true);

    // Resetting PIN restores assigned PIN 2244
    const resetPaul = store.setStaffPin('staff-mgmt-1', null, 'administrator');
    expect(resetPaul.hasCustomPin).toBe(false);
    expect(store.verifyStaffPin('staff-mgmt-1', '2244').ok).toBe(true);
    expect(store.verifyStaffPin('staff-mgmt-1', '4821').ok).toBe(false);
  });
});
