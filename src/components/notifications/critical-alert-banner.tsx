'use client';

import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, Mail, MessageCircle } from 'lucide-react';
import type { CriticalAlertDispatchSummary } from '@/lib/types/inventory';

export function CriticalAlertBanner({
  dispatch,
}: {
  dispatch: CriticalAlertDispatchSummary;
}) {
  const [copied, setCopied] = useState(false);
  const recipientNames = dispatch.recipients.map((r) => r.fullName).join(', ');
  const isOut = dispatch.stockStatus === 'out_of_stock' || dispatch.currentQuantity <= 0;
  const isLow = dispatch.stockStatus === 'low_stock';
  const heading = isOut
    ? 'Out of Stock WhatsApp Alert'
    : isLow
      ? 'Running Low WhatsApp Alert'
      : 'Critical Stock WhatsApp Alert';

  const shareText = (() => {
    const firstUrl = dispatch.whatsappShareLinks[0]?.url;
    if (!firstUrl) return '';
    try {
      return new URL(firstUrl).searchParams.get('text') ?? '';
    } catch {
      return '';
    }
  })();

  async function copyAlertText() {
    if (!shareText || typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(shareText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-xl border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] p-4 text-left space-y-2.5 animate-fade-up">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-[var(--status-orange)] shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            {heading}: {dispatch.productTypeName} — {dispatch.variantName} ({dispatch.sku})
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {dispatch.currentQuantity} {dispatch.unitCode} left ({dispatch.remainingPercent}% remaining).
            Notify <strong className="text-[var(--text-primary)]">{recipientNames}</strong> on WhatsApp:
          </p>
        </div>
      </div>

      {dispatch.whatsapp.sent ? (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-green-border)] bg-[var(--bg-card)] px-2.5 py-1 font-medium text-[var(--status-green)]">
            <MessageCircle className="h-3 w-3" />
            WhatsApp: {dispatch.whatsapp.alreadySent ? 'Already notified' : `Sent automatically (${dispatch.whatsapp.deliveredCount})`}
          </span>
          {(dispatch.email.configured || dispatch.email.sent) && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-primary)]">
              <Mail className="h-3 w-3 text-[var(--accent-primary)]" />
              Email: {dispatch.email.sent ? (dispatch.email.alreadySent ? 'Already notified' : `Sent (${dispatch.email.deliveredCount})`) : dispatch.email.error || 'Delivery issue'}
            </span>
          )}
        </div>
      ) : (
        dispatch.whatsappShareLinks.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {dispatch.whatsappShareLinks.map((link) => (
              <a
                key={link.phone}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-green-border)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)] transition-colors"
              >
                <MessageCircle className="h-3 w-3" />
                WhatsApp {link.name}
              </a>
            ))}
            {shareText && (
              <button
                type="button"
                onClick={copyAlertText}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                {copied ? <Check className="h-3 w-3 text-[var(--status-green)]" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy message'}
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}
