import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  UniCertificateDto,
  UniMonthlyReportDto,
  UniMonthlyReportMetrics,
  UniUniversityDto,
} from '../types/universityCrm.ts';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawReportMasthead,
  drawSectionHeading,
  getPdfStatusColor,
  sanitizePdfText,
} from './qubrixPdfTheme.ts';

function sanitizeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  const guarded = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export function downloadMonthlyReportCsv(params: {
  periodMonth: string;
  title: string;
  metrics: UniMonthlyReportMetrics;
  universities: UniUniversityDto[];
}) {
  const lines: string[] = [
    `Qubrix University & Club CRM Monthly Report,${sanitizeCsvCell(params.title)}`,
    `Period,${sanitizeCsvCell(params.periodMonth)}`,
    '',
    'Portfolio Metric,Value',
    `Active Universities,${params.metrics.activeUniversities}`,
    `Pending Applications,${params.metrics.pendingApplications}`,
    `Signed Agreements,${params.metrics.signedAgreements}`,
    `Due / Overdue Renewals,${params.metrics.dueRenewals}`,
    `Referral Clicks,${params.metrics.referralClicks}`,
    `Referral Conversions,${params.metrics.referralConversions}`,
    `Gross Attributed Revenue USD,${params.metrics.grossRevenueUsd.toFixed(2)}`,
    `Club Rewards Accrued USD,${params.metrics.clubRewardsUsd.toFixed(2)}`,
    `Sponsorship Budget Allocated USD,${params.metrics.budgetAllocatedUsd.toFixed(2)}`,
    `Sponsorship Budget Spent USD,${params.metrics.budgetSpentUsd.toFixed(2)}`,
    `International Shipments,${params.metrics.shipmentsCount}`,
    `Shipping Spend USD,${params.metrics.shippingCostUsd.toFixed(2)}`,
    `Active Campaigns,${params.metrics.campaignsCount}`,
    `Certificates Issued,${params.metrics.certificatesIssued}`,
    `Follow-Ups Dispatched,${params.metrics.followUpsSent}`,
    '',
    'University,Club Name,Country,Tier,Status,Renewal Date,Renewal Status,Attributed Revenue USD',
    ...params.universities.map((u) =>
      [
        u.name,
        u.clubName,
        u.country,
        u.tierName || u.tierSlug,
        u.status,
        u.renewalDate,
        u.renewalStatus,
        u.totalAttributedRevenueUsd.toFixed(2),
      ]
        .map(sanitizeCsvCell)
        .join(',')
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `qubrix-university-report-${params.periodMonth || 'portfolio'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadMonthlyReportPdf(
  report: Pick<UniMonthlyReportDto, 'periodMonth' | 'title' | 'metrics' | 'highlights'>,
  universities: UniUniversityDto[]
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const generatedStr = new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const m = report.metrics;

  let y = drawReportMasthead(doc, {
    badgeLabel: 'UNIVERSITY ALLIANCE | MONTHLY REPORT',
    statusTag: 'PARTNERSHIP & REVENUE LEDGER',
    title: report.title || 'University & Club Monthly Report',
    metadataItems: [
      `Period: ${report.periodMonth || 'Portfolio'}`,
      `Active Universities: ${m.activeUniversities}`,
      `Attributed Revenue: $${m.grossRevenueUsd.toFixed(2)}`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [16, 185, 129],
      [56, 189, 248],
      [99, 102, 241],
    ],
  });

  y = drawSectionHeading(doc, '01', 'Portfolio Executive Snapshot', y, margin);
  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'ACTIVE UNIVERSITIES',
        value: String(m.activeUniversities),
        sub: `${m.signedAgreements} signed agreements`,
        accent: [14, 165, 233],
        subColor: [3, 105, 161],
      },
      {
        eyebrow: 'GROSS REVENUE',
        value: `$${m.grossRevenueUsd.toFixed(2)}`,
        sub: `Rewards: $${m.clubRewardsUsd.toFixed(2)}`,
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
        valueColor: [5, 150, 105],
      },
      {
        eyebrow: 'REFERRAL CONVERSIONS',
        value: `${m.referralConversions}`,
        sub: `${m.referralClicks} tracked clicks`,
        accent: [99, 102, 241],
        subColor: [79, 70, 229],
      },
      {
        eyebrow: 'RENEWALS DUE',
        value: String(m.dueRenewals),
        sub: `${m.pendingApplications} pending apps`,
        accent: m.dueRenewals > 0 ? [245, 158, 11] : [16, 185, 129],
        subColor: m.dueRenewals > 0 ? [180, 83, 9] : [5, 150, 105],
      },
    ],
    y
  );

  autoTable(doc, {
    startY: y,
    margin: { top: 18, left: margin, right: margin, bottom: 18 },
    head: [['Portfolio KPI', 'Value', 'Financial / Logistics KPI', 'Value']],
    body: [
      ['Active Universities', String(m.activeUniversities), 'Gross Attributed Revenue', `$${m.grossRevenueUsd.toFixed(2)}`],
      ['Pending Applications', String(m.pendingApplications), 'Club Rewards Accrued', `$${m.clubRewardsUsd.toFixed(2)}`],
      ['Signed Agreements', String(m.signedAgreements), 'Budget Allocated', `$${m.budgetAllocatedUsd.toFixed(2)}`],
      ['Due / Overdue Renewals', String(m.dueRenewals), 'Budget Spent', `$${m.budgetSpentUsd.toFixed(2)}`],
      ['Referral Clicks / Conv.', `${m.referralClicks} / ${m.referralConversions}`, 'International Shipments', `${m.shipmentsCount} ($${m.shippingCostUsd.toFixed(2)})`],
      ['Campaigns Tracked', String(m.campaignsCount), 'Certificates / Follow-Ups', `${m.certificatesIssued} / ${m.followUpsSent}`],
    ],
    styles: { fontSize: 7.5, cellPadding: 2.2, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.15 },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y) + 7;

  if (report.highlights) {
    y = drawSectionHeading(doc, '02', 'Executive Highlights', y, margin);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const wrapped = doc.splitTextToSize(sanitizePdfText(report.highlights), pageW - margin * 2 - 10) as string[];
    const boxH = wrapped.length * 4.0 + 6;
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, pageW - margin * 2, boxH, 1.4, 1.4, 'FD');
    doc.setFillColor(14, 165, 233);
    doc.rect(margin, y, 1.4, boxH, 'F');
    doc.setTextColor(51, 65, 85);
    doc.text(wrapped, margin + 5, y + 4.8);
    y += boxH + 7;
  }

  if (universities.length > 0) {
    y = drawSectionHeading(
      doc,
      report.highlights ? '03' : '02',
      `Partner Universities Directory (${Math.min(universities.length, 35)})`,
      y,
      margin
    );
    autoTable(doc, {
      startY: y,
      margin: { top: 18, left: margin, right: margin, bottom: 18 },
      head: [['University', 'Club', 'Country', 'Tier', 'Status', 'Renewal', 'Revenue USD']],
      body: universities.slice(0, 35).map((u) => [
        sanitizePdfText(u.name),
        sanitizePdfText(u.clubName || '-'),
        sanitizePdfText(u.country),
        sanitizePdfText(u.tierName || u.tierSlug),
        u.status.toUpperCase(),
        u.renewalDate || '-',
        `$${u.totalAttributedRevenueUsd.toFixed(2)}`,
      ]),
      styles: { fontSize: 6.9, cellPadding: 1.8, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.15 },
      headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const val = String(data.cell.raw ?? '');
        if (data.column.index === 0) {
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 4) {
          const stColor = getPdfStatusColor(val);
          if (stColor) {
            data.cell.styles.textColor = stColor;
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });
  }

  addPdfRunningChrome(doc, 'University & Club Monthly Report', generatedStr, {
    margin,
    footerNote: 'Qubrix University & Club Alliance Archive',
  });
  doc.save(`qubrix-uni-monthly-report-${report.periodMonth || 'portfolio'}.pdf`);
}

export function downloadUniversityCertificatePdf(cert: UniCertificateDto) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  // Outer institutional border
  doc.setFillColor(248, 250, 252);
  doc.rect(0, 0, w, h, 'F');
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(4);
  doc.rect(24, 24, w - 48, h - 48);
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(1.5);
  doc.rect(34, 34, w - 68, h - 68);

  doc.setTextColor(14, 116, 144);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('QUBRIX BY ZORTED LABS  ·  UNIVERSITY & CLUB ALLIANCE', w / 2, 82, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('times', 'bold');
  doc.setFontSize(34);
  doc.text('OFFICIAL CERTIFICATE OF ' + cert.certificateType.toUpperCase(), w / 2, 134, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(71, 85, 105);
  doc.text('This certifies that', w / 2, 180, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(28);
  doc.setTextColor(15, 23, 42);
  doc.text(cert.recipientName, w / 2, 224, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(14, 116, 144);
  doc.text(
    `${cert.clubName || ''}${cert.universityName ? ` — ${cert.universityName}` : ''}`,
    w / 2,
    258,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(51, 65, 85);
  const tierLine = cert.tierName ? `Partnership Tier: ${cert.tierName}` : 'Recognized Campus Partner';
  doc.text(tierLine, w / 2, 294, { align: 'center' });

  // Footer details & signature
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1);
  doc.line(90, h - 132, 290, h - 132);
  doc.line(w - 290, h - 132, w - 90, h - 132);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(cert.issuedByName || 'Qubrix by Zorted Labs', 190, h - 114, { align: 'center' });
  doc.text(`Issued: ${cert.issueDate}`, w - 190, h - 114, { align: 'center' });

  doc.setFont('courier', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Certificate ID: ${cert.certificateNumber}   |   Verification Hash: ${cert.verifiedHash}${
      cert.validUntil ? `   |   Valid Until: ${cert.validUntil}` : ''
    }`,
    w / 2,
    h - 62,
    { align: 'center' }
  );

  doc.save(`${cert.certificateNumber}.pdf`);
}
