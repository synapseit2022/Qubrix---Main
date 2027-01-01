import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CANONICAL_FEATURES, SubscriptionPackageDto } from '../../src/types/access.ts';
import {
  addPdfRunningChrome,
  drawQubrixVectorLogo,
  drawSectionHeading,
  drawVectorPolygon,
} from '../../src/utils/qubrixPdfTheme.ts';
import { listPackagesWithRules } from './accessControlService.ts';

interface PdfDocWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY?: number };
}

function safeAscii(value: string): string {
  return String(value || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .trim();
}

export interface QubrixPdfMeta {
  generatedAt: string;
  packageCount: number;
  featureCount: number;
  byteSize: number;
  filename: string;
}

let cachedPdf: { buffer: Buffer; meta: QubrixPdfMeta; expiresAt: number } | null = null;

export function invalidateQubrixPdfCache() {
  cachedPdf = null;
}

function drawSectionHeader(doc: PdfDocWithAutoTable, eyebrow: string, title: string, y: number): number {
  const numMatch = eyebrow.match(/\d+/);
  const num = numMatch ? numMatch[0].padStart(2, '0') : '01';
  const startY = Math.max(y, 24);
  return drawSectionHeading(doc, num, title, startY, 16) + 2;
}

export async function generateQubrixOverviewPdf(params?: {
  appOrigin?: string;
  forceRefresh?: boolean;
}): Promise<{ buffer: Buffer; meta: QubrixPdfMeta }> {
  const appUrl = (params?.appOrigin || process.env.APP_URL?.trim() || 'https://qubrix.app').replace(
    /\/+$/,
    ''
  );
  if (!params?.forceRefresh && cachedPdf && cachedPdf.expiresAt > Date.now()) {
    return { buffer: cachedPdf.buffer, meta: cachedPdf.meta };
  }

  let packages: SubscriptionPackageDto[] = [];
  try {
    packages = (await listPackagesWithRules()).filter((p) => p.isActive);
  } catch {
    packages = [];
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as PdfDocWithAutoTable;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const dateStr = new Date().toISOString().slice(0, 10);

  // =========================================================================
  // PAGE 1: COVER PAGE
  // =========================================================================
  doc.setFillColor(7, 11, 20);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Tri-tone Goal Accuracy accent ribbon along top of cover
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 0, pageW * 0.36, 3.0, 'F');
  doc.setFillColor(56, 189, 248);
  doc.rect(pageW * 0.36, 0, pageW * 0.34, 3.0, 'F');
  doc.setFillColor(99, 102, 241);
  doc.rect(pageW * 0.7, 0, pageW * 0.3, 3.0, 'F');

  // Subtle architectural prism facets on dark cover panel
  doc.setFillColor(12, 20, 36);
  doc.roundedRect(14, 20, pageW - 28, pageH - 40, 4, 4, 'F');
  doc.setFillColor(16, 26, 46);
  drawVectorPolygon(
    doc,
    [
      [pageW * 0.56, 20],
      [pageW - 14, 20],
      [pageW - 14, 124],
      [pageW * 0.44, 72],
    ],
    'F',
    true
  );
  doc.setDrawColor(30, 58, 95);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, 20, pageW - 28, pageH - 40, 4, 4, 'S');
  doc.line(pageW * 0.56, 20, pageW * 0.44, 72);
  doc.line(pageW * 0.44, 72, pageW - 14, 124);

  // Official Quantum-Q Cube vector emblem (matching Goal Accuracy PDFs)
  drawQubrixVectorLogo(doc, 28, 38, 15.5, 'masthead');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(56, 189, 248);
  doc.text('QUBRIX', 48, 44.2);
  doc.setFillColor(16, 185, 129);
  doc.circle(68.2, 42.8, 0.85, 'F');
  doc.setFontSize(8.8);
  doc.setTextColor(165, 180, 252);
  doc.text('BY ZORTED LABS', 71.2, 44.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(148, 163, 184);
  doc.text('OFFICIAL PLATFORM OVERVIEW & SUBSCRIPTION GUIDE', 48, 50.2);

  // Main Cover Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(34);
  doc.setTextColor(248, 250, 252);
  doc.text('What Is Qubrix?', 28, 86);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(14);
  doc.setTextColor(148, 163, 184);
  const heroSub = doc.splitTextToSize(
    'Multi-Timeframe Quantitative Trading Intelligence, Automated Signal Infrastructure, On-Chain Flow Analytics, and Institutional Research - built in one unified terminal.',
    pageW - 56
  );
  doc.text(heroSub, 28, 98);

  // Accent divider
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(1.1);
  doc.line(28, 126, 76, 126);

  // Highlight metric cards on cover
  const kpis = [
    { value: '24/7', label: 'Automated Signal Engine' },
    { value: `${CANONICAL_FEATURES.length}+`, label: 'Integrated Quant Modules' },
    { value: `${Math.max(packages.length, 3)}`, label: 'Flexible Plan Tiers' },
    { value: 'TP1/TP2/SL', label: 'Verified Alert Lifecycle' },
  ];
  const cardGap = 4;
  const cardW = (pageW - 56 - cardGap * 3) / 4;
  kpis.forEach((k, i) => {
    const cx = 28 + i * (cardW + cardGap);
    doc.setFillColor(15, 25, 45);
    doc.roundedRect(cx, 140, cardW, 28, 2.5, 2.5, 'F');
    doc.setDrawColor(56, 189, 248);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, 140, cardW, 28, 2.5, 2.5, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(56, 189, 248);
    doc.text(k.value, cx + cardW / 2, 153, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(safeAscii(k.label), cx + cardW / 2, 161, { align: 'center' });
  });

  // Table of Contents summary on Cover
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  doc.text('INSIDE THIS GUIDE', 28, 190);
  const toc = [
    '01   Executive Overview: Why Traders & Desks Choose Qubrix',
    '02   Core Technology: Multi-Timeframe Consensus & Verified Alerts',
    '03   Complete Platform Modules & Quantitative Toolkit',
    '04   Subscription Plans, Feature Access & Custom Tiers',
    '05   Getting Started, Automation & Risk Governance',
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  toc.forEach((line, idx) => {
    doc.text(line, 28, 200 + idx * 8.5);
  });

  // Bottom cover strip
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.3);
  doc.line(28, 252, pageW - 28, 252);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Edition Date: ${dateStr}`, 28, 260);
  doc.text(`Platform Portal: ${safeAscii(appUrl)}`, pageW - 28, 260, { align: 'right' });

  // =========================================================================
  // PAGE 2: EXECUTIVE OVERVIEW & CORE ARCHITECTURE
  // =========================================================================
  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 0, pageW, 2.5, 'F');

  let y = drawSectionHeader(doc, 'Section 01', 'What Is Qubrix Quantitative Terminal?', 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  const intro = doc.splitTextToSize(
    'Qubrix (engineered by Zorted Labs) is an all-in-one quantitative crypto and multi-asset intelligence platform designed for active traders, research analysts, signal communities, and trading desks. Instead of stitching together scattered chart tabs, noisy social calls, and manual spreadsheets, Qubrix unifies market scanning, probability modeling, automated Telegram signal delivery, on-chain whale tracking, and paper-trading analytics inside a single fast terminal.',
    pageW - 32
  );
  doc.text(intro, 16, y);
  y += intro.length * 5.2 + 7;

  // Two-column problem vs solution cards
  const boxW = (pageW - 38) / 2;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(16, y, boxW, 44, 3, 3, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(16, y, boxW, 44, 3, 3, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(190, 18, 60);
  doc.text('The Problem Traders Face', 21, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  [
    '- Fragmented tools across charts, scanners, and bots',
    '- Noisy single-timeframe signals with poor risk/reward',
    '- Unverified TP/SL alerts and emotional execution',
    '- Missing real-time visibility into whale & liquidity flows',
  ].forEach((t, i) => doc.text(t, 21, y + 16 + i * 6.5));

  doc.setFillColor(240, 249, 255);
  doc.roundedRect(16 + boxW + 6, y, boxW, 44, 3, 3, 'F');
  doc.setDrawColor(125, 211, 252);
  doc.roundedRect(16 + boxW + 6, y, boxW, 44, 3, 3, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(3, 105, 161);
  doc.text('The Qubrix Advantage', 21 + boxW + 6, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  [
    '- Multi-timeframe consensus scores every setup clearly',
    '- Automated Entry, TP1, TP2, and Stop-Loss trade plans',
    '- Verified reply-threaded Telegram signal tracking',
    '- Paper trading journal & replay engine for discipline',
  ].forEach((t, i) => doc.text(t, 21 + boxW + 6, y + 16 + i * 6.5));

  y += 56;
  y = drawSectionHeader(doc, 'Section 02', 'Six Core Pillars of the Platform', y);

  const pillars = [
    [
      '1. Multi-Timeframe Consensus Engine',
      'Combines trend, momentum, volatility, and structure indicators across multiple chart intervals to rank setups with objective confluence scores.',
    ],
    [
      '2. Bull / Bear Radar & Verified Signal Plans',
      'Generates structured LONG/SHORT trade plans with exact Entry price, TP1, TP2, Stop-Loss, risk/reward ratios, and automatic outcome grading.',
    ],
    [
      '3. Automated Telegram Dispatch & Chart Cards',
      'Delivers styled trade setup cards directly to Telegram groups/channels with threaded TP1/TP2/SL hit replies, duplicate protection, and post-TP SL suppression.',
    ],
    [
      '4. Smart Money & On-Chain Intelligence',
      'Tracks order blocks, fair value gaps, liquidity sweeps, whale wallet flows, funding rates, and sentiment indices to spot institutional positioning early.',
    ],
    [
      '5. Forecasting, Backtest Replay & Paper Desk',
      'Validate hypotheses with candle-by-candle replay, forecast snapshot accuracy tracking, and simulated paper trading with realized R-multiple metrics.',
    ],
    [
      '6. Enterprise Admin, RBAC & Monetization',
      'Built-in custom subscription tiers, manual & automated payment rails, discount coupons, invite links, CRM segmentation, and SMTP marketing automation.',
    ],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: 16, right: 16 },
    head: [['Core Pillar', 'What It Delivers']],
    body: pillars,
    styles: {
      fontSize: 8.8,
      cellPadding: 4,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold',
      fontSize: 9,
    },
    columnStyles: {
      0: { cellWidth: 62, fontStyle: 'bold', textColor: [3, 105, 161] },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Who is Qubrix for
  y = (doc.lastAutoTable?.finalY || 200) + 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Who Is Qubrix Built For?', 16, y);
  y += 6;
  const personas = [
    ['Independent Traders', 'Clear entries, defined stop-losses, and automated price alerts without staring at charts all day.'],
    ['Signal Groups & Communities', 'Automated 24/7 Telegram signal broadcasting with clean TP/SL follow-up replies and zero orphan alerts.'],
    ['Research Teams & Partners', 'Shareable PDF briefs, multi-asset screening, API integrations, and partner/agency licensing tools.'],
  ];
  autoTable(doc, {
    startY: y,
    margin: { left: 16, right: 16 },
    body: personas,
    styles: { fontSize: 8.6, cellPadding: 3.5, textColor: [51, 65, 85], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [15, 23, 42] } },
  });

  // =========================================================================
  // PAGE 3: COMPLETE PLATFORM MODULES DIRECTORY
  // =========================================================================
  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 0, pageW, 2.5, 'F');

  y = drawSectionHeader(doc, 'Section 03', 'Complete Platform Modules & Capabilities', 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `All ${CANONICAL_FEATURES.length} feature-gated modules can be dynamically assigned to Free, Pro, VIP, or custom subscription packages.`,
    16,
    y
  );

  const featureRows = CANONICAL_FEATURES.map((f) => [
    safeAscii(f.label),
    safeAscii(f.category),
    safeAscii(f.description),
  ]);

  autoTable(doc, {
    startY: y + 5,
    margin: { left: 16, right: 16, bottom: 20 },
    head: [['Module / Feature', 'Category', 'Description']],
    body: featureRows,
    styles: {
      fontSize: 7.9,
      cellPadding: 2.8,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold',
      fontSize: 8.3,
    },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: 'bold', textColor: [15, 23, 42] },
      1: { cellWidth: 28, textColor: [2, 132, 199] },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // =========================================================================
  // PAGE 4: SUBSCRIPTION PACKAGES & DYNAMIC MATRIX
  // =========================================================================
  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 0, pageW, 2.5, 'F');

  y = drawSectionHeader(doc, 'Section 04', 'Subscription Plans & Feature Access', 20);

  const displayPackages: SubscriptionPackageDto[] =
    packages.length > 0
      ? packages
      : [
          {
            id: -1,
            slug: 'free',
            name: 'Free Explorer',
            tagline: 'Core market intelligence & watchlists',
            targetAudience: 'New traders',
            priceLabel: '$0/mo',
            dailyAiLimit: 5,
            sortOrder: 1,
            isActive: true,
            features: {} as any,
          },
          {
            id: -2,
            slug: 'pro',
            name: 'Pro Trader',
            tagline: 'Active signals, smart money & analytics',
            targetAudience: 'Daily traders',
            priceLabel: '$49/mo',
            dailyAiLimit: 50,
            sortOrder: 2,
            isActive: true,
            features: {} as any,
          },
          {
            id: -3,
            slug: 'vip',
            name: 'VIP Institutional',
            tagline: 'Full platform suite & desk automation',
            targetAudience: 'Funds & power desks',
            priceLabel: '$149/mo',
            dailyAiLimit: 250,
            sortOrder: 3,
            isActive: true,
            features: {} as any,
          },
        ];

  const pkgSummaryRows = displayPackages.map((pkg) => {
    const unlockedCount = Object.values(pkg.features || {}).filter(Boolean).length;
    return [
      safeAscii(pkg.name),
      safeAscii(pkg.priceLabel || 'Custom'),
      `${unlockedCount} / ${CANONICAL_FEATURES.length}`,
      `${pkg.dailyAiLimit ?? 0}/day`,
      safeAscii(pkg.tagline || pkg.targetAudience || 'Custom tier access'),
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 16, right: 16 },
    head: [['Package Tier', 'Pricing', 'Modules Unlocked', 'Daily AI Quota', 'Best For / Summary']],
    body: pkgSummaryRows,
    styles: {
      fontSize: 8.8,
      cellPadding: 4,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [2, 132, 199],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: [15, 23, 42], cellWidth: 38 },
      1: { fontStyle: 'bold', textColor: [5, 150, 105], cellWidth: 25 },
      2: { halign: 'center', cellWidth: 28 },
      3: { halign: 'center', cellWidth: 26 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  y = (doc.lastAutoTable?.finalY || 110) + 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Feature Availability Snapshot', 16, y);

  const matrixPackages = displayPackages.slice(0, 5);
  const matrixFeatures = CANONICAL_FEATURES.slice(0, 18);
  autoTable(doc, {
    startY: y + 4,
    margin: { left: 16, right: 16, bottom: 20 },
    head: [['Feature Module', ...matrixPackages.map((p) => safeAscii(p.name.slice(0, 16)))]],
    body: matrixFeatures.map((feat) => [
      safeAscii(feat.label),
      ...matrixPackages.map((pkg) => (pkg.features?.[feat.key] ? 'YES' : '-')),
    ]),
    styles: {
      fontSize: 7.8,
      cellPadding: 2.5,
      textColor: [51, 65, 85],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold',
      fontSize: 7.8,
    },
    didParseCell(hook) {
      if (hook.section === 'body' && hook.column.index > 0) {
        hook.cell.styles.halign = 'center';
        if (hook.cell.raw === 'YES') {
          hook.cell.styles.textColor = [5, 150, 105];
          hook.cell.styles.fontStyle = 'bold';
        } else {
          hook.cell.styles.textColor = [148, 163, 184];
        }
      }
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // =========================================================================
  // PAGE 5: GETTING STARTED, AUTOMATION & DISCLAIMER
  // =========================================================================
  doc.addPage();
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 0, pageW, 2.5, 'F');

  y = drawSectionHeader(doc, 'Section 05', 'Onboarding & How to Get Started', 20);

  const steps = [
    [
      'Step 1',
      'Create Your Workspace',
      `Visit ${appUrl} and register using your email or Google account. Your starter workspace unlocks live market overviews and watchlists immediately.`,
    ],
    [
      'Step 2',
      'Select a Subscription Tier',
      'Open the Packages view inside Qubrix to compare live plans, apply an invitation or discount coupon code, and activate via supported instant or manual payment rails.',
    ],
    [
      'Step 3',
      'Configure Alerts & Telegram Signals',
      'Enable price alerts, daily/weekly email digests, and automated Telegram signal dispatch so setups arrive in real time - no need to keep your laptop open.',
    ],
    [
      'Step 4',
      'Track Performance & Scale',
      'Use Paper Trading, Signal Replay, and Accuracy Grading to measure strategy discipline and upgrade tiers anytime as your trading desk grows.',
    ],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: 16, right: 16 },
    head: [['Step', 'Milestone', 'Action']],
    body: steps,
    styles: {
      fontSize: 9,
      cellPadding: 4.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 20, fontStyle: 'bold', textColor: [2, 132, 199] },
      1: { cellWidth: 46, fontStyle: 'bold', textColor: [15, 23, 42] },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Dark CTA card
  y = (doc.lastAutoTable?.finalY || 130) + 16;
  doc.setFillColor(11, 18, 32);
  doc.roundedRect(16, y, pageW - 32, 46, 4, 4, 'F');
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(0.5);
  doc.roundedRect(16, y, pageW - 32, 46, 4, 4, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(248, 250, 252);
  doc.text('Ready to Experience Qubrix?', 26, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Launch your terminal today to explore live multi-timeframe signals, whale tracking, and automated alerts.',
    26,
    y + 23
  );
  doc.setFillColor(14, 165, 233);
  doc.roundedRect(26, y + 29, 78, 10, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(safeAscii(appUrl), 65, y + 35.5, { align: 'center' });

  // Compliance & Risk Disclaimer
  y += 62;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(16, y, pageW - 32, 34, 3, 3, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(16, y, pageW - 32, 34, 3, 3, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('RISK DISCLOSURE & INFORMATIONAL NOTICE', 22, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  const disclaimer = doc.splitTextToSize(
    'Qubrix Quantitative Terminal by Zorted Labs provides quantitative market analytics, educational research tools, and automated technical alerts strictly for informational purposes. Nothing in this document or inside the platform constitutes personalized financial, investment, legal, or tax advice. Cryptocurrency and leveraged trading carry significant risk of capital loss; always apply independent judgment and strict risk management.',
    pageW - 44
  );
  doc.text(disclaimer, 22, y + 14.5);

  addPdfRunningChrome(doc, 'Platform Overview & Subscription Guide', dateStr, {
    skipCoverPage: true,
    margin: 16,
    footerNote: `${safeAscii(appUrl.replace(/^https?:\/\//i, ''))} | Informational Only`,
    watermarkSubtitle: 'PLATFORM ARCHITECTURE & OVERVIEW',
  });

  const arrayBuffer = doc.output('arraybuffer');
  const buffer = Buffer.from(arrayBuffer);
  const meta: QubrixPdfMeta = {
    generatedAt: new Date().toISOString(),
    packageCount: displayPackages.length,
    featureCount: CANONICAL_FEATURES.length,
    byteSize: buffer.length,
    filename: `Qubrix-Platform-Overview-${dateStr}.pdf`,
  };

  cachedPdf = { buffer, meta, expiresAt: Date.now() + 5 * 60_000 };
  return { buffer, meta };
}
