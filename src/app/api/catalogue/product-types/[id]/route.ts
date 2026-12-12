import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getWorkspaceSession();
    const store = getInventoryStore();
    const body = (await req.json()) as {
      name?: string;
      description?: string | null;
      isActive?: boolean;
    };

    const updated = store.updateProductType(
      id,
      body,
      session.environment,
      session.activeStaff.role
    );
    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
