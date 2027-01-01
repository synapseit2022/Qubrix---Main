import type ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ForecastDayHorizon,
  GainerForecastCandidate,
  GainerForecastResponse,
} from '../types/gainerForecast.ts';
import { buildZipArchive, downloadDocxBytes, escapeXml } from './docxBuilder.ts';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawReportMasthead,
  drawSectionHeading,
  ensureSpace,
  PDF_COMPANY_NAME,
  sanitizePdfText,
} from './qubrixPdfTheme.ts';

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function utcTimestamp(): string {
  return `${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

function sanitizeCsvCell(val: string | number | boolean | null | undefined): string {
  const s = String(val ?? '');
  const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function sanitizeSheetText(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fmtUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtPrice(val: number | null | undefined): string {
  if (!val || !Number.isFinite(val)) return '-';
  if (val >= 1000) return `$${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (val >= 1) return `$${val.toFixed(4)}`;
  if (val >= 0.001) return `$${val.toFixed(6)}`;
  return `$${val.toExponential(3)}`;
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function fileBase(data: GainerForecastResponse): string {
  const dTag = data.selectedDay === 'all' ? '1-7d' : `day${data.selectedDay}`;
  return `qubrix-next-${dTag}-top-gainers-forecast-${dateStamp()}`;
}

function refProj(c: GainerForecastCandidate, day: ForecastDayHorizon | 'all') {
  return day === 'all' ? c.days[c.peakDay] : c.days[day];
}

function lastTableY(doc: jsPDF, fallback: number): number {
  const y = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
  return typeof y === 'number' && Number.isFinite(y) ? y : fallback;
}

export function downloadForecast7dPdf(data: GainerForecastResponse): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const horizonLabel = data.selectedDay === 'all' ? 'NEXT 1-7 DAYS (PEAK)' : `NEXT DAY ${data.selectedDay}`;

  let y = drawReportMasthead(doc, {
    badgeLabel: `MULTI-MODEL FORECAST | ${horizonLabel}`,
    statusTag: `${data.qualifiedCount} QUALIFIED SETUPS`,
    title: 'Next 1–7 Days Top Gainers Prediction Report',
    metadataItems: [
      `Universe Scanned: ${data.totalUniverseScanned}`,
      `Deep Analyzed: ${data.deepAnalyzedCount}`,
      `Fee Filter: > +0.20%`,
      `Excluded Low-Edge: ${data.excludedLowEdgeCount}`,
      `Generated: ${utcTimestamp()}`,
    ],
    accentStops: [
      [16, 185, 129],
      [14, 165, 233],
      [139, 92, 246],
    ],
  });

  y = drawSectionHeading(doc, '01', 'Forecast Executive Snapshot', y, margin);
  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: '#1 PROJECTED LEADER',
        value: `${data.summary.topSymbol} ${fmtPct(data.summary.topGainPct)}`,
        sub: `Peak horizon: Day ${data.summary.topDay}`,
        accent: [16, 185, 129],
        valueColor: [5, 150, 105],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'AVG PROJECTED GAIN',
        value: fmtPct(data.summary.avgProjectedGainPct),
        sub: `${data.qualifiedCount} coins > +0.20% net`,
        accent: [14, 165, 233],
        valueColor: data.summary.avgProjectedGainPct >= 0 ? [5, 150, 105] : [225, 29, 72],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'AVG BULLISH PROB',
        value: `${data.summary.avgBullishProbPct.toFixed(1)}%`,
        sub: `${data.summary.highConvictionCount} high-conviction setups`,
        accent: [99, 102, 241],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'MODELS ENSEMBLED',
        value: `${data.modelsUsed.length} Layers`,
        sub: 'Drift, ML, HMM, VPIN, SMC, Backtest',
        accent: [245, 158, 11],
        subColor: [71, 85, 105],
      },
    ],
    y,
    { maxPerRow: 4 }
  );

  y = drawSectionHeading(doc, '02', 'Day-by-Day Projected Leader (Day 1 to Day 7)', y, margin);
  autoTable(doc, {
    startY: y,
    margin: { top: 18, left: margin, right: margin, bottom: 18 },
    head: [data.dayLeaders.map((dl) => `Day ${dl.day}`)],
    body: [
      data.dayLeaders.map((dl) => `${dl.topSymbol}\n${fmtPct(dl.expectedGainPct)}\n${dl.bullishProb.toFixed(0)}% bull · ${dl.confidence.toFixed(0)}% conf`),
    ],
    styles: { fontSize: 7.4, cellPadding: 2.5, halign: 'center', textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.15 },
    headStyles: { fillColor: [15, 23, 42], textColor: [52, 211, 153], fontStyle: 'bold' },
  });
  y = lastTableY(doc, y) + 6;

  y = ensureSpace(doc, y, 42);
  y = drawSectionHeading(doc, '03', 'Full 1–7 Day Projected Gain % Matrix & Risk Plan', y, margin);
  autoTable(doc, {
    startY: y,
    margin: { top: 18, left: margin, right: margin, bottom: 18 },
    head: [
      [
        '#',
        'Coin',
        'Price',
        'D1',
        'D2',
        'D3',
        'D4',
        'D5',
        'D6',
        'D7',
        'Peak Target',
        'Bull %',
        'Conf %',
        'Stop-Loss',
        'Score',
        'Risk',
      ],
    ],
    body: data.items.map((c, idx) => {
      const p = refProj(c, data.selectedDay);
      return [
        String(idx + 1),
        sanitizePdfText(c.symbol),
        fmtPrice(c.currentPrice),
        fmtPct(c.days[1].expectedGainPct),
        fmtPct(c.days[2].expectedGainPct),
        fmtPct(c.days[3].expectedGainPct),
        fmtPct(c.days[4].expectedGainPct),
        fmtPct(c.days[5].expectedGainPct),
        fmtPct(c.days[6].expectedGainPct),
        fmtPct(c.days[7].expectedGainPct),
        fmtPrice(p.predictedPrice),
        `${p.bullishProb.toFixed(0)}%`,
        `${p.confidence.toFixed(0)}%`,
        `${fmtPrice(c.stopLossPrice)} (${fmtPct(c.stopLossPct)})`,
        String(c.compositeScore),
        c.riskTier.toUpperCase(),
      ];
    }),
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.12 },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell: (cellData) => {
      if (cellData.section === 'body' && cellData.column.index >= 3 && cellData.column.index <= 9) {
        const s = String(cellData.cell.raw || '');
        if (s.startsWith('+')) {
          cellData.cell.styles.textColor = [5, 150, 105];
          cellData.cell.styles.fontStyle = 'bold';
        } else if (s.startsWith('-')) {
          cellData.cell.styles.textColor = [225, 29, 72];
        }
      }
    },
  });

  y = lastTableY(doc, y) + 6;
  y = ensureSpace(doc, y, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.0);
  doc.setTextColor(100, 116, 139);
  doc.text(
    doc.splitTextToSize(
      sanitizePdfText(`Methodology: ${data.methodologyNote}`),
      doc.internal.pageSize.getWidth() - margin * 2
    ) as string[],
    margin,
    y
  );

  addPdfRunningChrome(
    doc,
    'NEXT 1-7D TOP GAINERS FORECAST',
    'Probabilistic multi-model projection — not financial advice'
  );
  doc.save(`${fileBase(data)}.pdf`);
}

