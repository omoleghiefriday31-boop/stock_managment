import { AppShell } from '@/components/layout/app-shell';
import { CatalogueView } from '@/components/products/catalogue-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';

export const dynamic = 'force-dynamic';

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const session = await getWorkspaceSession();
  const store = getInventoryStore();

  const categories = store.listCategories(session.environment, true);
  const productTypes = store.listProductTypes(session.environment, undefined, true);
  const items = store.listCatalogueItems(session.environment, true);
  const suppliers = store.listSuppliers(session.environment);
  const units = store.listUnits();

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <CatalogueView
        categories={categories}
        productTypes={productTypes}
        items={items}
        suppliers={suppliers}
        units={units}
        activeStaff={session.activeStaff}
        initialStatusFilter={sp.status}
      />
    </AppShell>
  );
}
