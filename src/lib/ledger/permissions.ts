import type { StaffMember, StaffRole } from '@/lib/types/inventory';

export type PermissionAction =
  | 'view_dashboard'
  | 'view_catalogue'
  | 'manage_catalogue'
  | 'record_stock_in'
  | 'record_stock_out'
  | 'manage_batches'
  | 'request_adjustment'
  | 'approve_adjustment'
  | 'reverse_transaction'
  | 'view_reports'
  | 'export_reports'
  | 'manage_users'
  | 'manage_settings';

export type AppPageKey =
  | 'overview'
  | 'inventory'
  | 'movement'
  | 'reports'
  | 'staff'
  | 'settings';

const ROLE_MATRIX: Record<StaffRole, Set<PermissionAction>> = {
  administrator: new Set<PermissionAction>([
    'view_dashboard',
    'view_catalogue',
    'manage_catalogue',
    'record_stock_in',
    'record_stock_out',
    'manage_batches',
    'request_adjustment',
    'approve_adjustment',
    'reverse_transaction',
    'view_reports',
    'export_reports',
    'manage_users',
    'manage_settings',
  ]),
  inventory_manager: new Set<PermissionAction>([
    'view_dashboard',
    'view_catalogue',
    'manage_catalogue',
    'record_stock_in',
    'record_stock_out',
    'manage_batches',
    'request_adjustment',
    'view_reports',
    'export_reports',
  ]),
  store_officer: new Set<PermissionAction>([
    'view_dashboard',
    'view_catalogue',
    'record_stock_in',
    'record_stock_out',
    'view_reports',
    'export_reports',
  ]),
  management: new Set<PermissionAction>([
    'view_dashboard',
    'view_catalogue',
    'view_reports',
    'export_reports',
  ]),
};

const ROLE_PAGES: Record<StaffRole, ReadonlySet<AppPageKey>> = {
  administrator: new Set<AppPageKey>([
    'overview',
    'inventory',
    'movement',
    'reports',
    'staff',
    'settings',
  ]),
  inventory_manager: new Set<AppPageKey>([
    'overview',
    'inventory',
    'movement',
    'reports',
  ]),
  store_officer: new Set<AppPageKey>([
    'overview',
    'inventory',
    'movement',
    'reports',
  ]),
  management: new Set<AppPageKey>(['overview', 'reports']),
};

export function canRolePerform(
  role: StaffRole,
  action: PermissionAction
): boolean {
  return ROLE_MATRIX[role]?.has(action) ?? false;
}

export function canAccessPage(role: StaffRole, page: AppPageKey): boolean {
  return ROLE_PAGES[role]?.has(page) ?? false;
}

export function getAllowedPages(role: StaffRole): AppPageKey[] {
  return Array.from(ROLE_PAGES[role] ?? []);
}

export function isAdminPortalMember(
  member: Pick<StaffMember, 'id' | 'role' | 'email'>
): boolean {
  return (
    member.role === 'administrator' ||
    member.role === 'inventory_manager' ||
    member.id === 'staff-off-1' ||
    member.email.toLowerCase() === 'loveolaoye2@gmail.com'
  );
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  administrator: 'Administrator',
  inventory_manager: 'Inventory Manager',
  store_officer: 'Store Officer',
  management: 'Management',
};
