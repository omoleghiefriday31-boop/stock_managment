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
      supplierId?: string | null;
      receivedDate: string;
      batchNumber?: string | null;
      expiryDate?: string | null;
      notes?: string | null;
      isOpening?: boolean;
    };

    const tx = await store.recordStockIn(
      {
        ...body,
        performedBy: session.activeStaff.id,
      },
      session.environment,
      session.activeStaff.role
    );

    return NextResponse.json({ transaction: tx }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
