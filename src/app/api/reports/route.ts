import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import { canRolePerform } from '@/lib/ledger/permissions';
import { describeReportFilters } from '@/lib/reports/export-helpers';
import { parseReportSearchParams } from '@/lib/reports/parse-query';

export async function GET(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    if (!canRolePerform(session.activeStaff.role, 'view_reports')) {
      return NextResponse.json(
        { error: 'Your role is not authorized to view inventory reports.' },
        { status: 403 }
      );
    }

    const store = getPersistentInventoryStore();
    const { searchParams } = new URL(req.url);
    const { reportType, preset, start, end, filters, recordLog } =
      parseReportSearchParams(searchParams);

    const report = await store.getReportSummary(
      session.environment,
      preset,
      start,
      end,
      filters,
      reportType
    );

    if (recordLog) {
      await store.recordReportLog(
        {
          generatedBy: session.activeStaff.id,
          reportType,
          format: 'preview',
          dateRangeLabel: report.dateRange.label,
          filtersSummary: describeReportFilters(filters),
        },
        session.environment,
        session.activeStaff.role
      );
    }

    const logs = await store.listReportLogs(session.environment, 15);
    return NextResponse.json({ ...report, logs });
  } catch (err) {
    return handleApiError(err);
  }
}
