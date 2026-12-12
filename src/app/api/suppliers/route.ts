import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getInventoryStore();
    const body = (await req.json()) as {
      name: string;
      contactName?: string;
      email?: string;
      phone?: string;
    };

    const created = store.createSupplier(
      body,
      session.environment,
      session.activeStaff.role
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
