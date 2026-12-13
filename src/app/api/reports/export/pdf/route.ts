import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/data/session';
import { getPersistentInventoryStore } from '@/lib/data/store';
import { handleApiError } from '@/lib/data/api-helpers';
import { canRolePerform } from '@/lib/ledger/permissions';
import {
  buildReportFilename,
  describeReportFilters,
} from '@/lib/reports/export-helpers';
import { generateReportPdfBuffer } from '@/lib/reports/export-pdf';
import { parseReportSearchParams } from '@/lib/reports/parse-query';

export async function GET(req: NextRequest) {
  try {
    const session = await getWorkspaceSession();
    if (!canRolePerform(session.activeStaff.role, 'export_reports')) {
      return NextResponse.json(
        { error: 'Only Administrators, Management, or Inventory Managers may download PDF reports.' },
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
        format: 'pdf',
        dateRangeLabel: report.dateRange.label,
        filtersSummary,
      },
      session.environment,
      session.activeStaff.role
    );

    const buffer = generateReportPdfBuffer(
      report,
      session.activeStaff.fullName,
      filtersSummary
    );
    const filename = buildReportFilename(
      reportType,
      report.dateRange.label,
      'pdf'
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
