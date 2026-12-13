import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { DashboardView } from '@/components/dashboard/dashboard-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const session = await getWorkspaceSession();
  if (!session.portalEntered) {
    redirect('/welcome');
  }
  const store = getInventoryStore();
  const initialData = store.getDashboardOverview(session.environment, 'this_month');
  const catalogueItems = store.listCatalogueItems(session.environment, false);
  const suppliers = store.listSuppliers(session.environment);
  const units = store.listUnits();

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
      />
    </AppShell>
  );
}
