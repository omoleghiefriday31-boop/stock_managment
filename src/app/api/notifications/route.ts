import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const store = getInventoryStore();
    const notifications = store.listNotifications(session.environment);
    return NextResponse.json({ notifications });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getInventoryStore();
    const body = (await req.json()) as { id?: string; all?: boolean };

    if (body.all) {
      store.markAllNotificationsRead(session.environment);
    } else if (body.id) {
      store.markNotificationRead(body.id, session.environment);
    }

    const notifications = store.listNotifications(session.environment);
    return NextResponse.json({ notifications });
  } catch (err) {
    return handleApiError(err);
  }
}
