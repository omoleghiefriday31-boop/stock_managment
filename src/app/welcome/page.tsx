import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { roundQty } from '@/lib/ledger/calculator';
import { WelcomePortal, type WelcomeStoreMetrics } from '@/components/welcome/welcome-portal';

export const dynamic = 'force-dynamic';

export default async function WelcomePage() {
  const session = await getWorkspaceSession();
  const store = getPersistentInventoryStore();

  let metrics: WelcomeStoreMetrics = {
    activeSkus: 0,
    categoriesCount: 0,
    lowOrOutCount: 0,
    stockDisplayValue: '0',
    stockDisplayLabel: 'Store Stock',
    storageMode: session.supabaseConfigured ? 'cloud' : 'local',
  };

  try {
    const [items, categories] = await Promise.all([
      Promise.resolve(store.listCatalogueItems(session.environment, false)),
      Promise.resolve(store.listCategories(session.environment, false)),
    ]);

    let lowOrOutCount = 0;
    const unitTotals = new Map<string, number>();

    for (const item of items) {
      if (
        item.stockStatus === 'low_stock' ||
        item.stockStatus === 'critical' ||
        item.stockStatus === 'out_of_stock'
      ) {
        lowOrOutCount += 1;
      }
      unitTotals.set(
        item.variant.unitCode,
        roundQty((unitTotals.get(item.variant.unitCode) ?? 0) + item.currentQuantity)
      );
    }

    const sortedUnits = Array.from(unitTotals.entries()).sort((a, b) => b[1] - a[1]);
    let stockDisplayValue = '0';
    let stockDisplayLabel = 'Units in Store';
    if (sortedUnits.length === 1) {
      stockDisplayValue = sortedUnits[0][1].toLocaleString('en-US');
      stockDisplayLabel = `${sortedUnits[0][0]} in Store`;
    } else if (sortedUnits.length > 1) {
      stockDisplayValue = `${sortedUnits[0][1].toLocaleString('en-US')}+`;
      stockDisplayLabel = `${sortedUnits.length} Unit Types`;
    }

    metrics = {
      activeSkus: items.length,
      categoriesCount: categories.length,
      lowOrOutCount,
      stockDisplayValue,
      stockDisplayLabel,
      storageMode: session.supabaseConfigured ? 'cloud' : 'local',
    };
  } catch {
    // Keep graceful fallback metrics if store is temporarily unreachable
  }

  return (
    <WelcomePortal
      staffList={session.staffList}
      initialStaffId={session.activeStaff.id}
      metrics={metrics}
    />
  );
}
