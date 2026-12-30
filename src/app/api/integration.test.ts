import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { InventorySqliteStore } from '@/lib/data/sqlite-store';

// Mock Next.js cookies/headers and use an isolated :memory: SQLite store so disk DB stays clean
const mockState = {
  env: 'demo',
  staffId: 'staff-admin-1',
};

const memStore = new InventorySqliteStore(':memory:');

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === 'inv_environment') return { value: mockState.env };
      if (name === 'inv_staff_id') return { value: mockState.staffId };
      return undefined;
    },
    getAll: () => [],
  }),
}));

vi.mock('@/lib/data/sqlite-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/data/sqlite-store')>();
  return {
    ...actual,
    getInventoryStore: () => memStore,
  };
});

import { GET as getDashboard } from '@/app/api/dashboard/route';
import { GET as getCatalogue } from '@/app/api/catalogue/route';
import { POST as postStockIn } from '@/app/api/stock/in/route';
import { POST as postStockOut } from '@/app/api/stock/out/route';
import { GET as getVariantDetail } from '@/app/api/catalogue/variants/[id]/route';
import { POST as postCategory } from '@/app/api/catalogue/categories/route';
import { POST as postProductType } from '@/app/api/catalogue/product-types/route';
import { POST as postVariant } from '@/app/api/catalogue/variants/route';
import { GET as getReports } from '@/app/api/reports/route';
import { GET as exportReportExcel } from '@/app/api/reports/export/excel/route';
import { GET as exportReportPdf } from '@/app/api/reports/export/pdf/route';
import { GET as getNotifications, POST as postNotificationRead } from '@/app/api/notifications/route';
import { GET as getTransactions } from '@/app/api/transactions/route';
import { POST as postQuickItem } from '@/app/api/catalogue/quick-item/route';
import { POST as postAdjust } from '@/app/api/stock/adjust/route';
import { POST as postReverse } from '@/app/api/stock/reverse/route';
import { POST as postSession } from '@/app/api/session/route';
import { POST as postStaffPin } from '@/app/api/staff/pin/route';
import { GET as getHealth } from '@/app/api/health/route';

