import { NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const store = getPersistentInventoryStore();

    const [categories, productTypes, items, suppliers, units] = await Promise.all([
      Promise.resolve(store.listCategories(session.environment, true)),
      Promise.resolve(store.listProductTypes(session.environment, undefined, true)),
      Promise.resolve(store.listCatalogueItems(session.environment, true)),
      Promise.resolve(store.listSuppliers(session.environment)),
      Promise.resolve(store.listUnits()),
    ]);

    return NextResponse.json({
      environment: session.environment,
      categories,
      productTypes,
      items,
      suppliers,
      units,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
