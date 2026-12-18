import type {
  AdjustmentPayload,
  Batch,
  CatalogueItemView,
  Category,
  CustomFieldDefinition,
  DashboardOverviewData,
  DataEnvironment,
  DateFilterPreset,
  NotificationItem,
  ProductType,
  QuickItemPayload,
  RecentTransactionView,
  ReportAuditLogEntry,
  ReportDatePreset,
  ReportFiltersInput,
  ReportSummaryData,
  ReportType,
  ReversalPayload,
  StaffMember,
  StaffRole,
  StockInPayload,
  StockOutPayload,
  StockTransaction,
  Supplier,
  UnitOfMeasure,
  Variant,
  VariantDetailView,
} from '@/lib/types/inventory';

type Promisable<T> = T | Promise<T>;

export interface AsyncInventoryStore {
  resetDemoSandbox(): Promisable<void>;
  listUnits(): Promisable<UnitOfMeasure[]>;
  listStaff(): Promisable<StaffMember[]>;
  verifyStaffPin(
    staffId: string,
    pin: string,
    portalType?: 'admin' | 'staff'
  ): Promisable<{
    ok: boolean;
    reason?: 'not_found' | 'wrong_portal' | 'invalid_pin';
    staff: StaffMember | null;
  }>;
  setStaffPin(
    staffId: string,
    pin: string | null,
    actorRole: StaffRole
  ): Promisable<StaffMember>;
  isPinStorageReady(): Promisable<boolean>;
  listSuppliers(env: DataEnvironment): Promisable<Supplier[]>;
  createSupplier(
    input: { name: string; contactName?: string; email?: string; phone?: string },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<Supplier>;
  listCategories(env: DataEnvironment, includeInactive?: boolean): Promisable<Category[]>;
  listProductTypes(
    env: DataEnvironment,
    categoryId?: string,
    includeInactive?: boolean
  ): Promisable<ProductType[]>;
  listCatalogueItems(
    env: DataEnvironment,
    includeInactive?: boolean
  ): Promisable<CatalogueItemView[]>;
  getVariantBatches(variantId: string, env: DataEnvironment): Promisable<Batch[]>;
  getVariantTransactions(
    variantId: string,
    env: DataEnvironment
  ): Promisable<StockTransaction[]>;
  getVariantDetail(
    variantId: string,
    env: DataEnvironment,
    preset?: DateFilterPreset,
    customStart?: string | null,
    customEnd?: string | null
  ): Promisable<VariantDetailView | null>;
  createCategory(
    input: {
      name: string;
      description?: string;
      customFieldSchema?: CustomFieldDefinition[];
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<Category>;
  updateCategory(
    categoryId: string,
    patch: { name?: string; description?: string | null; isActive?: boolean },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<Category>;
  createProductType(
    input: {
      categoryId: string;
      name: string;
      description?: string;
      isStandalone?: boolean;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<ProductType>;
  updateProductType(
    productTypeId: string,
    patch: {
      name?: string;
      description?: string | null;
      isStandalone?: boolean;
      isActive?: boolean;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<ProductType>;
  createVariant(
    input: {
      productTypeId: string;
      name: string;
      sku: string;
      unitCode: string;
      minStockThreshold: number;
      criticalStockThreshold?: number;
      reorderQuantity: number;
      trackBatches?: boolean;
      trackExpiry?: boolean;
      allocationStrategy?: Variant['allocationStrategy'];
      customAttributes?: Record<string, string | number>;
      openingQuantity?: number;
      performedBy?: string;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<Variant>;
  updateVariant(
    variantId: string,
    patch: {
      name?: string;
      sku?: string;
      unitCode?: string;
      minStockThreshold?: number;
      criticalStockThreshold?: number;
      reorderQuantity?: number;
      trackBatches?: boolean;
      trackExpiry?: boolean;
      allocationStrategy?: Variant['allocationStrategy'];
      customAttributes?: Record<string, string | number>;
      isActive?: boolean;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<Variant>;
  createQuickItem(
    input: QuickItemPayload & { performedBy: string },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<{ category: Category; productType: ProductType; variant: Variant }>;
  recordStockIn(
    payload: StockInPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<StockTransaction>;
  recordStockOut(
    payload: StockOutPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<StockTransaction[]>;
  recordAdjustment(
    payload: AdjustmentPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<StockTransaction>;
  reverseTransaction(
    payload: ReversalPayload,
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<StockTransaction>;
  getDashboardOverview(
    env: DataEnvironment,
    preset?: DateFilterPreset,
    customStart?: string | null,
    customEnd?: string | null
  ): Promisable<DashboardOverviewData>;
  listRecentTransactions(
    env: DataEnvironment,
    limit?: number
  ): Promisable<RecentTransactionView[]>;
  listNotifications(env: DataEnvironment): Promisable<NotificationItem[]>;
  getCriticalAlertState(
    variantId: string,
    env: DataEnvironment
  ): Promisable<{
    notificationId: string | null;
    alertType: string | null;
    emailSent: boolean;
    whatsappSent: boolean;
  }>;
  markCriticalAlertSent(
    variantId: string,
    env: DataEnvironment,
    channel: 'email' | 'whatsapp'
  ): Promisable<void>;
  markNotificationRead(
    notificationId: string,
    env: DataEnvironment
  ): Promisable<void>;
  markAllNotificationsRead(env: DataEnvironment): Promisable<void>;
  getReportSummary(
    env: DataEnvironment,
    preset?: ReportDatePreset,
    customStart?: string | null,
    customEnd?: string | null,
    filters?: ReportFiltersInput,
    reportType?: ReportType
  ): Promisable<ReportSummaryData>;
  recordReportLog(
    input: {
      generatedBy: string;
      reportType: ReportType;
      format: 'preview' | 'xlsx' | 'pdf';
      dateRangeLabel: string;
      filtersSummary: string;
    },
    env: DataEnvironment,
    actorRole: StaffRole
  ): Promisable<ReportAuditLogEntry>;
  listReportLogs(
    env: DataEnvironment,
    limit?: number
  ): Promisable<ReportAuditLogEntry[]>;
}
