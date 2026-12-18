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
      environment?: 'production';
      staffId?: string;
      action?: 'sign_out';
      portalEntered?: boolean;
    };
    const store = getPersistentInventoryStore();

    const res = NextResponse.json({ ok: true });

    if (body.action === 'sign_out') {
      res.cookies.set(PORTAL_COOKIE, '', {
        path: '/',
        sameSite: 'lax',
        maxAge: 0,
      });
      res.cookies.set('inv_portal_entered', '', {
        path: '/',
        sameSite: 'lax',
        maxAge: 0,
      });
      return res;
    }

    res.cookies.set(ENV_COOKIE, 'production', {
      path: '/',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
    });

    const sessionPayload = body as {
      staffId?: string;
      pin?: unknown;
      portalType?: unknown;
      portalEntered?: boolean;
    };
    const requestedPortal =
      sessionPayload.portalType === 'admin' || sessionPayload.portalType === 'staff'
        ? sessionPayload.portalType
        : undefined;
    const rawPin = typeof sessionPayload.pin === 'string' ? sessionPayload.pin.trim() : '';

    if (sessionPayload.staffId) {
      const staffList = await store.listStaff();
      const staff = staffList.find((s) => s.id === sessionPayload.staffId);
      if (!staff) {
        return NextResponse.json({ error: 'Staff profile not found.' }, { status: 404 });
      }
      if (!/^\d{4}$/.test(rawPin)) {
        return NextResponse.json(
          { error: 'Please enter your 4-digit personal PIN.' },
          { status: 400 }
        );
      }
      const verification = await store.verifyStaffPin(
        staff.id,
        rawPin,
        requestedPortal
      );
      if (!verification.ok) {
        if (verification.reason === 'wrong_portal') {
          return NextResponse.json(
            { error: 'This profile belongs to a different login portal.' },
            { status: 403 }
          );
        }
        return NextResponse.json(
          { error: `Incorrect 4-digit PIN for ${staff.fullName}.` },
          { status: 401 }
        );
      }
      res.cookies.set(STAFF_COOKIE, staff.id, {
        path: '/',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
    } else if (sessionPayload.portalEntered === true) {
      return NextResponse.json(
        { error: 'Select a profile and enter your 4-digit PIN to enter.' },
        { status: 400 }
      );
    }

    if (sessionPayload.portalEntered === true) {
      // Session-scoped cookie: stays signed in while navigating, returns to Welcome Page on new browser session
      res.cookies.set(PORTAL_COOKIE, '1', {
        path: '/',
        sameSite: 'lax',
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
