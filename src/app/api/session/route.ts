import { NextRequest, NextResponse } from 'next/server';
import {
  ENV_COOKIE,
  getWorkspaceSession,
  STAFF_COOKIE,
} from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const store = getInventoryStore();
    return NextResponse.json({
      ...session,
      units: store.listUnits(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      environment?: 'demo' | 'production';
      staffId?: string;
      action?: 'reset_demo';
    };
    const store = getInventoryStore();

    if (body.action === 'reset_demo') {
      store.resetDemoSandbox();
    }

    const res = NextResponse.json({ ok: true });

    if (body.environment === 'demo' || body.environment === 'production') {
      res.cookies.set(ENV_COOKIE, body.environment, {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
    }

    if (body.staffId) {
      const staff = store.listStaff().find((s) => s.id === body.staffId);
      if (!staff) {
        return NextResponse.json({ error: 'Staff profile not found.' }, { status: 404 });
      }
      res.cookies.set(STAFF_COOKIE, staff.id, {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
    }

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
