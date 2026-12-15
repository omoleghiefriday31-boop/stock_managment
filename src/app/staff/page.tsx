import { Check, Mail, Phone, Shield } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ROLE_LABELS } from '@/lib/ledger/permissions';
import { getWorkspaceSession } from '@/lib/data/session';
import type { StaffRole } from '@/lib/types/inventory';

export const dynamic = 'force-dynamic';

const ROLE_SUMMARIES: Array<{
  role: StaffRole;
  badgeClass: string;
  capabilities: string[];
}> = [
  {
    role: 'administrator',
    badgeClass:
      'bg-[var(--accent-soft-bg)] text-[var(--accent-primary)] border-[var(--accent-soft-border)]',
    capabilities: [
      'Full access across dashboard, inventory, and reports',
      'Create, rename, edit, and deactivate categories & products',
      'Record stock in, stock out, and approve adjustments',
      'Manage staff members and system settings',
    ],
  },
  {
    role: 'inventory_manager',
    badgeClass:
      'bg-[var(--status-purple-bg)] text-[var(--status-purple)] border-[var(--status-purple-border)]',
    capabilities: [
      'Manage product categories, types, and variants',
      'Record incoming deliveries and usage',
      'Manage batches and reconcile inventory',
      'View and export reports',
    ],
  },
  {
    role: 'store_officer',
    badgeClass:
      'bg-[var(--status-green-bg)] text-[var(--status-green)] border-[var(--status-green-border)]',
    capabilities: [
      'Record authorized stock in and stock out movements',
      'Browse available store inventory',
      'View relevant movement history',
    ],
  },
  {
    role: 'management',
    badgeClass:
      'bg-[var(--status-orange-bg)] text-[var(--status-orange)] border-[var(--status-orange-border)]',
    capabilities: [
      'View Overview dashboard and stock levels',
      'View and export historical reports',
      'Read-only access (no direct stock changes)',
    ],
  },
];

export default async function StaffPage() {
  const session = await getWorkspaceSession();

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Staff &amp; Roles
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Team members and role-based permissions enforced across the inventory ledger.
          </p>
        </div>

        {/* Team Member Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {session.staffList.map((member) => {
            const roleMeta = ROLE_SUMMARIES.find((r) => r.role === member.role);
            const isCurrent = member.id === session.activeStaff.id;
            return (
              <div
                key={member.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-xs font-semibold text-[var(--accent-primary)]">
                      {member.fullName
                        .split(' ')
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join('')}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        {member.fullName}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {member.department || 'Store Operations'}
                      </div>
                    </div>
                  </div>
                  {isCurrent && (
                    <span className="rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-green)]">
                      You
                    </span>
                  )}
                </div>

                <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                  <div className="flex items-center gap-1.5 truncate">
                    <Mail className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{member.email}</span>
                  </div>
                  {member.phone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="tabular-nums">{member.phone}</span>
                    </div>
                  )}
                </div>

                <div className="pt-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${roleMeta?.badgeClass ?? ''}`}
                  >
                    <Shield className="h-3 w-3" />
                    {ROLE_LABELS[member.role]}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Role Permissions Matrix */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Role Capabilities
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Switch your acting staff member in the top bar anytime to preview how each role experiences the store.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {ROLE_SUMMARIES.map((item) => (
              <div
                key={item.role}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
              >
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${item.badgeClass}`}
                >
                  {ROLE_LABELS[item.role]}
                </span>
                <ul className="space-y-1.5">
                  {item.capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="flex items-start gap-2 text-xs text-[var(--text-secondary)]"
                    >
                      <Check className="h-3.5 w-3.5 text-[var(--status-green)] shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
