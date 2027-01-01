import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  addPdfRunningChrome,
  drawKpiCardGrid,
  drawSectionHeading,
  PDF_COMPANY_NAME,
  sanitizePdfText,
} from './qubrixPdfTheme.ts';

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function getLastY(doc: jsPDF, fallback: number): number {
  const y = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
  return typeof y === 'number' && Number.isFinite(y) ? y : fallback;
}

function drawCoverPage(doc: jsPDF): void {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  // Deep institutional dark cover
  doc.setFillColor(6, 10, 19);
  doc.rect(0, 0, w, h, 'F');

  // Top accent ribbon
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 0, w * 0.4, 4, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(w * 0.4, 0, w * 0.35, 4, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(w * 0.75, 0, w * 0.25, 4, 'F');

  // Subtle decorative geometry
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.4);
  doc.circle(w - 28, 52, 48, 'S');
  doc.circle(w - 28, 52, 32, 'S');

  // Brand tag
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.4);
  doc.roundedRect(18, 20, 88, 8, 1.5, 1.5, 'FD');
  doc.setTextColor(52, 211, 153);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('QUBRIX POCKETBOOK  |  COMPLETE EDITION', 22, 25.3);

  // Title block
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('FIELD GUIDE, METRICS MANUAL & SHORT-FORMS GLOSSARY', 18, 49);

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(25);
  doc.text('Top Gainer & Buyer', 18, 63);
  doc.text('Wallet Scanner', 18, 75);

  doc.setTextColor(56, 189, 248);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('12 Smart Wallet Modules  +  Next Higher Gainers  +  Full Glossary', 18, 86);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.6);
  const intro =
    'An upgraded plain-language manual covering every feature inside Qubrix Smart Wallet Intelligence & Next Higher Gainers: sidebar submenu navigation, all 12 intelligence modules, coin-by-coin buy/sell profit history, landscape PDF/Excel/Word/CSV/JSON reports, all 22 PostgreSQL tables, and a complete dictionary of every short form and abbreviation (MFE, MAE, PnL, ROI, FIFO, CMC, DEX, SM/WH, Conv., and more).';
  const introLines = doc.splitTextToSize(intro, w - 36);
  doc.text(introLines, 18, 98);

  // Policy highlight box
  doc.setFillColor(12, 22, 38);
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(0.35);
  doc.roundedRect(18, 124, w - 36, 22, 2, 2, 'FD');
  doc.setTextColor(125, 211, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('STRICT SOURCE & SAFETY POLICY', 24, 131.5);
  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.text(
    'Coins are discovered via CoinMarketCap and cross-filtered strictly to Binance and/or Bybit spot markets only.',
    24,
    137.5
  );
  doc.text(
    '100% read-only on-chain monitoring — never enter seed phrases, private keys, or wallet signatures.',
    24,
    142.8
  );

  // Quick KPI badges
  const cards = [
    { label: 'SIDEBAR SUBMENU', value: '13 Views', sub: '12 Modules + Predictions' },
    { label: 'DATA TABLES', value: '22 Tables', sub: 'Permanent PostgreSQL DB' },
    { label: 'GLOSSARY TERMS', value: '40+ Codes', sub: 'Every Short Form Explained' },
    { label: 'REPORT EXPORTS', value: '5 Formats', sub: 'PDF, XLSX, DOCX, CSV, JSON' },
  ];
  const gap = 4;
  const cw = (w - 36 - gap * 3) / 4;
  cards.forEach((c, i) => {
    const cx = 18 + i * (cw + gap);
    doc.setFillColor(15, 23, 42);
    doc.setDrawColor(51, 65, 85);
    doc.roundedRect(cx, 156, cw, 23, 1.5, 1.5, 'FD');
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.text(c.label, cx + 4, 162.5);
    doc.setTextColor(248, 250, 252);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text(c.value, cx + 4, 170.3);
    doc.setTextColor(52, 211, 153);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.text(c.sub, cx + 4, 175.8);
  });

  // Table of Contents
  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Contents Inside This Upgraded Pocketbook', 18, 193);
  doc.setDrawColor(51, 65, 85);
  doc.line(18, 196, w - 18, 196);

  const toc = [
    ['01', 'What Is Top Gainer & Buyer Wallet Scanner?', 'Page 2'],
    ['02', 'Main Sidebar Menu & 13 Sub-Menu Views', 'Page 2'],
    ['03', 'Core Smart Wallet Modules (01–06)', 'Page 3'],
    ['04', 'Pro Modules (07–12) & Next Higher Gainers', 'Page 4'],
    ['05', 'Wallet Classifications, 6-Factor Score & Confidence', 'Page 5'],
    ['06', 'Data Pipeline & Next Higher Gainers Prediction Model', 'Page 6'],
    ['07', 'Trade History, FIFO Profit Accounting & Report Exports', 'Page 7'],
    ['08', 'Short Forms & Abbreviations Dictionary (MFE, MAE, PnL, etc.)', 'Page 8–9'],
    ['09', 'Permanent Database Structure (22 PostgreSQL Tables)', 'Page 10'],
    ['10', 'Quick Start, Security Rules & Honest Disclaimers', 'Page 10'],
  ];
  let ty = 204;
  toc.forEach(([num, title, pg]) => {
    doc.setTextColor(56, 189, 248);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(num, 18, ty);
    doc.setTextColor(226, 232, 240);
    doc.setFont('helvetica', 'normal');
    doc.text(title, 27, ty);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'bold');
    doc.text(pg, w - 18, ty, { align: 'right' });
    ty += 7.0;
  });

  // Footer
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.text(
    `${PDF_COMPANY_NAME}  |  Generated ${dateStamp()}  |  Informational & Analytical Use Only`,
    18,
    h - 11
  );
}

