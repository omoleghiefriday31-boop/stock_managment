import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { StockMovementView } from '@/components/stock/stock-movement-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { canAccessPage } from '@/lib/ledger/permissions';

export const dynamic = 'force-dynamic';

export default async function StockMovementPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; variantId?: string }>;
}) {
  const sp = await searchParams;
  const session = await getWorkspaceSession();
  if (!session.portalEntered) {
    redirect('/welcome');
  }
  if (!canAccessPage(session.activeStaff.role, 'movement')) {
    redirect('/');
  }
  const store = getPersistentInventoryStore();

  const [items, suppliers, units, recentTransactions] = await Promise.all([
    Promise.resolve(store.listCatalogueItems(session.environment, false)),
    Promise.resolve(store.listSuppliers(session.environment)),
    Promise.resolve(store.listUnits()),
    Promise.resolve(store.listRecentTransactions(session.environment, 25)),
  ]);

  return (
    <AppShell
      environment={session.environment}
      activeStaff={session.activeStaff}
      staffList={session.staffList}
      initialNotifications={session.notifications}
    >
      <StockMovementView
        items={items}
        suppliers={suppliers}
        units={units}
        recentTransactions={recentTransactions}
        activeStaff={session.activeStaff}
        initialMode={sp.mode === 'out' ? 'out' : 'in'}
        initialVariantId={sp.variantId}
      />
    </AppShell>
  );
}
