import { Check, Shield } from 'lucide-react';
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
    badgeClass: 'bg-[#EEF2FF] text-[#4263EB] border-[#D3DCFA]',
    capabilities: [
      'Full access across dashboard, inventory, and reports',
      'Create, rename, edit, and deactivate categories & products',
      'Record stock in, stock out, and approve adjustments',
      'Manage staff members and system settings',
    ],
  },
  {
    role: 'inventory_manager',
    badgeClass: 'bg-[#F3EFFE] text-[#8055CC] border-[#DDD2FA]',
    capabilities: [
      'Manage product categories, types, and variants',
      'Record incoming deliveries and usage',
      'Manage batches and reconcile inventory',
      'View and export reports',
    ],
  },
  {
    role: 'store_officer',
    badgeClass: 'bg-[#ECFDF5] text-[#168653] border-[#BDE8D3]',
    capabilities: [
      'Record authorized stock in and stock out movements',
      'Browse available store inventory',
      'View relevant movement history',
    ],
  },
  {
    role: 'management',
    badgeClass: 'bg-[#FFF7ED] text-[#D77A27] border-[#FED7AA]',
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
          <h1 className="text-2xl font-semibold tracking-tight text-[#172033]">
            Staff & Roles
          </h1>
          <p className="mt-1 text-sm text-[#748096]">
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
                className="rounded-2xl border border-[#E7EAF0] bg-white p-5 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-semibold text-[#4263EB]">
                      {member.fullName
                        .split(' ')
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join('')}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[#172033]">
                        {member.fullName}
                      </div>
                      <div className="text-xs text-[#748096]">
                        {member.department || 'Store Operations'}
                      </div>
                    </div>
                  </div>
                  {isCurrent && (
                    <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#168653]">
                      You
                    </span>
                  )}
                </div>

                <div className="text-xs text-[#748096] truncate">
                  {member.email}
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
        <section className="rounded-2xl border border-[#E7EAF0] bg-white p-6 shadow-2xs space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#172033]">
              Role Capabilities
            </h2>
            <p className="text-xs text-[#748096]">
              Switch your acting staff member in the top bar anytime to preview how each role experiences the store.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {ROLE_SUMMARIES.map((item) => (
              <div
                key={item.role}
                className="rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-4 space-y-2.5"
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
                      className="flex items-start gap-2 text-xs text-[#526077]"
                    >
                      <Check className="h-3.5 w-3.5 text-[#168653] shrink-0 mt-0.5" />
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