function drawPipelineDiagram(doc: jsPDF, startY: number): number {
  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const steps = [
    { num: '1', title: 'CoinMarketCap', sub: 'Fetch top gainers & ranks', color: [14, 165, 233] as [number, number, number] },
    { num: '2', title: 'Binance / Bybit', sub: 'Strict spot listing filter', color: [245, 158, 11] as [number, number, number] },
    { num: '3', title: 'DexScreener', sub: 'Contract & best pool match', color: [16, 185, 129] as [number, number, number] },
    { num: '4', title: 'GeckoTerminal', sub: 'Live buyer/seller swaps', color: [99, 102, 241] as [number, number, number] },
    { num: '5', title: 'FIFO + 6-Factor', sub: 'PnL, MFE/MAE & Score', color: [236, 72, 153] as [number, number, number] },
    { num: '6', title: 'DB + Reports', sub: '22 tables, Alerts & PDFs', color: [34, 197, 94] as [number, number, number] },
  ];

  const cols = 3;
  const gapX = 5;
  const gapY = 6;
  const boxW = (pageW - margin * 2 - gapX * (cols - 1)) / cols;
  const boxH = 19;

  steps.forEach((st, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const x = margin + col * (boxW + gapX);
    const y = startY + row * (boxH + gapY);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, 'FD');

    doc.setFillColor(st.color[0], st.color[1], st.color[2]);
    doc.roundedRect(x, y, 2.2, boxH, 0.8, 0.8, 'F');

    doc.setTextColor(st.color[0], st.color[1], st.color[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(`STEP ${st.num}`, x + 5, y + 6);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(st.title, x + 5, y + 11.8);

    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.text(st.sub, x + 5, y + 16.2);
  });

  return startY + boxH * 2 + gapY + 5;
}

export function buildGainerScannerPocketbookPdf(): { doc: jsPDF; filename: string; pageCount: number } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const contentW = doc.internal.pageSize.getWidth() - margin * 2;

  // PAGE 1: Cover
  drawCoverPage(doc);

  // PAGE 2: What Is It + Main Sidebar Menu
  doc.addPage();
  let y = 20;
  y = drawSectionHeading(doc, '01', 'What Is Top Gainer & Buyer Wallet Scanner?', y, margin);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.0);
  doc.setTextColor(30, 41, 59);
  const whatIsIt = [
    'The Top Gainer & Buyer Wallet Scanner connects centralized exchange top movers (Binance and Bybit) with real on-chain wallet activity, FIFO profit/loss accounting, linked-wallet relationship graphs, live monitoring alerts, and multi-factor prediction rankings.',
    'Instead of only showing that a coin jumped +25%, this workspace answers the deeper questions: WHO bought early before the move? Which coins made them profit (with exact buy/sell dates & prices)? Are multiple smart wallets accumulating the same coin together? And which Binance/Bybit coins show the highest-conviction 1D/3D/7D setups right now?',
  ];
  whatIsIt.forEach((p) => {
    const lines = doc.splitTextToSize(p, contentW);
    doc.text(lines, margin, y);
    y += lines.length * 4.4 + 2.8;
  });

  y = drawKpiCardGrid(
    doc,
    [
      { eyebrow: 'COIN DISCOVERY', value: 'CoinMarketCap', sub: 'Rank, price, vol & contract', accent: [14, 165, 233] },
      { eyebrow: 'EXCHANGE RULE', value: 'BIN + BYB', sub: 'All other coins excluded', accent: [245, 158, 11] },
      { eyebrow: 'PNL METHOD', value: 'FIFO Lots', sub: 'Transfers excluded from PnL', accent: [16, 185, 129] },
      { eyebrow: 'NAVIGATION', value: '13 Sub-Items', sub: 'All in left sidebar submenu', accent: [99, 102, 241] },
    ],
    y + 2,
    { maxPerRow: 4 }
  );

  y = drawSectionHeading(doc, '02', 'Main Sidebar Menu & 13 Sub-Menu Views', y + 4, margin);
  autoTable(doc, {
    startY: y,
    head: [['Menu Item', 'What It Does', 'Best Used For']],
    body: [
      [
        'Smart Wallet Intelligence\n(Expandable Submenu)',
        'Expands directly in the left sidebar into 13 dedicated views: Modules 01 through 12 plus Next Higher Gainers. No cramped horizontal tab bar inside the page.',
        'Full wallet research, FIFO profit history, alerts, graphs, and predictions.',
      ],
      [
        'Gainer & Buyer Scanner',
        'Scans 3, 7, 15, and 30-day top gainers with Prev/Next windows. Inspects DEX swaps to rank top buyers and explain main rally drivers.',
        'Finding who bought the most on a trending coin and why it rallied.',
      ],
      [
        'Next 1-7D Top Forecast',
        'Multi-model prediction engine projecting Day 1 through Day 7 expected returns, uncertainty bands, backtest accuracy, and 30D win rates.',
        'Comparing probabilistic upside over the next 1 to 7 days.',
      ],
      [
        'Whale & Exchange Alerts',
        'Real-time macro exchange inflows/outflows (CoinMetrics v4), stablecoin shifts (DefiLlama), Binance/Bybit whale block trades, and large DEX swaps.',
        'Monitoring potential selling pressure (inflows) or accumulation (outflows).',
      ],
      [
        'High-Conviction Confluence',
        'Combines 4 independent confirmation layers: 1-7D forecast, whale/exchange flow, multi-timeframe technicals, and historical win edge.',
        'Shortlisting setups where multiple independent signals agree.',
      ],
    ],
    styles: { fontSize: 7.9, cellPadding: 2.5, valign: 'top', textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 44, fontStyle: 'bold' },
      1: { cellWidth: 92 },
      2: { cellWidth: 46 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  // PAGE 3: Core Modules 01–06
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '03', 'Core Smart Wallet Modules (01-06)', y, margin);

  autoTable(doc, {
    startY: y,
    head: [['Module', 'Core Features', 'Key Output']],
    body: [
      [
        '01\nEarly Buyer\nDiscovery',
        'Detects gaining coins from CoinMarketCap cross-filtered to Binance/Bybit across 1D, 3D, 7D, 1M, and 3M windows. Saves wallets that bought below observed peak prices permanently.',
        'Early buyers table: Buy USD, Net Accum, Avg Entry, Peak Price, Est. Realized PnL.',
      ],
      [
        '02\nWhale Wallet\nTracker',
        'Stores every discovered wallet plus manual read-only addresses. Classifies each wallet, computes its Intelligence Score (0-100), and opens its centered Dossier modal.',
        'Searchable permanent Wallet Intelligence Directory with explorer links.',
      ],
      [
        '03\nSmart Money\nRadar',
        'Evaluates all tracked wallets together to detect coins accumulated by multiple smart wallets at once. Tracks repeat buying, whale counts, liquidity, and candidate scores.',
        'Radar table showing Trend (Strong increase / Increasing / Stable / Distributing).',
      ],
      [
        '04\nTransaction\nMonitor',
        'Logs large whale accumulation events, wallet movements, and labeled exchange inflows/outflows (Binance Hot, Bybit Hot). Lists co-accumulating / linked address pairs.',
        'Real-time alerts feed + Transaction-Linked Addresses (not confirmed ownership).',
      ],
      [
        '05\nWallet\nPerformance Lab',
        'Runs daily or on-demand evaluations across all saved wallets. Tracks realized/unrealized PnL, Win Rate, Early Entry Rate, Avg Hold Time, and Historical Accuracy.',
        'Daily, Weekly, and Monthly intelligence reports stored in PostgreSQL.',
      ],
      [
        '06\nExchange Gainers\n-> DEX Mapping',
        'Connects Binance & Bybit top gainers via CoinMarketCap contract addresses to matching DEX pools. Shows early buyers, top accumulators, profit sellers, and rally drivers.',
        'End-to-end map: CEX ticker -> chain/contract -> DEX pool -> buyer wallets.',
      ],
    ],
    styles: { fontSize: 7.9, cellPadding: 2.8, valign: 'top', textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 33, fontStyle: 'bold', textColor: [15, 23, 42] },
      1: { cellWidth: 96 },
      2: { cellWidth: 53 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = getLastY(doc, y + 120) + 8;
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentW, 24, 2, 2, 'FD');
  doc.setTextColor(6, 95, 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.text('EXAMPLE: HOW SMART MONEY RADAR READS MULTI-WALLET OVERLAP', margin + 5, y + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.9);
  doc.setTextColor(30, 41, 59);
  doc.text(
    'If 18 tracked wallets hold a Binance & Bybit listed coin like UNI (with 10 flagged as Early/Smart Money',
    margin + 5,
    y + 12.2
  );
  doc.text(
    'and positive net accumulation), Radar marks Trend = Strong increase, Status = High priority, Score = 98.',
    margin + 5,
    y + 17.2
  );
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(7);
  doc.text(
    'Note: Illustrative reading only. Multiple wallets buying a token does NOT guarantee future price increases.',
    margin + 5,
    y + 21.8
  );

  // PAGE 4: Pro Modules 07–12 + Next Higher Gainers
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '04', 'Pro Modules (07-12) & Next Higher Gainers', y, margin);

  autoTable(doc, {
    startY: y,
    head: [['Module', 'What Was Added', 'Key Output & Controls']],
    body: [
      [
        '07\nProfitable\nHunter',
        'Multi-filter leaderboard ranking repeat early buyers and profitable wallets using deterministic FIFO PnL and the weighted 6-factor score. Includes a Repeat Buyer Matrix.',
        'Sort by Score, Total PnL, Realized PnL, Buy Vol, Tokens, or Early Entries.',
      ],
      [
        '08\nWallet Intelligence\nDossiers',
        'Viewport-centered popup modal (via React Portal) opened from any wallet row or Module 08 directory. Shows Previous Profit History by Coin (first buy, last/sell date, avg buy/sell, PnL, ROI %), Recent Buy/Sell Ledger, FIFO Positions, Timeline, and Linked Wallets.',
        'One-click Download Wallet Report in PDF (landscape), XLSX, DOCX, CSV, or JSON.',
      ],
      [
        '09\nRelationship\nGraph',
        'Interactive network visualization connecting wallets through direct transfers, shared funding, co-accumulation, and common exchange destinations.',
        'Center wallet search, edge confidence ratings, and ownership disclaimer.',
      ],
      [
        '10\nLive Smart\nMoney Monitor',
        'Real-time unified event stream covering 12 event types: New Token Buy, Repeat Accumulation, Large Purchase, Multi-Wallet Confluence, Early Breakout, Partial/Full Sale, Large Transfer, Exchange Deposit/Withdrawal, New Link, and Dormant Activation.',
        'Filter by severity, event type, chain, USD value, and open linked dossiers.',
      ],
      [
        '11\nAlerts &\nWebhooks',
        'Per-user encrypted notification center supporting Discord Webhooks, Telegram Bot API, and branded Email delivery with routing rules, deduplication, and test-send logs.',
        'AES-256-GCM encrypted credentials; strict HTTPS webhook URL validation.',
      ],
      [
        '12\nResearch Report\nArchive Center',
        'Generates and stores immutable snapshots for individual wallets, smart money performance, early buyers, accumulation, whale intel, exchange flow, daily/weekly/monthly reports.',
        'Re-download archived reports anytime in styled PDF or JSON format.',
      ],
      [
        '*\nNext Higher\nGainers',
        'Multi-factor prediction desk ranking CoinMarketCap coins listed on Binance/Bybit with estimated 1D, 3D, and 7D upside ranges, 7D mid price target, conviction score (0-100), risk level, key drivers, and risk notes.',
        'Horizon filter (1D/3D/7D), exchange filter, Min Conviction, & 5-format Report Export.',
      ],
    ],
    styles: { fontSize: 7.7, cellPadding: 2.5, valign: 'top', textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 33, fontStyle: 'bold', textColor: [15, 23, 42] },
      1: { cellWidth: 97 },
      2: { cellWidth: 52 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  // PAGE 5: Classifications & 6-Factor Scoring
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '05', 'Wallet Classifications & 6-Factor Intelligence Score', y, margin);

  autoTable(doc, {
    startY: y,
    head: [['Wallet Category', 'How Qubrix Classifies It', 'What It Signals']],
    body: [
      ['Smart Money Wallet', 'Repeats across 2+ winning Binance/Bybit movers, or enters early with positive FIFO realized PnL.', 'Consistent historical pattern worth monitoring.'],
      ['Whale Wallet', 'Large observed swap volume (>= $50K) or heavy net accumulation (>= $25K).', 'High-capital wallet capable of moving pool liquidity.'],
      ['Early Buyer Wallet', 'Purchased meaningfully below peak observed swap price before major upward move.', 'Early entry timing ahead of the breakout crowd.'],
      ['Profitable Trader Wallet', 'Positive FIFO realized PnL net of fees or strong Win Rate across evaluated positions.', 'Favorable entry-to-exit execution history.'],
      ['High-Activity Wallet', 'Executes 5+ observed swaps across tracked DEX pools.', 'Frequent trader or active rotation flow.'],
      ['Dormant Wallet', 'No observed activity for 30+ days; reactivation triggers an alert.', 'Long-term holder waking up to move funds.'],
      ['Newly Discovered Wallet', 'Recently identified during a fresh CMC -> DEX scan with limited history.', 'Early watch candidate awaiting more trades.'],
      ['High-Risk Wallet', 'High drawdown / erratic exits or concentrated exposure flags.', 'Higher caution required when interpreting buys.'],
      ['Insufficient Evidence', 'Too few verified trades to assign reliable profitability labels.', 'Low-trade cap prevents inflated score rankings.'],
    ],
    styles: { fontSize: 7.7, cellPadding: 2.3, valign: 'top' },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold' },
      1: { cellWidth: 84 },
      2: { cellWidth: 56 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = getLastY(doc, y + 80) + 7;
  y = drawSectionHeading(doc, '5B', 'Transparent 6-Factor Intelligence Score (100% Weight)', y, margin);

  autoTable(doc, {
    startY: y,
    head: [['Factor', 'Weight', 'What It Measures']],
    body: [
      ['Repeat Profitable Early Entries', '25%', 'How often the same wallet enters early across multiple distinct gaining tokens.'],
      ['Early Entry Timing', '20%', 'How close entry prices sit to early accumulation lows relative to subsequent peaks.'],
      ['Realized Profitability (FIFO)', '20%', 'Closed-lot dollar profit and ROI net of fees; transfers are strictly excluded.'],
      ['Risk-Adjusted Returns', '15%', 'Balances upside captured (MFE) against adverse drawdowns (MAE).'],
      ['Consistency Across Tokens', '10%', 'Prevents a single lucky trade from dominating the ranking (low-trade score cap).'],
      ['Data Transparency & Quality', '10%', 'Rewards wallets with fuller, verified DEX swap histories vs. partial snapshots.'],
    ],
    styles: { fontSize: 7.9, cellPadding: 2.4 },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 56, fontStyle: 'bold' },
      1: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 106 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = getLastY(doc, y + 50) + 7;
  autoTable(doc, {
    startY: y,
    head: [['Confidence Level', 'Data Completeness', 'Meaning']],
    body: [
      ['High / Medium', 'FULL / PARTIAL', 'Sufficient closed/open lots and multiple tokens support a more reliable ranking.'],
      ['Low / Insufficient Evidence', 'LIMITED / INSUFFICIENT DATA', 'Few observed trades; Qubrix caps the score instead of fabricating missing history.'],
    ],
    styles: { fontSize: 7.7, cellPadding: 2.3 },
    headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 46, fontStyle: 'bold' }, 1: { cellWidth: 46 }, 2: { cellWidth: 90 } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  // PAGE 6: Data Pipeline & Next Higher Gainers Model
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '06', 'Data Pipeline & Next Higher Gainers Model', y, margin);
  y = drawPipelineDiagram(doc, y + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const pipeNote = doc.splitTextToSize(
    'Every token in Smart Wallet Intelligence passes strict verification: it must appear on CoinMarketCap AND have an active USDT spot market on Binance and/or Bybit (excluding stablecoins and leveraged tokens). DexScreener matching requires matching contracts or verified pools with healthy liquidity and volume to block copycat micro-pools.',
    contentW
  );
  doc.text(pipeNote, margin, y);
  y += pipeNote.length * 4.0 + 6;

  y = drawSectionHeading(doc, '6B', 'How Next Higher Gainers Calculates Conviction & Ranges', y, margin);
  autoTable(doc, {
    startY: y,
    head: [['Model Factor', 'Role in Prediction Score & Upside Range']],
    body: [
      ['Smart & Whale Holdings', 'Counts distinct tracked smart-money wallets and whale wallets currently holding the coin.'],
      ['Net Flow 24h (Liquidity-Normalized)', 'Measures 24h net buying inflow scaled against pool liquidity so smaller coins are fairly normalized.'],
      ['Repeat & Early Buyer Overlap', 'Counts wallets that bought repeatedly across snapshots or entered early before prior breakouts.'],
      ['Accumulation Trend Bonus', 'Rewards Strong increase (+14) and Increasing (+9); penalizes Distributing (-4).'],
      ['Volume / Liquidity Ratio', 'Confirms real market depth and active turnover supporting sustained price moves.'],
      ['Bounded 24h Momentum', 'Moderate breakouts (+2% to +28%) score positively; overextended moves (>= +30%) raise risk level.'],
      ['Depth Dampener (1D/3D/7D)', 'Scales projected upside bands lower for deep large-cap pools and wider for thinner pools.'],
      ['Risk Level Classification', 'Assigns Low, Moderate, Elevated, or High Risk based on liquidity depth, 24h extension, and trend.'],
    ],
    styles: { fontSize: 7.9, cellPadding: 2.5, valign: 'top' },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 56, fontStyle: 'bold' }, 1: { cellWidth: 126 } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  // PAGE 7: Trade History, FIFO & Report Exports
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '07', 'Trade History, FIFO Accounting & Report Exports', y, margin);

  autoTable(doc, {
    startY: y,
    head: [['Dossier Section', 'Exact Data Shown On Website & In Exported Reports']],
    body: [
      [
        'Previous Profit History\nby Coin (Dates & Prices)',
        'Every coin traded by that wallet: Coin symbol, First Buy Date, Last / Sell Date, Avg Buy Price, Avg Sell / Current Price, Total Buy USD, Total Sell USD, Realized PnL (FIFO), Unrealized PnL, Total PnL, ROI %, Status (OPEN / PARTIAL / CLOSED), and EARLY badge.',
      ],
      [
        'Chronological Buy / Sell /\nTransfer Ledger',
        'Dated event-by-event table: Date/Time (UTC), Action (BUY, SELL, TRANSFER, EXCHANGE INFLOW/OUTFLOW), Coin, Token Amount, Unit Price USD, USD Value, Tag (EARLY ENTRY, PEAK EXIT, or Exchange Tag), Source, and clickable block explorer link.',
      ],
      [
        'FIFO Token Positions',
        'Lot-by-lot accounting: acquired/disposed/remaining qty, cost basis, proceeds, MFE %, MAE %, average holding duration in hours, and data verification status. Wallet transfers NEVER generate fake profit or loss.',
      ],
    ],
    styles: { fontSize: 8.0, cellPadding: 2.8, valign: 'top' },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 46, fontStyle: 'bold' }, 1: { cellWidth: 136 } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = getLastY(doc, y + 50) + 8;
  y = drawSectionHeading(doc, '7B', 'Upgraded 5-Format Report Exports', y, margin);
  autoTable(doc, {
    startY: y,
    head: [['Format', 'Upgraded Layout & Contents']],
    body: [
      [
        'PDF Report\n(Landscape A4)',
        'Publication-grade landscape A4 using jspdf-autotable with bordered, striped, color-coded tables (green gains / red losses / amber risks), KPI cards, running headers, Qubrix watermark, and page numbers. Available on Next Higher Gainers, Wallet Dossiers, Smart Wallet Overview, and Research Reports.',
      ],
      [
        'Excel (.xlsx)',
        'Multi-sheet workbook. Next Higher Gainers includes Summary + Predictions sheets. Wallet Dossier includes Profile Summary, FIFO Positions, Linked Wallets, Coin Profit History, and Trade History sheets.',
      ],
      [
        'Word (.docx)',
        'Editable Word document formatted with executive stats, coin profit history, buy/sell ledger, prediction drivers/risks, and disclaimers.',
      ],
      [
        'CSV Data (.csv)',
        'Flat spreadsheet export with RFC-safe quoting and formula-injection protection for custom Excel, Google Sheets, or Python modeling.',
      ],
      [
        'JSON (.json)',
        'Full structured raw data payload including all metrics, histories, arrays, timestamps, and disclaimers for engineering analysis.',
      ],
    ],
    styles: { fontSize: 7.9, cellPadding: 2.5, valign: 'top' },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 36, fontStyle: 'bold' }, 1: { cellWidth: 146 } },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  // PAGE 8: Complete Short Forms & Abbreviations Dictionary (Part 1)
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '08', 'Short Forms & Abbreviations Dictionary (Part 1)', y, margin);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    sanitizePdfText(
      'Plain-language definitions for every short form, acronym, and tag displayed inside Qubrix tables, modals, and PDF/Excel/CSV reports. (Note: Qubrix uses MFE and MAE for excursion tracking - not "MFM".)'
    ),
    margin,
    y,
    { maxWidth: contentW }
  );
  y += 9;

  autoTable(doc, {
    startY: y,
    head: [['Short Form', 'Full Name', 'Plain-Language Meaning & How To Read It']],
    body: [
      ['MFE', 'Maximum Favorable Excursion', 'Highest unrealized profit % a position reached while open (the best peak move captured or available before exit).'],
      ['MAE', 'Maximum Adverse Excursion', 'Deepest unrealized loss / drawdown % a position suffered while open (helps judge downside risk vs. reward).'],
      ['PnL', 'Profit and Loss', 'Total net money made (+) or lost (-) on a trade or wallet in US Dollars ($).'],
      ['Realized PnL', 'Closed-Trade Profit/Loss', 'Locked-in profit or loss from tokens that have actually been SOLD (calculated using FIFO lot matching).'],
      ['Unrealized PnL', 'Open-Position Profit/Loss', 'Paper profit or loss on tokens still HELD right now, compared to their average buy cost.'],
      ['ROI / ROI %', 'Return on Investment (%)', 'Profit or loss expressed as a percentage of total buy cost: ((Total Value - Cost) / Cost) x 100.'],
      ['FIFO', 'First-In, First-Out', 'Accounting rule matching the oldest bought tokens first when calculating realized profit on a sale. Transfers never trigger PnL.'],
      ['CMC', 'CoinMarketCap', 'Primary market-data source used to discover tokens, ranks, prices, market caps, and contract addresses.'],
      ['DEX', 'Decentralized Exchange', 'On-chain trading pools (e.g., Uniswap, PancakeSwap, Raydium) where public swap wallets are visible.'],
      ['CEX', 'Centralized Exchange', 'Custodial exchanges (Binance, Bybit). Internal order-book trades are private; only deposit/withdrawal wallets appear on-chain.'],
      ['BIN / BYB', 'Binance / Bybit', 'Short exchange labels confirming a coin has an active USDT spot market on Binance (BIN), Bybit (BYB), or both (BIN+BYB).'],
      ['SM / WH', 'Smart Money / Whales', 'Ratio shown as e.g. 4/2 meaning 4 Smart Money wallets and 2 Whale wallets are tracked holding that coin.'],
      ['Conv.', 'Conviction Score', '0 to 100 multi-factor score combining smart/whale counts, net flow, repeat buyers, trend, volume/liquidity, and momentum.'],
      ['24h Vol', '24-Hour Trading Volume', 'Total USD value traded over the last 24 hours. Higher volume generally means smoother entries and exits.'],
      ['Liq / Vol/Liq', 'Liquidity / Turnover Ratio', 'USD value locked inside the DEX pool (Liq). Vol/Liq compares trading activity relative to available pool depth.'],
      ['Net Accum / Net Flow', 'Net Accumulation Flow', 'Buy volume minus sell volume over the period. Positive (+) means more buying; negative (-) means net selling.'],
    ],
    styles: { fontSize: 7.6, cellPadding: 2.3, valign: 'top', textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: 'bold', textColor: [3, 105, 161] },
      1: { cellWidth: 46, fontStyle: 'bold' },
      2: { cellWidth: 104 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  // PAGE 9: Complete Short Forms & Abbreviations Dictionary (Part 2)
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '8B', 'Short Forms & Abbreviations Dictionary (Part 2)', y, margin);

  autoTable(doc, {
    startY: y,
    head: [['Short Form', 'Full Name', 'Plain-Language Meaning & How To Read It']],
    body: [
      ['1D / 3D / 7D', '1, 3, or 7 Days', 'Short-term discovery and forecast horizons (Next 1D = tomorrow, 3D = 3 days, 7D = 1 week ahead).'],
      ['1M / 3M', '1 Month / 3 Months', 'Medium-term historical lookback windows (30 days / 90 days) for discovering repeat early buyers.'],
      ['Hold (h)', 'Holding Duration (Hours)', 'Average number of hours elapsed between a wallet\'s first buy and its latest trade or exit on that token.'],
      ['Avg Buy / Avg Sell', 'Average Entry / Exit Price', 'Volume-weighted average USD price paid per token when buying (Avg Buy) or received when selling (Avg Sell).'],
      ['7D Mid Target', '7-Day Midpoint Target', 'Estimated price halfway between the 7D low and 7D high projected upside range (estimate only, not a guarantee).'],
      ['EARLY', 'Early Entry Tag', 'Indicates the wallet acquired the token meaningfully below the peak observed price in the gainer window.'],
      ['PEAK', 'Peak Exit Tag', 'Indicates a swap sell executed near the highest observed price in the evaluated window.'],
      ['OPEN / PARTIAL / CLOSED', 'Position Status', 'OPEN = still holding all tokens; PARTIAL = sold some, holding rest; CLOSED = exited full observed position.'],
      ['FULL / PARTIAL / LIMITED', 'Data Completeness', 'Describes how complete the public on-chain swap history is. Sparse wallets are labeled INSUFFICIENT DATA.'],
      ['EVM', 'Ethereum Virtual Machine', 'Shared 0x... wallet format used on Ethereum (ETH), BSC, Base, Arbitrum (ARB), Polygon (POL), and Optimism.'],
      ['BSC / SOL', 'BNB Smart Chain / Solana', 'Major blockchain networks tracked alongside Ethereum, Base, Arbitrum, and Polygon.'],
      ['USDT', 'Tether USD Stablecoin', 'Dollar-pegged quote currency used to verify active spot trading pairs on Binance and Bybit.'],
      ['TX / TXID / txHash', 'Transaction Hash / ID', 'Unique blockchain receipt identifier you can click to verify any swap or transfer on Etherscan/Solscan/BscScan.'],
      ['UTC', 'Coordinated Universal Time', 'Standard global time zone used across all Qubrix timestamps, ledgers, and exported PDF/Excel reports.'],
      ['Win Rate', 'Profitable Position Rate', 'Percentage of evaluated token positions held/traded by a wallet that ended with positive net PnL.'],
      ['PDF / XLSX / DOCX', 'Document Export Formats', 'Printable PDF report, Excel multi-sheet workbook (.xlsx), and editable Microsoft Word document (.docx).'],
      ['CSV / JSON', 'Data Export Formats', 'Comma-Separated Values table for spreadsheets/Python (.csv) and structured developer payload (.json).'],
      ['DB / SQL / API', 'Database / Query / Interface', 'PostgreSQL relational database (DB) queried via SQL and served through authenticated backend API routes.'],
      ['Webhook', 'Automated Alert Endpoint', 'Secure HTTPS link (Discord/Telegram) receiving instant notifications when tracked smart-money events fire.'],
      ['AES-256-GCM', 'Encrypted Vault Standard', 'Strong authenticated encryption protecting saved Discord webhooks, Telegram bot tokens, and email credentials.'],
    ],
    styles: { fontSize: 7.5, cellPadding: 2.2, valign: 'top', textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold', textColor: [3, 105, 161] },
      1: { cellWidth: 44, fontStyle: 'bold' },
      2: { cellWidth: 104 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  // PAGE 10: All 22 PostgreSQL Tables + Quick Start & Disclaimers
  doc.addPage();
  y = 20;
  y = drawSectionHeading(doc, '09', 'Permanent Database Structure (22 PostgreSQL Tables)', y, margin);

  autoTable(doc, {
    startY: y,
    head: [['Table Name', 'Purpose', 'Table Name', 'Purpose']],
    body: [
      ['token_registry', 'CMC contracts & BIN/BYB flags', 'top_gainer_snapshots', 'Daily movers by window'],
      ['tracked_wallets', 'All saved wallet addresses', 'wallet_labels', 'Category tags & confidence'],
      ['wallet_transactions', 'Observed swaps & transfers', 'wallet_holdings', 'Entry, value & PnL per coin'],
      ['wallet_connections', 'Transaction-linked pairs', 'wallet_discoveries', 'Early buyers per token'],
      ['wallet_performance', 'Win rate, PnL & accuracy', 'whale_alerts', 'Large flow & exchange alerts'],
      ['token_accumulation_signals', 'Multi-wallet radar scores', 'daily_intelligence_reports', 'Daily/weekly/monthly snapshots'],
      ['wallet_scoring_configs', 'Admin 6-factor score weights', 'wallet_token_positions', 'FIFO closed/open lots & MFE/MAE'],
      ['wallet_early_entry_history', 'Verified early-entry evidence', 'wallet_relationship_graph', 'Graph nodes & link confidences'],
      ['wallet_reputation_scores', '6-factor score & cap rationale', 'wallet_monitoring_events', '12-type live monitor feed'],
      ['wallet_notification_connections', 'Encrypted Discord/TG/Email', 'wallet_notification_rules', 'Alert routing & thresholds'],
      ['wallet_notification_deliveries', 'Delivery logs & dedupe status', 'wallet_research_reports', 'Archived downloadable reports'],
    ],
    styles: { fontSize: 6.9, cellPadding: 1.9 },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold', font: 'courier', fontSize: 6.2 },
      1: { cellWidth: 45 },
      2: { cellWidth: 46, fontStyle: 'bold', font: 'courier', fontSize: 6.2 },
      3: { cellWidth: 45 },
    },
    margin: { left: margin, right: margin, bottom: 18 },
  });

  y = getLastY(doc, y + 80) + 8;
  y = drawSectionHeading(doc, '10', 'Quick Start, Security Rules & Honest Disclaimers', y, margin);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(15, 23, 42);
  doc.text('How to Use the Upgraded Workspace in 60 Seconds', margin, y);
  y += 4.8;

  const stepsText = [
    '1. Expand "Smart Wallet Intelligence" in the left sidebar to switch directly between Modules 01-12 & Next Higher Gainers.',
    '2. Choose your time window (1D, 3D, 7D, 1M, or 3M) and exchange filter (BIN + BYB, Binance, Bybit, or Both).',
    '3. Click "Sync CMC -> DEX" to fetch CoinMarketCap gainers, match DEX pools, and save buyer wallets.',
    '4. Open "08 Wallet Dossiers" (or click any wallet) to view its centered popup with coin-by-coin profit history & dated buy/sell ledger.',
    '5. Click "Download Wallet Report" or open "Next Higher Gainers" -> "Download Report" for landscape PDF, XLSX, DOCX, CSV, or JSON.',
    '6. Configure Discord, Telegram, or Email alerts in "11 Alerts & Webhooks" and archive snapshots in "12 Research Reports".',
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.9);
  doc.setTextColor(30, 41, 59);
  stepsText.forEach((line) => {
    const wrapped = doc.splitTextToSize(sanitizePdfText(line), contentW);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4.0 + 1.1;
  });

  y += 3;
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(239, 68, 68);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentW, 43, 2, 2, 'FD');

  doc.setTextColor(153, 27, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.text('SECURITY GUARANTEES & IMPORTANT DISCLAIMERS', margin + 5, y + 6.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(69, 10, 10);
  const disclaimers = [
    '- Read-Only Only: Qubrix never asks for seed phrases, private keys, or wallet signatures. All API routes require authentication.',
    '- Strictly Filtered Sources: Only CoinMarketCap coins listed on Binance and/or Bybit spot markets are tracked.',
    '- Connected Wallets: Links show transaction-linked or co-accumulating addresses, NOT confirmed common ownership.',
    '- Exchange Flows: Depositing tokens to an exchange wallet does NOT prove that a sale occurred.',
    '- Partial CEX Visibility: Off-chain exchange order-book trades are private; PnL reflects observed DEX swaps only.',
    '- Not Financial Advice: Wallet accumulation, conviction scores, and 1D/3D/7D upside ranges are estimates — NOT guarantees.',
  ];
  let dy = y + 11.8;
  disclaimers.forEach((d) => {
    doc.text(sanitizePdfText(d), margin + 5, dy);
    dy += 5.0;
  });

  addPdfRunningChrome(
    doc,
    'TOP GAINER & BUYER WALLET SCANNER POCKETBOOK (UPGRADED)',
    `Generated ${dateStamp()}`,
    {
      skipCoverPage: true,
      footerNote: 'CMC -> Binance & Bybit Only  |  Includes Full Short-Forms Glossary',
      margin,
    }
  );

  const filename = `Qubrix-Top-Gainer-Buyer-Wallet-Scanner-Pocketbook-${dateStamp()}.pdf`;
  return { doc, filename, pageCount: doc.getNumberOfPages() };
}

export function downloadGainerScannerPocketbookPdf(): { filename: string; pageCount: number } {
  const { doc, filename, pageCount } = buildGainerScannerPocketbookPdf();
  doc.save(filename);
  return { filename, pageCount };
}
