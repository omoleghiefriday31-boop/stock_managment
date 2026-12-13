import { NextRequest, NextResponse } from 'next/server';
import {
  ENV_COOKIE,
  getWorkspaceSession,
  PORTAL_COOKIE,
  STAFF_COOKIE,
} from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const units = await store.listUnits();
    return NextResponse.json({
      ...session,
      units,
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
      action?: 'reset_demo' | 'sign_out';
      portalEntered?: boolean;
    };
    const store = getPersistentInventoryStore();

    if (body.action === 'reset_demo') {
      await store.resetDemoSandbox();
    }

    const res = NextResponse.json({ ok: true });

    if (body.action === 'sign_out') {
      res.cookies.set(PORTAL_COOKIE, '', {
        path: '/',
        sameSite: 'lax',
        maxAge: 0,
      });
      return res;
    }

    if (body.environment === 'demo' || body.environment === 'production') {
      res.cookies.set(ENV_COOKIE, body.environment, {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
    }

    if (body.staffId) {
      const staffList = await store.listStaff();
      const staff = staffList.find((s) => s.id === body.staffId);
      if (!staff) {
        return NextResponse.json({ error: 'Staff profile not found.' }, { status: 404 });
      }
      res.cookies.set(STAFF_COOKIE, staff.id, {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
    }

    if (body.portalEntered === true) {
      res.cookies.set(PORTAL_COOKIE, '1', {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
    } else if (body.portalEntered === false) {
      res.cookies.set(PORTAL_COOKIE, '', {
        path: '/',
        sameSite: 'lax',
        maxAge: 0,
      });
    }

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
