import { describe, expect, it } from 'vitest';
import {
  buildCatalogueViewItem,
  computeDashboardOverviewFromRecords,
  computeReportSummaryFromRecords,
  deterministicUuid,
  generateUniqueSkuFromSet,
} from '@/lib/data/store-analytics';
import { getStorageBackendMode } from '@/lib/data/store';
import {
  resolveSupabaseServerConfig,
  SupabaseInventoryStore,
} from '@/lib/data/supabase-store';
import type { Category, ProductType, StaffMember, StockTransaction, Variant } from '@/lib/types/inventory';

describe('Shared Store Analytics & Supabase Bridge Helpers', () => {
  it('generates valid deterministic RFC-shaped UUIDs for legacy SQLite IDs', () => {
    const a = deterministicUuid('staff', 'staff-admin-1');
    const b = deterministicUuid('staff', 'staff-admin-1');
    const c = deterministicUuid('cat', 'cat-801bb5df');
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(c).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(c);
  });

  it('generates non-colliding unique SKU candidates', () => {
    const existing = new Set(['CAR-RFID-CLA', 'CAR-RFID-CLA-2']);
    expect(generateUniqueSkuFromSet('CARD', 'RFID', 'Classic Lustre', existing)).toBe(
      'CAR-RFID-CLA-3'
    );
  });

  it('computes dashboard and period report figures from transaction records', () => {
    const cat: Category = {
      id: 'cat-1',
      name: 'CARD',
      slug: 'card',
      description: null,
      customFieldSchema: [],
      sortOrder: 1,
      isActive: true,
      isDemo: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const pt: ProductType = {
      id: 'pt-1',
      categoryId: cat.id,
      name: 'RFID',
      slug: 'rfid',
      description: null,
      isStandalone: false,
      isActive: true,
      isDemo: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const variant: Variant = {
      id: 'var-1',
      productTypeId: pt.id,
      name: 'Classic Lustre',
      sku: 'CAR-RFID-CLA',
      unitCode: 'pieces',
      minStockThreshold: 10,
      criticalStockThreshold: 5,
      reorderQuantity: 2680,
      trackBatches: false,
      trackExpiry: false,
      allocationStrategy: 'NONE',
      customAttributes: {},
      isActive: true,
      isDemo: false,
      createdAt: '2026-12-11T15:00:00.000Z',
      updatedAt: '2026-12-11T15:00:00.000Z',
    };

    const txOpen: StockTransaction = {
      id: 'tx-1',
      referenceNumber: 'TX-OPN-20261211-01',
      variantId: variant.id,
      batchId: null,
      transactionType: 'opening',
      quantity: 1000,
      signedQuantity: 1000,
      balanceBefore: 0,
      balanceAfter: 1000,
      transactionDate: '2026-12-11T15:21:32.068Z',
      supplierId: null,
      reason: 'Opening Stock Balance',
      departmentOrProject: null,
      recipientName: null,
      notes: null,
      performedBy: 'staff-admin-1',
      performedByName: 'FRIDAY',
      approvedBy: null,
      reversedTransactionId: null,
      isReversed: false,
      isDemo: false,
      createdAt: '2026-12-11T15:21:32.068Z',
    };

    const txOut: StockTransaction = {
      ...txOpen,
      id: 'tx-2',
      referenceNumber: 'TX-OUT-20261212-01',
      transactionType: 'stock_out',
      quantity: 150,
      signedQuantity: -150,
      balanceBefore: 1000,
      balanceAfter: 850,
      transactionDate: '2026-12-12T10:00:00.000Z',
      reason: 'Print order',
      createdAt: '2026-12-12T10:00:00.000Z',
    };

    const item = buildCatalogueViewItem({
      variant,
      productType: pt,
      category: cat,
      currentQuantity: 850,
      totalReceived: 1000,
      totalIssued: 150,
      netAdjustments: 0,
      lastTransactionAt: txOut.transactionDate,
      activeBatchCount: 0,
      nearestExpiryDate: null,
      txsAsc: [txOpen, txOut],
    });

    expect(item.stockReferenceQuantity).toBe(1000);
    expect(item.effectiveMinQuantity).toBe(100);
    expect(item.remainingPercent).toBe(85);
    expect(item.stockStatus).toBe('healthy');

    const byVariantDesc = new Map([[variant.id, [txOut, txOpen]]]);
    const staff: StaffMember[] = [
      {
        id: 'staff-admin-1',
        fullName: 'FRIDAY',
        email: 'friday@test.internal',
        role: 'administrator',
        department: 'Ops',
        isActive: true,
      },
    ];

    const overview = computeDashboardOverviewFromRecords({
      environment: 'production',
      preset: 'custom',
      customStart: '2026-12-01',
      customEnd: '2026-12-31',
      activeItems: [item],
      allCategoriesCount: 1,
      allTransactionsDesc: [
        {
          ...txOut,
          sku: variant.sku,
          variantName: variant.name,
          productTypeName: pt.name,
          categoryName: cat.name,
          unitCode: variant.unitCode,
        },
        {
          ...txOpen,
          sku: variant.sku,
          variantName: variant.name,
          productTypeName: pt.name,
          categoryName: cat.name,
          unitCode: variant.unitCode,
        },
      ],
      txByVariantDesc: byVariantDesc,
    });

    expect(overview.kpis.totalUnitsInStore).toBe(850);
    expect(overview.kpis.stockReceivedInPeriod).toBe(1000);
    expect(overview.kpis.stockIssuedInPeriod).toBe(150);

    const report = computeReportSummaryFromRecords({
      environment: 'production',
      preset: 'custom',
      customStart: '2026-12-12',
      customEnd: '2026-12-12',
      reportType: 'stock_usage',
      allCatalogueItems: [item],
      staffList: staff,
      txByVariantDesc: byVariantDesc,
    });

    expect(report.totals.openingStock).toBe(1000);
    expect(report.totals.used).toBe(150);
    expect(report.totals.closingStock).toBe(850);
    expect(getStorageBackendMode()).toBe('sqlite');
  });

  it('resolves both NEXT_PUBLIC_SUPABASE_URL and Vercel Marketplace SUPABASE_URL env vars', () => {
    const prevPub = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevUrl = process.env.SUPABASE_URL;
    const prevSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevSec = process.env.SUPABASE_SECRET_KEY;

    try {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      process.env.SUPABASE_URL = 'https://example.supabase.co';
      process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
      expect(resolveSupabaseServerConfig()).toEqual({
        url: 'https://example.supabase.co',
        serviceRoleKey: 'sb_secret_test',
      });
    } finally {
      if (prevPub === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevPub;
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevSvc === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSvc;
      if (prevSec === undefined) delete process.env.SUPABASE_SECRET_KEY;
      else process.env.SUPABASE_SECRET_KEY = prevSec;
    }
  });

  it('persists and resets custom PINs automatically in Supabase fallback storage without profiles.pin_hash column', async () => {
    const profileRows = [
      {
        id: deterministicUuid('staff', 'staff-admin-1'),
        legacy_id: 'staff-admin-1',
        full_name: 'FRIDAY',
        email: 'omoleghiefriday31@gmail.com',
        phone: '07081041603',
        role: 'administrator',
        department: 'Operations & Governance',
        is_active: true,
      },
      {
        id: deterministicUuid('staff', 'staff-mgr-1'),
        legacy_id: 'staff-mgr-1',
        full_name: 'Favour',
        email: 'ifeoluwamichael448@gmail.com',
        phone: '09064373491',
        role: 'inventory_manager',
        department: 'Inventory Control',
        is_active: true,
      },
    ];

    const unitsTable: Array<{
      code: string;
      label: string;
      allows_decimal: boolean;
      is_active: boolean;
    }> = [
      { code: 'pieces', label: 'Pieces', allows_decimal: false, is_active: true },
    ];

    const mockClient = {
      from(table: string) {
        if (table === 'profiles') {
          return {
            select(cols: string) {
              return {
                order() {
                  if (cols.includes('pin_hash')) {
                    return Promise.resolve({
                      data: null,
                      error: { message: 'column profiles.pin_hash does not exist' },
                    });
                  }
                  return Promise.resolve({ data: profileRows, error: null });
                },
              };
            },
          };
        }

        if (table === 'units_of_measure') {
          return {
            select() {
              const filters: { active?: boolean; likeCode?: string } = {};
              const builder = {
                eq(_col: string, val: boolean) {
                  filters.active = val;
                  return builder;
                },
                like(_col: string, pattern: string) {
                  filters.likeCode = pattern.replace(/%$/, '');
                  return builder;
                },
                order() {
                  const rows = unitsTable.filter(
                    (u) => filters.active === undefined || u.is_active === filters.active
                  );
                  return Promise.resolve({ data: rows, error: null });
                },
                then(resolve: (v: { data: typeof unitsTable; error: null }) => void) {
                  const rows = unitsTable.filter(
                    (u) =>
                      (filters.active === undefined || u.is_active === filters.active) &&
                      (!filters.likeCode || u.code.startsWith(filters.likeCode))
                  );
                  resolve({ data: rows, error: null });
                },
              };
              return builder;
            },
            upsert(row: (typeof unitsTable)[number]) {
              const idx = unitsTable.findIndex((u) => u.code === row.code);
              if (idx >= 0) unitsTable[idx] = row;
              else unitsTable.push(row);
              return Promise.resolve({ error: null });
            },
            delete() {
              return {
                eq(_col: string, code: string) {
                  const idx = unitsTable.findIndex((u) => u.code === code);
                  if (idx >= 0) unitsTable.splice(idx, 1);
                  return Promise.resolve({ error: null });
                },
              };
            },
          };
        }

        throw new Error(`Unexpected table ${table}`);
      },
    };

    const store = new SupabaseInventoryStore(mockClient as never);
    expect(await store.isPinStorageReady()).toBe(true);

    // Assigned PIN 2211 works initially for Favour
    expect((await store.verifyStaffPin('staff-mgr-1', '2211')).ok).toBe(true);
    expect((await store.verifyStaffPin('staff-mgr-1', '1234')).ok).toBe(false);

    // Administrator updates Favour's PIN cleanly without profiles.pin_hash
    const updated = await store.setStaffPin('staff-mgr-1', '5577', 'administrator');
    expect(updated.hasCustomPin).toBe(true);
    expect((await store.verifyStaffPin('staff-mgr-1', '5577')).ok).toBe(true);
    expect((await store.verifyStaffPin('staff-mgr-1', '2211')).ok).toBe(false);

    // Hidden __pin row must never leak into active unit lists
    const visibleUnits = await store.listUnits();
    expect(visibleUnits.map((u) => u.code)).toEqual(['pieces']);

    // Resetting restores Favour's assigned 2211 PIN
    const reset = await store.setStaffPin('staff-mgr-1', null, 'administrator');
    expect(reset.hasCustomPin).toBe(false);
    expect((await store.verifyStaffPin('staff-mgr-1', '2211')).ok).toBe(true);
  });
});
