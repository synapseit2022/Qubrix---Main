import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FullWalletProfileResponse, WalletResearchReportDto } from '../types/smartWalletPro.ts';
import { buildZipArchive } from './docxBuilder.ts';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawReportMasthead,
  drawSectionHeading,
  getPdfDirectionalColor,
  sanitizePdfText,
} from './qubrixPdfTheme.ts';

function fmtUsd(v: number): string {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '$0.00';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtPrice(val: number): string {
  const v = Number(val || 0);
  if (!v || !Number.isFinite(v)) return '-';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(3)}`;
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

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function shortAddr(addr: string): string {
  return addr.length > 16 ? `${addr.slice(0, 6)}...${addr.slice(-6)}` : addr;
}

export function downloadWalletProfilePdf(profile: FullWalletProfileResponse) {
  const w = profile.wallet;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 14;
  const generatedStr = `${new Date(profile.generatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

  let y = drawReportMasthead(doc, {
    badgeLabel: 'WALLET INTELLIGENCE DOSSIER',
    statusTag: w.dataCompleteness,
    title: sanitizePdfText(`${w.primaryClassification} - ${shortAddr(w.address)}`),
    metadataItems: [
      `Chain: ${w.chain.toUpperCase()}`,
      `Intel Score: ${w.intelligenceScore.toFixed(1)}/100`,
      `Confidence: ${w.confidenceLevel}`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [14, 165, 233],
      [99, 102, 241],
      [16, 185, 129],
    ],
  });

  y = drawKpiCardGrid(
    doc,
    [
      { eyebrow: 'INTEL SCORE', value: `${w.intelligenceScore.toFixed(1)}`, sub: w.confidenceLevel, accent: [14, 165, 233] },
      { eyebrow: 'REALIZED PNL', value: fmtUsd(w.realizedPnlUsd), sub: 'FIFO closed lots', accent: w.realizedPnlUsd >= 0 ? [16, 185, 129] : [244, 63, 94] },
      { eyebrow: 'UNREALIZED PNL', value: fmtUsd(w.unrealizedPnlUsd), sub: 'Open inventory', accent: [99, 102, 241] },
      { eyebrow: 'WIN RATE', value: `${w.winRatePct.toFixed(1)}%`, sub: `${w.tradeCount} trades`, accent: [245, 158, 11] },
    ],
    y + 1,
    { maxPerRow: 4 }
  );

  const lastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20;

  y = drawSectionHeading(doc, '01', 'Identity, Address & Score Rationale', y + 2, margin);
  autoTable(doc, {
    startY: y,
    head: [['Field', 'Value']],
    body: [
      ['Wallet Address', w.address],
      ['Explorer Link', w.explorerUrl],
      ['Classifications', sanitizePdfText(w.classifications.join(', '))],
      [
        'Tracking Profile',
        `Age: ${w.walletAgeDays} days | First Seen: ${w.firstSeenAt.slice(0, 10)} | Last Active: ${w.lastActiveAt.slice(0, 10)} | Monitoring: ${w.isMonitored ? 'ACTIVE' : 'PAUSED'}`,
      ],
      [
        'Score Rationale',
        sanitizePdfText(
          profile.reputation?.scoreRationale || 'Deterministic evaluation from observed on-chain swaps.'
        ),
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      textColor: [30, 41, 59],
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontSize: 7.2 },
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' }, 1: { cellWidth: 'auto' } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  if (profile.reputation) {
    y = drawSectionHeading(doc, '02', 'Weighted Intelligence Score Breakdown', lastY() + 7, margin);
    autoTable(doc, {
      startY: y,
      head: [['Scoring Factor', 'Weight', 'Score (/100)']],
      body: [
        ['Repeat Profitable Early Entries', '25%', profile.reputation.scoreRepeatEarly.toFixed(1)],
        ['Early Entry Timing', '20%', profile.reputation.scoreEarlyTiming.toFixed(1)],
        ['Realized Profitability (FIFO)', '20%', profile.reputation.scoreRealizedProfit.toFixed(1)],
        ['Risk-Adjusted Returns', '15%', profile.reputation.scoreRiskAdjusted.toFixed(1)],
        ['Consistency Across Tokens', '10%', profile.reputation.scoreConsistency.toFixed(1)],
        ['Data Transparency & Quality', '10%', profile.reputation.scoreTransparency.toFixed(1)],
      ],
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: 2,
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontSize: 7.2 },
      columnStyles: {
        0: { cellWidth: 90, fontStyle: 'bold' },
        1: { cellWidth: 24, halign: 'center' },
        2: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: margin, right: margin, bottom: 18 },
    });
  }

  y = drawSectionHeading(doc, '03', 'FIFO Token Position Performance', lastY() + 7, margin);
  autoTable(doc, {
    startY: y,
    head: [['Token', 'Exch', 'Status', 'Cost Basis', 'Proceeds', 'Realized (FIFO)', 'Unrealized', 'ROI %', 'MFE / MAE', 'Hold (h)', 'Data']],
    body:
      profile.positions.length > 0
        ? profile.positions.slice(0, 30).map((p) => [
            p.tokenSymbol,
            p.exchange.toUpperCase(),
            p.status.toUpperCase(),
            fmtUsd(p.totalCostBasisUsd),
            fmtUsd(p.totalProceedsUsd),
            fmtUsd(p.realizedPnlUsd),
            fmtUsd(p.unrealizedPnlUsd),
            `${p.roiPct >= 0 ? '+' : ''}${p.roiPct.toFixed(1)}%`,
            `+${p.maxFavorableExcursionPct.toFixed(0)}% / ${p.maxAdverseExcursionPct.toFixed(0)}%`,
            p.holdingDurationHours.toFixed(1),
            p.dataStatus,
          ])
        : [['No FIFO positions recorded yet.', '', '', '', '', '', '', '', '', '', '']],
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 7.3,
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontSize: 7.0 },
    columnStyles: {
      0: { fontStyle: 'bold' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      if ([5, 6, 7].includes(hookData.column.index)) {
        const col = getPdfDirectionalColor(String(hookData.cell.raw ?? ''));
        if (col) hookData.cell.styles.textColor = col;
      }
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = drawSectionHeading(doc, '04', 'Previous Profit History by Coin (Buy/Sell Dates & Prices)', lastY() + 7, margin);
  const coinHistory = profile.coinProfitSummary || [];
  autoTable(doc, {
    startY: y,
    head: [['Coin', 'First Buy', 'Last / Sell', 'Avg Buy', 'Avg Sell / Now', 'Buy USD', 'Sell USD', 'Realized PnL', 'Unrealized', 'Total PnL', 'ROI %', 'Status']],
    body:
      coinHistory.length > 0
        ? coinHistory.slice(0, 30).map((c) => [
            c.wasEarlyEntry ? `${c.tokenSymbol} (EARLY)` : c.tokenSymbol,
            c.firstBuyDate.slice(0, 10),
            c.lastActivityDate.slice(0, 10),
            fmtPrice(c.avgBuyPriceUsd),
            c.avgSellPriceUsd > 0 ? fmtPrice(c.avgSellPriceUsd) : fmtPrice(c.currentPriceUsd),
            fmtUsd(c.totalBuyUsd),
            fmtUsd(c.totalSellUsd),
            fmtUsd(c.realizedPnlUsd),
            fmtUsd(c.unrealizedPnlUsd),
            fmtUsd(c.totalPnlUsd),
            `${c.roiPct >= 0 ? '+' : ''}${c.roiPct.toFixed(1)}%`,
            c.status.toUpperCase(),
          ])
        : [['No coin profit history recorded yet.', '', '', '', '', '', '', '', '', '', '', '']],
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontSize: 6.9 },
    columnStyles: {
      0: { fontStyle: 'bold' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right', fontStyle: 'bold' },
      10: { halign: 'right' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      if ([7, 8, 9, 10].includes(hookData.column.index)) {
        const col = getPdfDirectionalColor(String(hookData.cell.raw ?? ''));
        if (col) hookData.cell.styles.textColor = col;
      }
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = drawSectionHeading(doc, '05', 'Chronological Buy / Sell / Transfer Ledger', lastY() + 7, margin);
  const trades = profile.tradeHistory || [];
  autoTable(doc, {
    startY: y,
    head: [['Date / Time (UTC)', 'Action', 'Coin', 'Amount', 'Unit Price', 'USD Value', 'Tag', 'Source']],
    body:
      trades.length > 0
        ? trades.slice(0, 60).map((tx) => [
            tx.blockTimestamp.slice(0, 16).replace('T', ' '),
            tx.txType.replace(/_/g, ' ').toUpperCase(),
            tx.tokenSymbol,
            tx.tokenAmount.toLocaleString('en-US', { maximumFractionDigits: 4 }),
            fmtPrice(tx.pricePerTokenUsd),
            fmtUsd(tx.usdValue),
            tx.isEarlyEntry ? 'EARLY ENTRY' : tx.isPeakExit ? 'PEAK EXIT' : tx.exchangeTag || '-',
            sanitizePdfText(tx.source),
          ])
        : [['No dated buy/sell transactions recorded yet.', '', '', '', '', '', '', '']],
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 7.1,
      cellPadding: 1.8,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontSize: 6.9 },
    columnStyles: {
      0: { cellWidth: 30 },
      1: { cellWidth: 30, fontStyle: 'bold' },
      2: { cellWidth: 18, fontStyle: 'bold' },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 24, halign: 'right' },
      6: { cellWidth: 26 },
      7: { cellWidth: 'auto' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      if (hookData.column.index === 1) {
        const col = getPdfDirectionalColor(String(hookData.cell.raw ?? ''));
        if (col) hookData.cell.styles.textColor = col;
      }
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = drawSectionHeading(doc, '06', 'Sources, Methodology & Limitations', lastY() + 7, margin);
  autoTable(doc, {
    startY: y,
    head: [['Note Type', 'Description']],
    body: [
      ...profile.sourcesUsed.map((s) => ['Source', sanitizePdfText(s)]),
      ...profile.limitations.map((l) => ['Limitation', sanitizePdfText(l)]),
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      textColor: [51, 65, 85],
    },
    headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252], fontSize: 7.1 },
    columnStyles: { 0: { cellWidth: 26, fontStyle: 'bold' }, 1: { cellWidth: 'auto' } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  addPdfRunningChrome(doc, `WALLET DOSSIER - ${shortAddr(w.address)}`, generatedStr, {
    footerNote: 'CMC + Binance/Bybit Only - Informational analytics, not financial advice',
    margin,
  });

  doc.save(`qubrix-wallet-dossier-${w.address.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export async function downloadWalletProfileXlsx(profile: FullWalletProfileResponse) {
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Qubrix Quantitative Terminal';

  const summary = wb.addWorksheet('Profile Summary');
  summary.addRows([
    ['Metric', 'Value'],
    ['Wallet Address', profile.wallet.address],
    ['Chain', profile.wallet.chain],
    ['Primary Classification', profile.wallet.primaryClassification],
    ['All Classifications', profile.wallet.classifications.join(', ')],
    ['Intelligence Score', profile.wallet.intelligenceScore],
    ['Confidence Level', profile.wallet.confidenceLevel],
    ['Data Completeness', profile.wallet.dataCompleteness],
    ['Realized PnL (USD, FIFO)', profile.wallet.realizedPnlUsd],
    ['Unrealized PnL (USD)', profile.wallet.unrealizedPnlUsd],
    ['Win Rate %', profile.wallet.winRatePct],
    ['Wallet Age (Days)', profile.wallet.walletAgeDays],
    ['Monitoring Enabled', profile.wallet.isMonitored ? 'YES' : 'NO'],
    ['Generated At', profile.generatedAt],
  ]);

  const posSheet = wb.addWorksheet('FIFO Positions');
  posSheet.addRow([
    'Token', 'Exchange', 'Status', 'Acquired Qty', 'Disposed Qty', 'Remaining Qty',
    'Cost Basis USD', 'Proceeds USD', 'Realized PnL USD', 'Unrealized PnL USD',
    'ROI %', 'MFE %', 'MAE %', 'Avg Hold (h)', 'Data Status',
  ]);
  for (const p of profile.positions) {
    posSheet.addRow([
      p.tokenSymbol, p.exchange, p.status, p.totalAcquiredTokens, p.totalDisposedTokens,
      p.remainingTokens, p.totalCostBasisUsd, p.totalProceedsUsd, p.realizedPnlUsd,
      p.unrealizedPnlUsd, p.roiPct, p.maxFavorableExcursionPct, p.maxAdverseExcursionPct,
      p.holdingDurationHours, p.dataStatus,
    ]);
  }

  const relSheet = wb.addWorksheet('Linked Wallets');
  relSheet.addRow(['Source', 'Target', 'Token', 'Edge Type', 'Count', 'USD Moved', 'Confidence', 'Note']);
  for (const r of profile.relationships) {
    relSheet.addRow([
      r.sourceWallet, r.targetWallet, r.tokenSymbol, r.edgeType,
      r.interactionCount, r.totalUsdMoved, r.confidenceLabel, r.evidenceNote,
    ]);
  }

  const profitSheet = wb.addWorksheet('Coin Profit History');
  profitSheet.addRow([
    'Coin', 'Exchange', 'Status', 'First Buy Date', 'Last / Sell Date',
    'Avg Buy Price USD', 'Avg Sell Price USD', 'Current Price USD',
    'Total Buy USD', 'Total Sell USD', 'Realized PnL USD', 'Unrealized PnL USD',
    'Total PnL USD', 'ROI %', 'Holding Hours', 'Buy Count', 'Sell Count', 'Early Entry',
  ]);
  for (const c of profile.coinProfitSummary || []) {
    profitSheet.addRow([
      c.tokenSymbol, c.exchange, c.status, c.firstBuyDate.slice(0, 10), c.lastActivityDate.slice(0, 10),
      c.avgBuyPriceUsd, c.avgSellPriceUsd, c.currentPriceUsd,
      c.totalBuyUsd, c.totalSellUsd, c.realizedPnlUsd, c.unrealizedPnlUsd,
      c.totalPnlUsd, c.roiPct, c.holdingHours, c.buyCount, c.sellCount, c.wasEarlyEntry ? 'YES' : 'NO',
    ]);
  }

  const txSheet = wb.addWorksheet('Trade History');
  txSheet.addRow([
    'Date/Time', 'Action', 'Coin', 'Amount', 'Price Per Token USD', 'USD Value',
    'Early Entry', 'Peak Exit', 'Exchange Tag', 'Counterparty', 'Source', 'Explorer URL',
  ]);
  for (const tx of profile.tradeHistory || []) {
    txSheet.addRow([
      tx.blockTimestamp.replace('T', ' ').slice(0, 19),
      tx.txType, tx.tokenSymbol, tx.tokenAmount, tx.pricePerTokenUsd, tx.usdValue,
      tx.isEarlyEntry ? 'YES' : 'NO', tx.isPeakExit ? 'YES' : 'NO',
      tx.exchangeTag || '', tx.counterpartyAddress || '', tx.source, tx.explorerTxUrl,
    ]);
  }

  const buf = await wb.xlsx.writeBuffer();
  triggerDownload(
    `qubrix-wallet-dossier-${profile.wallet.address.slice(0, 8)}.xlsx`,
    buf as ArrayBuffer,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

export function downloadWalletProfileDocx(profile: FullWalletProfileResponse) {
  const w = profile.wallet;
  const lines = [
    `Qubrix Wallet Intelligence Dossier`,
    `Wallet: ${w.address} (${w.chain.toUpperCase()})`,
    `Classification: ${w.primaryClassification} | Score: ${w.intelligenceScore.toFixed(1)}/100 | Confidence: ${w.confidenceLevel}`,
    `Realized PnL (FIFO): ${fmtUsd(w.realizedPnlUsd)} | Unrealized PnL: ${fmtUsd(w.unrealizedPnlUsd)} | Win Rate: ${w.winRatePct.toFixed(1)}%`,
    `Data Completeness: ${w.dataCompleteness} | Generated: ${profile.generatedAt}`,
    '',
    'FIFO Positions:',
    ...profile.positions.map(
      (p) => `${p.tokenSymbol} (${p.status}) — Cost ${fmtUsd(p.totalCostBasisUsd)}, Realized ${fmtUsd(p.realizedPnlUsd)}, Unrealized ${fmtUsd(p.unrealizedPnlUsd)}, ROI ${p.roiPct.toFixed(1)}% [${p.dataStatus}]`
    ),
    '',
    'Previous Profit History by Coin (Buy/Sell Dates & Prices):',
    ...(profile.coinProfitSummary || []).map(
      (c) => `${c.tokenSymbol} | First Buy: ${c.firstBuyDate.slice(0, 10)} | Last/Sell: ${c.lastActivityDate.slice(0, 10)} | Buy: ${fmtUsd(c.totalBuyUsd)} @ $${c.avgBuyPriceUsd.toPrecision(4)} | Sell: ${fmtUsd(c.totalSellUsd)} | Total PnL: ${fmtUsd(c.totalPnlUsd)} (${c.roiPct.toFixed(1)}%) [${c.status}]`
    ),
    '',
    'Buy / Sell / Transfer History:',
    ...(profile.tradeHistory || []).slice(0, 50).map(
      (tx) => `${tx.blockTimestamp.slice(0, 16).replace('T', ' ')} | ${tx.txType.toUpperCase()} | ${tx.tokenSymbol} | Qty ${tx.tokenAmount.toFixed(4)} @ $${tx.pricePerTokenUsd.toPrecision(4)} | ${fmtUsd(tx.usdValue)}${tx.isEarlyEntry ? ' [EARLY ENTRY]' : ''}${tx.isPeakExit ? ' [PEAK EXIT]' : ''}`
    ),
    '',
    'Sources & Limitations:',
    ...profile.sourcesUsed,
    ...profile.limitations,
  ];
  const paragraphs = lines
    .map((l) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(l)}</w:t></w:r></w:p>`)
    .join('');

  const zipBytes = buildZipArchive([
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: '_rels/.rels',
      content: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`,
    },
  ]);

  triggerDownload(
    `qubrix-wallet-dossier-${w.address.slice(0, 8)}.docx`,
    zipBytes as unknown as BlobPart,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

export function downloadWalletProfileCsv(profile: FullWalletProfileResponse) {
  const posHeader = ['RowType', 'Token', 'FirstBuyDate', 'LastActivityDate', 'Status', 'BuyUSD', 'SellUSD', 'AvgBuyPrice', 'AvgSellOrNowPrice', 'RealizedPnlUSD', 'UnrealizedPnlUSD', 'TotalPnlUSD', 'RoiPct', 'HoldHours', 'DataStatus'];
  const posRows = (profile.coinProfitSummary || []).map((c) => [
    'COIN_PROFIT', c.tokenSymbol, c.firstBuyDate.slice(0, 10), c.lastActivityDate.slice(0, 10),
    c.status, c.totalBuyUsd.toFixed(2), c.totalSellUsd.toFixed(2),
    c.avgBuyPriceUsd.toPrecision(5), (c.avgSellPriceUsd > 0 ? c.avgSellPriceUsd : c.currentPriceUsd).toPrecision(5),
    c.realizedPnlUsd.toFixed(2), c.unrealizedPnlUsd.toFixed(2), c.totalPnlUsd.toFixed(2),
    c.roiPct.toFixed(2), c.holdingHours.toFixed(1), c.dataStatus,
  ]);
  const txHeader = ['RowType', 'DateTime', 'Action', 'Token', 'Amount', 'PriceUSD', 'UsdValue', 'EarlyEntry', 'PeakExit', 'ExchangeTag', 'Source'];
  const txRows = (profile.tradeHistory || []).map((tx) => [
    'TRADE', tx.blockTimestamp.slice(0, 19).replace('T', ' '), tx.txType, tx.tokenSymbol,
    tx.tokenAmount.toFixed(4), tx.pricePerTokenUsd.toPrecision(5), tx.usdValue.toFixed(2),
    tx.isEarlyEntry ? 'YES' : 'NO', tx.isPeakExit ? 'YES' : 'NO', tx.exchangeTag || '', tx.source,
  ]);
  const csv = [
    posHeader.join(','),
    ...posRows.map((r) => r.join(',')),
    '',
    txHeader.join(','),
    ...txRows.map((r) => r.join(',')),
  ].join('\n');
  triggerDownload(`qubrix-wallet-dossier-${profile.wallet.address.slice(0, 8)}.csv`, csv, 'text/csv;charset=utf-8');
}

export function downloadWalletProfileJson(profile: FullWalletProfileResponse) {
  triggerDownload(
    `qubrix-wallet-dossier-${profile.wallet.address.slice(0, 8)}.json`,
    JSON.stringify(profile, null, 2),
    'application/json'
  );
}

export function downloadResearchReportJson(report: WalletResearchReportDto) {
  triggerDownload(
    `qubrix-research-${report.reportType}-${report.id}.json`,
    JSON.stringify(report, null, 2),
    'application/json'
  );
}

export function downloadResearchReportPdf(report: WalletResearchReportDto) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const generatedStr = report.createdAt.slice(0, 16).replace('T', ' ');

  let y = drawReportMasthead(doc, {
    badgeLabel: 'RESEARCH ARCHIVE REPORT',
    statusTag: report.coverageStatus,
    title: sanitizePdfText(report.title),
    metadataItems: [
      `Type: ${report.reportType}`,
      `Range: ${report.dateFrom || '-'} to ${report.dateTo || '-'}`,
      `Created: ${report.createdAt.slice(0, 10)}`,
    ],
    accentStops: [
      [14, 165, 233],
      [99, 102, 241],
      [16, 185, 129],
    ],
  });

  y = drawSectionHeading(doc, '01', 'Executive Summary Metrics', y + 2, margin);
  const summaryRows = Object.entries(report.summary || {}).map(([k, v]) => [
    sanitizePdfText(k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')),
    sanitizePdfText(String(v)),
  ]);
  autoTable(doc, {
    startY: y,
    head: [['Metric', 'Value']],
    body: summaryRows.length > 0 ? summaryRows : [['Status', 'No summary metrics recorded']],
    theme: 'striped',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.5,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontSize: 7.5 },
    columnStyles: { 0: { cellWidth: 72, fontStyle: 'bold' }, 1: { cellWidth: 'auto' } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  const lastY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 30;
  y = drawSectionHeading(doc, '02', 'Methodology & Data Limitations', lastY + 8, margin);
  autoTable(doc, {
    startY: y,
    head: [['#', 'Note']],
    body: [
      ['1', 'Source strictly limited to CoinMarketCap coins cross-filtered to Binance & Bybit spot markets.'],
      ['2', 'FIFO accounting separates realized vs. unrealized PnL; transfers never trigger realized profit/loss.'],
      ['3', 'Linked addresses reflect on-chain interactions only, not confirmed common ownership.'],
      ['4', 'Informational analytics only - not personalized financial advice.'],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.6,
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      textColor: [51, 65, 85],
    },
    headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252], fontSize: 7.2 },
    columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { cellWidth: 'auto' } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  addPdfRunningChrome(doc, sanitizePdfText(report.title), generatedStr, {
    footerNote: 'CMC + Binance/Bybit Only - Archived quantitative research',
    margin,
  });

  doc.save(`qubrix-research-${report.reportType}-${report.id}.pdf`);
}
