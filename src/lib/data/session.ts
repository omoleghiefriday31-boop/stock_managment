import { cookies } from 'next/headers';
import { getInventoryStore } from '@/lib/data/sqlite-store';
import type {
  DataEnvironment,
  NotificationItem,
  StaffMember,
} from '@/lib/types/inventory';

export const ENV_COOKIE = 'inv_environment';
export const STAFF_COOKIE = 'inv_staff_id';

export interface WorkspaceSession {
  environment: DataEnvironment;
  activeStaff: StaffMember;
  staffList: StaffMember[];
  supabaseConfigured: boolean;
  notifications: NotificationItem[];
}

export async function getWorkspaceSession(): Promise<WorkspaceSession> {
  const store = getInventoryStore();
  const staffList = store.listStaff();
  const cookieStore = await cookies();

  const rawEnv = cookieStore.get(ENV_COOKIE)?.value;
  const environment: DataEnvironment = rawEnv === 'production' ? 'production' : 'demo';

  const rawStaffId = cookieStore.get(STAFF_COOKIE)?.value;
  const activeStaff =
    staffList.find((s) => s.id === rawStaffId) ??
    staffList[0] ?? {
      id: 'staff-admin-1',
      fullName: 'Adaeze Okafor',
      email: 'adaeze.okafor@atelierstock.internal',
      role: 'administrator',
      department: 'Operations & Governance',
      isActive: true,
    };

  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const notifications = store.listNotifications(environment);

  return {
    environment,
    activeStaff,
    staffList,
    supabaseConfigured,
    notifications,
  };
}
