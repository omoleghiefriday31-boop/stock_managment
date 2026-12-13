import { getInventoryStore } from '@/lib/data/sqlite-store';
import type { AsyncInventoryStore } from '@/lib/data/store-types';
import {
  getSupabaseStore,
  isSupabaseStoreConfigured,
} from '@/lib/data/supabase-store';

export type StorageBackendMode = 'supabase' | 'sqlite';

export function getStorageBackendMode(): StorageBackendMode {
  return isSupabaseStoreConfigured() ? 'supabase' : 'sqlite';
}

/**
 * Returns the persistent Supabase PostgreSQL store when configured via env vars,
 * or delegates directly to the SQLite store (keeping local standalone & Vitest mocks intact).
 */
export function getPersistentInventoryStore(): AsyncInventoryStore {
  if (isSupabaseStoreConfigured()) {
    return getSupabaseStore();
  }
  return getInventoryStore();
}
