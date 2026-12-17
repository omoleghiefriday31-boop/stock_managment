'use client';

import React, { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Database,
  Loader2,
  Mail,
  MessageCircle,
  Ruler,
  Send,
} from 'lucide-react';
import { CriticalAlertBanner } from '@/components/notifications/critical-alert-banner';
import type {
  AlertTransportConfigStatus,
  CriticalAlertDispatchSummary,
  UnitOfMeasure,
} from '@/lib/types/inventory';

export function SettingsView({
  units,
  supabaseConfigured,
  alertTransportConfig,
  canManageAlerts,
}: {
  units: UnitOfMeasure[];
  supabaseConfigured: boolean;
  alertTransportConfig: AlertTransportConfigStatus;
  canManageAlerts: boolean;
}) {
  const [testing, setTesting] = useState(false);
  const [checkingPending, setCheckingPending] = useState(false);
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
          'No products are currently at critical or out-of-stock levels.'
        );
      } else if (mode === 'test') {
        setStatusMessage('Test alert preview generated and sent across configured channels.');
      } else {
        setStatusMessage(`Processed ${list.length} critical stock item(s).`);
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

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your active live store workspace, automated critical alerts, measurement units, and database storage.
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

      {/* Automated Critical Stock Alerts */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--status-orange-bg)] text-[var(--status-orange)] shrink-0">
              <BellRing className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Automated Critical-Stock Alerts (Email &amp; WhatsApp)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Automatically notifies FRIDAY, Favour, and LOVE with the exact product type and remaining stock whenever any variant hits a critical or out-of-stock threshold.
              </p>
            </div>
          </div>

          {canManageAlerts && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={testing || checkingPending}
                onClick={() => triggerDispatch('test')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Send Test Alert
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
                Notify Critical Items
              </button>
            </div>
          )}
        </div>

        {/* Transport Status */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Mail className="h-4 w-4 text-[var(--accent-primary)]" />
                Email Channel
              </span>
              <span
                className={
                  alertTransportConfig.emailConfigured
                    ? 'rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-green)]'
                    : 'rounded-full border border-[var(--status-amber-border)] bg-[var(--status-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-amber-text)]'
                }
              >
                {alertTransportConfig.emailConfigured
                  ? `Active (${alertTransportConfig.emailProvider.toUpperCase()})`
                  : 'Needs Env Keys'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {alertTransportConfig.emailConfigured
                ? `Sending from ${alertTransportConfig.emailFrom}`
                : 'Add SMTP_USER + SMTP_PASS (Gmail App Password) or RESEND_API_KEY in Vercel Environment Variables.'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <MessageCircle className="h-4 w-4 text-[var(--status-green)]" />
                WhatsApp Channel
              </span>
              <span
                className={
                  alertTransportConfig.whatsappConfigured
                    ? 'rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-green)]'
                    : 'rounded-full border border-[var(--status-amber-border)] bg-[var(--status-amber-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-amber-text)]'
                }
              >
                {alertTransportConfig.whatsappConfigured
                  ? `Active (${alertTransportConfig.whatsappProvider.replace('_', ' ')})`
                  : 'Needs API Key'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {alertTransportConfig.whatsappConfigured
                ? 'Automatic server-side WhatsApp messaging is enabled.'
                : 'Add Twilio WhatsApp (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM), Meta Cloud API, or WHATSAPP_WEBHOOK_URL.'}
            </p>
          </div>
        </div>

        {/* Alert Recipients */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            Automatic Recipients ({alertTransportConfig.recipients.length})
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
                <div className="truncate text-[11px] text-[var(--text-secondary)]">
                  {r.email}
                </div>
                <div className="font-mono text-[11px] text-[var(--status-green)]">
                  {r.whatsappE164 ?? r.phone ?? 'No phone set'}
                </div>
              </div>
            ))}
          </div>
        </div>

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
