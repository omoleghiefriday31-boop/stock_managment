import { NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const store = getInventoryStore();

    return NextResponse.json({
      environment: session.environment,
      categories: store.listCategories(session.environment, true),
      productTypes: store.listProductTypes(session.environment, undefined, true),
      items: store.listCatalogueItems(session.environment, true),
      suppliers: store.listSuppliers(session.environment),
      units: store.listUnits(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
