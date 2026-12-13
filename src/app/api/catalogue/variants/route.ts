import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import type { AllocationStrategy } from '@/lib/types/inventory';

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const body = (await req.json()) as {
      productTypeId: string;
      name: string;
      sku: string;
      unitCode: string;
      minStockThreshold: number;
      criticalStockThreshold?: number;
      reorderQuantity: number;
      trackBatches?: boolean;
      trackExpiry?: boolean;
      allocationStrategy?: AllocationStrategy;
      customAttributes?: Record<string, string | number>;
      openingQuantity?: number;
    };

    const created = await store.createVariant(
      {
        ...body,
        performedBy: session.activeStaff.id,
      },
      session.environment,
      session.activeStaff.role
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
