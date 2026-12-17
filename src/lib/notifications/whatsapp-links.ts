import type {
  AlertRecipientTarget,
  CatalogueItemView,
  StaffMember,
} from '@/lib/types/inventory';

/** Explicit team members notified whenever stock runs low or turns critical. */
export const CRITICAL_ALERT_RECIPIENT_IDS = [
  'staff-admin-1', // FRIDAY
  'staff-mgr-1', // Favour
  'staff-off-1', // LOVE
] as const;

export function normalizeWhatsAppE164(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) return null;
  const cleaned = rawPhone.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return null;

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits.length >= 8 ? `+${digits}` : null;
  }

  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return null;

  // Nigerian 11-digit local mobile numbers (e.g. 07081041603, 09064373491) -> +234...
  if (digits.startsWith('0') && digits.length === 11) {
    return `+234${digits.slice(1)}`;
  }

  if (digits.startsWith('234') && digits.length >= 13) {
    return `+${digits}`;
  }

  return digits.length >= 8 ? `+${digits}` : null;
}

export function resolveAlertRecipients(staffList: StaffMember[]): AlertRecipientTarget[] {
  const active = staffList.filter((m) => m.isActive);
  const byId = new Map(active.map((m) => [m.id, m]));
  const ordered: StaffMember[] = [];

  for (const id of CRITICAL_ALERT_RECIPIENT_IDS) {
    const match = byId.get(id);
    if (match) ordered.push(match);
  }

  if (ordered.length === 0) {
    const targetNames = new Set(['friday', 'favour', 'love']);
    for (const member of active) {
      if (targetNames.has(member.fullName.trim().toLowerCase())) {
        ordered.push(member);
      }
    }
  }

  return ordered.map((m) => ({
    id: m.id,
    fullName: m.fullName,
    role: m.role,
    email: m.email,
    phone: m.phone ?? null,
    whatsappE164: normalizeWhatsAppE164(m.phone),
  }));
}

export function buildWhatsAppShareUrl(whatsappE164: string, text: string): string {
  const digits = whatsappE164.replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function buildStockAlertWhatsAppText(
  item: CatalogueItemView,
  appBaseUrl = 'https://stock-managment-cni1.vercel.app'
): string {
  const isOut = item.stockStatus === 'out_of_stock' || item.currentQuantity <= 0;
  const isLow = item.stockStatus === 'low_stock';
  const statusBadge = isOut
    ? 'OUT OF STOCK'
    : isLow
      ? 'RUNNING LOW'
      : 'CRITICAL STOCK ALERT';
  const displayName = item.productType.isStandalone
    ? item.productType.name
    : `${item.productType.name} — ${item.variant.name}`;

  const cleanBase = appBaseUrl.replace(/\/+$/, '');
  return [
    `⚠️ ${statusBadge} — Xtreme Cardz`,
    ``,
    `Product Type: ${item.productType.name}`,
    `Item: ${displayName} (${item.category.name})`,
    `SKU: ${item.variant.sku}`,
    `Remaining Stock: ${item.currentQuantity} ${item.variant.unitCode} (${item.remainingPercent}% left)`,
    `Min Level: ${item.variant.minStockThreshold}% (${item.effectiveMinQuantity} ${item.variant.unitCode})`,
    item.variant.reorderQuantity > 0
      ? `Suggested Reorder: ${item.variant.reorderQuantity} ${item.variant.unitCode}`
      : null,
    ``,
    isOut
      ? `${displayName} is out of stock. Please restock immediately.`
      : `${displayName} is running low and needs restocking soon.`,
    `View item: ${cleanBase}/products/${item.variant.id}`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}
