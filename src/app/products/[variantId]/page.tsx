import { notFound } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { VariantDetailClient } from '@/components/products/variant-detail-view';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';

export const dynamic = 'force-dynamic';

export default async function VariantDetailPage({
  params,
}: {
  params: Promise<{ variantId: string }>;
}) {
  const { variantId } = await params;
  const session = await getWorkspaceSession();
  const store = getInventoryStore();
  const detail = store.getVariantDetail(variantId, session.environment);

  if (!detail) {
    notFound();
  }

  const suppliers = store.listSuppliers(session.environment);
  const units = store.listUnits();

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
