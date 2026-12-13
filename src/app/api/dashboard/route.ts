import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import type { DateFilterPreset } from '@/lib/types/inventory';

export async function GET(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();
    const { searchParams } = new URL(req.url);

    const preset = (searchParams.get('preset') as DateFilterPreset | null) ?? 'this_month';
    const start = searchParams.get('start');
    const end = searchParams.get('end');

    const overview = await store.getDashboardOverview(
      session.environment,
      preset,
      start,
      end
    );

    return NextResponse.json(overview);
  } catch (err) {
    return handleApiError(err);
  }
}
