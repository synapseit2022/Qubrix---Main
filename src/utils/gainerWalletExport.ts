import type ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  BuyerWalletAggregate,
  GainerScannerResponse,
  GainerTokenItem,
  GainerWalletDetailResponse,
} from '../types/gainerWallet.ts';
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

export interface GainerExportFilterMeta {
  chainFilter: string;
  sortBy: string;
  minLiquidity: number;
  searchQuery?: string;
}

function slugPart(raw: string): string {
  return (
    String(raw || 'token')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'report'
  );
}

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

function fmtUsd(val: number | null | undefined, compact = true): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (compact) {
    if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  }
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: abs < 1 ? 4 : 2,
    maximumFractionDigits: abs < 0.001 ? 8 : abs < 1 ? 6 : 2,
  })}`;
}

function fmtPrice(val: number | null | undefined): string {
  if (!val || !Number.isFinite(val)) return '-';
  if (val >= 1000) return `$${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (val >= 1) return `$${val.toFixed(4)}`;
  if (val >= 0.001) return `$${val.toFixed(6)}`;
  return `$${val.toExponential(3)}`;
}

function fmtAmt(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(2)}K`;
  if (abs >= 1) return val.toFixed(2);
  return val.toFixed(4);
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '-';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function shortAddr(addr: string | null | undefined): string {
  if (!addr) return '-';
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-6)}`;
}

function lastTableY(doc: jsPDF, fallback: number): number {
  const y = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
  return typeof y === 'number' && Number.isFinite(y) ? y : fallback;
}

// ============================================================================
// Lightweight OOXML (.docx) Builder using existing buildZipArchive helper
// ============================================================================

interface DocxTableSpec {
  headers: string[];
  rows: string[][];
  colWidthsPct?: number[];
}

function docxRun(
  text: string,
  opts?: { bold?: boolean; italic?: boolean; sizePt?: number; color?: string; font?: string }
): string {
  const sz = Math.round((opts?.sizePt ?? 9.5) * 2);
  const color = opts?.color ?? '1E293B';
  const font = opts?.font ?? 'Calibri';
  return `<w:r><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:color w:val="${color}"/>${opts?.bold ? '<w:b/>' : ''}${opts?.italic ? '<w:i/>' : ''}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function docxPara(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    sizePt?: number;
    color?: string;
    spaceBefore?: number;
    spaceAfter?: number;
    borderBottomColor?: string;
  }
): string {
  const bdr = opts?.borderBottomColor
    ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="3" w:color="${opts.borderBottomColor}"/></w:pBdr>`
    : '';
  return `<w:p><w:pPr><w:spacing w:before="${opts?.spaceBefore ?? 0}" w:after="${opts?.spaceAfter ?? 80}"/>${bdr}</w:pPr>${docxRun(text, opts)}</w:p>`;
}

