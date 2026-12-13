import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import { canRolePerform } from '@/lib/ledger/permissions';
import { generateReportExcelBuffer } from '@/lib/reports/export-excel';
import {
  buildReportFilename,
  describeReportFilters,
} from '@/lib/reports/export-helpers';
import { parseReportSearchParams } from '@/lib/reports/parse-query';

export async function GET(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    if (!canRolePerform(session.activeStaff.role, 'export_reports')) {
      return NextResponse.json(
        { error: 'Only Administrators, Management, or Inventory Managers may download Excel reports.' },
        { status: 403 }
      );
    }

    const store = getPersistentInventoryStore();
    const { searchParams } = new URL(req.url);
    const { reportType, preset, start, end, filters } =
      parseReportSearchParams(searchParams);

    const report = await store.getReportSummary(
      session.environment,
      preset,
      start,
      end,
      filters,
      reportType
    );
    const filtersSummary = describeReportFilters(filters);

    await store.recordReportLog(
      {
        generatedBy: session.activeStaff.id,
        reportType,
        format: 'xlsx',
        dateRangeLabel: report.dateRange.label,
        filtersSummary,
      },
      session.environment,
      session.activeStaff.role
    );

    const buffer = await generateReportExcelBuffer(
      report,
      session.activeStaff.fullName,
      filtersSummary
    );
    const filename = buildReportFilename(
      reportType,
      report.dateRange.label,
      'xlsx'
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