describe('API Route Handlers E2E Verification', () => {
  beforeAll(async () => {
    mockState.env = 'production';
    mockState.staffId = 'staff-admin-1';

    const today = new Date().toISOString().slice(0, 10);
    const cat = memStore.createCategory({ name: 'Cards' }, 'production', 'administrator');
    const nfcPt = memStore.createProductType(
      { categoryId: cat.id, name: 'NFC Cards' },
      'production',
      'administrator'
    );
    const dualPt = memStore.createProductType(
      { categoryId: cat.id, name: 'RFID Dual Chip', isStandalone: true },
      'production',
      'administrator'
    );

    const nfcEgg = memStore.createVariant(
      {
        productTypeId: nfcPt.id,
        name: 'Egg Shell',
        sku: 'CRD-NFC-EGG',
        unitCode: 'pieces',
        minStockThreshold: 20,
        criticalStockThreshold: 5,
        reorderQuantity: 500,
        openingQuantity: 420,
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );
    memStore.recordStockOut(
      {
        variantId: nfcEgg.id,
        quantity: 350,
        reason: 'Client Order Fulfillment',
        issuedDate: today,
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );

    memStore.createVariant(
      {
        productTypeId: nfcPt.id,
        name: 'Classic Lustre',
        sku: 'CRD-NFC-CLS',
        unitCode: 'pieces',
        minStockThreshold: 20,
        reorderQuantity: 500,
        openingQuantity: 600,
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );
    memStore.createVariant(
      {
        productTypeId: dualPt.id,
        name: 'RFID Dual Chip',
        sku: 'CRD-RFD-DUAL',
        unitCode: 'pieces',
        minStockThreshold: 20,
        reorderQuantity: 400,
        openingQuantity: 540,
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );
  });

  it('returns dashboard overview and supports all date range presets', async () => {
    mockState.env = 'production';
    mockState.staffId = 'staff-admin-1';

    for (const preset of ['today', 'this_week', 'this_month', 'this_quarter', 'this_year']) {
      const req = new NextRequest(`http://localhost:3000/api/dashboard?preset=${preset}`);
      const res = await getDashboard(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.environment).toBe('production');
      expect(data.kpis.totalStockItems).toBeGreaterThanOrEqual(3);
      expect(data.dateRange.preset).toBe(preset);
    }
  });

  it('returns catalogue hierarchy and variant detail history', async () => {
    mockState.env = 'production';
    const res = await getCatalogue();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.categories.length).toBeGreaterThanOrEqual(1);
    expect(json.items.length).toBeGreaterThanOrEqual(3);

    const nfcEgg = json.items.find((i: { variant: { sku: string } }) => i.variant.sku === 'CRD-NFC-EGG');
    expect(nfcEgg).toBeDefined();

    const dualChip = json.items.find((i: { variant: { sku: string } }) => i.variant.sku === 'CRD-RFD-DUAL');
    expect(dualChip).toBeDefined();
    expect(dualChip.productType.isStandalone).toBe(true);

    const detailRes = await getVariantDetail(
      new NextRequest(`http://localhost:3000/api/catalogue/variants/${nfcEgg.variant.id}`),
      { params: Promise.resolve({ id: nfcEgg.variant.id }) }
    );
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.transactions.length).toBeGreaterThan(0);
    expect(detail.ledgerSummary.closingQuantity).toBe(detail.currentQuantity);
  });

  it('executes Stock-In, Stock-Out, and blocks negative stock in isolated Production scope', async () => {
    mockState.env = 'production';
    mockState.staffId = 'staff-admin-1';

    const uniqueSuffix = Date.now();
    const catRes = await postCategory(
      new NextRequest('http://localhost:3000/api/catalogue/categories', {
        method: 'POST',
        body: JSON.stringify({ name: `E2E Cards ${uniqueSuffix}` }),
      })
    );
    expect(catRes.status).toBe(201);
    const cat = await catRes.json();

    const ptRes = await postProductType(
      new NextRequest('http://localhost:3000/api/catalogue/product-types', {
        method: 'POST',
        body: JSON.stringify({ categoryId: cat.id, name: `NFC ${uniqueSuffix}` }),
      })
    );
    expect(ptRes.status).toBe(201);
    const pt = await ptRes.json();

    const varRes = await postVariant(
      new NextRequest('http://localhost:3000/api/catalogue/variants', {
        method: 'POST',
        body: JSON.stringify({
          productTypeId: pt.id,
          name: 'Eggshell',
          sku: `E2E-NFC-${uniqueSuffix}`,
          unitCode: 'pieces',
          minStockThreshold: 20,
          reorderQuantity: 200,
          openingQuantity: 100,
        }),
      })
    );
    expect(varRes.status).toBe(201);
    const variant = await varRes.json();

    // Stock In +40 => 140
    const inRes = await postStockIn(
      new NextRequest('http://localhost:3000/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          variantId: variant.id,
          quantity: 40,
          receivedDate: '2026-12-04',
          notes: 'Test delivery',
        }),
      })
    );
    expect(inRes.status).toBe(201);
    const inData = await inRes.json();
    expect(inData.transaction.balanceAfter).toBe(140);

    // Negative stock attempt -200 => blocked with 422
    const badOutRes = await postStockOut(
      new NextRequest('http://localhost:3000/api/stock/out', {
        method: 'POST',
        body: JSON.stringify({
          variantId: variant.id,
          quantity: 200,
          reason: 'Client Order Fulfillment',
          issuedDate: '2026-12-04',
        }),
      })
    );
    expect(badOutRes.status).toBe(422);

    // Valid Stock Out -60 => 80
    mockState.staffId = 'staff-off-1'; // LOVE (Store Officer)
    const outRes = await postStockOut(
      new NextRequest('http://localhost:3000/api/stock/out', {
        method: 'POST',
        body: JSON.stringify({
          variantId: variant.id,
          quantity: 60,
          reason: 'Client Order Fulfillment',
          departmentOrProject: 'Card Printing',
          recipientName: 'Operator Test',
          issuedDate: '2026-12-04',
        }),
      })
    );
    expect(outRes.status).toBe(201);
    const outData = await outRes.json();
    expect(outData.transactions[0].balanceAfter).toBe(80);
    expect(outData.transactions[0].performedByName).toBe('LOVE');

    // Management role blocked from Stock In
    mockState.staffId = 'staff-mgmt-1';
    const mgmtRes = await postStockIn(
      new NextRequest('http://localhost:3000/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          variantId: variant.id,
          quantity: 10,
          receivedDate: '2026-12-04',
        }),
      })
    );
    expect(mgmtRes.status).toBe(403);
  });

  it('serves transaction-based reports, notifications, and recent movements', async () => {
    mockState.env = 'production';
    mockState.staffId = 'staff-admin-1';

    for (const preset of ['this_month', 'last_month', 'this_year']) {
      const repRes = await getReports(
        new NextRequest(`http://localhost:3000/api/reports?preset=${preset}`)
      );
      expect(repRes.status).toBe(200);
      const rep = await repRes.json();
      expect(rep.totals.closingStock).toBe(
        Math.round(
          (rep.totals.openingStock +
            rep.totals.received -
            rep.totals.used +
            rep.totals.adjustments) *
          1000
        ) / 1000
      );
    }

    const notifRes = await getNotifications();
    expect(notifRes.status).toBe(200);
    const notifData = await notifRes.json();
    expect(notifData.notifications.length).toBeGreaterThan(0);

    const markRes = await postNotificationRead(
      new NextRequest('http://localhost:3000/api/notifications', {
        method: 'POST',
        body: JSON.stringify({ all: true }),
      })
    );
    expect(markRes.status).toBe(200);
    const markData = await markRes.json();
    expect(markData.notifications.every((n: { isRead: boolean }) => n.isRead)).toBe(true);

    const txRes = await getTransactions(
      new NextRequest('http://localhost:3000/api/transactions?limit=15')
    );
    expect(txRes.status).toBe(200);
    const txData = await txRes.json();
    expect(txData.transactions.length).toBeGreaterThan(0);
  });

  it('supports Add New Item auto-SKU, authorized adjustment, and safe reversal', async () => {
    mockState.env = 'production';
    mockState.staffId = 'staff-admin-1';

    const quickRes = await postQuickItem(
      new NextRequest('http://localhost:3000/api/catalogue/quick-item', {
        method: 'POST',
        body: JSON.stringify({
          newCategoryName: 'Accessories',
          productTypeName: 'Lanyards',
          isStandalone: true,
          unitCode: 'pieces',
          minStockThreshold: 25,
          openingQuantity: 100,
        }),
      })
    );
    expect(quickRes.status).toBe(201);
    const created = await quickRes.json();
    expect(created.productType.isStandalone).toBe(true);
    expect(created.variant.sku).toContain('ACC-LANY-');

    // Record stock in +50 => 150
    const inRes = await postStockIn(
      new NextRequest('http://localhost:3000/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          variantId: created.variant.id,
          quantity: 50,
          receivedDate: '2026-12-09',
        }),
      })
    );
    const inJson = await inRes.json();
    expect(inJson.transaction.balanceAfter).toBe(150);

    // Authorized adjustment -10 => 140
    const adjRes = await postAdjust(
      new NextRequest('http://localhost:3000/api/stock/adjust', {
        method: 'POST',
        body: JSON.stringify({
          variantId: created.variant.id,
          direction: 'decrease',
          quantity: 10,
          reason: 'Damaged pack count reconciliation',
        }),
      })
    );
    expect(adjRes.status).toBe(201);
    const adjJson = await adjRes.json();
    expect(adjJson.transaction.balanceAfter).toBe(140);

    // Reverse the +50 stock-in => 90, and reject double reversal
    const revRes = await postReverse(
      new NextRequest('http://localhost:3000/api/stock/reverse', {
        method: 'POST',
        body: JSON.stringify({
          transactionId: inJson.transaction.id,
          reason: 'Duplicate receipt entry',
        }),
      })
    );
    expect(revRes.status).toBe(201);
    const revJson = await revRes.json();
    expect(revJson.transaction.balanceAfter).toBe(90);

    const dupRevRes = await postReverse(
      new NextRequest('http://localhost:3000/api/stock/reverse', {
        method: 'POST',
        body: JSON.stringify({
          transactionId: inJson.transaction.id,
          reason: 'Retry reversal',
        }),
      })
    );
    expect(dupRevRes.status).toBe(409);
  });

  it('generates historical snapshots, unit-safe statements, filtered reports, Excel/PDF exports, and enforces RBAC', async () => {
    mockState.env = 'production';
    mockState.staffId = 'staff-admin-1';

    // Create one pieces item and one bottles item in Production to test unit-safe reporting
    const cardRes = await postQuickItem(
      new NextRequest('http://localhost:3000/api/catalogue/quick-item', {
        method: 'POST',
        body: JSON.stringify({
          newCategoryName: 'Report Cards',
          productTypeName: 'RFID Report',
          variantName: 'Classic Lustre',
          unitCode: 'pieces',
          minStockThreshold: 20,
          openingQuantity: 0,
        }),
      })
    );
    expect(cardRes.status).toBe(201);
    const cardItem = await cardRes.json();

    const inkRes = await postQuickItem(
      new NextRequest('http://localhost:3000/api/catalogue/quick-item', {
        method: 'POST',
        body: JSON.stringify({
          newCategoryName: 'Report Inks',
          productTypeName: 'Cyan Ribbon Ink',
          isStandalone: true,
          unitCode: 'bottles',
          minStockThreshold: 20,
          openingQuantity: 0,
        }),
      })
    );
    expect(inkRes.status).toBe(201);
    const inkItem = await inkRes.json();

    // Oct 5 (+500), Oct 12 (+200), Oct 18 (-150) => Historical Snapshot at Oct 20 = 550
    // Later Nov 5 (-100) => Current Live Balance = 450
    await postStockIn(
      new NextRequest('http://localhost:3000/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          variantId: cardItem.variant.id,
          quantity: 500,
          supplierName: 'CardCo Supply',
          receivedDate: '2026-10-05',
        }),
      })
    );
    await postStockIn(
      new NextRequest('http://localhost:3000/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          variantId: cardItem.variant.id,
          quantity: 200,
          supplierName: 'CardCo Supply',
          receivedDate: '2026-10-12',
        }),
      })
    );
    await postStockOut(
      new NextRequest('http://localhost:3000/api/stock/out', {
        method: 'POST',
        body: JSON.stringify({
          variantId: cardItem.variant.id,
          quantity: 150,
          reason: 'October Batch Printing',
          issuedDate: '2026-10-18',
        }),
      })
    );
    await postStockOut(
      new NextRequest('http://localhost:3000/api/stock/out', {
        method: 'POST',
        body: JSON.stringify({
          variantId: cardItem.variant.id,
          quantity: 100,
          reason: 'November Batch Printing',
          issuedDate: '2026-11-05',
        }),
      })
    );
    await postStockIn(
      new NextRequest('http://localhost:3000/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          variantId: inkItem.variant.id,
          quantity: 12,
          receivedDate: '2026-10-14',
        }),
      })
    );

    // Query Historical Stock Statement for Oct 10 – Oct 20 filtered by category
    const histRes = await getReports(
      new NextRequest(
        `http://localhost:3000/api/reports?reportType=historical_stock&preset=custom&start=2026-10-10&end=2026-10-20&categoryId=${cardItem.category.id}&recordLog=1`
      )
    );
    expect(histRes.status).toBe(200);
    const histData = await histRes.json();
    expect(histData.rows.length).toBe(1);
    const histRow = histData.rows[0];
    expect(histRow.openingStock).toBe(500);
    expect(histRow.received).toBe(200);
    expect(histRow.used).toBe(150);
    // Closing balance at Oct 20 must be 550 (not 450 today)
    expect(histRow.closingStock).toBe(550);
    expect(histRow.minStockThreshold).toBe(20);
    expect(histRow.effectiveMinQuantity).toBe(140); // 20% of 700 cumulative cycle peak on Oct 20
    expect(histData.receivedRows.length).toBe(1);
    expect(histData.usedRows.length).toBe(1);

    // Unfiltered report for Oct 10 – Oct 20 keeps pieces and bottles separate in unitSummaries
    const allUnitsRes = await getReports(
      new NextRequest(
        'http://localhost:3000/api/reports?reportType=stock_usage&preset=custom&start=2026-10-10&end=2026-10-20'
      )
    );
    expect(allUnitsRes.status).toBe(200);
    const allUnitsData = await allUnitsRes.json();
    const piecesSummary = allUnitsData.summary.unitSummaries.find(
      (u: { unitCode: string }) => u.unitCode === 'pieces'
    );
    const bottlesSummary = allUnitsData.summary.unitSummaries.find(
      (u: { unitCode: string }) => u.unitCode === 'bottles'
    );
    expect(piecesSummary).toBeDefined();
    expect(bottlesSummary).toBeDefined();
    expect(bottlesSummary.received).toBe(12);
    expect(allUnitsData.logs.length).toBeGreaterThanOrEqual(1);

    // Store Officer (LOVE) can preview & download Reports per Admin Login permissions,
    // while non-administrators must be blocked (403) from PIN management
    mockState.staffId = 'staff-off-1';
    const officerReportRes = await getReports(
      new NextRequest('http://localhost:3000/api/reports?preset=this_month')
    );
    expect(officerReportRes.status).toBe(200);
    const officerPinRes = await postStaffPin(
      new NextRequest('http://localhost:3000/api/staff/pin', {
        method: 'POST',
        body: JSON.stringify({ staffId: 'staff-mgmt-1', pin: '4321' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(officerPinRes.status).toBe(403);

    mockState.staffId = 'staff-mgr-1';
    const mgrPinRes = await postStaffPin(
      new NextRequest('http://localhost:3000/api/staff/pin', {
        method: 'POST',
        body: JSON.stringify({ staffId: 'staff-mgmt-1', pin: '4321' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(mgrPinRes.status).toBe(403);

    mockState.staffId = 'staff-mgmt-1';
    const mgmtPinRes = await postStaffPin(
      new NextRequest('http://localhost:3000/api/staff/pin', {
        method: 'POST',
        body: JSON.stringify({ staffId: 'staff-mgmt-1', pin: '4321' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(mgmtPinRes.status).toBe(403);

    // Management can preview and download valid Excel (.xlsx) & PDF (.pdf)
    mockState.staffId = 'staff-mgmt-1';
    const xlsxRes = await exportReportExcel(
      new NextRequest(
        'http://localhost:3000/api/reports/export/excel?reportType=stock_usage&preset=custom&start=2026-10-10&end=2026-10-20'
      )
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get('content-type')).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    expect(xlsxRes.headers.get('content-disposition')).toContain('.xlsx');
    const xlsxBytes = new Uint8Array(await xlsxRes.arrayBuffer());
    expect(xlsxBytes[0]).toBe(0x50); // 'P'
    expect(xlsxBytes[1]).toBe(0x4b); // 'K'

    const pdfRes = await exportReportPdf(
      new NextRequest(
        'http://localhost:3000/api/reports/export/pdf?reportType=annual_inventory&preset=this_year'
      )
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toContain('application/pdf');
    expect(pdfRes.headers.get('content-disposition')).toContain('.pdf');
    const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
    const pdfHeader = String.fromCharCode(...pdfBytes.slice(0, 4));
    expect(pdfHeader).toBe('%PDF');
  });

  it('manages welcome portal PIN verification, session entry, Admin PIN updates, and sign-out cookies', async () => {
    // Missing PIN returns 400
    const noPinRes = await postSession(
      new NextRequest('http://localhost:3000/api/session', {
        method: 'POST',
        body: JSON.stringify({
          staffId: 'staff-off-1',
          portalType: 'admin',
          environment: 'production',
          portalEntered: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(noPinRes.status).toBe(400);

    // Incorrect PIN returns 401
    const wrongPinRes = await postSession(
      new NextRequest('http://localhost:3000/api/session', {
        method: 'POST',
        body: JSON.stringify({
          staffId: 'staff-off-1',
          portalType: 'admin',
          pin: '9999',
          environment: 'production',
          portalEntered: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(wrongPinRes.status).toBe(401);

    // Wrong portal returns 403 (Mr Paul belongs to Staff Login, not Admin Login)
    const wrongPortalRes = await postSession(
      new NextRequest('http://localhost:3000/api/session', {
        method: 'POST',
        body: JSON.stringify({
          staffId: 'staff-mgmt-1',
          portalType: 'admin',
          pin: '2244',
          environment: 'production',
          portalEntered: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(wrongPortalRes.status).toBe(403);

    // Verify FRIDAY (2288), Favour (2211), Mr Paul (2244), and LOVE (2266) assigned PINs
    for (const [id, pin, portal] of [
      ['staff-admin-1', '2288', 'admin'],
      ['staff-mgr-1', '2211', 'admin'],
      ['staff-mgmt-1', '2244', 'staff'],
    ] as const) {
      const okRes = await postSession(
        new NextRequest('http://localhost:3000/api/session', {
          method: 'POST',
          body: JSON.stringify({
            staffId: id,
            portalType: portal,
            pin,
            environment: 'production',
            portalEntered: true,
          }),
          headers: { 'Content-Type': 'application/json' },
        })
      );
      expect(okRes.status).toBe(200);
    }

    const enterReq = new NextRequest('http://localhost:3000/api/session', {
      method: 'POST',
      body: JSON.stringify({
        staffId: 'staff-off-1',
        portalType: 'admin',
        pin: '2266',
        environment: 'production',
        portalEntered: true,
      }),
      headers: { 'Content-Type': 'application/json' },
    });
    const enterRes = await postSession(enterReq);
    expect(enterRes.status).toBe(200);
    expect(enterRes.cookies.get('inv_staff_id')?.value).toBe('staff-off-1');
    expect(enterRes.cookies.get('inv_environment')?.value).toBe('production');
    expect(enterRes.cookies.get('inv_portal_session')?.value).toBe('1');

    // Administrator updates LOVE's PIN to 4821; assigned PIN 2266 now fails & 4821 succeeds
    mockState.staffId = 'staff-admin-1';
    const setPinRes = await postStaffPin(
      new NextRequest('http://localhost:3000/api/staff/pin', {
        method: 'POST',
        body: JSON.stringify({ staffId: 'staff-off-1', pin: '4821' }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(setPinRes.status).toBe(200);
    const setPinBody = (await setPinRes.json()) as { staff: { hasCustomPin?: boolean } };
    expect(setPinBody.staff.hasCustomPin).toBe(true);

    const oldPinRes = await postSession(
      new NextRequest('http://localhost:3000/api/session', {
        method: 'POST',
        body: JSON.stringify({
          staffId: 'staff-off-1',
          portalType: 'admin',
          pin: '2266',
          portalEntered: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(oldPinRes.status).toBe(401);

    const newPinRes = await postSession(
      new NextRequest('http://localhost:3000/api/session', {
        method: 'POST',
        body: JSON.stringify({
          staffId: 'staff-off-1',
          portalType: 'admin',
          pin: '4821',
          portalEntered: true,
        }),
        headers: { 'Content-Type': 'application/json' },
      })
    );
    expect(newPinRes.status).toBe(200);

    const badStaffReq = new NextRequest('http://localhost:3000/api/session', {
      method: 'POST',
      body: JSON.stringify({ staffId: 'non-existent-staff' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const badRes = await postSession(badStaffReq);
    expect(badRes.status).toBe(404);

    const signOutReq = new NextRequest('http://localhost:3000/api/session', {
      method: 'POST',
      body: JSON.stringify({ action: 'sign_out' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const signOutRes = await postSession(signOutReq);
    expect(signOutRes.status).toBe(200);
    expect(signOutRes.cookies.get('inv_portal_session')?.value).toBe('');

    const forceDemoReq = new NextRequest('http://localhost:3000/api/session', {
      method: 'POST',
      body: JSON.stringify({ environment: 'demo' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const forceDemoRes = await postSession(forceDemoReq);
    expect(forceDemoRes.status).toBe(200);
    expect(forceDemoRes.cookies.get('inv_environment')?.value).toBe('production');
  });

  it('serves a non-cached health endpoint querying active store tables without exposing secrets', async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const json = (await res.json()) as {
      ok: boolean;
      backend: string;
      counts: { units: number; staff: number; categories: number };
    };
    expect(json.ok).toBe(true);
    expect(json.counts.units).toBeGreaterThanOrEqual(6);
    expect(json.counts.staff).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(json)).not.toContain('omoleghiefriday31');
  });
});