function docxTable(spec: DocxTableSpec, totalDxa = 9800): string {
  const colCount = Math.max(1, spec.headers.length);
  const widths =
    spec.colWidthsPct && spec.colWidthsPct.length === colCount
      ? spec.colWidthsPct.map((p) => Math.round((p / 100) * totalDxa))
      : spec.headers.map(() => Math.floor(totalDxa / colCount));

  const headerCells = spec.headers
    .map(
      (h, i) =>
        `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="0F172A"/></w:tcPr><w:p><w:pPr><w:spacing w:before="30" w:after="30"/></w:pPr>${docxRun(h, { bold: true, sizePt: 8, color: 'F8FAFC' })}</w:p></w:tc>`
    )
    .join('');

  const bodyRows = spec.rows
    .map((r, rIdx) => {
      const fill = rIdx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const cells = spec.headers
        .map(
          (_, i) =>
            `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>${docxRun(r[i] ?? '-', { sizePt: 7.5, color: '1E293B' })}</w:p></w:tc>`
        )
        .join('');
      return `<w:tr>${cells}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalDxa}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="none"/></w:tblBorders><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tr>${headerCells}</w:tr>${bodyRows}</w:tbl>`;
}

function buildReportDocxBytes(title: string, subtitle: string, bodyXmlParts: string[]): Uint8Array {
  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="10B981"/></w:pBdr><w:spacing w:after="60"/></w:pPr>
    ${docxRun(`${PDF_COMPANY_NAME.toUpperCase()}  |  `, { bold: true, sizePt: 7.5, color: '0F172A' })}
    ${docxRun('TOP GAINER & BUYER WALLET SCANNER REPORT', { sizePt: 7.5, color: '059669' })}
  </w:p>
</w:hdr>`;

  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="CBD5E1"/></w:pBdr><w:spacing w:before="60"/></w:pPr>
    ${docxRun(`Generated ${utcTimestamp()}  |  Informational on-chain intelligence — not financial advice.  |  Page `, { sizePt: 7.5, color: '64748B' })}
    <w:fldSimple w:instr="PAGE"><w:r><w:rPr><w:sz w:val="15"/><w:color w:val="64748B"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
  </w:p>
</w:ftr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9800" w:type="dxa"/>
        <w:tblBorders><w:bottom w:val="single" w:sz="16" w:space="0" w:color="10B981"/></w:tblBorders>
        <w:tblCellMar><w:top w:w="150" w:type="dxa"/><w:left w:w="180" w:type="dxa"/><w:bottom w:w="150" w:type="dxa"/><w:right w:w="180" w:type="dxa"/></w:tblCellMar>
      </w:tblPr>
      <w:tr><w:tc>
        <w:tcPr><w:tcW w:w="9800" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="0F172A"/></w:tcPr>
        <w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${docxRun('QUBRIX ON-CHAIN & DEX INTELLIGENCE', { bold: true, sizePt: 8, color: '34D399' })}</w:p>
        <w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${docxRun(title, { bold: true, sizePt: 16, color: 'F8FAFC' })}</w:p>
        <w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${docxRun(subtitle, { sizePt: 8.5, color: 'CBD5E1' })}</w:p>
      </w:tc></w:tr>
    </w:tbl>
    ${docxPara('', { spaceAfter: 100 })}
    ${bodyXmlParts.join('\n')}
    <w:sectPr>
      <w:headerReference w:type="default" r:id="rId2" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
      <w:footerReference w:type="default" r:id="rId3" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1080" w:right="900" w:bottom="1080" w:left="900" w:header="450" w:footer="450"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="19"/><w:color w:val="1E293B"/></w:rPr>
  </w:style>
</w:styles>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'word/_rels/document.xml.rels', content: docRels },
    { name: 'word/styles.xml', content: stylesXml },
    { name: 'word/header1.xml', content: headerXml },
    { name: 'word/footer1.xml', content: footerXml },
    { name: 'word/document.xml', content: documentXml },
  ]);
}

// ============================================================================
// ExcelJS Styling Helper
// ============================================================================

function styleExcelHeaderRow(row: ExcelJS.Row, bgHex = 'FF0F172A'): void {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFF8FAFC' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgHex } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF10B981' } },
    };
  });
  row.height = 22;
}

async function downloadWorkbook(wb: ExcelJS.Workbook, filename: string): Promise<void> {
  const buf = await wb.xlsx.writeBuffer();
  triggerBlobDownload(
    filename,
    new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  );
}

// ============================================================================
// 1. SCANNER OVERVIEW REPORTS (PDF / XLSX / DOCX / CSV / JSON)
// ============================================================================

function scannerFilenameBase(scanner: GainerScannerResponse, meta: GainerExportFilterMeta): string {
  const qPart = meta.searchQuery ? `-${slugPart(meta.searchQuery)}` : '';
  const offPart = scanner.windowOffset > 0 ? `-prev${scanner.windowOffset}` : '-live';
  return `qubrix-top-gainers-${scanner.windowDays}d${offPart}${qPart}-${dateStamp()}`;
}

export function downloadGainerScannerPdf(
  scanner: GainerScannerResponse,
  meta: GainerExportFilterMeta
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const s = scanner.summary;
  const modeLabel = scanner.isLiveWindow ? 'LIVE DEX SCAN' : `HISTORICAL (-${scanner.windowOffset})`;

  let y = drawReportMasthead(doc, {
    badgeLabel: `TOP GAINER SCANNER | ${scanner.windowDays}D ${modeLabel}`,
    statusTag: `${scanner.totalMatched} COINS MATCHED`,
    title: 'Top Gainer & Buyer Wallet Scanner Report',
    metadataItems: [
      `Window: ${scanner.windowLabel}`,
      `Chain: ${meta.chainFilter.toUpperCase()}`,
      `Sort: ${meta.sortBy.replace('_', ' ').toUpperCase()}`,
      `Min Liq: ${fmtUsd(meta.minLiquidity)}`,
      meta.searchQuery ? `Search: ${meta.searchQuery}` : `Page: ${scanner.page}/${scanner.totalPages}`,
      `Generated: ${utcTimestamp()}`,
    ],
    accentStops: [
      [16, 185, 129],
      [14, 165, 233],
      [99, 102, 241],
    ],
  });

  y = drawSectionHeading(doc, '01', 'Scanner Market Snapshot', y, margin);
  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: `TOP ${scanner.windowDays}D GAINER`,
        value: `${s.topSymbol || '-'} ${fmtPct(s.topGainPct)}`,
        sub: `${scanner.totalMatched} total matched`,
        accent: [16, 185, 129],
        valueColor: [5, 150, 105],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'AVERAGE GAIN %',
        value: fmtPct(s.avgGainPct),
        sub: `${scanner.items.length} shown on page`,
        accent: [14, 165, 233],
        valueColor: s.avgGainPct >= 0 ? [5, 150, 105] : [225, 29, 72],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'COMBINED 24H VOLUME',
        value: fmtUsd(s.totalVolume24hUsd),
        sub: `Liquidity: ${fmtUsd(s.totalLiquidityUsd)}`,
        accent: [99, 102, 241],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'AVG BUY PRESSURE',
        value: `${s.avgBuyRatioPct.toFixed(1)}%`,
        sub: scanner.isLiveWindow ? 'Live DexScreener & DEX pools' : 'Historical ledger + DEX link',
        accent: [245, 158, 11],
        valueColor: s.avgBuyRatioPct >= 50 ? [5, 150, 105] : [180, 83, 9],
        subColor: [71, 85, 105],
      },
    ],
    y,
    { maxPerRow: 4 }
  );

  y = drawSectionHeading(
    doc,
    '02',
    `Ranked Top Gaining Coins (${scanner.items.length} Records)`,
    y,
    margin
  );

  autoTable(doc, {
    startY: y,
    margin: { top: 18, left: margin, right: margin, bottom: 18 },
    head: [
      [
        '#',
        'Symbol / Name',
        'Chain',
        'Price',
        `${scanner.windowDays}D Gain`,
        '24H Chg',
        '24H Volume',
        'Liquidity',
        'Buy %',
        'Buys / Sells',
        'Primary Gain Driver',
      ],
    ],
    body: scanner.items.map((t: GainerTokenItem, idx: number) => [
      String((scanner.page - 1) * scanner.pageSize + idx + 1),
      sanitizePdfText(`${t.symbol} - ${t.name}`),
      sanitizePdfText(t.chainLabel),
      fmtPrice(t.priceUsd),
      fmtPct(t.windowGainPct),
      fmtPct(t.priceChange24hPct),
      fmtUsd(t.volume24hUsd),
      fmtUsd(t.liquidityUsd),
      `${t.buyRatioPct.toFixed(1)}%`,
      `${t.buys24h} / ${t.sells24h}`,
      sanitizePdfText(t.quickReason),
    ]),
    styles: {
      fontSize: 6.9,
      cellPadding: 2.0,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 36, fontStyle: 'bold' },
      2: { cellWidth: 18 },
      3: { cellWidth: 20 },
      4: { cellWidth: 19 },
      5: { cellWidth: 18 },
      6: { cellWidth: 21 },
      7: { cellWidth: 20 },
      8: { cellWidth: 14 },
      9: { cellWidth: 21 },
      10: { cellWidth: 'auto' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && (data.column.index === 4 || data.column.index === 5)) {
        const raw = String(data.cell.raw || '');
        if (raw.startsWith('+')) {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        } else if (raw.startsWith('-')) {
          data.cell.styles.textColor = [225, 29, 72];
        }
      }
    },
  });

  y = lastTableY(doc, y) + 6;
  y = ensureSpace(doc, y, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  const noteLines = doc.splitTextToSize(
    sanitizePdfText(`Data Source Note: ${scanner.dataSourceNote}`),
    doc.internal.pageSize.getWidth() - margin * 2
  ) as string[];
  doc.text(noteLines, margin, y);

  addPdfRunningChrome(
    doc,
    'TOP GAINER & BUYER WALLET SCANNER',
    `Informational DEX market report | ${scanner.windowLabel}`
  );
  doc.save(`${scannerFilenameBase(scanner, meta)}.pdf`);
}

export async function downloadGainerScannerXlsx(
  scanner: GainerScannerResponse,
  meta: GainerExportFilterMeta
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = PDF_COMPANY_NAME;
  wb.created = new Date();

  const summary = wb.addWorksheet('Summary');
  summary.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 42 },
  ];
  styleExcelHeaderRow(summary.getRow(1));
  summary.addRows([
    { metric: 'Report Title', value: 'Top Gainer & Buyer Wallet Scanner Report' },
    { metric: 'Window Period', value: scanner.windowLabel },
    { metric: 'Timeframe', value: `${scanner.windowDays} Days (${scanner.isLiveWindow ? 'Live' : `Previous -${scanner.windowOffset}`})` },
    { metric: 'Chain Filter', value: meta.chainFilter },
    { metric: 'Sort By', value: meta.sortBy },
    { metric: 'Min Liquidity (USD)', value: meta.minLiquidity },
    { metric: 'Search Query', value: sanitizeSheetText(meta.searchQuery || 'All scanned movers') },
    { metric: 'Matched Coins', value: scanner.totalMatched },
    { metric: 'Coins Included (This Page)', value: scanner.items.length },
    { metric: 'Top Gainer', value: `${scanner.summary.topSymbol} (${fmtPct(scanner.summary.topGainPct)})` },
    { metric: 'Average Gain %', value: Number(scanner.summary.avgGainPct.toFixed(2)) },
    { metric: 'Combined 24H Volume (USD)', value: Number(scanner.summary.totalVolume24hUsd.toFixed(2)) },
    { metric: 'Total Liquidity (USD)', value: Number(scanner.summary.totalLiquidityUsd.toFixed(2)) },
    { metric: 'Average Buy Pressure %', value: Number(scanner.summary.avgBuyRatioPct.toFixed(2)) },
    { metric: 'Data Source Note', value: sanitizeSheetText(scanner.dataSourceNote) },
    { metric: 'Generated At', value: utcTimestamp() },
  ]);

  const coins = wb.addWorksheet('Top Gainers');
  coins.columns = [
    { header: 'Rank', key: 'rank', width: 7 },
    { header: 'Symbol', key: 'symbol', width: 12 },
    { header: 'Name', key: 'name', width: 22 },
    { header: 'Chain', key: 'chain', width: 14 },
    { header: 'DEX', key: 'dex', width: 14 },
    { header: 'Price USD', key: 'price', width: 15 },
    { header: `${scanner.windowDays}D Gain %`, key: 'winGain', width: 13 },
    { header: '24H Change %', key: 'chg24', width: 13 },
    { header: '6H Change %', key: 'chg6', width: 12 },
    { header: '1H Change %', key: 'chg1', width: 12 },
    { header: '24H Volume USD', key: 'vol24', width: 18 },
    { header: 'Liquidity USD', key: 'liq', width: 18 },
    { header: 'FDV / MCap USD', key: 'mcap', width: 18 },
    { header: 'Buy Ratio %', key: 'buyRatio', width: 12 },
    { header: 'Buys 24H', key: 'buys', width: 11 },
    { header: 'Sells 24H', key: 'sells', width: 11 },
    { header: 'Boosts', key: 'boosts', width: 10 },
    { header: 'Primary Reason', key: 'reason', width: 42 },
    { header: 'Contract Address', key: 'ca', width: 46 },
    { header: 'Pair Address', key: 'pair', width: 46 },
    { header: 'DexScreener URL', key: 'url', width: 48 },
  ];
  styleExcelHeaderRow(coins.getRow(1));
  scanner.items.forEach((t, idx) => {
    coins.addRow({
      rank: (scanner.page - 1) * scanner.pageSize + idx + 1,
      symbol: sanitizeSheetText(t.symbol),
      name: sanitizeSheetText(t.name),
      chain: sanitizeSheetText(t.chainLabel),
      dex: sanitizeSheetText(t.dexId),
      price: t.priceUsd,
      winGain: t.windowGainPct,
      chg24: t.priceChange24hPct ?? '',
      chg6: t.priceChange6hPct ?? '',
      chg1: t.priceChange1hPct ?? '',
      vol24: t.volume24hUsd,
      liq: t.liquidityUsd,
      mcap: t.marketCapUsd ?? t.fdvUsd ?? '',
      buyRatio: t.buyRatioPct,
      buys: t.buys24h,
      sells: t.sells24h,
      boosts: t.boostCount,
      reason: sanitizeSheetText(t.quickReason),
      ca: sanitizeSheetText(t.tokenAddress),
      pair: sanitizeSheetText(t.pairAddress),
      url: sanitizeSheetText(t.dexScreenerUrl),
    });
  });

  const chains = wb.addWorksheet('Chain Breakdown');
  chains.columns = [
    { header: 'Chain', key: 'chain', width: 20 },
    { header: 'Token Count', key: 'count', width: 14 },
  ];
  styleExcelHeaderRow(chains.getRow(1));
  Object.entries(scanner.chainCounts).forEach(([chain, count]) => {
    chains.addRow({ chain: sanitizeSheetText(chain.toUpperCase()), count });
  });

  await downloadWorkbook(wb, `${scannerFilenameBase(scanner, meta)}.xlsx`);
}

export function downloadGainerScannerDocx(
  scanner: GainerScannerResponse,
  meta: GainerExportFilterMeta
): void {
  const s = scanner.summary;
  const subtitle = `${scanner.windowLabel} | ${scanner.windowDays}D ${scanner.isLiveWindow ? 'LIVE' : `PREVIOUS -${scanner.windowOffset}`} | Chain: ${meta.chainFilter.toUpperCase()} | Generated: ${utcTimestamp()}`;

  const parts: string[] = [
    docxPara('01  Executive Market Snapshot', {
      bold: true,
      sizePt: 11.5,
      color: '0F172A',
      spaceBefore: 60,
      spaceAfter: 80,
      borderBottomColor: '10B981',
    }),
    docxTable({
      headers: ['Metric', 'Value', 'Metric', 'Value'],
      rows: [
        ['Top Gainer', `${s.topSymbol || '-'} (${fmtPct(s.topGainPct)})`, 'Total Matched Coins', String(scanner.totalMatched)],
        ['Average Gain %', fmtPct(s.avgGainPct), 'Avg Buy Pressure', `${s.avgBuyRatioPct.toFixed(1)}%`],
        ['Combined 24H Volume', fmtUsd(s.totalVolume24hUsd), 'Combined Liquidity', fmtUsd(s.totalLiquidityUsd)],
        ['Sort Order', meta.sortBy, 'Min Liquidity Filter', fmtUsd(meta.minLiquidity)],
      ],
      colWidthsPct: [24, 26, 24, 26],
    }),
    docxPara(`02  Ranked Top Gainers (${scanner.items.length} Records)`, {
      bold: true,
      sizePt: 11.5,
      color: '0F172A',
      spaceBefore: 180,
      spaceAfter: 80,
      borderBottomColor: '10B981',
    }),
    docxTable({
      headers: ['#', 'Symbol / Name', 'Chain', 'Price', `${scanner.windowDays}D Gain`, '24H Vol', 'Liquidity', 'Buy %', 'Driver'],
      rows: scanner.items.map((t, idx) => [
        String((scanner.page - 1) * scanner.pageSize + idx + 1),
        `${t.symbol} - ${t.name}`,
        t.chainLabel,
        fmtPrice(t.priceUsd),
        fmtPct(t.windowGainPct),
        fmtUsd(t.volume24hUsd),
        fmtUsd(t.liquidityUsd),
        `${t.buyRatioPct.toFixed(1)}%`,
        t.quickReason,
      ]),
      colWidthsPct: [5, 19, 10, 10, 10, 10, 10, 8, 18],
    }),
    docxPara(`Source Note: ${scanner.dataSourceNote}`, {
      italic: true,
      sizePt: 8,
      color: '64748B',
      spaceBefore: 140,
      spaceAfter: 40,
    }),
  ];

  const bytes = buildReportDocxBytes('Top Gainer & Buyer Wallet Scanner Report', subtitle, parts);
  downloadDocxBytes(`${scannerFilenameBase(scanner, meta)}.docx`, bytes);
}

export function downloadGainerScannerCsv(
  scanner: GainerScannerResponse,
  meta: GainerExportFilterMeta
): void {
  const lines = [
    `Qubrix Top Gainer & Buyer Wallet Scanner Report,${sanitizeCsvCell(scanner.windowLabel)}`,
    `Timeframe,${sanitizeCsvCell(`${scanner.windowDays}D`)},Mode,${sanitizeCsvCell(scanner.isLiveWindow ? 'LIVE' : `PREV-${scanner.windowOffset}`)},Chain,${sanitizeCsvCell(meta.chainFilter)},Sort,${sanitizeCsvCell(meta.sortBy)}`,
    `Top Gainer,${sanitizeCsvCell(`${scanner.summary.topSymbol} ${fmtPct(scanner.summary.topGainPct)}`)},Matched,${scanner.totalMatched},24H Vol USD,${scanner.summary.totalVolume24hUsd.toFixed(2)},Avg Buy %,${scanner.summary.avgBuyRatioPct.toFixed(2)}`,
    '',
    `Rank,Symbol,Name,Chain,DEX,Price USD,${scanner.windowDays}D Gain %,24H Change %,6H Change %,1H Change %,24H Volume USD,Liquidity USD,Market Cap / FDV USD,Buy Ratio %,Buys 24H,Sells 24H,Boosts,Primary Gain Reason,Contract Address,Pair Address,DexScreener URL`,
    ...scanner.items.map((t, idx) =>
      [
        (scanner.page - 1) * scanner.pageSize + idx + 1,
        t.symbol,
        t.name,
        t.chainLabel,
        t.dexId,
        t.priceUsd,
        t.windowGainPct,
        t.priceChange24hPct ?? '',
        t.priceChange6hPct ?? '',
        t.priceChange1hPct ?? '',
        t.volume24hUsd.toFixed(2),
        t.liquidityUsd.toFixed(2),
        t.marketCapUsd ?? t.fdvUsd ?? '',
        t.buyRatioPct.toFixed(2),
        t.buys24h,
        t.sells24h,
        t.boostCount,
        t.quickReason,
        t.tokenAddress,
        t.pairAddress,
        t.dexScreenerUrl,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    ),
  ];

  triggerBlobDownload(
    `${scannerFilenameBase(scanner, meta)}.csv`,
    new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  );
}

export function downloadGainerScannerJson(
  scanner: GainerScannerResponse,
  meta: GainerExportFilterMeta
): void {
  const payload = {
    reportType: 'top_gainer_scanner_overview',
    generatedAt: new Date().toISOString(),
    filters: meta,
    scanner,
  };
  triggerBlobDownload(
    `${scannerFilenameBase(scanner, meta)}.json`,
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' })
  );
}

// ============================================================================
// 2. SELECTED TOKEN BUYER WALLET & GAIN DRIVERS DOSSIER (PDF/XLSX/DOCX/CSV/JSON)
// ============================================================================

function detailFilenameBase(detail: GainerWalletDetailResponse, windowDays: number): string {
  return `qubrix-buyer-wallets-${slugPart(detail.token.symbol)}-${slugPart(detail.token.chainId)}-${windowDays}d-${dateStamp()}`;
}

function walletRowsForTable(wallets: BuyerWalletAggregate[], symbol: string): string[][] {
  return wallets.map((w, idx) => [
    String(idx + 1),
    w.walletAddress,
    w.label,
    fmtUsd(w.totalBoughtUsd),
    `${fmtAmt(w.totalBoughtTokens)} ${symbol}`,
    fmtUsd(w.totalSoldUsd),
    fmtUsd(w.netAccumulatedUsd),
    `${w.buyTxCount} / ${w.sellTxCount}`,
    `${w.shareOfBuysPct.toFixed(1)}%`,
    fmtPrice(w.avgBuyPriceUsd),
  ]);
}

export function downloadGainerDetailPdf(
  detail: GainerWalletDetailResponse,
  windowDays: number
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const t = detail.token;
  const ts = detail.tradeSummary;

  let y = drawReportMasthead(doc, {
    badgeLabel: `BUYER WALLET INTELLIGENCE | ${t.chainLabel.toUpperCase()}`,
    statusTag: `${windowDays}D GAIN ${fmtPct(t.windowGainPct)}`,
    title: `${t.symbol} — Top Buyer Wallets & Gain Report`,
    metadataItems: [
      `Token: ${t.name}`,
      `DEX: ${t.dexId}`,
      `Live Price: ${fmtPrice(t.priceUsd)}`,
      `CA: ${shortAddr(t.tokenAddress)}`,
      `Swaps Analyzed: ${ts.trackedTrades}`,
      `Generated: ${utcTimestamp()}`,
    ],
    accentStops: [
      [16, 185, 129],
      [14, 165, 233],
      [139, 92, 246],
    ],
  });

  y = drawSectionHeading(doc, '01', 'Token & On-Chain Flow Snapshot', y, margin);
  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'LIVE PRICE / GAIN',
        value: fmtPrice(t.priceUsd),
        sub: `${windowDays}D: ${fmtPct(t.windowGainPct)} | 24H: ${fmtPct(t.priceChange24hPct)}`,
        accent: [16, 185, 129],
        valueColor: [15, 23, 42],
        subColor: t.windowGainPct >= 0 ? [5, 150, 105] : [225, 29, 72],
      },
      {
        eyebrow: 'TRACKED BUY FLOW',
        value: fmtUsd(ts.totalBuyVolumeUsd),
        sub: `${ts.buyTrades} buys | ${ts.uniqueBuyers} unique wallets`,
        accent: [14, 165, 233],
        valueColor: [5, 150, 105],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'NET SWAP FLOW',
        value: fmtUsd(ts.netFlowUsd),
        sub: `Buy pressure: ${ts.buyPressurePct.toFixed(1)}%`,
        accent: [99, 102, 241],
        valueColor: ts.netFlowUsd >= 0 ? [5, 150, 105] : [225, 29, 72],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'TOP BUYER SHARE',
        value: `${ts.topBuyerSharePct.toFixed(1)}%`,
        sub: `Top 3 wallets: ${ts.top3BuyerSharePct.toFixed(1)}%`,
        accent: [245, 158, 11],
        subColor: [71, 85, 105],
      },
    ],
    y,
    { maxPerRow: 4 }
  );

  // Market Metrics Table
  autoTable(doc, {
    startY: y,
    margin: { top: 18, left: margin, right: margin, bottom: 18 },
    head: [['Market Metric', 'Value', 'On-Chain Swap Metric', 'Value']],
    body: [
      ['24H Volume', fmtUsd(t.volume24hUsd), 'Total Tracked Swaps', `${ts.trackedTrades} (${ts.buyTrades}B / ${ts.sellTrades}S)`],
      ['Liquidity', fmtUsd(t.liquidityUsd), 'Total Sell Volume', fmtUsd(ts.totalSellVolumeUsd)],
      ['FDV / Market Cap', fmtUsd(t.marketCapUsd ?? t.fdvUsd), 'Top Buyer Wallet', shortAddr(ts.topBuyerWallet)],
      ['24H Buys / Sells', `${t.buys24h} / ${t.sells24h}`, 'Top Buyer Amount', `${fmtUsd(ts.topBuyerUsd)} (${fmtAmt(ts.topBuyerTokens)} ${t.symbol})`],
      ['Contract Address', sanitizePdfText(t.tokenAddress || 'N/A'), 'Coverage Window', sanitizePdfText(ts.timeframeCovered || 'Recent DEX swaps')],
    ],
    styles: { fontSize: 7.0, cellPadding: 2.0, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.15 },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 34, fontStyle: 'bold' }, 2: { cellWidth: 38, fontStyle: 'bold' } },
  });
  y = lastTableY(doc, y) + 6;

  // Section 02: Why Is This Coin Gaining?
  y = ensureSpace(doc, y, 42);
  y = drawSectionHeading(doc, '02', 'Why Is This Coin Gaining?', y, margin);

  const headlineLines = doc.splitTextToSize(sanitizePdfText(detail.whyGainingHeadline), pageW - margin * 2 - 10) as string[];
  const bulletLines = detail.whyGainingBullets.flatMap((b) =>
    doc.splitTextToSize(sanitizePdfText(`- ${b}`), pageW - margin * 2 - 10) as string[]
  );
  const boxH = headlineLines.length * 4.4 + bulletLines.length * 3.8 + 8;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, pageW - margin * 2, boxH, 1.4, 1.4, 'FD');
  doc.setFillColor(16, 185, 129);
  doc.rect(margin, y, 1.6, boxH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(headlineLines, margin + 5, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  if (bulletLines.length > 0) {
    doc.text(bulletLines, margin + 5, y + 5 + headlineLines.length * 4.4 + 1);
  }
  y += boxH + 5;

  if (detail.gainDrivers.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { top: 18, left: margin, right: margin, bottom: 18 },
      head: [['Driver Factor', 'Status', 'Score', 'Key Metric', 'Explanation']],
      body: detail.gainDrivers.map((d) => [
        sanitizePdfText(d.factor),
        d.status.toUpperCase(),
        `${d.score}/100`,
        sanitizePdfText(d.metricLabel),
        sanitizePdfText(d.explanation),
      ]),
      styles: { fontSize: 6.9, cellPadding: 2.0, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.15 },
      headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 0: { cellWidth: 34, fontStyle: 'bold' }, 1: { cellWidth: 16 }, 2: { cellWidth: 15 }, 3: { cellWidth: 28 } },
    });
    y = lastTableY(doc, y) + 6;
  }

  if (detail.riskFlags.length > 0) {
    y = ensureSpace(doc, y, 22);
    const rfLines = detail.riskFlags.flatMap((rf) =>
      doc.splitTextToSize(sanitizePdfText(`! ${rf}`), pageW - margin * 2 - 10) as string[]
    );
    const rfH = rfLines.length * 3.8 + 7;
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(253, 164, 175);
    doc.roundedRect(margin, y, pageW - margin * 2, rfH, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(159, 18, 57);
    doc.text('RISK FLAGS:', margin + 4, y + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.text(rfLines, margin + 4, y + 8.5);
    y += rfH + 6;
  }

  // Section 03: Top Buyer Wallets
  if (detail.topBuyers.length > 0) {
    y = ensureSpace(doc, y, 36);
    y = drawSectionHeading(
      doc,
      '03',
      `Who Buys The Most — Top Buyer Wallets (${detail.topBuyers.length})`,
      y,
      margin
    );
    autoTable(doc, {
      startY: y,
      margin: { top: 18, left: margin, right: margin, bottom: 18 },
      head: [['#', 'Wallet Address', 'Label', 'Bought USD', 'Tokens Bought', 'Sold USD', 'Net USD', 'B/S', 'Share']],
      body: detail.topBuyers.slice(0, 25).map((w, idx) => [
        String(idx + 1),
        w.walletAddress,
        sanitizePdfText(w.label),
        fmtUsd(w.totalBoughtUsd),
        fmtAmt(w.totalBoughtTokens),
        fmtUsd(w.totalSoldUsd),
        fmtUsd(w.netAccumulatedUsd),
        `${w.buyTxCount}/${w.sellTxCount}`,
        `${w.shareOfBuysPct.toFixed(1)}%`,
      ]),
      styles: { fontSize: 6.1, cellPadding: 1.6, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.12 },
      headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 6 },
        1: { cellWidth: 50, font: 'courier', fontSize: 5.5 },
        2: { cellWidth: 23 },
      },
    });
    y = lastTableY(doc, y) + 6;
  }

  // Section 04: Recent Swap Tape
  if (detail.recentTrades.length > 0) {
    y = ensureSpace(doc, y, 36);
    y = drawSectionHeading(
      doc,
      '04',
      `Recent On-Chain Swap Tape (Latest ${Math.min(30, detail.recentTrades.length)})`,
      y,
      margin
    );
    autoTable(doc, {
      startY: y,
      margin: { top: 18, left: margin, right: margin, bottom: 18 },
      head: [['Time (UTC)', 'Side', 'Wallet', 'USD Value', 'Tokens', 'Price']],
      body: detail.recentTrades.slice(0, 30).map((tr) => [
        sanitizePdfText(tr.blockTimestamp.replace('T', ' ').slice(0, 19)),
        tr.kind.toUpperCase(),
        shortAddr(tr.walletAddress),
        fmtUsd(tr.usdValue),
        fmtAmt(tr.tokenAmount),
        fmtPrice(tr.priceUsd),
      ]),
      styles: { fontSize: 6.4, cellPadding: 1.6, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.12 },
      headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 1) {
          data.cell.styles.textColor = data.cell.raw === 'BUY' ? [5, 150, 105] : [225, 29, 72];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    y = lastTableY(doc, y) + 6;
  }

  y = ensureSpace(doc, y, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.0);
  doc.setTextColor(100, 116, 139);
  doc.text(
    doc.splitTextToSize(sanitizePdfText(`Coverage Note: ${detail.dataCoverageNote}`), pageW - margin * 2) as string[],
    margin,
    y
  );

  addPdfRunningChrome(
    doc,
    `BUYER WALLET DOSSIER | ${t.symbol}`,
    `On-chain swap intelligence — informational only`
  );
  doc.save(`${detailFilenameBase(detail, windowDays)}.pdf`);
}

function addWalletSheet(wb: ExcelJS.Workbook, sheetName: string, wallets: BuyerWalletAggregate[], symbol: string): void {
  const ws = wb.addWorksheet(sheetName);
  ws.columns = [
    { header: 'Rank', key: 'rank', width: 7 },
    { header: 'Wallet Address', key: 'wallet', width: 48 },
    { header: 'Label', key: 'label', width: 20 },
    { header: 'Bought USD', key: 'boughtUsd', width: 15 },
    { header: `Bought ${symbol}`, key: 'boughtTokens', width: 18 },
    { header: 'Sold USD', key: 'soldUsd', width: 15 },
    { header: `Sold ${symbol}`, key: 'soldTokens', width: 18 },
    { header: 'Net USD', key: 'netUsd', width: 15 },
    { header: `Net ${symbol}`, key: 'netTokens', width: 18 },
    { header: 'Buy TXs', key: 'buyTxs', width: 10 },
    { header: 'Sell TXs', key: 'sellTxs', width: 10 },
    { header: 'Share of Buys %', key: 'share', width: 15 },
    { header: 'Avg Buy Price USD', key: 'avgPrice', width: 16 },
    { header: 'Largest Buy USD', key: 'largestBuy', width: 15 },
    { header: 'First Seen', key: 'firstSeen', width: 22 },
    { header: 'Last Seen', key: 'lastSeen', width: 22 },
    { header: 'Explorer URL', key: 'explorerUrl', width: 48 },
    { header: 'DexScreener Maker URL', key: 'makerUrl', width: 48 },
  ];
  styleExcelHeaderRow(ws.getRow(1));
  wallets.forEach((w, idx) => {
    ws.addRow({
      rank: idx + 1,
      wallet: sanitizeSheetText(w.walletAddress),
      label: sanitizeSheetText(w.label),
      boughtUsd: Number(w.totalBoughtUsd.toFixed(2)),
      boughtTokens: w.totalBoughtTokens,
      soldUsd: Number(w.totalSoldUsd.toFixed(2)),
      soldTokens: w.totalSoldTokens,
      netUsd: Number(w.netAccumulatedUsd.toFixed(2)),
      netTokens: w.netAccumulatedTokens,
      buyTxs: w.buyTxCount,
      sellTxs: w.sellTxCount,
      share: Number(w.shareOfBuysPct.toFixed(2)),
      avgPrice: w.avgBuyPriceUsd ?? '',
      largestBuy: Number(w.largestSingleBuyUsd.toFixed(2)),
      firstSeen: sanitizeSheetText(w.firstSeenAt),
      lastSeen: sanitizeSheetText(w.lastSeenAt),
      explorerUrl: sanitizeSheetText(w.explorerUrl),
      makerUrl: sanitizeSheetText(w.dexScreenerMakerUrl),
    });
  });
}

export async function downloadGainerDetailXlsx(
  detail: GainerWalletDetailResponse,
  windowDays: number
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = PDF_COMPANY_NAME;
  wb.created = new Date();
  const t = detail.token;
  const ts = detail.tradeSummary;

  const ov = wb.addWorksheet('Overview & Why Gaining');
  ov.columns = [
    { header: 'Field', key: 'field', width: 28 },
    { header: 'Value', key: 'value', width: 68 },
  ];
  styleExcelHeaderRow(ov.getRow(1));
  ov.addRows([
    { field: 'Symbol / Name', value: sanitizeSheetText(`${t.symbol} — ${t.name}`) },
    { field: 'Chain / DEX', value: sanitizeSheetText(`${t.chainLabel} / ${t.dexId}`) },
    { field: 'Contract Address', value: sanitizeSheetText(t.tokenAddress) },
    { field: 'Pair / Pool Address', value: sanitizeSheetText(detail.poolAddress || t.pairAddress) },
    { field: 'Live Price USD', value: t.priceUsd },
    { field: `${windowDays}D Gain %`, value: t.windowGainPct },
    { field: '24H Change %', value: t.priceChange24hPct ?? '' },
    { field: '24H Volume USD', value: t.volume24hUsd },
    { field: 'Liquidity USD', value: t.liquidityUsd },
    { field: 'FDV / Market Cap USD', value: t.marketCapUsd ?? t.fdvUsd ?? '' },
    { field: 'Tracked Swaps', value: `${ts.trackedTrades} (${ts.buyTrades} buys / ${ts.sellTrades} sells)` },
    { field: 'Total Buy Volume USD', value: ts.totalBuyVolumeUsd },
    { field: 'Total Sell Volume USD', value: ts.totalSellVolumeUsd },
    { field: 'Net Flow USD', value: ts.netFlowUsd },
    { field: 'Buy Pressure %', value: ts.buyPressurePct },
    { field: 'Top Buyer Wallet', value: sanitizeSheetText(ts.topBuyerWallet || '-') },
    { field: 'Top Buyer USD / Tokens', value: `${fmtUsd(ts.topBuyerUsd)} / ${fmtAmt(ts.topBuyerTokens)} ${t.symbol}` },
    { field: 'Why Gaining Headline', value: sanitizeSheetText(detail.whyGainingHeadline) },
    ...detail.whyGainingBullets.map((b, i) => ({
      field: `Evidence #${i + 1}`,
      value: sanitizeSheetText(b),
    })),
    ...detail.riskFlags.map((rf, i) => ({
      field: `Risk Flag #${i + 1}`,
      value: sanitizeSheetText(rf),
    })),
    { field: 'Coverage Note', value: sanitizeSheetText(detail.dataCoverageNote) },
    { field: 'Generated At', value: utcTimestamp() },
  ]);

  const drivers = wb.addWorksheet('Gain Drivers');
  drivers.columns = [
    { header: 'Factor', key: 'factor', width: 28 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Score / 100', key: 'score', width: 12 },
    { header: 'Key Metric', key: 'metric', width: 24 },
    { header: 'Explanation', key: 'explanation', width: 58 },
  ];
  styleExcelHeaderRow(drivers.getRow(1));
  detail.gainDrivers.forEach((d) => {
    drivers.addRow({
      factor: sanitizeSheetText(d.factor),
      status: d.status.toUpperCase(),
      score: d.score,
      metric: sanitizeSheetText(d.metricLabel),
      explanation: sanitizeSheetText(d.explanation),
    });
  });

  addWalletSheet(wb, 'Top Buyers', detail.topBuyers, t.symbol);
  addWalletSheet(wb, 'Net Accumulators', detail.topAccumulators, t.symbol);
  addWalletSheet(wb, 'Top Sellers', detail.topSellers, t.symbol);

  const tape = wb.addWorksheet('Swap Tape');
  tape.columns = [
    { header: 'Timestamp (UTC)', key: 'ts', width: 24 },
    { header: 'Side', key: 'kind', width: 8 },
    { header: 'Wallet Address', key: 'wallet', width: 48 },
    { header: 'USD Value', key: 'usd', width: 15 },
    { header: `Token Amount (${t.symbol})`, key: 'amt', width: 20 },
    { header: 'Price USD', key: 'price', width: 15 },
    { header: 'Anomalous', key: 'anom', width: 12 },
    { header: 'TX Hash', key: 'hash', width: 66 },
    { header: 'Explorer TX URL', key: 'url', width: 54 },
  ];
  styleExcelHeaderRow(tape.getRow(1));
  detail.recentTrades.forEach((tr) => {
    tape.addRow({
      ts: sanitizeSheetText(tr.blockTimestamp),
      kind: tr.kind.toUpperCase(),
      wallet: sanitizeSheetText(tr.walletAddress),
      usd: Number(tr.usdValue.toFixed(2)),
      amt: tr.tokenAmount,
      price: tr.priceUsd,
      anom: tr.isAnomalous ? 'YES' : 'NO',
      hash: sanitizeSheetText(tr.txHash),
      url: sanitizeSheetText(tr.explorerTxUrl),
    });
  });

  await downloadWorkbook(wb, `${detailFilenameBase(detail, windowDays)}.xlsx`);
}

