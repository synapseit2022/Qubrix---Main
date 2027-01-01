import type ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { WhaleAlertsResponse } from '../types/whaleAlerts.ts';
import { buildZipArchive, downloadDocxBytes, escapeXml } from './docxBuilder.ts';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawReportMasthead,
  drawSectionHeading,
  PDF_COMPANY_NAME,
  sanitizePdfText,
} from './qubrixPdfTheme.ts';

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}
function utcTimestamp(): string {
  return `${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}
function sanitizeCsv(v: string | number | boolean | null | undefined): string {
  const s = String(v ?? '');
  const g = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${g.replace(/"/g, '""')}"`;
}
function sanitizeSheet(v: string | number | null | undefined): string {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}
function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '-';
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}
function lastTableY(doc: jsPDF, fallback: number): number {
  const y = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
  return typeof y === 'number' && Number.isFinite(y) ? y : fallback;
}

export function downloadWhaleAlertsPdf(data: WhaleAlertsResponse): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const s = data.summary;

  let y = drawReportMasthead(doc, {
    badgeLabel: 'WHALE TRANSFER & EXCHANGE FLOW ALERTS',
    statusTag: s.marketFlowBias.toUpperCase(),
    title: 'Real-Time Whale Movement & Exchange Flow Report',
    metadataItems: [
      `Alerts: ${s.totalAlerts}`,
      `Critical: ${s.criticalCount}`,
      `Bullish: ${s.bullishCount} | Bearish: ${s.bearishCount}`,
      `Largest: ${s.largestAlertLabel}`,
      `Generated: ${utcTimestamp()}`,
    ],
    accentStops: [
      [14, 165, 233],
      [16, 185, 129],
      [245, 158, 11],
    ],
  });

  y = drawSectionHeading(doc, '01', 'Flow Intelligence Snapshot', y, margin);
  y = drawKpiCardGrid(
    doc,
    [
      { eyebrow: '24H CEX NETFLOW', value: fmtUsd(s.netExchangeFlow24hUsd), sub: s.marketFlowBias, accent: s.netExchangeFlow24hUsd <= 0 ? [16, 185, 129] : [244, 63, 94], valueColor: s.netExchangeFlow24hUsd <= 0 ? [5, 150, 105] : [225, 29, 72] },
      { eyebrow: 'TOTAL ALERTS', value: String(s.totalAlerts), sub: `${s.criticalCount} critical | ${fmtUsd(s.totalTrackedVolumeUsd)}`, accent: [14, 165, 233] },
      { eyebrow: 'LARGEST ALERT', value: fmtUsd(s.largestAlertUsd), sub: s.largestAlertLabel, accent: [245, 158, 11] },
      { eyebrow: 'STABLECOIN 7D MINT', value: fmtUsd(s.stablecoinNetMint7dUsd), sub: sanitizePdfText(s.stablecoinRegime), accent: [99, 102, 241] },
    ],
    y,
    { maxPerRow: 4 }
  );

  y = drawSectionHeading(doc, '02', `Large Transfers & Flow Alerts (${Math.min(50, data.alerts.length)})`, y, margin);
  autoTable(doc, {
    startY: y,
    margin: { top: 18, left: margin, right: margin, bottom: 18 },
    head: [['Time (UTC)', 'Category', 'Severity', 'Bias', 'Asset', 'Amount USD', 'From', 'To', 'Headline']],
    body: data.alerts.slice(0, 50).map((a) => [
      a.isoTime.replace('T', ' ').slice(0, 16),
      a.category.replace(/_/g, ' ').toUpperCase(),
      a.severity.toUpperCase(),
      a.direction.toUpperCase(),
      a.asset,
      fmtUsd(a.amountUsd),
      sanitizePdfText(a.fromLabel),
      sanitizePdfText(a.toLabel),
      sanitizePdfText(a.headline),
    ]),
    styles: { fontSize: 6.5, cellPadding: 1.8, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.12 },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell: (d) => {
      if (d.section === 'body' && d.column.index === 3) {
        d.cell.styles.textColor = d.cell.raw === 'BULLISH' ? [5, 150, 105] : d.cell.raw === 'BEARISH' ? [225, 29, 72] : [71, 85, 105];
        d.cell.styles.fontStyle = 'bold';
      }
    },
  });
  y = lastTableY(doc, y) + 6;

  if (data.exchangeFlows.length > 0) {
    y = drawSectionHeading(doc, '03', 'Exchange Inflow / Outflow Ledger (CoinMetrics v4)', y, margin);
    autoTable(doc, {
      startY: y,
      margin: { top: 18, left: margin, right: margin, bottom: 18 },
      head: [['Asset', 'Inflow 24H', 'Outflow 24H', 'Netflow 24H', 'Netflow 7D', 'Reserve 7D %', 'Flow Bias']],
      body: data.exchangeFlows.map((r) => [
        r.symbol,
        fmtUsd(r.inflowExUsd24h),
        fmtUsd(r.outflowExUsd24h),
        fmtUsd(r.netflowExUsd24h),
        fmtUsd(r.netflow7dUsd),
        r.exchangeReserveChange7dPct !== null ? `${r.exchangeReserveChange7dPct > 0 ? '+' : ''}${r.exchangeReserveChange7dPct.toFixed(2)}%` : '-',
        sanitizePdfText(r.flowBias),
      ]),
      styles: { fontSize: 6.9, cellPadding: 1.9, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.12 },
      headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  addPdfRunningChrome(doc, 'WHALE TRANSFER & EXCHANGE FLOW ALERTS', `Sources: ${data.sourcesUsed.join(', ')}`);
  doc.save(`qubrix-whale-exchange-alerts-${dateStamp()}.pdf`);
}

export async function downloadWhaleAlertsXlsx(data: WhaleAlertsResponse): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = PDF_COMPANY_NAME;
  const styleHdr = (row: ExcelJS.Row) => {
    row.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFF8FAFC' }, size: 10 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    });
    row.height = 20;
  };

  const wsAlerts = wb.addWorksheet('Whale Alerts');
  wsAlerts.columns = [
    { header: 'Timestamp UTC', key: 'ts', width: 22 },
    { header: 'Category', key: 'cat', width: 20 },
    { header: 'Severity', key: 'sev', width: 12 },
    { header: 'Direction', key: 'dir', width: 12 },
    { header: 'Asset', key: 'asset', width: 12 },
    { header: 'Chain / Venue', key: 'venue', width: 22 },
    { header: 'Amount USD', key: 'usd', width: 18 },
    { header: 'From', key: 'from', width: 26 },
    { header: 'To', key: 'to', width: 26 },
    { header: 'Headline', key: 'headline', width: 46 },
    { header: 'Interpretation', key: 'interp', width: 48 },
    { header: 'Source', key: 'src', width: 24 },
  ];
  styleHdr(wsAlerts.getRow(1));
  data.alerts.forEach((a) =>
    wsAlerts.addRow({
      ts: sanitizeSheet(a.isoTime),
      cat: a.category,
      sev: a.severity.toUpperCase(),
      dir: a.direction.toUpperCase(),
      asset: sanitizeSheet(a.asset),
      venue: sanitizeSheet(`${a.chain} / ${a.venue}`),
      usd: a.amountUsd,
      from: sanitizeSheet(a.fromLabel),
      to: sanitizeSheet(a.toLabel),
      headline: sanitizeSheet(a.headline),
      interp: sanitizeSheet(a.interpretation),
      src: sanitizeSheet(a.source),
    })
  );

  const wsFlows = wb.addWorksheet('Exchange Flows');
  wsFlows.columns = [
    { header: 'Symbol', key: 'sym', width: 10 },
    { header: 'Name', key: 'name', width: 18 },
    { header: 'Inflow 24H USD', key: 'in', width: 18 },
    { header: 'Outflow 24H USD', key: 'out', width: 18 },
    { header: 'Netflow 24H USD', key: 'net', width: 18 },
    { header: 'Netflow 7D USD', key: 'net7', width: 18 },
    { header: 'Reserve 7D %', key: 'res7', width: 14 },
    { header: 'Flow Bias', key: 'bias', width: 24 },
  ];
  styleHdr(wsFlows.getRow(1));
  data.exchangeFlows.forEach((f) =>
    wsFlows.addRow({
      sym: f.symbol,
      name: f.name,
      in: f.inflowExUsd24h ?? '',
      out: f.outflowExUsd24h ?? '',
      net: f.netflowExUsd24h ?? '',
      net7: f.netflow7dUsd ?? '',
      res7: f.exchangeReserveChange7dPct ?? '',
      bias: sanitizeSheet(f.flowBias),
    })
  );

  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(
    `qubrix-whale-exchange-alerts-${dateStamp()}.xlsx`,
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  );
}

export function downloadWhaleAlertsDocx(data: WhaleAlertsResponse): void {
  const run = (t: string, bold = false, sz = 16, col = '1E293B') =>
    `<w:r><w:rPr><w:sz w:val="${sz}"/><w:color w:val="${col}"/>${bold ? '<w:b/>' : ''}</w:rPr><w:t xml:space="preserve">${escapeXml(t)}</w:t></w:r>`;
  const rowsXml = data.alerts
    .slice(0, 40)
    .map(
      (a) =>
        `<w:tr><w:tc><w:p>${run(a.isoTime.slice(0, 16), false, 14)}</w:p></w:tc><w:tc><w:p>${run(a.asset, true, 14)}</w:p></w:tc><w:tc><w:p>${run(a.severity.toUpperCase(), false, 14)}</w:p></w:tc><w:tc><w:p>${run(fmtUsd(a.amountUsd), true, 14)}</w:p></w:tc><w:tc><w:p>${run(a.headline, false, 14)}</w:p></w:tc></w:tr>`
    )
    .join('');
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>${run('QUBRIX — WHALE TRANSFER & EXCHANGE FLOW ALERTS', true, 26, '0F172A')}</w:p><w:p>${run(`Generated ${utcTimestamp()} | Bias: ${data.summary.marketFlowBias} | 24H Netflow: ${fmtUsd(data.summary.netExchangeFlow24hUsd)}`, false, 16, '475569')}</w:p><w:tbl><w:tblPr><w:tblW w:w="9800" w:type="dxa"/></w:tblPr>${rowsXml}</w:tbl><w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/></w:sectPr></w:body></w:document>`;
  const bytes = buildZipArchive([
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    { name: 'word/document.xml', content: docXml },
  ]);
  downloadDocxBytes(`qubrix-whale-exchange-alerts-${dateStamp()}.docx`, bytes);
}

export function downloadWhaleAlertsCsv(data: WhaleAlertsResponse): void {
  const lines = [
    `Qubrix Whale Transfer & Exchange Flow Alerts,${sanitizeCsv(utcTimestamp())}`,
    `Market Flow Bias,${sanitizeCsv(data.summary.marketFlowBias)},24H Netflow USD,${data.summary.netExchangeFlow24hUsd.toFixed(2)},Total Alerts,${data.summary.totalAlerts}`,
    '',
    'Timestamp UTC,Category,Severity,Direction,Asset,Chain,Venue,Amount USD,From,To,Headline,Interpretation,Source,Explorer URL',
    ...data.alerts.map((a) =>
      [a.isoTime, a.category, a.severity, a.direction, a.asset, a.chain, a.venue, a.amountUsd.toFixed(2), a.fromLabel, a.toLabel, a.headline, a.interpretation, a.source, a.explorerUrl || '']
        .map(sanitizeCsv)
        .join(',')
    ),
  ];
  downloadBlob(`qubrix-whale-exchange-alerts-${dateStamp()}.csv`, new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }));
}

export function downloadWhaleAlertsJson(data: WhaleAlertsResponse): void {
  downloadBlob(
    `qubrix-whale-exchange-alerts-${dateStamp()}.json`,
    new Blob([JSON.stringify({ reportType: 'whale_transfer_exchange_flow_alerts', ...data }, null, 2)], { type: 'application/json;charset=utf-8;' })
  );
}
