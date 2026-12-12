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
        <h1 className="text-2xl font-semibold tracking-tight text-[#172033]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#748096]">
          Manage your active store workspace, supported measurement units, and database storage.
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-[#BDE8D3] bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#168653]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Workspace Isolation */}
      <section className="rounded-2xl border border-[#E7EAF0] bg-white p-6 shadow-2xs space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4263EB]">
            <Database className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[#172033]">
              Store Environment
            </h2>
            <p className="text-xs text-[#748096]">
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
                ? 'border-[#FED7AA] bg-[#FFF7ED] text-[#D77A27]'
                : 'border-[#E7EAF0] bg-white text-[#748096] hover:text-[#172033]'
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
                ? 'border-[#BDE8D3] bg-[#ECFDF5] text-[#168653]'
                : 'border-[#E7EAF0] bg-white text-[#748096] hover:text-[#172033]'
            )}
          >
            Live Store (Production Records)
          </button>

          {environment === 'demo' && (
            <button
              type="button"
              disabled={busy}
              onClick={resetDemo}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[#E7EAF0] bg-white px-3.5 py-2 text-xs font-medium text-[#748096] hover:text-[#172033]"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} />
              Reset Sample Data
            </button>
          )}
        </div>
      </section>

      {/* Supported Units */}
      <section className="rounded-2xl border border-[#E7EAF0] bg-white p-6 shadow-2xs space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F3EFFE] text-[#8055CC]">
            <Ruler className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[#172033]">
              Units of Measurement
            </h2>
            <p className="text-xs text-[#748096]">
              Configured units validated across stock receipts and usage entries.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {units.map((u) => (
            <div
              key={u.code}
              className="rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-4 py-3"
            >
              <div className="text-sm font-semibold text-[#172033]">
                {u.label}
              </div>
              <div className="text-xs text-[#748096]">
                {u.allowsDecimal ? 'Allows decimals (e.g. 2.5)' : 'Whole numbers only'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Local & Cloud Storage Status */}
      <section className="rounded-2xl border border-[#E7EAF0] bg-white p-6 shadow-2xs space-y-3 text-xs">
        <div className="text-base font-semibold text-[#172033]">
          Storage & Integration Status
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-4 py-3">
          <span className="text-[#748096]">Local Transactional Ledger</span>
          <span className="font-mono font-medium text-[#168653]">
            SQLite Active (.local-data/inventory.db)
          </span>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-4 py-3">
          <span className="text-[#748096]">Supabase Cloud PostgreSQL</span>
          <span className="font-medium text-[#172033]">
            {supabaseConfigured
              ? 'Configured via environment variables'
              : 'Local mode (optional .env.local setup)'}
          </span>
        </div>
      </section>
    </div>
  );
}
