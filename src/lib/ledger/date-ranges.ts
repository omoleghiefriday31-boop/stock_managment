import type { DateFilterPreset, ReportDatePreset } from '@/lib/types/inventory';

export interface ResolvedDateRange {
  preset: DateFilterPreset;
  startIso: string;
  endIso: string;
  label: string;
}

export interface ResolvedReportDateRange {
  preset: ReportDatePreset;
  startIso: string;
  endIso: string;
  label: string;
}

function parseLocalDateStart(ymd: string): Date | null {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function parseLocalDateEnd(ymd: string): Date | null {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d, 23, 59, 59, 999);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatRangeHuman(start: Date, end: Date): string {
  const opts: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  };
  const s = start.toLocaleDateString('en-US', opts);
  const e = end.toLocaleDateString('en-US', opts);
  return s === e ? s : `${s} – ${e}`;
}

export function resolveDateRange(
  preset: DateFilterPreset,
  customStart?: string | null,
  customEnd?: string | null,
  referenceNow: Date = new Date()
): ResolvedDateRange {
  const endOfToday = new Date(referenceNow);
  endOfToday.setHours(23, 59, 59, 999);

  if (preset === 'custom' && customStart && customEnd) {
    const start = parseLocalDateStart(customStart);
    const end = parseLocalDateEnd(customEnd);
    if (start && end && start <= end) {
      return {
        preset: 'custom',
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: formatRangeHuman(start, end),
      };
    }
  }

  const start = new Date(referenceNow);
  start.setHours(0, 0, 0, 0);

  switch (preset) {
    case 'today': {
      return {
        preset: 'today',
        startIso: start.toISOString(),
        endIso: endOfToday.toISOString(),
        label: 'Today',
      };
    }
    case 'this_week': {
      const day = start.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      start.setDate(start.getDate() + diffToMonday);
      return {
        preset: 'this_week',
        startIso: start.toISOString(),
        endIso: endOfToday.toISOString(),
        label: 'This Week',
      };
    }
    case 'this_quarter': {
      const quarterStartMonth = Math.floor(start.getMonth() / 3) * 3;
      start.setMonth(quarterStartMonth, 1);
      return {
        preset: 'this_quarter',
        startIso: start.toISOString(),
        endIso: endOfToday.toISOString(),
        label: 'This Quarter',
      };
    }
    case 'this_year': {
      start.setMonth(0, 1);
      return {
        preset: 'this_year',
        startIso: start.toISOString(),
        endIso: endOfToday.toISOString(),
        label: 'This Year',
      };
    }
    case 'this_month':
    default: {
      start.setDate(1);
      return {
        preset: 'this_month',
        startIso: start.toISOString(),
        endIso: endOfToday.toISOString(),
        label: 'This Month',
      };
    }
  }
}

export function resolveReportDateRange(
  preset: ReportDatePreset,
  customStart?: string | null,
  customEnd?: string | null,
  referenceNow: Date = new Date()
): ResolvedReportDateRange {
  const y = referenceNow.getFullYear();
  const m = referenceNow.getMonth();
  const d = referenceNow.getDate();

  if (preset === 'custom' && customStart && customEnd) {
    const start = parseLocalDateStart(customStart);
    const end = parseLocalDateEnd(customEnd);
    if (start && end && start <= end) {
      return {
        preset: 'custom',
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: formatRangeHuman(start, end),
      };
    }
  }

  switch (preset) {
    case 'today': {
      const start = new Date(y, m, d, 0, 0, 0, 0);
      const end = new Date(y, m, d, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `Today (${formatRangeHuman(start, end)})`,
      };
    }
    case 'yesterday': {
      const start = new Date(y, m, d - 1, 0, 0, 0, 0);
      const end = new Date(y, m, d - 1, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `Yesterday (${formatRangeHuman(start, end)})`,
      };
    }
    case 'this_week': {
      const start = new Date(y, m, d, 0, 0, 0, 0);
      const day = start.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      start.setDate(start.getDate() + diffToMonday);
      const end = new Date(y, m, d, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `This Week (${formatRangeHuman(start, end)})`,
      };
    }
    case 'last_week': {
      const currMonday = new Date(y, m, d, 0, 0, 0, 0);
      const day = currMonday.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      currMonday.setDate(currMonday.getDate() + diffToMonday);
      const start = new Date(currMonday);
      start.setDate(start.getDate() - 7);
      const end = new Date(currMonday);
      end.setDate(end.getDate() - 1);
      end.setHours(23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `Last Week (${formatRangeHuman(start, end)})`,
      };
    }
    case 'last_month': {
      const start = new Date(y, m - 1, 1, 0, 0, 0, 0);
      const end = new Date(y, m, 0, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      };
    }
    case 'last_3_months': {
      const start = new Date(y, m - 2, 1, 0, 0, 0, 0);
      const end = new Date(y, m, d, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `Last 3 Months (${formatRangeHuman(start, end)})`,
      };
    }
    case 'this_quarter': {
      const qStart = Math.floor(m / 3) * 3;
      const start = new Date(y, qStart, 1, 0, 0, 0, 0);
      const end = new Date(y, m, d, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `Q${Math.floor(m / 3) + 1} ${y}`,
      };
    }
    case 'this_year': {
      const start = new Date(y, 0, 1, 0, 0, 0, 0);
      const end = new Date(y, m, d, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `${y} Year-to-Date`,
      };
    }
    case 'last_year': {
      const start = new Date(y - 1, 0, 1, 0, 0, 0, 0);
      const end = new Date(y - 1, 11, 31, 23, 59, 59, 999);
      return {
        preset,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `Full Year ${y - 1}`,
      };
    }
    case 'this_month':
    default: {
      const start = new Date(y, m, 1, 0, 0, 0, 0);
      const end = new Date(y, m, d, 23, 59, 59, 999);
      return {
        preset: 'this_month',
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      };
    }
  }
}
