import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import { dispatchCriticalStockAlertForVariant } from '@/lib/notifications/critical-alerts';

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const body = (await req.json()) as {
      variantId: string;
      direction: 'increase' | 'decrease';
      quantity: number;
      reason: string;
      notes?: string | null;
    };

    const transaction = await store.recordAdjustment(
      {
        ...body,
        performedBy: session.activeStaff.id,
      },
      session.environment,
      session.activeStaff.role
    );

    let alertDispatch = null;
    try {
      alertDispatch = await dispatchCriticalStockAlertForVariant(
        store,
        session.environment,
        body.variantId,
        { appBaseUrl: req.nextUrl.origin }
      );
    } catch (alertErr) {
      console.error('[CriticalAlertDispatch] Adjustment alert error:', alertErr);
    }

    return NextResponse.json({ transaction, alertDispatch }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
