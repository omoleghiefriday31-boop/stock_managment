import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const notifications = await store.listNotifications(session.environment);
    return NextResponse.json({ notifications });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const body = (await req.json()) as { id?: string; all?: boolean };

    if (body.all) {
      await store.markAllNotificationsRead(session.environment);
    } else if (body.id) {
      await store.markNotificationRead(body.id, session.environment);
    }

    const notifications = await store.listNotifications(session.environment);
    return NextResponse.json({ notifications });
  } catch (err) {
    return handleApiError(err);
  }
}
