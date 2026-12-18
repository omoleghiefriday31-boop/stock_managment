import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { StaffDirectoryView } from '@/components/staff/staff-directory-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { canAccessPage, canRolePerform } from '@/lib/ledger/permissions';

export const dynamic = 'force-dynamic';

export default async function StaffPage() {
  const session = await getWorkspaceSession();
  if (!session.portalEntered) {
    redirect('/welcome');
  }
  if (!canAccessPage(session.activeStaff.role, 'staff')) {
    redirect('/');
  }

  const store = getPersistentInventoryStore();
  const pinStorageReady = await store.isPinStorageReady();
  const canManagePins = canRolePerform(session.activeStaff.role, 'manage_users');

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <StaffDirectoryView
        initialStaff={session.staffList}
        activeStaffId={session.activeStaff.id}
        canManagePins={canManagePins}
        pinStorageReady={pinStorageReady}
        supabaseConfigured={session.supabaseConfigured}
      />
    </AppShell>
  );
}
