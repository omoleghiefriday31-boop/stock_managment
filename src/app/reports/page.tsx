import { AppShell } from '@/components/layout/app-shell';
import { ReportsView } from '@/components/reports/reports-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const session = await getWorkspaceSession();
  const store = getInventoryStore();

  const initialReport = store.getReportSummary(
    session.environment,
    'this_month',
    null,
    null,
    undefined,
    'stock_usage'
  );
  const initialLogs = store.listReportLogs(session.environment, 15);
  const categories = store.listCategories(session.environment, true);
  const productTypes = store.listProductTypes(session.environment, undefined, true);
  const items = store.listCatalogueItems(session.environment, true);

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <ReportsView
        initialReport={initialReport}
        initialLogs={initialLogs}
        categories={categories}
        productTypes={productTypes}
        items={items}
        staffList={session.staffList}
        activeStaff={session.activeStaff}
      />
    </AppShell>
  );
}
