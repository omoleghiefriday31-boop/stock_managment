'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Database, RefreshCw, Ruler } from 'lucide-react';
import type { DataEnvironment, UnitOfMeasure } from '@/lib/types/inventory';
import { cn } from '@/lib/utils';

export function SettingsView({
  environment,
  units,
  supabaseConfigured,
}: {
  environment: DataEnvironment;
  units: UnitOfMeasure[];
  supabaseConfigured: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function switchEnv(next: DataEnvironment) {
    setBusy(true);
    setNotice(null);
    try {
      await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ environment: next }),
      });
      setNotice(
        next === 'demo'
          ? 'Switched to Demo Store sample workspace.'
          : 'Switched to Live Store production records.'
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function resetDemo() {
    setBusy(true);
    setNotice(null);
    try {
      await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_demo' }),
      });
      setNotice('Demo Store sample data has been restored cleanly.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your active store workspace, supported measurement units, and database storage.
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-4 py-3 text-xs font-medium text-[var(--status-green)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Workspace Isolation */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-soft-bg)] text-[var(--accent-primary)]">
            <Database className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Store Environment
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Demo Store sample items are completely isolated from your Live Store inventory records.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => switchEnv('demo')}
            className={cn(
              'rounded-xl border px-4 py-2 text-xs font-semibold transition-all',
              environment === 'demo'
                ? 'border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] text-[var(--status-orange)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            Demo Store (Sample Data)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => switchEnv('production')}
            className={cn(
              'rounded-xl border px-4 py-2 text-xs font-semibold transition-all',
              environment === 'production'
                ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            Live Store (Production Records)
          </button>

          {environment === 'demo' && (
            <button
              type="button"
              disabled={busy}
              onClick={resetDemo}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} />
              Reset Sample Data
            </button>
          )}
        </div>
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
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3"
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
          Storage & Integration Status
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
              ? 'Connected via NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY'
              : 'Not connected (add SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY env vars)'}
          </span>
        </div>
      </section>
    </div>
  );
}
