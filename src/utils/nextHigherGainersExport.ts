import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { NextHigherGainersResponse } from '../types/smartWalletPro.ts';
import { buildZipArchive } from './docxBuilder.ts';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawReportMasthead,
  drawSectionHeading,
  getPdfDirectionalColor,
  getPdfStatusColor,
  sanitizePdfText,
} from './qubrixPdfTheme.ts';

function fmtUsd(val: number): string {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '$0';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtPrice(val: number): string {
  const v = Number(val || 0);
  if (!v || !Number.isFinite(v)) return '-';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(3)}`;
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(filename: string, content: BlobPart, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function reportFileStem(data: NextHigherGainersResponse): string {
  const date = new Date(data.generatedAt).toISOString().slice(0, 10);
  return `qubrix-next-higher-gainers-${data.horizon}-${data.exchangeFilter}-${date}`;
}

export function downloadNextHigherGainersPdf(data: NextHigherGainersResponse) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const generatedStr = `${new Date(data.generatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

  let y = drawReportMasthead(doc, {
    badgeLabel: 'NEXT HIGHER GAINERS REPORT',
    statusTag: `HORIZON ${data.horizon.toUpperCase()}`,
    title: sanitizePdfText(
      `Next Higher Gainer Predictions (${data.exchangeFilter.toUpperCase()})`
    ),
    metadataItems: [
      'Source: CoinMarketCap (Binance & Bybit Spot)',
      `Horizon: Next ${data.horizon.toUpperCase()}`,
      `Evaluated: ${data.totalEvaluated} coins`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [245, 158, 11],
      [14, 165, 233],
      [16, 185, 129],
    ],
  });

  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'COINS EVALUATED',
        value: String(data.totalEvaluated),
        sub: 'Binance & Bybit spot',
        accent: [14, 165, 233],
      },
      {
        eyebrow: 'HIGH CONVICTION',
        value: String(data.highConvictionCount),
        sub: 'Score 70+ / 100',
        accent: [245, 158, 11],
      },
      {
        eyebrow: 'ACTIVE ACCUMULATION',
        value: String(data.strongAccumulationCount),
        sub: 'Increasing / strong',
        accent: [16, 185, 129],
      },
      {
        eyebrow: 'ACTIVE HORIZON',
        value: `Next ${data.horizon.toUpperCase()}`,
        sub: `${data.predictions.length} ranked rows`,
        accent: [99, 102, 241],
      },
    ],
    y + 1,
    { maxPerRow: 4 }
  );

  y = drawSectionHeading(doc, '01', 'Ranked Next Higher Gainer Candidates', y + 2, margin);

  autoTable(doc, {
    startY: y,
    head: [
      [
        '#',
        'Coin',
        'Exch',
        'Price',
        '24h %',
        '1D Range',
        '3D Range',
        '7D Range',
        '7D Mid Target',
        'Conv.',
        'Risk',
        'Sm/Wh',
        'Net Flow',
        'Trend',
      ],
    ],
    body:
      data.predictions.length > 0
        ? data.predictions.map((p, i) => [
            String(i + 1),
            sanitizePdfText(p.tokenSymbol),
            p.exchange === 'both' ? 'BIN+BYB' : p.exchange.toUpperCase(),
            fmtPrice(p.currentPriceUsd),
            `${p.change24hPct >= 0 ? '+' : ''}${p.change24hPct.toFixed(1)}%`,
            `+${p.projectedUpside1dLowPct.toFixed(1)}-${p.projectedUpside1dHighPct.toFixed(1)}%`,
            `+${p.projectedUpside3dLowPct.toFixed(1)}-${p.projectedUpside3dHighPct.toFixed(1)}%`,
            `+${p.projectedUpside7dLowPct.toFixed(1)}-${p.projectedUpside7dHighPct.toFixed(1)}%`,
            fmtPrice(p.projectedPrice7dMidUsd),
            p.convictionScore.toFixed(1),
            p.riskLevel,
            `${p.smartWalletsCount}/${p.whaleWalletsCount}`,
            fmtUsd(p.netFlow24hUsd),
            sanitizePdfText(p.accumulationTrend),
          ])
        : [['-', 'No Binance/Bybit coins matched the current filters.', '', '', '', '', '', '', '', '', '', '', '', '']],
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      textColor: [15, 23, 42],
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold',
      fontSize: 7.0,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 16, fontStyle: 'bold' },
      2: { cellWidth: 17, halign: 'center' },
      3: { cellWidth: 21, halign: 'right' },
      4: { cellWidth: 16, halign: 'right' },
      5: { cellWidth: 21, halign: 'right' },
      6: { cellWidth: 21, halign: 'right' },
      7: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 21, halign: 'right' },
      9: { cellWidth: 13, halign: 'right', fontStyle: 'bold' },
      10: { cellWidth: 17, halign: 'center' },
      11: { cellWidth: 13, halign: 'center' },
      12: { cellWidth: 19, halign: 'right' },
      13: { cellWidth: 'auto' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const raw = String(hookData.cell.raw ?? '');
      if (hookData.column.index === 4 || hookData.column.index === 12) {
        const col = getPdfDirectionalColor(raw);
        if (col) hookData.cell.styles.textColor = col;
      } else if (hookData.column.index === 7) {
        hookData.cell.styles.textColor = [5, 150, 105];
      } else if (hookData.column.index === 10) {
        const col = getPdfStatusColor(raw);
        if (col) {
          hookData.cell.styles.textColor = col;
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  const afterTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 30;

  if (data.predictions.length > 0) {
    const sec2Y = drawSectionHeading(
      doc,
      '02',
      'Top Candidates - Key Drivers & Risk Notes',
      afterTableY + 8,
      margin
    );

    autoTable(doc, {
      startY: sec2Y,
      head: [['#', 'Coin', 'Exchange', 'Conv.', '7D Mid Target', 'Key Drivers', 'Risk Notes']],
      body: data.predictions.slice(0, 15).map((p, i) => [
        String(i + 1),
        sanitizePdfText(`${p.tokenSymbol} (${p.tokenName})`),
        p.exchange === 'both' ? 'BIN+BYB' : p.exchange.toUpperCase(),
        `${p.convictionScore.toFixed(1)}/100`,
        fmtPrice(p.projectedPrice7dMidUsd),
        sanitizePdfText(p.keyDrivers.join('; ')),
        sanitizePdfText(p.riskNotes.join('; ')),
      ]),
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.3,
        cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        textColor: [30, 41, 59],
        valign: 'top',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [248, 250, 252],
        fontStyle: 'bold',
        fontSize: 7.1,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 36, fontStyle: 'bold' },
        2: { cellWidth: 18, halign: 'center' },
        3: { cellWidth: 18, halign: 'right' },
        4: { cellWidth: 23, halign: 'right' },
        5: { cellWidth: 96 },
        6: { cellWidth: 'auto', textColor: [180, 83, 9] },
      },
      margin: { left: margin, right: margin, bottom: 18 },
    });
  }

  const afterDriversY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
    afterTableY + 20;
  const methY = drawSectionHeading(doc, '03', 'Methodology & Disclaimer', afterDriversY + 8, margin);
  autoTable(doc, {
    startY: methY,
    head: [['Category', 'Details']],
    body: [
      ['Methodology', sanitizePdfText(data.methodologyNote)],
      ['Disclaimer', sanitizePdfText(data.disclaimer)],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2.5,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      textColor: [51, 65, 85],
    },
    headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252], fontSize: 7.2 },
    columnStyles: {
      0: { cellWidth: 30, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  addPdfRunningChrome(doc, 'NEXT HIGHER GAINERS PREDICTION REPORT', generatedStr, {
    footerNote: 'CMC + Binance/Bybit Only - Probabilistic estimates, not financial advice',
    margin,
  });

  doc.save(`${reportFileStem(data)}.pdf`);
}

export async function downloadNextHigherGainersXlsx(data: NextHigherGainersResponse) {
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Qubrix Quantitative Terminal';

  const summary = wb.addWorksheet('Summary');
  summary.addRows([
    ['Metric', 'Value'],
    ['Report', 'Next Higher Gainers Prediction Report'],
    ['Source Policy', 'CoinMarketCap coins cross-filtered to Binance & Bybit spot markets'],
    ['Horizon', `Next ${data.horizon.toUpperCase()}`],
    ['Exchange Filter', data.exchangeFilter.toUpperCase()],
    ['Coins Evaluated', data.totalEvaluated],
    ['High Conviction (70+)', data.highConvictionCount],
    ['Active Accumulation', data.strongAccumulationCount],
    ['Generated At (UTC)', data.generatedAt],
    ['Methodology', data.methodologyNote],
    ['Disclaimer', data.disclaimer],
  ]);
  summary.getColumn(1).width = 24;
  summary.getColumn(2).width = 80;

  const sheet = wb.addWorksheet('Predictions');
  sheet.addRow([
    'Rank',
    'Symbol',
    'Name',
    'Chain',
    'Exchange',
    'Current Price USD',
    '24h Change %',
    '24h Volume USD',
    'Liquidity USD',
    'Conviction Score',
    'Risk Level',
    '1D Low %',
    '1D High %',
    '3D Low %',
    '3D High %',
    '7D Low %',
    '7D High %',
    '7D Mid Target USD',
    'Tracked Wallets',
    'Smart Wallets',
    'Whale Wallets',
    'Early Buyers',
    'Repeat Buyers',
    'Net Flow 24h USD',
    'Accumulation Trend',
    'Intelligence Status',
    'Key Drivers',
    'Risk Notes',
    'Contract Address',
    'Updated At',
  ]);
  data.predictions.forEach((p, idx) => {
    sheet.addRow([
      idx + 1,
      p.tokenSymbol,
      p.tokenName,
      p.chain,
      p.exchange,
      p.currentPriceUsd,
      p.change24hPct,
      p.volume24hUsd,
      p.liquidityUsd,
      p.convictionScore,
      p.riskLevel,
      p.projectedUpside1dLowPct,
      p.projectedUpside1dHighPct,
      p.projectedUpside3dLowPct,
      p.projectedUpside3dHighPct,
      p.projectedUpside7dLowPct,
      p.projectedUpside7dHighPct,
      p.projectedPrice7dMidUsd,
      p.trackedWalletsHolding,
      p.smartWalletsCount,
      p.whaleWalletsCount,
      p.earlyBuyersCount,
      p.repeatBuyersCount,
      p.netFlow24hUsd,
      p.accumulationTrend,
      p.intelligenceStatus,
      p.keyDrivers.join(' | '),
      p.riskNotes.join(' | '),
      p.contractAddress || '',
      p.updatedAt,
    ]);
  });

  const buf = await wb.xlsx.writeBuffer();
  triggerDownload(
    `${reportFileStem(data)}.xlsx`,
    buf as ArrayBuffer,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

export function downloadNextHigherGainersDocx(data: NextHigherGainersResponse) {
  const lines = [
    'Qubrix Next Higher Gainers Prediction Report',
    `Horizon: Next ${data.horizon.toUpperCase()} | Exchange Filter: ${data.exchangeFilter.toUpperCase()}`,
    `Generated: ${data.generatedAt}`,
    `Coins Evaluated: ${data.totalEvaluated} | High Conviction (70+): ${data.highConvictionCount} | Active Accumulation: ${data.strongAccumulationCount}`,
    '',
    'Ranked Predictions:',
    ...data.predictions.map((p, idx) =>
      `#${idx + 1} ${p.tokenSymbol} (${p.tokenName}) [${p.exchange.toUpperCase()} / ${p.chain.toUpperCase()}] — Price ${fmtPrice(p.currentPriceUsd)} (${p.change24hPct >= 0 ? '+' : ''}${p.change24hPct.toFixed(2)}%) | Conviction ${p.convictionScore.toFixed(1)}/100 | 1D: +${p.projectedUpside1dLowPct}–${p.projectedUpside1dHighPct}% | 3D: +${p.projectedUpside3dLowPct}–${p.projectedUpside3dHighPct}% | 7D: +${p.projectedUpside7dLowPct}–${p.projectedUpside7dHighPct}% (Mid ${fmtPrice(p.projectedPrice7dMidUsd)}) | Risk: ${p.riskLevel} | Smart/Whales: ${p.smartWalletsCount}/${p.whaleWalletsCount} | Net Flow: ${fmtUsd(p.netFlow24hUsd)} | Drivers: ${p.keyDrivers.join('; ')} | Risks: ${p.riskNotes.join('; ')}`
    ),
    '',
    'Methodology & Disclaimer:',
    data.methodologyNote,
    data.disclaimer,
  ];

  const paragraphs = lines
    .map((l) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(l)}</w:t></w:r></w:p>`)
    .join('');

  const zipBytes = buildZipArchive([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`,
    },
  ]);

  triggerDownload(
    `${reportFileStem(data)}.docx`,
    zipBytes as unknown as BlobPart,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

export function downloadNextHigherGainersCsv(data: NextHigherGainersResponse) {
  const header = [
    'Rank',
    'Symbol',
    'Name',
    'Chain',
    'Exchange',
    'CurrentPriceUSD',
    'Change24hPct',
    'Volume24hUSD',
    'LiquidityUSD',
    'ConvictionScore',
    'RiskLevel',
    'Upside1DLowPct',
    'Upside1DHighPct',
    'Upside3DLowPct',
    'Upside3DHighPct',
    'Upside7DLowPct',
    'Upside7DHighPct',
    'ProjectedPrice7DMidUSD',
    'TrackedWallets',
    'SmartWallets',
    'WhaleWallets',
    'EarlyBuyers',
    'RepeatBuyers',
    'NetFlow24hUSD',
    'AccumulationTrend',
    'IntelligenceStatus',
    'KeyDrivers',
    'RiskNotes',
    'ContractAddress',
    'UpdatedAt',
  ];

  const rows = data.predictions.map((p, idx) =>
    [
      idx + 1,
      p.tokenSymbol,
      p.tokenName,
      p.chain,
      p.exchange,
      p.currentPriceUsd,
      p.change24hPct.toFixed(2),
      p.volume24hUsd.toFixed(2),
      p.liquidityUsd.toFixed(2),
      p.convictionScore.toFixed(1),
      p.riskLevel,
      p.projectedUpside1dLowPct,
      p.projectedUpside1dHighPct,
      p.projectedUpside3dLowPct,
      p.projectedUpside3dHighPct,
      p.projectedUpside7dLowPct,
      p.projectedUpside7dHighPct,
      p.projectedPrice7dMidUsd,
      p.trackedWalletsHolding,
      p.smartWalletsCount,
      p.whaleWalletsCount,
      p.earlyBuyersCount,
      p.repeatBuyersCount,
      p.netFlow24hUsd.toFixed(2),
      p.accumulationTrend,
      p.intelligenceStatus,
      p.keyDrivers.join(' | '),
      p.riskNotes.join(' | '),
      p.contractAddress || '',
      p.updatedAt,
    ]
      .map(csvCell)
      .join(',')
  );

  const csv = [header.join(','), ...rows].join('\n');
  triggerDownload(`${reportFileStem(data)}.csv`, csv, 'text/csv;charset=utf-8');
}

export function downloadNextHigherGainersJson(data: NextHigherGainersResponse) {
  triggerDownload(
    `${reportFileStem(data)}.json`,
    JSON.stringify(data, null, 2),
    'application/json'
  );
}
