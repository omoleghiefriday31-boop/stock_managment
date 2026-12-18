import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { CatalogueView } from '@/components/products/catalogue-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { canAccessPage } from '@/lib/ledger/permissions';

export const dynamic = 'force-dynamic';

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const session = await getWorkspaceSession();
  if (!session.portalEntered) {
    redirect('/welcome');
  }
  if (!canAccessPage(session.activeStaff.role, 'inventory')) {
    redirect('/');
  }
  const store = getPersistentInventoryStore();

  const [categories, productTypes, items, suppliers, units] = await Promise.all([
    Promise.resolve(store.listCategories(session.environment, true)),
    Promise.resolve(store.listProductTypes(session.environment, undefined, true)),
    Promise.resolve(store.listCatalogueItems(session.environment, true)),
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
