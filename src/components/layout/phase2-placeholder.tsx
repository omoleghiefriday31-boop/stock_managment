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
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172033]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Overview
          </Link>
          <div className="mt-2 flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-[#172033]">
              {title}
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#F3C6D2] bg-[#FDF2F5] px-2.5 py-0.5 text-xs font-medium text-[#8D1435]">
              <Clock className="h-3 w-3" />
              Increment 2 Module
            </span>
          </div>
          <p className="mt-1 text-sm text-[#64748B]">{description}</p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-2xs space-y-4">
          <div className="text-sm font-semibold text-[#172033]">
            Scoped Capabilities (Built on the Validated Increment 1 Ledger)
          </div>
          <ul className="space-y-2.5">
            {plannedFeatures.map((feat) => (
              <li
                key={feat}
                className="flex items-start gap-2.5 text-sm text-[#475569]"
              >
                <CheckCircle2 className="h-4 w-4 text-[#16A36A] shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
          <div className="pt-2 border-t border-[#F1F5F9] text-xs text-[#64748B]">
            Increment 1 validates the core stock calculation engine, Overview Dashboard, Products Catalogue, Stock-In, and Stock-Out workflows before activating Increment 2 modules.
          </div>
        </div>
      </div>
    </AppShell>
  );
}
