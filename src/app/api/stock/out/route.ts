import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';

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

    return NextResponse.json({ transactions }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
