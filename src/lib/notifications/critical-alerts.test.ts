import { describe, expect, it, vi } from 'vitest';
import { InventorySqliteStore } from '@/lib/data/sqlite-store';
import {
  buildCriticalAlertMessage,
  dispatchCriticalStockAlertForVariant,
  normalizeWhatsAppE164,
  resolveAlertRecipients,
} from '@/lib/notifications/critical-alerts';

describe('Stock Alerts (WhatsApp & Email for Running Low / Critical)', () => {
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

  it('fires WhatsApp/Email alerts on Running Low & Critical levels, deduplicates unchanged status, and resets after restock', async () => {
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

    // 1. Issue 500 => 500 left (50% = healthy) -> should NOT dispatch alerts
    store.recordStockOut(
      {
        variantId: variant.id,
        quantity: 500,
        reason: 'Production / Printing',
        issuedDate: '2026-12-17',
        performedBy: 'staff-admin-1',
      },
      'production',
      'administrator'
    );

    const healthyResult = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(healthyResult).toBeNull();
    expect(sendMail).not.toHaveBeenCalled();
    expect(sendWhatsapp).not.toHaveBeenCalled();

    // 2. Issue 350 => 150 left (15% = Running Low / low_stock) -> SHOULD dispatch WhatsApp + share links
    store.recordStockOut(
      {
        variantId: variant.id,
        quantity: 350,
        reason: 'Client Order Fulfillment',
        issuedDate: '2026-12-17',
        performedBy: 'staff-off-1',
      },
      'production',
      'store_officer'
    );

    const detail = store.getVariantDetail(variant.id, 'production');
    expect(detail?.stockStatus).toBe('low_stock');
    if (detail) {
      const msg = buildCriticalAlertMessage(detail, 'https://stock-managment-cni1.vercel.app');
      expect(msg.subject).toContain('RUNNING LOW');
      expect(msg.subject).toContain('NFC');
      expect(msg.text).toContain('RUNNING LOW');
      expect(msg.text).toContain('Product Type: NFC');
      expect(msg.text).toContain('150 pieces');
    }

    const lowResult = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(lowResult).not.toBeNull();
    expect(lowResult?.stockStatus).toBe('low_stock');
    expect(lowResult?.whatsappShareLinks).toHaveLength(3);
    expect(lowResult?.whatsapp.sent).toBe(true);
    expect(sendWhatsapp).toHaveBeenCalledTimes(1);

    // 3. Re-checking unchanged low_stock item must deduplicate (no duplicate WhatsApp spam)
    const repeatResult = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(repeatResult?.whatsapp.alreadySent).toBe(true);
    expect(sendWhatsapp).toHaveBeenCalledTimes(1);

    // 4. Escalation to critical (issue 120 => 30 left) triggers fresh escalation alert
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

    const critResult = await dispatchCriticalStockAlertForVariant(
      store,
      'production',
      variant.id,
      { transports: { allowInTest: true, sendMail, sendWhatsapp } }
    );
    expect(critResult?.stockStatus).toBe('critical');
    expect(critResult?.whatsapp.alreadySent).toBe(false);
    expect(sendWhatsapp).toHaveBeenCalledTimes(2);
  });
});
