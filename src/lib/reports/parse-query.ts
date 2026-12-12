import type {
  ReportDatePreset,
  ReportFiltersInput,
  ReportType,
  StockStatus,
  TransactionType,
} from '@/lib/types/inventory';

export function parseReportSearchParams(searchParams: URLSearchParams): {
  reportType: ReportType;
  preset: ReportDatePreset;
  start: string | null;
  end: string | null;
  filters: ReportFiltersInput;
  recordLog: boolean;
} {
  const reportType =
    (searchParams.get('reportType') as ReportType | null) ?? 'stock_usage';
  const preset =
    (searchParams.get('preset') as ReportDatePreset | null) ?? 'this_month';
  const start = searchParams.get('start');
  const end = searchParams.get('end');

  const filters: ReportFiltersInput = {
    categoryId: searchParams.get('categoryId') || undefined,
    productTypeId: searchParams.get('productTypeId') || undefined,
    variantId: searchParams.get('variantId') || undefined,
    staffId: searchParams.get('staffId') || undefined,
    transactionType:
      (searchParams.get('transactionType') as TransactionType | 'all' | null) ?? 'all',
    stockStatus:
      (searchParams.get('stockStatus') as StockStatus | 'all' | null) ?? 'all',
  };

  const recordLog = searchParams.get('recordLog') === '1';
  return { reportType, preset, start, end, filters, recordLog };
}
