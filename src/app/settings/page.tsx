import { AppShell } from '@/components/layout/app-shell';
import { SettingsView } from '@/components/settings/settings-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const session = await getWorkspaceSession();
  const store = getInventoryStore();
  const units = store.listUnits();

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
