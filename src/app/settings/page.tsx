import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { SettingsView } from '@/components/settings/settings-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { canAccessPage, canRolePerform } from '@/lib/ledger/permissions';
import { getAlertTransportConfig } from '@/lib/notifications/critical-alerts';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const session = await getWorkspaceSession();
  if (!session.portalEntered) {
    redirect('/welcome');
  }
  if (!canAccessPage(session.activeStaff.role, 'settings')) {
    redirect('/');
  }
  const store = getPersistentInventoryStore();
  const [units, allItems] = await Promise.all([
    Promise.resolve(store.listUnits()),
    Promise.resolve(store.listCatalogueItems(session.environment, false)),
  ]);
  const lowStockItems = allItems.filter(
    (item) =>
      item.stockStatus === 'low_stock' ||
      item.stockStatus === 'critical' ||
      item.stockStatus === 'out_of_stock'
  );
  const alertTransportConfig = getAlertTransportConfig(session.staffList);
  const canManageAlerts = canRolePerform(
    session.activeStaff.role,
    'manage_catalogue'
  );

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <SettingsView
        units={units}
        supabaseConfigured={session.supabaseConfigured}
        alertTransportConfig={alertTransportConfig}
        canManageAlerts={canManageAlerts}
        lowStockItems={lowStockItems}
      />
    </AppShell>
  );
}
