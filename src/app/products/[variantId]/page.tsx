import { notFound, redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { VariantDetailClient } from '@/components/products/variant-detail-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { canAccessPage } from '@/lib/ledger/permissions';

export const dynamic = 'force-dynamic';

export default async function VariantDetailPage({
  params,
}: {
  params: Promise<{ variantId: string }>;
}) {
  const { variantId } = await params;
  const session = await getWorkspaceSession();
  if (!session.portalEntered) {
    redirect('/welcome');
  }
  if (!canAccessPage(session.activeStaff.role, 'inventory')) {
    redirect('/');
  }
  const store = getPersistentInventoryStore();
  const detail = await store.getVariantDetail(variantId, session.environment);

  if (!detail) {
    notFound();
  }

  const [suppliers, units] = await Promise.all([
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
      <VariantDetailClient
        detail={detail}
        suppliers={suppliers}
        units={units}
        activeStaff={session.activeStaff}
      />
    </AppShell>
  );
}
