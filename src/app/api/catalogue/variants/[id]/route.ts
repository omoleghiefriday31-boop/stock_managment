import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import { dispatchCriticalStockAlertForVariant } from '@/lib/notifications/critical-alerts';
import type { AllocationStrategy, DateFilterPreset } from '@/lib/types/inventory';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const { searchParams } = new URL(req.url);
    const preset = searchParams.get('preset') as DateFilterPreset | null;
    const start = searchParams.get('start');
    const end = searchParams.get('end');

    const detail = await store.getVariantDetail(
      id,
      session.environment,
      preset ?? undefined,
      start,
      end
    );
    if (!detail) {
      return NextResponse.json({ error: 'Variant not found.' }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const body = (await req.json()) as {
      name?: string;
      sku?: string;
      unitCode?: string;
      minStockThreshold?: number;
      criticalStockThreshold?: number;
      reorderQuantity?: number;
      trackBatches?: boolean;
      trackExpiry?: boolean;
      allocationStrategy?: AllocationStrategy;
      customAttributes?: Record<string, string | number>;
      isActive?: boolean;
    };

    const updated = await store.updateVariant(
      id,
      body,
      session.environment,
      session.activeStaff.role
    );

    try {
      await dispatchCriticalStockAlertForVariant(
        store,
        session.environment,
        id,
        { appBaseUrl: req.nextUrl.origin }
      );
    } catch (alertErr) {
      console.error('[CriticalAlertDispatch] Variant threshold update alert error:', alertErr);
    }

    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
