import { NextResponse } from 'next/server';
import {
  getPersistentInventoryStore,
  getStorageBackendMode,
} from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';

export const dynamic = 'force-dynamic';

/**
 * Lightweight database health & keep-alive endpoint.
 * Executes read-only table queries against the active persistent store
 * (Supabase PostgreSQL on Vercel) without exposing sensitive staff or stock details.
 */
export async function GET() {
  try {
    const store = getPersistentInventoryStore();
    const [units, staff, categories] = await Promise.all([
      Promise.resolve(store.listUnits()),
      Promise.resolve(store.listStaff()),
      Promise.resolve(store.listCategories('production')),
    ]);

    return NextResponse.json(
      {
        ok: true,
        backend: getStorageBackendMode(),
        checkedAt: new Date().toISOString(),
        counts: {
          units: units.length,
          staff: staff.length,
          categories: categories.length,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
      }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
