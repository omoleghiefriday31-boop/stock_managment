import { describe, expect, it, vi } from 'vitest';
import { InventorySqliteStore } from '@/lib/data/sqlite-store';
import {
  buildCriticalAlertMessage,
  dispatchCriticalStockAlertForVariant,
  normalizeWhatsAppE164,
  resolveAlertRecipients,
} from '@/lib/notifications/critical-alerts';

describe('Critical Stock Alerts (Email & WhatsApp)', () => {
  it('normalizes Nigerian and international WhatsApp numbers cleanly', () => {
    expect(normalizeWhatsAppE164('07081041603')).toBe('+2347081041603');
    expect(normalizeWhatsAppE164('09064373491')).toBe('+2349064373491');
    expect(normalizeWhatsAppE164('+234 814 970 6739')).toBe('+2348149706739');
    expect(normalizeWhatsAppE164('')).toBeNull();
  });

  it('targets FRIDAY, Favour, and LOVE (excluding Management Mr Paul)', () => {
    const store = new InventorySqliteStore(':memory:');
    const recipients = resolveAlertRecipients(store.listStaff());

    expect(recipients.map((r) => r.fullName)).toEqual(['FRIDAY', 'Favour', 'LOVE']);
    expect(recipients.map((r) => r.email)).toEqual([
      'omoleghiefriday31@gmail.com',
      'ifeoluwamichael448@gmail.com',
      'loveolaoye2@gmail.com',
    ]);
    expect(recipients.map((r) => r.whatsappE164)).toEqual([
      '+2347081041603',
      '+2349064373491',
      '+2348149706739',
    ]);
  });

  it('dispatches deduplicated email & WhatsApp alerts only at critical/out-of-stock levels and resets after restock', async () => {
    const store = new InventorySqliteStore(':memory:');
    const cat = store.createCategory({ name: 'CARD' }, 'production', 'administrator');
    const pt = store.createProductType(
      { categoryId: cat.id, name: 'NFC' },
      'production',
      'administrator'
    );
    const variant = store.createVariant(
      {
        productTypeId: pt.id,
        name: 'Classic Lustre',
        sku: 'CAR-NFC-CLA',
        unitCode: 'pieces',
        minStockThreshold: 20, // 20% = 200 pieces min, auto-critical 5% = 50 pieces
        reorderQuantity: 500,
        openingQuantity: 1000,
      },
      'production',
      'administrator'
    );

    const sendMail = vi.fn(async ({ recipients }: { recipients: { email: string }[] }) => ({
      provider: 'smtp' as const,
      configured: true,
      attempted: true,
      sent: true,
      alreadySent: false,
      deliveredCount: recipients.length,
      failedRecipients: [],
    }));
    const sendWhatsapp = vi.fn(async ({ recipients }: { recipients: { fullName: string }[] }) => ({
      provider: 'twilio' as const,
      configured: true,
      attempted: true,
      sent: true,
      alreadySent: false,
      deliveredCount: recipients.length,
      failedRecipients: [],
    }));

    // 1. Issue 850 => 150 left (15% = low_stock, NOT critical) -> should NOT dispatch external alerts
    store.recordStockOut(
      {
        variantId: variant.id,
        quantity: 850,
        reason: 'Production / Printing',
        issuedDate: '2026-12-17',
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );

    const lowResult = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(lowResult).toBeNull();
    expect(sendMail).not.toHaveBeenCalled();
    expect(sendWhatsapp).not.toHaveBeenCalled();

    // 2. Issue 120 => 30 left (3% <= 5% critical) -> SHOULD send email + WhatsApp to FRIDAY, Favour, LOVE
    store.recordStockOut(
      {
        variantId: variant.id,
        quantity: 120,
        reason: 'Client Order Fulfillment',
        issuedDate: '2026-12-17',
        performedBy: 'staff-off-1',
      },
      'production',
      'store_officer'
    );

    const detail = store.getVariantDetail(variant.id, 'production');
    expect(detail?.stockStatus).toBe('critical');
    if (detail) {
      const msg = buildCriticalAlertMessage(detail, 'https://stock-managment-cni1.vercel.app');
      expect(msg.subject).toContain('NFC');
      expect(msg.subject).toContain('Classic Lustre');
      expect(msg.text).toContain('Product Type: NFC');
      expect(msg.text).toContain('30 pieces');
    }

    const critResult = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(critResult).not.toBeNull();
    expect(critResult?.productTypeName).toBe('NFC');
    expect(critResult?.email.sent).toBe(true);
    expect(critResult?.whatsapp.sent).toBe(true);
    expect(critResult?.email.deliveredCount).toBe(3);
    expect(critResult?.whatsapp.deliveredCount).toBe(3);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendWhatsapp).toHaveBeenCalledTimes(1);

    // 3. Re-checking unchanged critical item must deduplicate (no duplicate emails/WhatsApps)
    const repeatResult = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(repeatResult?.email.alreadySent).toBe(true);
    expect(repeatResult?.whatsapp.alreadySent).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendWhatsapp).toHaveBeenCalledTimes(1);

    // 4. Replenish above critical (500 added -> 530 left), then drop critical again -> fires a fresh alert
    store.recordStockIn(
      {
        variantId: variant.id,
        quantity: 500,
        receivedDate: '2026-12-17',
        performedBy: 'staff-mgr-1',
      },
      'production',
      'inventory_manager'
    );
    store.recordStockOut(
      {
        variantId: variant.id,
        quantity: 510,
        reason: 'Client Order Fulfillment',
        issuedDate: '2026-12-17',
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );

    const secondCrit = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(secondCrit?.email.alreadySent).toBe(false);
    expect(secondCrit?.email.sent).toBe(true);
    expect(secondCrit?.whatsapp.sent).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendWhatsapp).toHaveBeenCalledTimes(2);
  });
});
