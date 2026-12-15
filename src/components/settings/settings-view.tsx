'use client';

import React from 'react';
import { CheckCircle2, Database, Ruler } from 'lucide-react';
import type { UnitOfMeasure } from '@/lib/types/inventory';

export function SettingsView({
  units,
  supabaseConfigured,
}: {
  units: UnitOfMeasure[];
  supabaseConfigured: boolean;
}) {
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your active live store workspace, supported measurement units, and database storage.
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
