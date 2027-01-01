import type ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { SmartWalletOverviewResponse } from '../types/smartWallet.ts';
import { buildZipArchive, downloadDocxBytes, escapeXml } from './docxBuilder.ts';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawReportMasthead,
  drawSectionHeading,
  PDF_COMPANY_NAME,
  sanitizePdfText,
} from './qubrixPdfTheme.ts';

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtUsd(v: number): string {
  const abs = Math.abs(v || 0);
  const s = v < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${s}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${s}$${(abs / 1_000).toFixed(1)}K`;
  return `${s}$${abs.toFixed(2)}`;
}

function csvCell(val: string | number | boolean | null | undefined): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSmartWalletJson(data: SmartWalletOverviewResponse): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(`qubrix-smart-wallet-intel-${stamp()}.json`, blob);
}

export function downloadSmartWalletCsv(data: SmartWalletOverviewResponse): void {
  const headers = [
    'Wallet Address',
    'Chain',
    'Primary Category',
    'Intelligence Score',
    'Portfolio USD',
    'Buy Vol USD',
    'Sell Vol USD',
    'Net Accum USD',
    'Win Rate %',
    'Realized PnL USD',
    'Unrealized PnL USD',
    'Early Entry Rate %',
    'Tokens',
  ];
  const rows = data.wallets.map((w) => [
    w.address,
    w.chain,
    w.primaryCategory,
    w.intelligenceScore.toFixed(1),
    w.estimatedPortfolioUsd.toFixed(2),
    w.totalBuyVolumeUsd.toFixed(2),
    w.totalSellVolumeUsd.toFixed(2),
    w.netAccumulatedUsd.toFixed(2),
    w.winRatePct.toFixed(1),
    w.realizedPnlUsd.toFixed(2),
    w.unrealizedPnlUsd.toFixed(2),
    w.earlyEntryRatePct.toFixed(1),
    w.topTokens.join(' '),
  ]);
  const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  downloadBlob(`qubrix-smart-wallet-intel-${stamp()}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
}

