import { AppShell } from '@/components/layout/app-shell';
import { SettingsView } from '@/components/settings/settings-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const session = await getWorkspaceSession();
  const store = getPersistentInventoryStore();
  const units = await store.listUnits();

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <SettingsView
        environment={session.environment}
        units={units}
        supabaseConfigured={session.supabaseConfigured}
      />
    </AppShell>
  );
}
