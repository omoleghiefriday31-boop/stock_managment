import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { DashboardView } from '@/components/dashboard/dashboard-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const session = await getWorkspaceSession();
  if (!session.portalEntered) {
    redirect('/welcome');
  }
  const store = getPersistentInventoryStore();
  const [initialData, catalogueItems, suppliers, units] = await Promise.all([
    Promise.resolve(store.getDashboardOverview(session.environment, 'this_month')),
    Promise.resolve(store.listCatalogueItems(session.environment, false)),
    Promise.resolve(store.listSuppliers(session.environment)),
    Promise.resolve(store.listUnits()),
  ]);

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <DashboardView
        initialData={initialData}
        catalogueItems={catalogueItems}
        suppliers={suppliers}
        units={units}
        activeStaff={session.activeStaff}
        staffList={session.staffList}
      />
    </AppShell>
  );
}
