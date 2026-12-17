import { cookies } from 'next/headers';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { isSupabaseStoreConfigured } from '@/lib/data/supabase-store';
import type {
  DataEnvironment,
  NotificationItem,
  StaffMember,
} from '@/lib/types/inventory';

export const ENV_COOKIE = 'inv_environment';
export const STAFF_COOKIE = 'inv_staff_id';
export const PORTAL_COOKIE = 'inv_portal_session';

export interface WorkspaceSession {
  environment: DataEnvironment;
  activeStaff: StaffMember;
  staffList: StaffMember[];
  supabaseConfigured: boolean;
  notifications: NotificationItem[];
  portalEntered: boolean;
}

export async function getWorkspaceSession(): Promise<WorkspaceSession> {
  const store = getPersistentInventoryStore();
  const cookieStore = await cookies();
  const environment: DataEnvironment = 'production';

  const [staffList, notifications] = await Promise.all([
    Promise.resolve(store.listStaff()),
    Promise.resolve(store.listNotifications(environment)),
  ]);

  const rawStaffId = cookieStore.get(STAFF_COOKIE)?.value;
  const activeStaff =
    staffList.find((s) => s.id === rawStaffId) ??
    staffList[0] ?? {
      id: 'staff-admin-1',
      fullName: 'FRIDAY',
      email: 'omoleghiefriday31@gmail.com',
      phone: '07081041603',
      role: 'administrator',
      department: 'Operations & Governance',
      isActive: true,
    };

  const supabaseConfigured = isSupabaseStoreConfigured();
  const portalEntered = cookieStore.get(PORTAL_COOKIE)?.value === '1';

  return {
    environment,
    activeStaff,
    staffList,
    supabaseConfigured,
    notifications,
    portalEntered,
  };
}
