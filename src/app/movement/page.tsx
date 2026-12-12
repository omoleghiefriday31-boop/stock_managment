import { AppShell } from '@/components/layout/app-shell';
import { StockMovementView } from '@/components/stock/stock-movement-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';

export const dynamic = 'force-dynamic';

export default async function StockMovementPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; variantId?: string }>;
}) {
  const sp = await searchParams;
  const session = await getWorkspaceSession();
  const store = getInventoryStore();

  const items = store.listCatalogueItems(session.environment, false);
  const suppliers = store.listSuppliers(session.environment);
  const units = store.listUnits();
  const recentTransactions = store.listRecentTransactions(session.environment, 25);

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
