'use client';

import React from 'react';
import { AlertTriangle, Mail, MessageCircle } from 'lucide-react';
import type { CriticalAlertDispatchSummary } from '@/lib/types/inventory';

export function CriticalAlertBanner({
  dispatch,
}: {
  dispatch: CriticalAlertDispatchSummary;
}) {
  const recipientNames = dispatch.recipients.map((r) => r.fullName).join(', ');
  const isOut = dispatch.stockStatus === 'out_of_stock' || dispatch.currentQuantity <= 0;

  return (
    <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-left space-y-2.5 animate-fade-up">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-[var(--status-danger-text-strong)]">
            {isOut ? 'Out of Stock Alert Triggered' : 'Critical Stock Alert Triggered'}:{' '}
            {dispatch.productTypeName} — {dispatch.variantName} ({dispatch.sku})
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {dispatch.currentQuantity} {dispatch.unitCode} left ({dispatch.remainingPercent}% remaining).
            Alert targets: <strong className="text-[var(--text-primary)]">{recipientNames}</strong>.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-primary)]">
          <Mail className="h-3 w-3 text-[var(--accent-primary)]" />
          Email:{' '}
          {dispatch.email.sent
            ? dispatch.email.alreadySent
              ? 'Already notified'
              : `Sent (${dispatch.email.deliveredCount})`
            : dispatch.email.configured
              ? dispatch.email.error || 'Delivery issue'
              : 'Add SMTP / Resend key in Vercel'}
        </span>

        <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-primary)]">
          <MessageCircle className="h-3 w-3 text-[var(--status-green)]" />
          WhatsApp:{' '}
          {dispatch.whatsapp.sent
            ? dispatch.whatsapp.alreadySent
              ? 'Already notified'
              : `Sent (${dispatch.whatsapp.deliveredCount})`
            : dispatch.whatsapp.configured
              ? dispatch.whatsapp.error || 'Delivery issue'
              : 'Add WhatsApp API key or use quick links'}
        </span>
      </div>

      {!dispatch.whatsapp.sent && dispatch.whatsappShareLinks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            Quick WhatsApp:
          </span>
          {dispatch.whatsappShareLinks.map((link) => (
            <a
              key={link.phone}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-green-border)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-green)] hover:bg-[var(--status-green-bg)] transition-colors"
            >
              <MessageCircle className="h-3 w-3" />
              {link.name}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
