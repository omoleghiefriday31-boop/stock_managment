export type StaffRole =
  | 'administrator'
  | 'inventory_manager'
  | 'store_officer'
  | 'management';

export type DataEnvironment = 'demo' | 'production';

export type TransactionType =
  | 'opening'
  | 'stock_in'
  | 'stock_out'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'reversal';

export type AllocationStrategy = 'NONE' | 'FIFO' | 'FEFO';

export type StockStatus =
  | 'healthy'
  | 'low_stock'
  | 'critical'
  | 'out_of_stock'
  | 'inactive';

export type DateFilterPreset =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'this_quarter'
  | 'this_year'
  | 'custom';

export interface UnitOfMeasure {
  code: string;
  label: string;
  allowsDecimal: boolean;
  isActive: boolean;
}

export interface CustomFieldDefinition {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select';
  options?: string[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  customFieldSchema: CustomFieldDefinition[];
  sortOrder: number;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductType {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string | null;
  isStandalone: boolean;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Variant {
  id: string;
  productTypeId: string;
  name: string;
  sku: string;
  unitCode: string;
  /** Minimum stock threshold stored as a percentage (0–100%) of active stock baseline. */
  minStockThreshold: number;
  /** Critical stock threshold stored as a percentage (0–100%). 0 auto-derives 25% of minStockThreshold. */
  criticalStockThreshold: number;
  reorderQuantity: number;
  trackBatches: boolean;
  trackExpiry: boolean;
  allocationStrategy: AllocationStrategy;
  customAttributes: Record<string, string | number>;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
  isDemo: boolean;
}

export interface Batch {
  id: string;
  variantId: string;
  batchNumber: string;
  supplierId: string | null;
  supplierName?: string | null;
  receivedDate: string;
  expiryDate: string | null;
  initialQuantity: number;
  remainingQuantity: number;
  notes: string | null;
  isDemo: boolean;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  role: StaffRole;
  department: string | null;
  isActive: boolean;
  /** True when Administrator has customized this user's personal 4-digit PIN away from default. Never exposes the PIN itself. */
  hasCustomPin?: boolean;
}

export interface StockTransaction {
  id: string;
  referenceNumber: string;
  variantId: string;
  batchId: string | null;
  batchNumber?: string | null;
  transactionType: TransactionType;
  quantity: number;
  signedQuantity: number;
  balanceBefore: number;
  balanceAfter: number;
  transactionDate: string;
  supplierId: string | null;
  supplierName?: string | null;
  reason: string | null;
  departmentOrProject: string | null;
  recipientName: string | null;
  notes: string | null;
  performedBy: string;
  performedByName: string;
  approvedBy: string | null;
  reversedTransactionId: string | null;
  isReversed?: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface PeriodLedgerSummary {
  openingQuantity: number;
  stockReceived: number;
  stockIssued: number;
  netAdjustments: number;
  closingQuantity: number;
}

export interface CatalogueItemView {
  variant: Variant;
  productType: ProductType;
  category: Category;
  currentQuantity: number;
  stockReferenceQuantity: number;
  effectiveMinQuantity: number;
  effectiveCriticalQuantity: number;
  remainingPercent: number;
  totalReceived: number;
  totalIssued: number;
  netAdjustments: number;
  stockStatus: StockStatus;
  lastTransactionAt: string | null;
  activeBatchCount: number;
  nearestExpiryDate: string | null;
}

export interface VariantDetailView extends CatalogueItemView {
  ledgerSummary: PeriodLedgerSummary;
  estimatedDaysRemaining: number | null;
  averageDailyIssue: number;
  batches: Batch[];
  transactions: StockTransaction[];
}

export interface UnitBreakdownEntry {
  unitCode: string;
  totalUnits: number;
  variantCount: number;
}

export interface MovementBucketPoint {
  label: string;
  dateKey: string;
  received: number;
  issued: number;
  netChange: number;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  variantCount: number;
  totalUnits: number;
  lowStockCount: number;
  outOfStockCount: number;
  sharePercent: number;
}

export interface FrequentIssuedMaterial {
  variantId: string;
  variantName: string;
  productTypeName: string;
  categoryName: string;
  sku: string;
  unitCode: string;
  totalIssuedInPeriod: number;
  issueCount: number;
  currentQuantity: number;
  estimatedDaysRemaining: number | null;
}

export interface RecentTransactionView extends StockTransaction {
  sku: string;
  variantName: string;
  productTypeName: string;
  categoryName: string;
  unitCode: string;
}

export interface DashboardOverviewData {
  environment: DataEnvironment;
  dateRange: {
    preset: DateFilterPreset;
    startIso: string;
    endIso: string;
    label: string;
  };
  kpis: {
    totalStockItems: number;
    totalCategories: number;
    totalUnitsInStore: number;
    unitBreakdowns: UnitBreakdownEntry[];
    lowStockItems: number;
    outOfStockItems: number;
    stockReceivedInPeriod: number;
    stockIssuedInPeriod: number;
    issuedUnitBreakdowns: UnitBreakdownEntry[];
    allTimeReceived: number;
    allTimeIssued: number;
    allTimeAdjustments: number;
    usagePercent: number;
  };
  movementChart: MovementBucketPoint[];
  monthlyConsumptionTrend: MovementBucketPoint[];
  lowStockMaterials: CatalogueItemView[];
  recentTransactions: RecentTransactionView[];
  mostFrequentlyIssued: FrequentIssuedMaterial[];
  categoryBreakdown: CategoryBreakdownItem[];
}

export interface NotificationItem {
  id: string;
  variantId: string | null;
  batchId: string | null;
  alertType: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  isRead: boolean;
  emailSent?: boolean;
  whatsappSent?: boolean;
  createdAt: string;
}

export interface AlertRecipientTarget {
  id: string;
  fullName: string;
  role: StaffRole;
  email: string;
  phone: string | null;
  whatsappE164: string | null;
}

export interface AlertChannelOutcome {
  provider: 'smtp' | 'resend' | 'twilio' | 'meta_cloud' | 'webhook' | 'none';
  configured: boolean;
  attempted: boolean;
  sent: boolean;
  alreadySent: boolean;
  deliveredCount: number;
  failedRecipients: string[];
  error?: string;
}

export interface CriticalAlertDispatchSummary {
  variantId: string;
  sku: string;
  productTypeName: string;
  variantName: string;
  categoryName: string;
  stockStatus: StockStatus;
  currentQuantity: number;
  unitCode: string;
  remainingPercent: number;
  criticalTriggered: boolean;
  recipients: AlertRecipientTarget[];
  email: AlertChannelOutcome;
  whatsapp: AlertChannelOutcome;
  whatsappShareLinks: Array<{ name: string; phone: string; url: string }>;
}

export interface AlertTransportConfigStatus {
  emailProvider: 'smtp' | 'resend' | 'none';
  emailConfigured: boolean;
  emailFrom: string | null;
  whatsappProvider: 'twilio' | 'meta_cloud' | 'webhook' | 'none';
  whatsappConfigured: boolean;
  recipients: AlertRecipientTarget[];
}

export type ReportDatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'this_quarter'
  | 'this_year'
  | 'last_year'
  | 'custom';

export type ReportType =
  | 'stock_usage'
  | 'stock_received'
  | 'current_stock'
  | 'historical_stock'
  | 'annual_inventory'
  | 'staff_usage';

export interface UnitPeriodSummary {
  unitCode: string;
  variantCount: number;
  openingStock: number;
  received: number;
  used: number;
  adjustments: number;
  closingStock: number;
}

export interface ReportVariantRow {
  variantId: string;
  sku: string;
  variantName: string;
  productTypeName: string;
  categoryName: string;
  isStandalone: boolean;
  unitCode: string;
  minStockThreshold: number;
  stockReferenceQuantity: number;
  effectiveMinQuantity: number;
  remainingPercent: number;
  openingStock: number;
  received: number;
  used: number;
  adjustments: number;
  closingStock: number;
  cumulativeReceived: number;
  cumulativeUsed: number;
  cumulativeAdjustments: number;
  stockStatus: StockStatus;
}

export interface ReportReceivedRow {
  id: string;
  date: string;
  categoryName: string;
  productTypeName: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitCode: string;
  supplierName: string | null;
  performedByName: string;
  referenceNumber: string;
  notes: string | null;
}

export interface ReportUsedRow {
  id: string;
  date: string;
  categoryName: string;
  productTypeName: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitCode: string;
  reason: string | null;
  performedByName: string;
  referenceNumber: string;
  notes: string | null;
}

export interface ReportStaffRow {
  staffId: string;
  staffName: string;
  role: StaffRole;
  receiptsCount: number;
  issuesCount: number;
  adjustmentsCount: number;
  receivedByUnit: Array<{ unitCode: string; quantity: number }>;
  usedByUnit: Array<{ unitCode: string; quantity: number }>;
  lastActivityAt: string | null;
}

export interface ReportAuditLogEntry {
  id: string;
  generatedBy: string;
  generatedByName: string;
  reportType: ReportType;
  format: 'preview' | 'xlsx' | 'pdf';
  dateRangeLabel: string;
  filtersSummary: string;
  generatedAt: string;
}

export interface ReportFiltersInput {
  categoryId?: string;
  productTypeId?: string;
  variantId?: string;
  staffId?: string;
  transactionType?: TransactionType | 'all';
  stockStatus?: StockStatus | 'all';
}

export interface ReportSummaryData {
  environment: DataEnvironment;
  reportType: ReportType;
  dateRange: {
    preset: ReportDatePreset;
    startIso: string;
    endIso: string;
    label: string;
  };
  summary: {
    totalUniqueItems: number;
    lowStockCount: number;
    outOfStockCount: number;
    unitSummaries: UnitPeriodSummary[];
  };
  totals: {
    openingStock: number;
    received: number;
    used: number;
    adjustments: number;
    closingStock: number;
  };
  chart: MovementBucketPoint[];
  rows: ReportVariantRow[];
  receivedRows: ReportReceivedRow[];
  usedRows: ReportUsedRow[];
  staffRows: ReportStaffRow[];
  transactionRows: RecentTransactionView[];
}

export interface StockInPayload {
  variantId: string;
  quantity: number;
  supplierId?: string | null;
  receivedDate: string;
  batchNumber?: string | null;
  expiryDate?: string | null;
  notes?: string | null;
  performedBy: string;
  isOpening?: boolean;
}

export interface StockOutPayload {
  variantId: string;
  quantity: number;
  reason: string;
  departmentOrProject?: string | null;
  recipientName?: string | null;
  batchId?: string | null;
  issuedDate: string;
  notes?: string | null;
  performedBy: string;
}

export interface QuickItemPayload {
  categoryId?: string;
  newCategoryName?: string;
  productTypeName: string;
  isStandalone: boolean;
  variantName?: string;
  sku?: string;
  unitCode: string;
  minStockThreshold: number;
  reorderQuantity?: number;
  openingQuantity?: number;
}

export interface AdjustmentPayload {
  variantId: string;
  direction: 'increase' | 'decrease';
  quantity: number;
  reason: string;
  notes?: string | null;
  performedBy: string;
}

export interface ReversalPayload {
  transactionId: string;
  reason: string;
  performedBy: string;
}
