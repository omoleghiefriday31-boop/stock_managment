import { AppShell } from '@/components/layout/app-shell';
import { ReportsView } from '@/components/reports/reports-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const session = await getWorkspaceSession();
  const store = getPersistentInventoryStore();

  const [initialReport, initialLogs, categories, productTypes, items] = await Promise.all([
    Promise.resolve(
      store.getReportSummary(
        session.environment,
        'this_month',
        null,
        null,
        undefined,
        'stock_usage'
      )
    ),
    Promise.resolve(store.listReportLogs(session.environment, 15)),
    Promise.resolve(store.listCategories(session.environment, true)),
    Promise.resolve(store.listProductTypes(session.environment, undefined, true)),
    Promise.resolve(store.listCatalogueItems(session.environment, true)),
  ]);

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
