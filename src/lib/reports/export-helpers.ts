import type { ReportFiltersInput, ReportType } from '@/lib/types/inventory';

export const REPORT_TYPE_META: Record<
  ReportType,
  { title: string; fileSlug: string; description: string }
> = {
  stock_usage: {
    title: 'Stock Usage Report',
    fileSlug: 'Inventory_Usage_Report',
    description: 'Shows all materials consumed during the selected period.',
  },
  stock_received: {
    title: 'Stock Received Report',
    fileSlug: 'Stock_Received_Report',
    description: 'Lists every incoming stock delivery and supplier receipt.',
  },
  current_stock: {
    title: 'Current Stock Statement',
    fileSlug: 'Current_Stock_Statement',
    description: 'Available stock balance, thresholds, and status across items.',
  },
  historical_stock: {
    title: 'Historical Stock Statement',
    fileSlug: 'Historical_Stock_Statement',
    description: 'Reconstructed inventory balance as of a selected past date.',
  },
  annual_inventory: {
    title: 'Annual Inventory Report',
    fileSlug: 'Inventory_Statement',
    description: 'Full-year opening, receipts, usage, adjustments, and closing stock.',
  },
  staff_usage: {
    title: 'Staff Usage Report',
    fileSlug: 'Staff_Usage_Report',
    description: 'Stock receipts and usage movements grouped by staff member.',
  },
};

export function buildReportFilename(
  reportType: ReportType,
  dateRangeLabel: string,
  ext: 'xlsx' | 'pdf'
): string {
  const base = REPORT_TYPE_META[reportType]?.fileSlug ?? 'Inventory_Report';
  const cleanDate = dateRangeLabel
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `${base}_${cleanDate}.${ext}`;
}

export function describeReportFilters(filters: ReportFiltersInput): string {
  const parts: string[] = [];
  if (filters.categoryId) parts.push(`Category: ${filters.categoryId}`);
  if (filters.productTypeId) parts.push(`Product: ${filters.productTypeId}`);
  if (filters.variantId) parts.push(`Variant: ${filters.variantId}`);
  if (filters.staffId) parts.push(`Staff: ${filters.staffId}`);
  if (filters.transactionType && filters.transactionType !== 'all') {
    parts.push(`Type: ${filters.transactionType}`);
  }
  if (filters.stockStatus && filters.stockStatus !== 'all') {
    parts.push(`Status: ${filters.stockStatus}`);
  }
  return parts.length > 0 ? parts.join(' | ') : 'All inventory';
}
