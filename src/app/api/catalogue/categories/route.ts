import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import { handleApiError } from '@/lib/data/api-helpers';
import type { CustomFieldDefinition } from '@/lib/types/inventory';

export async function POST(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getInventoryStore();
    const body = (await req.json()) as {
      name: string;
      description?: string;
      customFieldSchema?: CustomFieldDefinition[];
    };

    const created = store.createCategory(
      body,
      session.environment,
      session.activeStaff.role
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