export function downloadGainerDetailDocx(
  detail: GainerWalletDetailResponse,
  windowDays: number
): void {
  const t = detail.token;
  const ts = detail.tradeSummary;
  const subtitle = `${t.chainLabel} | ${t.dexId} | CA: ${t.tokenAddress || 'N/A'} | Generated: ${utcTimestamp()}`;

  const parts: string[] = [
    docxPara('01  Token & On-Chain Swap Summary', {
      bold: true,
      sizePt: 11.5,
      color: '0F172A',
      spaceBefore: 60,
      spaceAfter: 80,
      borderBottomColor: '10B981',
    }),
    docxTable({
      headers: ['Metric', 'Value', 'On-Chain Metric', 'Value'],
      rows: [
        ['Live Price', fmtPrice(t.priceUsd), 'Tracked Swaps', `${ts.trackedTrades} (${ts.buyTrades} buys / ${ts.sellTrades} sells)`],
        [`${windowDays}D Gain`, fmtPct(t.windowGainPct), 'Buy Volume USD', fmtUsd(ts.totalBuyVolumeUsd)],
        ['24H Volume', fmtUsd(t.volume24hUsd), 'Sell Volume USD', fmtUsd(ts.totalSellVolumeUsd)],
        ['Liquidity', fmtUsd(t.liquidityUsd), 'Net Flow USD', fmtUsd(ts.netFlowUsd)],
        ['FDV / Market Cap', fmtUsd(t.marketCapUsd ?? t.fdvUsd), 'Buy Pressure %', `${ts.buyPressurePct.toFixed(1)}%`],
        ['Top Buyer Wallet', ts.topBuyerWallet || '-', 'Top Buyer Share', `${ts.topBuyerSharePct.toFixed(1)}% (Top 3: ${ts.top3BuyerSharePct.toFixed(1)}%)`],
      ],
      colWidthsPct: [22, 26, 22, 30],
    }),
    docxPara('02  Why Is This Coin Gaining?', {
      bold: true,
      sizePt: 11.5,
      color: '0F172A',
      spaceBefore: 180,
      spaceAfter: 60,
      borderBottomColor: '10B981',
    }),
    docxPara(detail.whyGainingHeadline, { bold: true, sizePt: 10, color: '065F46', spaceAfter: 60 }),
    ...detail.whyGainingBullets.map((b) => docxPara(`• ${b}`, { sizePt: 8.8, color: '334155', spaceAfter: 35 })),
  ];

  if (detail.gainDrivers.length > 0) {
    parts.push(
      docxPara('', { spaceAfter: 40 }),
      docxTable({
        headers: ['Driver Factor', 'Status', 'Score', 'Metric', 'Explanation'],
        rows: detail.gainDrivers.map((d) => [d.factor, d.status.toUpperCase(), `${d.score}/100`, d.metricLabel, d.explanation]),
        colWidthsPct: [22, 10, 9, 19, 40],
      })
    );
  }

  if (detail.riskFlags.length > 0) {
    parts.push(
      docxPara('Risk Flags', { bold: true, sizePt: 9.5, color: '9F1239', spaceBefore: 120, spaceAfter: 40 }),
      ...detail.riskFlags.map((rf) => docxPara(`! ${rf}`, { sizePt: 8.5, color: 'BE123C', spaceAfter: 30 }))
    );
  }

  if (detail.topBuyers.length > 0) {
    parts.push(
      docxPara(`03  Who Buys The Most — Top Buyer Wallets (${detail.topBuyers.length})`, {
        bold: true,
        sizePt: 11.5,
        color: '0F172A',
        spaceBefore: 180,
        spaceAfter: 60,
        borderBottomColor: '10B981',
      }),
      docxTable({
        headers: ['#', 'Wallet', 'Label', 'Bought USD', 'Tokens', 'Sold USD', 'Net USD', 'B/S', 'Share', 'Avg Price'],
        rows: walletRowsForTable(detail.topBuyers.slice(0, 25), t.symbol),
        colWidthsPct: [4, 24, 13, 10, 11, 9, 9, 6, 6, 8],
      })
    );
  }

  parts.push(
    docxPara(`Coverage Note: ${detail.dataCoverageNote}`, {
      italic: true,
      sizePt: 8,
      color: '64748B',
      spaceBefore: 140,
      spaceAfter: 40,
    })
  );

  const bytes = buildReportDocxBytes(`${t.symbol} — Top Buyer Wallets & Gain Report`, subtitle, parts);
  downloadDocxBytes(`${detailFilenameBase(detail, windowDays)}.docx`, bytes);
}

