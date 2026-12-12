import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { getWorkspaceSession } from '@/lib/data/session';

export async function Phase2ModulePage({
  title,
  description,
  plannedFeatures,
}: {
  title: string;
  description: string;
  plannedFeatures: string[];
}) {
  const session = await getWorkspaceSession();

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
    >
      <div className="max-w-3xl space-y-6">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Overview
          </Link>
          <div className="mt-2 flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {title}
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent-primary)]">
              <Clock className="h-3 w-3" />
              Increment 2 Module
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{description}</p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-4">
          <div className="text-sm font-semibold text-[var(--text-primary)]">
            Scoped Capabilities (Built on the Validated Increment 1 Ledger)
          </div>
          <ul className="space-y-2.5">
            {plannedFeatures.map((feat) => (
              <li
                key={feat}
                className="flex items-start gap-2.5 text-sm text-[var(--text-nav)]"
              >
                <CheckCircle2 className="h-4 w-4 text-[var(--status-green)] shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
          <div className="pt-2 border-t border-[var(--border-row)] text-xs text-[var(--text-secondary)]">
            Increment 1 validates the core stock calculation engine, Overview Dashboard, Products Catalogue, Stock-In, and Stock-Out workflows before activating Increment 2 modules.
          </div>
        </div>
      </div>
    </AppShell>
  );
}
