import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function GET(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    const store = getInventoryStore();
    const { searchParams } = new URL(req.url);
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') ?? 40)));
    const transactions = store.listRecentTransactions(session.environment, limit);
    return NextResponse.json({ transactions });
  } catch (err) {
    return handleApiError(err);
  }
}
