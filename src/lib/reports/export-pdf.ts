import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { REPORT_TYPE_META } from '@/lib/reports/export-helpers';
import type { ReportSummaryData } from '@/lib/types/inventory';

function formatNum(n: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(n);
}

function formatStatusText(status: string): string {
  switch (status) {
    case 'healthy':
      return 'In Stock';
    case 'low_stock':
      return 'Running Low';
    case 'critical':
      return 'Critical';
    case 'out_of_stock':
      return 'Out of Stock';
    default:
      return 'Inactive';
  }
}

export function generateReportPdfBuffer(
  report: ReportSummaryData,
  generatedByName: string,
  filtersSummary: string
): Buffer {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const meta = REPORT_TYPE_META[report.reportType];
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 36;

  // Clean Executive Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor('#172033');
  doc.text(`XTREME CARDZ — ${meta.title.toUpperCase()}`, margin, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor('#526077');
  doc.text(`Reporting Period: ${report.dateRange.label}`, margin, 60);
  doc.text(`Generated: ${new Date().toLocaleString('en-US')}`, margin, 74);
  doc.text(
    `Prepared By: ${generatedByName}   |   Scope: ${
      report.environment === 'demo' ? 'Demo Store' : 'Live Store'
    }   |   Filters: ${filtersSummary}`,
    margin,
    88
  );

  doc.setDrawColor('#E7EAF0');
  doc.line(margin, 98, pageWidth - margin, 98);

  // Unit-Safe Summary Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor('#172033');
  doc.text(
    `Inventory Summary (${report.summary.totalUniqueItems} Unique SKUs · ${report.summary.lowStockCount} Low Stock · ${report.summary.outOfStockCount} Out of Stock)`,
    margin,
    118
  );

  autoTable(doc, {
    startY: 126,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [241, 244, 250],
      textColor: [23, 32, 51],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8.5,
      textColor: [23, 32, 51],
      cellPadding: 5,
    },
    head: [['Unit', 'Variants', 'Opening Stock', 'Received', 'Used', 'Adjustments', 'Closing Stock']],
    body: report.summary.unitSummaries.map((u) => [
      u.unitCode,
      String(u.variantCount),
      formatNum(u.openingStock),
      `+${formatNum(u.received)}`,
      formatNum(u.used),
      u.adjustments >= 0 ? `+${formatNum(u.adjustments)}` : formatNum(u.adjustments),
      formatNum(u.closingStock),
    ]),
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 190;

  let nextY = afterSummaryY + 20;

  if (report.reportType === 'stock_received') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Stock Received Statement', margin, nextY);
    autoTable(doc, {
      startY: nextY + 8,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: [22, 134, 83], textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8, cellPadding: 4.5 },
      head: [['Date', 'Product', 'Variant', 'SKU', 'Qty Received', 'Unit', 'Supplier', 'Staff', 'Reference']],
      body: report.receivedRows.map((r) => [
        r.date.slice(0, 10),
        r.productTypeName,
        r.variantName,
        r.sku,
        `+${formatNum(r.quantity)}`,
        r.unitCode,
        r.supplierName ?? '—',
        r.performedByName,
        r.referenceNumber,
      ]),
    });
  } else if (report.reportType === 'staff_usage') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Staff Activity Summary', margin, nextY);
    autoTable(doc, {
      startY: nextY + 8,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: [66, 99, 235], textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 5 },
      head: [['Staff Member', 'Receipts', 'Received Units', 'Usages', 'Used Units', 'Adjustments']],
      body: report.staffRows.map((s) => [
        s.staffName,
        String(s.receiptsCount),
        s.receivedByUnit.map((u) => `${formatNum(u.quantity)} ${u.unitCode}`).join(', ') || '0',
        String(s.issuesCount),
        s.usedByUnit.map((u) => `${formatNum(u.quantity)} ${u.unitCode}`).join(', ') || '0',
        String(s.adjustmentsCount),
      ]),
    });
  } else if (
    report.reportType === 'current_stock' ||
    report.reportType === 'historical_stock'
  ) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      report.reportType === 'historical_stock'
        ? `Historical Stock Snapshot (As of ${report.dateRange.endIso.slice(0, 10)})`
        : 'Current Remaining Stock Statement',
      margin,
      nextY
    );
    autoTable(doc, {
      startY: nextY + 8,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: [128, 85, 204], textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8, cellPadding: 4.5 },
      head: [
        [
          'Category',
          'Product',
          'Variant',
          'SKU',
          'Total Received',
          'Total Used',
          'Adj.',
          'Remaining',
          'Min Level (%)',
          'Unit',
          'Status',
        ],
      ],
      body: report.rows.map((r) => [
        r.categoryName,
        r.productTypeName,
        r.variantName,
        r.sku,
        formatNum(r.cumulativeReceived),
        formatNum(r.cumulativeUsed),
        formatNum(r.cumulativeAdjustments),
        `${formatNum(r.closingStock)} (${r.remainingPercent}%)`,
        `${formatNum(r.minStockThreshold)}% (${formatNum(r.effectiveMinQuantity)})`,
        r.unitCode,
        formatStatusText(r.stockStatus),
      ]),
    });
  } else {
    // Stock Usage / Annual Inventory Statement
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Material Usage & Balance Statement', margin, nextY);
    const usageRows =
      report.reportType === 'stock_usage'
        ? report.rows.filter((r) => r.used > 0 || r.received > 0 || r.adjustments !== 0)
        : report.rows;

    autoTable(doc, {
      startY: nextY + 8,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: [66, 99, 235], textColor: [255, 255, 255], fontSize: 8.5 },
      styles: { fontSize: 8, cellPadding: 4.5 },
      head: [
        ['Category', 'Product', 'Variant', 'SKU', 'Opening', 'Received', 'Used', 'Adj.', 'Closing', 'Unit'],
      ],
      body: usageRows.map((r) => [
        r.categoryName,
        r.productTypeName,
        r.variantName,
        r.sku,
        formatNum(r.openingStock),
        `+${formatNum(r.received)}`,
        formatNum(r.used),
        formatNum(r.adjustments),
        formatNum(r.closingStock),
        r.unitCode,
      ]),
    });

    if (report.usedRows.length > 0 && report.reportType === 'stock_usage') {
      const y2 =
        ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? nextY) +
        20;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('Detailed Stock Used Log', margin, y2);
      autoTable(doc, {
        startY: y2 + 8,
        margin: { left: margin, right: margin },
        theme: 'striped',
        headStyles: { fillColor: [215, 122, 39], textColor: [255, 255, 255], fontSize: 8.5 },
        styles: { fontSize: 8, cellPadding: 4.5 },
        head: [['Date Used', 'Product', 'Variant', 'SKU', 'Qty Used', 'Unit', 'Reason', 'Staff', 'Reference']],
        body: report.usedRows.map((u) => [
          u.date.slice(0, 10),
          u.productTypeName,
          u.variantName,
          u.sku,
          formatNum(u.quantity),
          u.unitCode,
          u.reason ?? '—',
          u.performedByName,
          u.referenceNumber,
        ]),
      });
    }
  }

  // Authorisation / Sign-off Block at end of last page
  const endY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 240) + 28;
  const pageHeight = doc.internal.pageSize.getHeight();
  if (endY + 45 > pageHeight) {
    doc.addPage();
    nextY = 50;
  } else {
    nextY = endY;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor('#526077');
  doc.text(`Prepared by: ${generatedByName}   _______________________`, margin, nextY);
  doc.text('Reviewed / Approved by: _______________________   Date: ____________', margin + 320, nextY);

  // Page numbers on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor('#748096');
    doc.text(
      'Xtreme Cardz Inventory Management System · Ledger Statement',
      margin,
      pageHeight - 18
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin - 55, pageHeight - 18);
  }

  return Buffer.from(doc.output('arraybuffer'));
}
