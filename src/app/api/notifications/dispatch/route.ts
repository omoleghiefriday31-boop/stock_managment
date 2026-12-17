import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/data/api-helpers';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { canRolePerform } from '@/lib/ledger/permissions';
import {
  dispatchAllPendingCriticalAlerts,
  dispatchCriticalStockAlertForVariant,
  getAlertTransportConfig,
  sendTestCriticalAlert,
} from '@/lib/notifications/critical-alerts';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const transportStatus = getAlertTransportConfig(session.staffList);
    return NextResponse.json({ transportStatus });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    if (!canRolePerform(session.activeStaff.role, 'manage_catalogue')) {
      return NextResponse.json(
        { error: 'Only Administrators or Inventory Managers can dispatch external alerts.' },
        { status: 403 }
      );
    }

    const store = getPersistentInventoryStore();
    const body = (await req.json().catch(() => ({}))) as {
      mode?: 'test' | 'pending' | 'variant';
      variantId?: string;
      force?: boolean;
    };
    const origin = req.nextUrl.origin;
    const transportStatus = getAlertTransportConfig(session.staffList);

    if (body.mode === 'test') {
      const result = await sendTestCriticalAlert(
        store,
        session.environment,
        origin
      );
      return NextResponse.json({
        dispatched: [result],
        transportStatus,
      });
    }

    if (body.variantId) {
      const single = await dispatchCriticalStockAlertForVariant(
        store,
        session.environment,
        body.variantId,
        { force: Boolean(body.force), appBaseUrl: origin }
      );
      return NextResponse.json({
        dispatched: single ? [single] : [],
        transportStatus,
      });
    }

    const dispatched = await dispatchAllPendingCriticalAlerts(
      store,
      session.environment,
      { force: Boolean(body.force), appBaseUrl: origin }
    );
    return NextResponse.json({
      dispatched,
      transportStatus,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