function styleExcelHeader(row: ExcelJS.Row): void {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFF8FAFC' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF10B981' } } };
  });
  row.height = 22;
}

export async function downloadForecast7dXlsx(data: GainerForecastResponse): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = PDF_COMPANY_NAME;
  wb.created = new Date();

  const summary = wb.addWorksheet('Summary');
  summary.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 52 },
  ];
  styleExcelHeader(summary.getRow(1));
  summary.addRows([
    { metric: 'Report', value: 'Next 1–7 Days Top Gainers Prediction Report' },
    { metric: 'Selected Horizon', value: data.selectedDay === 'all' ? 'All (1–7 Days Peak)' : `Day ${data.selectedDay}` },
    { metric: 'Universe Scanned', value: data.totalUniverseScanned },
    { metric: 'Deep Model Analyzed', value: data.deepAnalyzedCount },
    { metric: 'Qualified (> +0.20% net)', value: data.qualifiedCount },
    { metric: 'Excluded (<= +0.20% fee floor)', value: data.excludedLowEdgeCount },
    { metric: '#1 Projected Leader', value: `${data.summary.topSymbol} (${fmtPct(data.summary.topGainPct)} on Day ${data.summary.topDay})` },
    { metric: 'Avg Projected Gain %', value: data.summary.avgProjectedGainPct },
    { metric: 'Avg Bullish Probability %', value: data.summary.avgBullishProbPct },
    { metric: 'High-Conviction Count', value: data.summary.highConvictionCount },
    { metric: 'Models Ensembled', value: sanitizeSheetText(data.modelsUsed.join(' | ')) },
    { metric: 'Methodology', value: sanitizeSheetText(data.methodologyNote) },
    { metric: 'Generated At', value: utcTimestamp() },
  ]);

  const leaders = wb.addWorksheet('Day 1-7 Leaders');
  leaders.columns = [
    { header: 'Day', key: 'day', width: 14 },
    { header: 'Top Coin', key: 'sym', width: 14 },
    { header: 'Expected Gain %', key: 'gain', width: 16 },
    { header: 'Predicted Price USD', key: 'price', width: 18 },
    { header: 'Bullish Prob %', key: 'prob', width: 15 },
    { header: 'Confidence %', key: 'conf', width: 15 },
  ];
  styleExcelHeader(leaders.getRow(1));
  data.dayLeaders.forEach((dl) => {
    leaders.addRow({
      day: dl.label,
      sym: sanitizeSheetText(dl.topSymbol),
      gain: dl.expectedGainPct,
      price: dl.predictedPrice,
      prob: dl.bullishProb,
      conf: dl.confidence,
    });
  });

  const matrix = wb.addWorksheet('1-7D Forecast Matrix');
  matrix.columns = [
    { header: 'Rank', key: 'rank', width: 6 },
    { header: 'Symbol', key: 'symbol', width: 11 },
    { header: 'Name', key: 'name', width: 20 },
    { header: 'Current Price', key: 'price', width: 14 },
    { header: 'D1 %', key: 'd1', width: 10 },
    { header: 'D2 %', key: 'd2', width: 10 },
    { header: 'D3 %', key: 'd3', width: 10 },
    { header: 'D4 %', key: 'd4', width: 10 },
    { header: 'D5 %', key: 'd5', width: 10 },
    { header: 'D6 %', key: 'd6', width: 10 },
    { header: 'D7 %', key: 'd7', width: 10 },
    { header: 'Peak Day', key: 'peakDay', width: 10 },
    { header: 'Peak Gain %', key: 'peakGain', width: 12 },
    { header: 'Composite Score', key: 'comp', width: 14 },
    { header: 'Signal', key: 'signal', width: 15 },
    { header: 'MTF Alignment', key: 'mtf', width: 15 },
    { header: 'HMM Regime', key: 'hmm', width: 18 },
    { header: 'VPIN Verdict', key: 'vpin', width: 16 },
    { header: 'Stop-Loss Price', key: 'sl', width: 15 },
    { header: 'Stop-Loss %', key: 'slPct', width: 12 },
    { header: 'Reward/Risk', key: 'rr', width: 12 },
    { header: 'Backtest Acc %', key: 'bt', width: 14 },
    { header: 'Live DB Win %', key: 'dbWin', width: 14 },
    { header: 'Risk Tier', key: 'risk', width: 12 },
    { header: '24H Volume USD', key: 'vol', width: 18 },
    { header: 'Why Lead Headline', key: 'why', width: 46 },
  ];
  styleExcelHeader(matrix.getRow(1));
  data.items.forEach((c, idx) => {
    matrix.addRow({
      rank: idx + 1,
      symbol: sanitizeSheetText(c.symbol),
      name: sanitizeSheetText(c.name),
      price: c.currentPrice,
      d1: c.days[1].expectedGainPct,
      d2: c.days[2].expectedGainPct,
      d3: c.days[3].expectedGainPct,
      d4: c.days[4].expectedGainPct,
      d5: c.days[5].expectedGainPct,
      d6: c.days[6].expectedGainPct,
      d7: c.days[7].expectedGainPct,
      peakDay: `D${c.peakDay}`,
      peakGain: c.peakGainPct,
      comp: c.compositeScore,
      signal: sanitizeSheetText(c.signalLabel),
      mtf: sanitizeSheetText(c.mtfLabel),
      hmm: sanitizeSheetText(c.hmmRegimeLabel || '-'),
      vpin: sanitizeSheetText(c.vpinVerdict || '-'),
      sl: c.stopLossPrice,
      slPct: c.stopLossPct,
      rr: c.rewardToRisk ?? '',
      bt: c.backtestWinRatePct ?? '',
      dbWin: c.dbRecentWinRatePct ?? '',
      risk: c.riskTier.toUpperCase(),
      vol: c.volume24hUsd,
      why: sanitizeSheetText(c.whyLeadHeadline),
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  triggerBlobDownload(
    `${fileBase(data)}.xlsx`,
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  );
}

function docxRun(text: string, opts?: { bold?: boolean; sizePt?: number; color?: string }): string {
  const sz = Math.round((opts?.sizePt ?? 9) * 2);
  return `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="${sz}"/><w:color w:val="${opts?.color ?? '1E293B'}"/>${opts?.bold ? '<w:b/>' : ''}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function docxTable(headers: string[], rows: string[][], widthsPct: number[]): string {
  const total = 9800;
  const w = widthsPct.map((p) => Math.round((p / 100) * total));
  const head = headers
    .map(
      (h, i) =>
        `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="0F172A"/></w:tcPr><w:p><w:pPr><w:spacing w:before="25" w:after="25"/></w:pPr>${docxRun(h, { bold: true, sizePt: 7.5, color: 'F8FAFC' })}</w:p></w:tc>`
    )
    .join('');
  const body = rows
    .map(
      (r, rIdx) =>
        `<w:tr>${headers
          .map(
            (_, i) =>
              `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${rIdx % 2 === 1 ? 'F8FAFC' : 'FFFFFF'}"/></w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>${docxRun(r[i] ?? '-', { sizePt: 7.2 })}</w:p></w:tc>`
          )
          .join('')}</w:tr>`
    )
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr><w:tr>${head}</w:tr>${body}</w:tbl>`;
}

export function downloadForecast7dDocx(data: GainerForecastResponse): void {
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
  <w:p><w:pPr><w:spacing w:after="40"/><w:pBdr><w:bottom w:val="single" w:sz="16" w:space="4" w:color="10B981"/></w:pBdr></w:pPr>
    ${docxRun('QUBRIX — NEXT 1–7 DAYS TOP GAINERS PREDICTION REPORT', { bold: true, sizePt: 14, color: '0F172A' })}
  </w:p>
  <w:p><w:pPr><w:spacing w:after="100"/></w:pPr>
    ${docxRun(`Generated: ${utcTimestamp()} | Scanned: ${data.totalUniverseScanned} | Deep Analyzed: ${data.deepAnalyzedCount} | Qualified (> +0.20%): ${data.qualifiedCount}`, { sizePt: 8.5, color: '475569' })}
  </w:p>
  <w:p><w:pPr><w:spacing w:before="80" w:after="60"/></w:pPr>${docxRun('01  Day-by-Day Projected Leaders', { bold: true, sizePt: 10.5, color: '0F172A' })}</w:p>
  ${docxTable(
    ['Day', 'Top Coin', 'Expected Gain %', 'Target Price', 'Bull %', 'Confidence %'],
    data.dayLeaders.map((dl) => [dl.label, dl.topSymbol, fmtPct(dl.expectedGainPct), fmtPrice(dl.predictedPrice), `${dl.bullishProb.toFixed(0)}%`, `${dl.confidence.toFixed(0)}%`]),
    [20, 16, 18, 18, 14, 14]
  )}
  <w:p><w:pPr><w:spacing w:before="140" w:after="60"/></w:pPr>${docxRun('02  Full 1–7D Projected Gain % Matrix', { bold: true, sizePt: 10.5, color: '0F172A' })}</w:p>
  ${docxTable(
    ['Coin', 'Price', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'Score', 'Risk'],
    data.items.map((c) => [c.symbol, fmtPrice(c.currentPrice), fmtPct(c.days[1].expectedGainPct), fmtPct(c.days[2].expectedGainPct), fmtPct(c.days[3].expectedGainPct), fmtPct(c.days[4].expectedGainPct), fmtPct(c.days[5].expectedGainPct), fmtPct(c.days[6].expectedGainPct), fmtPct(c.days[7].expectedGainPct), String(c.compositeScore), c.riskTier.toUpperCase()]),
    [10, 12, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 8.5, 10]
  )}
  <w:p><w:pPr><w:spacing w:before="120"/></w:pPr>${docxRun(data.methodologyNote, { sizePt: 7.5, color: '64748B' })}</w:p>
  <w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="800" w:right="800" w:bottom="800" w:left="800"/></w:sectPr>
</w:body></w:document>`;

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
  downloadDocxBytes(`${fileBase(data)}.docx`, bytes);
}

export function downloadForecast7dCsv(data: GainerForecastResponse): void {
  const lines = [
    `Qubrix Next 1-7 Days Top Gainers Forecast,${sanitizeCsvCell(utcTimestamp())}`,
    `Universe Scanned,${data.totalUniverseScanned},Deep Analyzed,${data.deepAnalyzedCount},Qualified,${data.qualifiedCount},Top Leader,${sanitizeCsvCell(`${data.summary.topSymbol} ${fmtPct(data.summary.topGainPct)}`)}`,
    '',
    'Rank,Symbol,Name,Current Price,D1 %,D2 %,D3 %,D4 %,D5 %,D6 %,D7 %,Peak Day,Peak Gain %,Composite Score,Signal,MTF Alignment,HMM Regime,VPIN Verdict,Stop-Loss Price,Stop-Loss %,Reward/Risk,Backtest Acc %,Live DB Win %,Risk Tier,24H Volume USD,Why Lead Headline',
    ...data.items.map((c, idx) =>
      [
        idx + 1,
        c.symbol,
        c.name,
        c.currentPrice,
        c.days[1].expectedGainPct,
        c.days[2].expectedGainPct,
        c.days[3].expectedGainPct,
        c.days[4].expectedGainPct,
        c.days[5].expectedGainPct,
        c.days[6].expectedGainPct,
        c.days[7].expectedGainPct,
        `D${c.peakDay}`,
        c.peakGainPct,
        c.compositeScore,
        c.signalLabel,
        c.mtfLabel,
        c.hmmRegimeLabel || '',
        c.vpinVerdict || '',
        c.stopLossPrice,
        c.stopLossPct,
        c.rewardToRisk ?? '',
        c.backtestWinRatePct ?? '',
        c.dbRecentWinRatePct ?? '',
        c.riskTier,
        fmtUsd(c.volume24hUsd),
        c.whyLeadHeadline,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    ),
  ];
  triggerBlobDownload(`${fileBase(data)}.csv`, new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }));
}

export function downloadForecast7dJson(data: GainerForecastResponse): void {
  triggerBlobDownload(
    `${fileBase(data)}.json`,
    new Blob([JSON.stringify({ reportType: 'next_7d_top_gainers_forecast', ...data }, null, 2)], {
      type: 'application/json;charset=utf-8;',
    })
  );
}