export function downloadGainerDetailCsv(
  detail: GainerWalletDetailResponse,
  windowDays: number
): void {
  const t = detail.token;
  const ts = detail.tradeSummary;
  const lines = [
    `Qubrix Buyer Wallet Intelligence Report,${sanitizeCsvCell(`${t.symbol} (${t.name})`)}`,
    `Chain,${sanitizeCsvCell(t.chainLabel)},DEX,${sanitizeCsvCell(t.dexId)},Contract,${sanitizeCsvCell(t.tokenAddress)},Live Price USD,${t.priceUsd},${windowDays}D Gain %,${t.windowGainPct}`,
    `Tracked Swaps,${ts.trackedTrades},Buy Volume USD,${ts.totalBuyVolumeUsd.toFixed(2)},Sell Volume USD,${ts.totalSellVolumeUsd.toFixed(2)},Net Flow USD,${ts.netFlowUsd.toFixed(2)},Buy Pressure %,${ts.buyPressurePct.toFixed(2)}`,
    `Why Gaining,${sanitizeCsvCell(detail.whyGainingHeadline)}`,
    '',
    'SECTION: TOP BUYER WALLETS',
    `Rank,Wallet Address,Label,Bought USD,Bought ${t.symbol},Sold USD,Sold ${t.symbol},Net USD,Net ${t.symbol},Buy TXs,Sell TXs,Share %,Avg Buy Price USD,Largest Buy USD,Explorer URL,DexScreener Maker URL`,
    ...detail.topBuyers.map((w, idx) =>
      [
        idx + 1,
        w.walletAddress,
        w.label,
        w.totalBoughtUsd.toFixed(2),
        w.totalBoughtTokens,
        w.totalSoldUsd.toFixed(2),
        w.totalSoldTokens,
        w.netAccumulatedUsd.toFixed(2),
        w.netAccumulatedTokens,
        w.buyTxCount,
        w.sellTxCount,
        w.shareOfBuysPct.toFixed(2),
        w.avgBuyPriceUsd ?? '',
        w.largestSingleBuyUsd.toFixed(2),
        w.explorerUrl,
        w.dexScreenerMakerUrl,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    ),
    '',
    'SECTION: RECENT SWAP TAPE',
    `Timestamp,Side,Wallet Address,USD Value,Token Amount (${t.symbol}),Price USD,Anomalous,TX Hash,Explorer TX URL`,
    ...detail.recentTrades.map((tr) =>
      [
        tr.blockTimestamp,
        tr.kind.toUpperCase(),
        tr.walletAddress,
        tr.usdValue.toFixed(2),
        tr.tokenAmount,
        tr.priceUsd,
        tr.isAnomalous ? 'YES' : 'NO',
        tr.txHash,
        tr.explorerTxUrl,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    ),
  ];

  triggerBlobDownload(
    `${detailFilenameBase(detail, windowDays)}.csv`,
    new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  );
}

export function downloadGainerDetailJson(
  detail: GainerWalletDetailResponse,
  windowDays: number
): void {
  const payload = {
    reportType: 'gainer_buyer_wallet_detail',
    windowDays,
    generatedAt: new Date().toISOString(),
    detail,
  };
  triggerBlobDownload(
    `${detailFilenameBase(detail, windowDays)}.json`,
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' })
  );
}
