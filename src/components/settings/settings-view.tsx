'use client';

import React, { useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Loader2,
  MessageCircle,
  Ruler,
  Send,
} from 'lucide-react';
import { CriticalAlertBanner } from '@/components/notifications/critical-alert-banner';
import { StockStatusBadge } from '@/components/ui/status-badge';
import {
  buildStockAlertWhatsAppText,
  buildWhatsAppShareUrl,
} from '@/lib/notifications/whatsapp-links';
import type {
  AlertTransportConfigStatus,
  CatalogueItemView,
  CriticalAlertDispatchSummary,
  UnitOfMeasure,
} from '@/lib/types/inventory';

export function SettingsView({
  units,
  supabaseConfigured,
  alertTransportConfig,
  canManageAlerts,
  lowStockItems = [],
}: {
  units: UnitOfMeasure[];
  supabaseConfigured: boolean;
  alertTransportConfig: AlertTransportConfigStatus;
  canManageAlerts: boolean;
  lowStockItems?: CatalogueItemView[];
}) {
  const [testing, setTesting] = useState(false);
  const [checkingPending, setCheckingPending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [dispatchResults, setDispatchResults] = useState<
    CriticalAlertDispatchSummary[]
  >([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function triggerDispatch(mode: 'test' | 'pending') {
    if (mode === 'test') {
      setTesting(true);
    } else {
      setCheckingPending(true);
    }
    setDispatchError(null);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/notifications/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, force: mode === 'pending' }),
      });
      const json = (await res.json()) as {
        dispatched?: CriticalAlertDispatchSummary[];
        error?: string;
      };
      if (!res.ok) {
        setDispatchError(json.error ?? 'Failed to dispatch alert.');
        return;
      }
      const list = json.dispatched ?? [];
      setDispatchResults(list);
      if (mode === 'pending' && list.length === 0) {
        setStatusMessage(
          'No cards or materials are currently running low or out of stock.'
        );
      } else if (mode === 'test') {
        setStatusMessage(
          alertTransportConfig.whatsappConfigured
            ? 'Test WhatsApp alert dispatched across active channels.'
            : 'Test WhatsApp message ready below — click any team button to send in WhatsApp.'
        );
      } else {
        setStatusMessage(`Prepared alerts for ${list.length} running-low/critical item(s).`);
      }
    } catch (err) {
      setDispatchError(
        err instanceof Error ? err.message : 'Unable to reach alert service.'
      );
    } finally {
      setTesting(false);
      setCheckingPending(false);
    }
  }

  async function copyWhatsAppMessage(id: string, text: string) {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your live store workspace, WhatsApp running-low alerts, measurement units, and database storage.
        </p>
      </div>

      {/* Live Workspace */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--status-green-bg)] text-[var(--status-green)]">
            <Database className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Store Workspace
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Connected directly to your production store inventory ledger and audit history.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-4 py-2 text-xs font-semibold text-[var(--status-green)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Live Store (Production Records Active)
        </div>
      </section>

      {/* WhatsApp Running-Low & Critical Alerts */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--status-green-bg)] text-[var(--status-green)] shrink-0">
              <MessageCircle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                WhatsApp Stock Alerts (Running Low &amp; Critical)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Send WhatsApp alerts directly to FRIDAY, Favour, and LOVE whenever any card or material is running low or critical.
              </p>
            </div>
          </div>

          {canManageAlerts && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={testing || checkingPending}
                onClick={() => triggerDispatch('test')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--status-green-solid)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--status-green-solid-hover)] disabled:opacity-50"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Send Test WhatsApp
              </button>
              <button
                type="button"
                disabled={testing || checkingPending}
                onClick={() => triggerDispatch('pending')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                {checkingPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BellRing className="h-3.5 w-3.5 text-[var(--status-orange)]" />
                )}
                Check Running Low Items
              </button>
            </div>
          )}
        </div>

        {/* WhatsApp Recipients */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              WhatsApp Alert Recipients ({alertTransportConfig.recipients.length})
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">
              {alertTransportConfig.whatsappConfigured
                ? `Auto-send active (${alertTransportConfig.whatsappProvider.replace('_', ' ')})`
                : '1-Click WhatsApp active (no API setup required)'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {alertTransportConfig.recipients.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs space-y-0.5"
              >
                <div className="font-semibold text-[var(--text-primary)]">
                  {r.fullName}
                </div>
                <div className="font-mono text-[11px] text-[var(--status-green)]">
                  {r.whatsappE164 ?? r.phone ?? 'No phone set'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live 1-Click WhatsApp Send for Running Low Items */}
        {lowStockItems.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Cards &amp; Items Currently Running Low ({lowStockItems.length})
            </div>
            <div className="space-y-2.5">
              {lowStockItems.map((item) => {
                const itemName = item.productType.isStandalone
                  ? item.productType.name
                  : `${item.productType.name} — ${item.variant.name}`;
                const waText = buildStockAlertWhatsAppText(item);
                return (
                  <div
                    key={item.variant.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {itemName}{' '}
                        <span className="font-mono font-normal text-[var(--text-secondary)]">
                          ({item.variant.sku})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                          {item.currentQuantity} {item.variant.unitCode} ({item.remainingPercent}%)
                        </span>
                        <StockStatusBadge status={item.stockStatus} />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {alertTransportConfig.recipients.map((recipient) =>
                        recipient.whatsappE164 ? (
                          <a
                            key={recipient.id}
                            href={buildWhatsAppShareUrl(recipient.whatsappE164, waText)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-green-border)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--status-green)] hover:bg-[var(--status-green-bg)] transition-colors"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Send to {recipient.fullName}
                          </a>
                        ) : null
                      )}
                      <button
                        type="button"
                        onClick={() => copyWhatsAppMessage(item.variant.id, waText)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        {copiedId === item.variant.id ? (
                          <Check className="h-3 w-3 text-[var(--status-green)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedId === item.variant.id ? 'Copied' : 'Copy message'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {dispatchError && (
          <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger-text-strong)]">
            {dispatchError}
          </div>
        )}

        {statusMessage && (
          <div className="rounded-xl border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-4 py-3 text-xs font-medium text-[var(--status-green)]">
            {statusMessage}
          </div>
        )}

        {dispatchResults.length > 0 && (
          <div className="space-y-2.5">
            {dispatchResults.map((res) => (
              <CriticalAlertBanner
                key={`${res.variantId}-${res.sku}`}
                dispatch={res}
              />
            ))}
          </div>
        )}
      </section>

      {/* Supported Units */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--status-purple-bg)] text-[var(--status-purple)]">
            <Ruler className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Units of Measurement
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Configured units validated across stock receipts and usage entries.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {units.map((u) => (
            <div
              key={u.code}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
            >
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {u.label}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {u.allowsDecimal ? 'Allows decimals (e.g. 2.5)' : 'Whole numbers only'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Local & Cloud Storage Status */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-3 text-xs">
        <div className="text-base font-semibold text-[var(--text-primary)]">
          Storage &amp; Integration Status
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <span className="text-[var(--text-secondary)]">Active Storage Engine</span>
          <span className="font-mono font-medium text-[var(--status-green)]">
            {supabaseConfigured
              ? 'Supabase Cloud PostgreSQL (Persistent)'
              : 'SQLite Local Store (.local-data / tmpdir)'}
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <span className="text-[var(--text-secondary)]">Supabase Cloud PostgreSQL</span>
          <span className="font-medium text-[var(--text-primary)]">
            {supabaseConfigured
              ? 'Connected via Vercel / Supabase environment variables'
              : 'Not connected (link Supabase integration or add env vars)'}
          </span>
        </div>
      </section>
    </div>
  );
}