export function downloadSmartWalletPdf(data: SmartWalletOverviewResponse): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawReportMasthead(doc, {
    badgeLabel: 'SMART WALLET INTELLIGENCE',
    statusTag: `CMC · BIN/BYB · ${data.windowDays}D`,
    title: 'Qubrix Whale & Smart Money Report',
    metadataItems: [
      sanitizePdfText(`Source: ${data.sourcePolicy}`),
      `Exchange: ${data.exchangeFilter.toUpperCase()}`,
      `Generated: ${stamp()}`,
    ],
    accentStops: [
      [16, 185, 129],
      [14, 165, 233],
      [99, 102, 241],
    ],
  });

  y = drawKpiCardGrid(
    doc,
    [
      { eyebrow: 'TRACKED WALLETS', value: String(data.stats.trackedWallets), sub: `${data.stats.whaleWallets} whales`, accent: [16, 185, 129] },
      { eyebrow: 'CMC TOKENS (BIN/BYB)', value: String(data.stats.tokensTracked), sub: `${data.stats.binanceTokens} Bin / ${data.stats.bybitTokens} Byb`, accent: [14, 165, 233] },
      { eyebrow: 'HIGH PRIORITY SIGNALS', value: String(data.stats.highPrioritySignals), sub: `${data.stats.alertsCount} alerts`, accent: [245, 158, 11] },
      { eyebrow: 'AVG WIN RATE', value: `${data.stats.avgWinRatePct.toFixed(1)}%`, sub: `PnL ${fmtUsd(data.stats.totalTrackedPnlUsd)}`, accent: [99, 102, 241] },
    ],
    y + 2,
    { maxPerRow: 4 }
  );

  y = drawSectionHeading(doc, '01', 'Multi-Wallet Token Accumulation Radar', y + 4);
  autoTable(doc, {
    startY: y,
    head: [['Token', 'Chain', 'Exchanges', 'Wallets', 'Smart', 'Whales', 'Trend', 'Status', 'Score']],
    body: data.radar.slice(0, 18).map((r) => [
      r.tokenSymbol,
      r.chain.toUpperCase(),
      r.exchange.toUpperCase(),
      String(r.trackedWalletsHolding),
      String(r.smartWalletsCount),
      String(r.whaleWalletsCount),
      r.accumulationTrend,
      r.intelligenceStatus,
      String(r.candidateScore),
    ]),
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 30;
  y = drawSectionHeading(doc, '02', 'Top Tracked Wallets (Read-Only)', lastY + 6);
  autoTable(doc, {
    startY: y,
    head: [['Address', 'Chain', 'Category', 'Score', 'Net Accum', 'Realized PnL', 'Win Rate', 'Tokens']],
    body: data.wallets.slice(0, 22).map((w) => [
      `${w.address.slice(0, 8)}...${w.address.slice(-6)}`,
      w.chain.toUpperCase(),
      w.primaryCategory,
      String(Math.round(w.intelligenceScore)),
      fmtUsd(w.netAccumulatedUsd),
      fmtUsd(w.realizedPnlUsd),
      `${w.winRatePct.toFixed(1)}%`,
      w.topTokens.slice(0, 3).join(', '),
    ]),
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  addPdfRunningChrome(doc, 'SMART WALLET INTELLIGENCE REPORT', 'CMC + Binance/Bybit Only — Read-only analytics');
  doc.save(`qubrix-smart-wallet-intel-${stamp()}.pdf`);
}

export async function downloadSmartWalletXlsx(data: SmartWalletOverviewResponse): Promise<void> {
  const ExcelJSMod = (await import('exceljs')).default;
  const wb = new ExcelJSMod.Workbook();
  wb.creator = PDF_COMPANY_NAME;

  const styleHdr = (row: ExcelJS.Row) => {
    row.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFF8FAFC' }, size: 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    });
    row.height = 20;
  };

  const wsWallets = wb.addWorksheet('Tracked Wallets');
  wsWallets.columns = [
    { header: 'Address', key: 'address', width: 46 },
    { header: 'Chain', key: 'chain', width: 12 },
    { header: 'Category', key: 'cat', width: 22 },
    { header: 'Score', key: 'score', width: 9 },
    { header: 'Buy USD', key: 'buy', width: 14 },
    { header: 'Sell USD', key: 'sell', width: 14 },
    { header: 'Net USD', key: 'net', width: 14 },
    { header: 'Win Rate %', key: 'win', width: 11 },
    { header: 'Realized PnL', key: 'rpnl', width: 14 },
    { header: 'Tokens', key: 'tokens', width: 24 },
  ];
  styleHdr(wsWallets.getRow(1));
  data.wallets.forEach((w) =>
    wsWallets.addRow({
      address: w.address,
      chain: w.chain.toUpperCase(),
      cat: w.primaryCategory,
      score: Math.round(w.intelligenceScore),
      buy: Number(w.totalBuyVolumeUsd.toFixed(2)),
      sell: Number(w.totalSellVolumeUsd.toFixed(2)),
      net: Number(w.netAccumulatedUsd.toFixed(2)),
      win: Number(w.winRatePct.toFixed(1)),
      rpnl: Number(w.realizedPnlUsd.toFixed(2)),
      tokens: w.topTokens.join(', '),
    })
  );

  const wsRadar = wb.addWorksheet('Smart Money Radar');
  wsRadar.columns = [
    { header: 'Token', key: 'sym', width: 12 },
    { header: 'Chain', key: 'chain', width: 12 },
    { header: 'Exchange', key: 'ex', width: 12 },
    { header: 'Wallets Holding', key: 'wallets', width: 15 },
    { header: 'Smart Wallets', key: 'smart', width: 14 },
    { header: 'Whales', key: 'whale', width: 10 },
    { header: 'Trend', key: 'trend', width: 16 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Score', key: 'score', width: 10 },
  ];
  styleHdr(wsRadar.getRow(1));
  data.radar.forEach((r) =>
    wsRadar.addRow({
      sym: r.tokenSymbol,
      chain: r.chain.toUpperCase(),
      ex: r.exchange.toUpperCase(),
      wallets: r.trackedWalletsHolding,
      smart: r.smartWalletsCount,
      whale: r.whaleWalletsCount,
      trend: r.accumulationTrend,
      status: r.intelligenceStatus,
      score: r.candidateScore,
    })
  );

  const wsTokens = wb.addWorksheet('CMC Binance-Bybit Tokens');
  wsTokens.columns = [
    { header: 'Symbol', key: 'sym', width: 10 },
    { header: 'Name', key: 'name', width: 20 },
    { header: 'Exchanges', key: 'ex', width: 16 },
    { header: 'Chain', key: 'chain', width: 12 },
    { header: 'Contract', key: 'contract', width: 46 },
    { header: 'Price USD', key: 'price', width: 14 },
    { header: 'Change %', key: 'chg', width: 11 },
    { header: 'Early Buyers', key: 'eb', width: 12 },
  ];
  styleHdr(wsTokens.getRow(1));
  data.tokens.forEach((t) =>
    wsTokens.addRow({
      sym: t.symbol,
      name: t.name,
      ex: t.listedExchanges.join(' + '),
      chain: t.chain.toUpperCase(),
      contract: t.contractAddress || '-',
      price: t.priceUsd,
      chg: Number(t.changePct.toFixed(2)),
      eb: t.earlyBuyersCount,
    })
  );

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    `qubrix-smart-wallet-intel-${stamp()}.xlsx`,
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  );
}

export function downloadSmartWalletDocx(data: SmartWalletOverviewResponse): void {
  const lines: string[] = [
    `Qubrix Smart Wallet Intelligence Report (${stamp()})`,
    `Source Policy: ${data.sourcePolicy}`,
    `Tracked Wallets: ${data.stats.trackedWallets} | Tokens (BIN/BYB): ${data.stats.tokensTracked} | Avg Win Rate: ${data.stats.avgWinRatePct.toFixed(1)}%`,
    '',
    'Multi-Wallet Accumulation Radar:',
    ...data.radar.slice(0, 20).map(
      (r) => `- ${r.tokenSymbol} (${r.exchange.toUpperCase()}): ${r.trackedWalletsHolding} wallets, ${r.smartWalletsCount} smart, trend ${r.accumulationTrend}, status ${r.intelligenceStatus}`
    ),
    '',
    'Top Tracked Wallets:',
    ...data.wallets.slice(0, 25).map(
      (w) => `- ${w.address} (${w.chain.toUpperCase()}) | ${w.primaryCategory} | Score ${Math.round(w.intelligenceScore)} | Net ${fmtUsd(w.netAccumulatedUsd)} | Win ${w.winRatePct.toFixed(1)}%`
    ),
    '',
    ...data.disclaimers.map((d) => `Note: ${d}`),
  ];

  const paragraphs = lines
    .map((line) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`)
    .join('');

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${paragraphs}<w:sectPr/></w:body></w:document>`;

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const bytes = buildZipArchive([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rels },
    { name: 'word/document.xml', content: documentXml },
  ]);
  downloadDocxBytes(`qubrix-smart-wallet-intel-${stamp()}.docx`, bytes);
}
