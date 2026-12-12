import type { StaffRole } from '@/lib/types/inventory';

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
  ]),
  management: new Set<PermissionAction>([
    'view_dashboard',
    'view_catalogue',
    'view_reports',
    'export_reports',
  ]),
};

export function canRolePerform(
  role: StaffRole,
  action: PermissionAction
): boolean {
  return ROLE_MATRIX[role]?.has(action) ?? false;
}

export const ROLE_LABELS: Record<StaffRole, string> = {
  administrator: 'Administrator',
  inventory_manager: 'Inventory Manager',
  store_officer: 'Store Officer',
  management: 'Management',
};
