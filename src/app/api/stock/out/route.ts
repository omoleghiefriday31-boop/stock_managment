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
      quantity: number;
      reason: string;
      departmentOrProject?: string | null;
      recipientName?: string | null;
      batchId?: string | null;
      issuedDate: string;
      notes?: string | null;
    };

    const transactions = await store.recordStockOut(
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
      console.error('[CriticalAlertDispatch] Stock out alert error:', alertErr);
    }

    return NextResponse.json({ transactions, alertDispatch }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
