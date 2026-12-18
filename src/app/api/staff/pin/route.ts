import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import { canRolePerform } from '@/lib/ledger/permissions';

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    if (!canRolePerform(session.activeStaff.role, 'manage_users')) {
      return NextResponse.json(
        { error: 'Only Administrators can set or reset team member PINs.' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      staffId?: string;
      pin?: string | null;
      reset?: boolean;
    };

    if (!body.staffId || typeof body.staffId !== 'string') {
      return NextResponse.json(
        { error: 'Staff member ID is required.' },
        { status: 400 }
      );
    }

    const store = getPersistentInventoryStore();
    const updated = await store.setStaffPin(
      body.staffId,
      body.reset ? null : (body.pin ?? ''),
      session.activeStaff.role
    );

    return NextResponse.json({ ok: true, staff: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
