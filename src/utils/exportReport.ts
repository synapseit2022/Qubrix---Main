import { GState, jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type ExcelJS from 'exceljs';
import { FullCoinAnalysis } from '../../server/quant/scanner.ts';
import {
  BullBearAccuracyReport,
  BullBearCallRecord,
  CoinPredictionDigest,
  CoinSummaryQuant,
  DailyPredictionMatrixCell,
  DailyPredictionMatrixReport,
  GlobalMarketOverview,
  GoalAccuracyCoinDetailBundle,
  GoalAccuracyDetailedReportPayload,
  HorizonForecast,
  StructuredAiReport,
} from '../types/quant.ts';
import { formatCompactUsd, formatPct, formatPrice } from './format.ts';
import { getDisplaySignal } from './signalMode.ts';
import type { AlphaLongCandidate } from './alphaLongClassifier.ts';

export const COMPANY_NAME = 'Qubrix by Zorted Labs';
export const BRAND_SHORT = 'QUBRIX';
export const BRAND_SUB = 'BY ZORTED LABS';

type RgbColor = [number, number, number];

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadMarkdownReport(filename: string, markdown: string) {
  triggerDownload(filename, markdown, 'text/markdown;charset=utf-8');
}

export function downloadJsonFile(filename: string, data: unknown) {
  triggerDownload(filename, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
}

export function downloadCsvFile(filename: string, csv: string) {
  triggerDownload(filename, csv, 'text/csv;charset=utf-8');
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const rec = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return rec.lastAutoTable?.finalY ?? fallbackY;
}

function sanitizePdfText(text: string | null | undefined): string {
  if (!text) return '—';
  // jsPDF standard Helvetica handles Latin-1; normalize common unicode symbols so spacing never breaks
  return text
    .replace(/→/g, '->')
    .replace(/•/g, '-')
    .replace(/–|—/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=');
}

function drawVectorPolygon(
  doc: jsPDF,
  points: Array<[number, number]>,
  style: 'F' | 'S' | 'FD' = 'S',
  closed = true
) {
  if (points.length < 2) return;
  const segs: Array<[number, number]> = [];
  for (let i = 1; i < points.length; i++) {
    segs.push([points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]]);
  }
  doc.lines(segs, points[0][0], points[0][1], [1, 1], style, closed);
}

/**
 * Vector renderer matching official QubrixLogo.tsx (hexagonal 3D Q + 3 candlesticks + Q tail).
 */
function drawQubrixVectorLogo(
  doc: jsPDF,
  x: number,
  y: number,
  size: number,
  mode: 'masthead' | 'mini' | 'watermark'
) {
  const s = size / 120;
  const px = (vx: number) => x + vx * s;
  const py = (vy: number) => y + vy * s;
  const pt = (vx: number, vy: number): [number, number] => [px(vx), py(vy)];

  const cavity: Array<[number, number]> = [pt(60, 26), pt(85, 41), pt(85, 73), pt(60, 88), pt(35, 73), pt(35, 41)];
  const leftWall: Array<[number, number]> = [pt(60, 11), pt(21, 33.5), pt(21, 80.5), pt(37, 72.8), pt(37, 42.8), pt(60, 29.2)];
  const botLeft: Array<[number, number]> = [pt(21, 80.5), pt(60, 103), pt(60, 86.2), pt(37, 72.8)];
  const botRight: Array<[number, number]> = [pt(60, 103), pt(81, 90.8), pt(72, 78.2), pt(60, 86.2)];
  const rightWall: Array<[number, number]> = [pt(60, 11), pt(99, 33.5), pt(99, 77.5), pt(85.5, 69.5), pt(83, 51.5), pt(69.5, 55.5), pt(82.5, 42.8), pt(60, 29.2)];
  const tailRibbon: Array<[number, number]> = [pt(58, 72), pt(76, 65), pt(103.5, 96.5), pt(82.5, 96.5), pt(64, 74)];

  doc.setLineCap('round');
  doc.setLineJoin('round');

  if (mode === 'masthead') {
    doc.setFillColor(7, 9, 27);
    doc.setDrawColor(124, 58, 237);
    doc.setLineWidth(0.3);
    doc.roundedRect(x - 1.2, y - 1.2, size + 2.4, size + 2.4, 2.2, 2.2, 'FD');

    doc.setFillColor(5, 8, 23);
    drawVectorPolygon(doc, cavity, 'F', true);

    doc.setDrawColor(45, 212, 191);
    doc.setLineWidth(Math.max(0.28, 1.8 * s));
    doc.line(px(47.5), py(47), px(47.5), py(75));
    doc.setFillColor(20, 184, 166);
    doc.rect(px(44.2), py(54), 6.6 * s, 14.5 * s, 'F');

    doc.setDrawColor(192, 132, 252);
    doc.line(px(60), py(39), px(60), py(70));
    doc.setFillColor(168, 85, 247);
    doc.rect(px(56.7), py(46), 6.6 * s, 17.5 * s, 'F');

    doc.setDrawColor(52, 211, 153);
    doc.line(px(72.5), py(33), px(72.5), py(63));
    doc.setFillColor(16, 185, 129);
    doc.rect(px(69.2), py(40), 6.6 * s, 17 * s, 'F');

    doc.setFillColor(192, 38, 211);
    drawVectorPolygon(doc, leftWall, 'F', true);
    doc.setFillColor(124, 58, 237);
    drawVectorPolygon(doc, botLeft, 'F', true);
    doc.setFillColor(37, 99, 235);
    drawVectorPolygon(doc, botRight, 'F', true);
    doc.setFillColor(56, 189, 248);
    drawVectorPolygon(doc, rightWall, 'F', true);
    doc.setFillColor(165, 243, 252);
    drawVectorPolygon(doc, tailRibbon, 'F', true);

    doc.setFillColor(255, 255, 255);
    doc.circle(px(97), py(29.5), Math.max(0.35, 2.2 * s), 'F');
  } else if (mode === 'mini') {
    doc.setFillColor(124, 58, 237);
    drawVectorPolygon(doc, leftWall, 'F', true);
    doc.setFillColor(37, 99, 235);
    drawVectorPolygon(doc, botLeft, 'F', true);
    doc.setFillColor(14, 165, 233);
    drawVectorPolygon(doc, rightWall, 'F', true);
    doc.setFillColor(56, 189, 248);
    drawVectorPolygon(doc, tailRibbon, 'F', true);

    doc.setFillColor(20, 184, 166);
    doc.rect(px(44.2), py(54), 6.6 * s, 14.5 * s, 'F');
    doc.setFillColor(168, 85, 247);
    doc.rect(px(56.7), py(46), 6.6 * s, 17.5 * s, 'F');
    doc.setFillColor(16, 185, 129);
    doc.rect(px(69.2), py(40), 6.6 * s, 17 * s, 'F');
  } else {
    doc.setDrawColor(124, 58, 237);
    doc.setLineWidth(Math.max(0.45, 2.2 * s));
    drawVectorPolygon(doc, leftWall, 'S', true);
    doc.setDrawColor(56, 189, 248);
    drawVectorPolygon(doc, rightWall, 'S', true);
    drawVectorPolygon(doc, tailRibbon, 'S', true);
    doc.setFillColor(20, 184, 166);
    doc.rect(px(44.2), py(54), 6.6 * s, 14.5 * s, 'F');
    doc.setFillColor(168, 85, 247);
    doc.rect(px(56.7), py(46), 6.6 * s, 17.5 * s, 'F');
    doc.setFillColor(16, 185, 129);
    doc.rect(px(69.2), py(40), 6.6 * s, 17 * s, 'F');
  }

  doc.setLineCap('butt');
  doc.setLineJoin('miter');
}

function drawPageWatermark(doc: jsPDF, pageWidth: number, pageHeight: number, pageNum: number) {
  doc.saveGraphicsState();
  try {
    // Both opacity (ca = fill) and stroke-opacity (CA = stroke) must be set in jsPDF
    // so vector polygon outlines are rendered at true low opacity instead of 100% solid.
    doc.setGState(new GState({ opacity: 0.04, 'stroke-opacity': 0.04 }));

    // Centerpiece Quantum-Q Cube vector emblem watermark
    const logoSize = 86;
    const logoX = pageWidth / 2 - logoSize / 2;
    const logoY = pageHeight / 2 - logoSize / 2 - 10;
    drawQubrixVectorLogo(doc, logoX, logoY, logoSize, 'watermark');

    // Diagonal institutional seal typography across page
    doc.setGState(new GState({ opacity: 0.03, 'stroke-opacity': 0.03 }));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(30);
    doc.setTextColor(30, 41, 59);
    doc.text('QUBRIX  -  ZORTED LABS', pageWidth / 2, pageHeight / 2 + 42, {
      align: 'center',
      angle: 26,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text('QUANTITATIVE INTELLIGENCE ARCHIVE', pageWidth / 2 + 6, pageHeight / 2 + 52, {
      align: 'center',
      angle: 26,
    });

    // Corner precision registration ticks on interior pages
    if (pageNum > 1) {
      doc.setGState(new GState({ opacity: 0.1, 'stroke-opacity': 0.1 }));
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.25);
      // Top-left & top-right corner ticks
      doc.line(9, 15, 12, 15);
      doc.line(9, 15, 9, 18);
      doc.line(pageWidth - 9, 15, pageWidth - 12, 15);
      doc.line(pageWidth - 9, 15, pageWidth - 9, 18);
    }
  } finally {
    doc.restoreGraphicsState();
  }
}

interface ReportMastheadConfig {
  badgeLabel: string;
  statusTag: string;
  title: string;
  metadataItems: string[];
  accentStops: [RgbColor, RgbColor, RgbColor];
}

/**
 * Architectural Obsidian Masthead with faceted dark prism geometry, Qubrix vector logo,
 * dual stamp badges, crisp title, and segmented metadata strip.
 */
function drawReportMasthead(doc: jsPDF, config: ReportMastheadConfig): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const bannerH = 38;

  // Deep obsidian canvas
  doc.setFillColor(8, 13, 24);
  doc.rect(0, 0, pageWidth, bannerH, 'F');

  // Architectural geometric prism facets on right flank (echoing Qubrix cube geometry)
  doc.setFillColor(12, 20, 36);
  drawVectorPolygon(
    doc,
    [
      [pageWidth * 0.56, 0],
      [pageWidth, 0],
      [pageWidth, bannerH],
      [pageWidth * 0.48, bannerH],
    ],
    'F',
    true
  );
  doc.setFillColor(16, 26, 46);
  drawVectorPolygon(
    doc,
    [
      [pageWidth * 0.72, 0],
      [pageWidth, 0],
      [pageWidth, bannerH * 0.74],
      [pageWidth * 0.64, bannerH * 0.45],
    ],
    'F',
    true
  );
  doc.setDrawColor(30, 48, 80);
  doc.setLineWidth(0.25);
  doc.line(pageWidth * 0.56, 0, pageWidth * 0.48, bannerH);
  doc.line(pageWidth * 0.72, 0, pageWidth * 0.64, bannerH * 0.45);
  doc.line(pageWidth * 0.64, bannerH * 0.45, pageWidth, bannerH * 0.74);

  // Subtle decorative lattice node on far right prism intersection
  doc.setFillColor(config.accentStops[0][0], config.accentStops[0][1], config.accentStops[0][2]);
  doc.circle(pageWidth * 0.64, bannerH * 0.45, 0.7, 'F');

  // Vector Qubrix Emblem on left
  drawQubrixVectorLogo(doc, 14, 6.2, 13.8, 'masthead');

  // Brand lockup right of emblem
  const brandX = 32;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(56, 189, 248);
  doc.text(BRAND_SHORT, brandX, 11.4);
  const shortWidth = doc.getTextWidth(BRAND_SHORT);

  doc.setFillColor(16, 185, 129);
  doc.circle(brandX + shortWidth + 2.6, 10.1, 0.65, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(165, 180, 252);
  doc.text(BRAND_SUB, brandX + shortWidth + 5.2, 11.4);

  // Top-right classification stamp & telemetry tag
  doc.setFillColor(18, 28, 48);
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.25);
  doc.roundedRect(pageWidth - 70, 5.4, 56, 6.5, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(226, 232, 240);
  doc.text(sanitizePdfText(config.badgeLabel), pageWidth - 42, 9.7, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.3);
  doc.setTextColor(52, 211, 153);
  doc.text(sanitizePdfText(config.statusTag), pageWidth - 14, 15.8, { align: 'right' });

  // Report main title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.2);
  doc.setTextColor(248, 250, 252);
  doc.text(sanitizePdfText(config.title), brandX, 19.6);

  // Structured bottom metadata strip
  doc.setFillColor(13, 21, 37);
  doc.setDrawColor(30, 41, 59);
  doc.roundedRect(14, 24.8, pageWidth - 28, 8.6, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  const metaJoined = sanitizePdfText(config.metadataItems.join('   |   '));
  doc.text(metaJoined, 17.5, 30.3);

  // Tri-tone accent bottom rule
  const [c1, c2, c3] = config.accentStops;
  doc.setFillColor(c1[0], c1[1], c1[2]);
  doc.rect(0, bannerH, pageWidth * 0.36, 1.4, 'F');
  doc.setFillColor(c2[0], c2[1], c2[2]);
  doc.rect(pageWidth * 0.36, bannerH, pageWidth * 0.34, 1.4, 'F');
  doc.setFillColor(c3[0], c3[1], c3[2]);
  doc.rect(pageWidth * 0.7, bannerH, pageWidth * 0.3, 1.4, 'F');

  return bannerH + 7;
}

interface KpiCardSpec {
  eyebrow: string;
  value: string;
  sub: string;
  accent: RgbColor;
  subColor: RgbColor;
}

function drawKpiCardGrid(doc: jsPDF, cards: KpiCardSpec[], y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const gap = 3.5;
  const cardW = (pageWidth - margin * 2 - gap * (cards.length - 1)) / cards.length;
  const cardH = 23;

  cards.forEach((card, idx) => {
    const x = margin + idx * (cardW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, cardW, cardH, 1.8, 1.8, 'FD');

    // Top accent bar inside card
    doc.setFillColor(card.accent[0], card.accent[1], card.accent[2]);
    doc.rect(x, y, cardW, 1.4, 'F');

    // Subtle top-right index tag (01..04)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(148, 163, 184);
    doc.text(`0${idx + 1}`, x + cardW - 2.6, y + 5.6, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(card.eyebrow, x + 3.2, y + 5.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.4);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(card.value), x + 3.2, y + 13.0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(card.subColor[0], card.subColor[1], card.subColor[2]);
    doc.text(sanitizePdfText(card.sub), x + 3.2, y + 18.8);
  });

  return y + cardH + 6;
}

function addPdfRunningChrome(doc: jsPDF, runningTitle: string, generatedStr: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);

    // Subtle per-page vector logo + diagonal typography watermark
    drawPageWatermark(doc, pageWidth, pageHeight, i);

    // Running header on pages 2+ with mini Qubrix emblem
    if (i > 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(0, 0, pageWidth, 12.5, 'F');
      doc.setFillColor(14, 165, 233);
      doc.rect(14, 12.2, 26, 0.55, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(40, 12.45, pageWidth - 14, 12.45);

      drawQubrixVectorLogo(doc, 14, 3.6, 5.2, 'mini');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${BRAND_SHORT}  |  ${BRAND_SUB}`, 21, 7.6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizePdfText(runningTitle), pageWidth - 14, 7.6, { align: 'right' });
    }

    // Precision verification footer on every page
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, pageHeight - 13.5, pageWidth - 14, pageHeight - 13.5);
    doc.setFillColor(14, 165, 233);
    doc.rect(14, pageHeight - 13.6, 18, 0.5, 'F');

    doc.setFillColor(16, 185, 129);
    doc.circle(15.2, pageHeight - 8.7, 0.75, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(COMPANY_NAME, 17.6, pageHeight - 7.9);
    const companyWidth = doc.getTextWidth(COMPANY_NAME);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(`  ·  Probabilistic quantitative intelligence, not financial advice  ·  ${generatedStr}`),
      17.6 + companyWidth + 1.5,
      pageHeight - 7.9
    );

    // Dark-pill page counter
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(pageWidth - 34, pageHeight - 11.4, 20, 5.2, 1.1, 1.1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(241, 245, 249);
    doc.text(`Page ${i}/${pageCount}`, pageWidth - 24, pageHeight - 7.9, { align: 'center' });
  }
}

function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 18) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

function drawSectionHeading(doc: jsPDF, num: string, title: string, y: number): number {
  const nextY = ensureSpace(doc, y, 14);
  const pageWidth = doc.internal.pageSize.getWidth();

  // Dark obsidian tag with cyan accent tip
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(14, nextY - 4.3, 8, 5.4, 1, 1, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(14, nextY - 4.3, 1.4, 5.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(56, 189, 248);
  doc.text(num, 18.6, nextY - 0.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.6);
  doc.setTextColor(15, 23, 42);
  doc.text(title.toUpperCase(), 24.5, nextY - 0.3);

  doc.setFillColor(14, 165, 233);
  doc.rect(14, nextY + 2.3, 28, 0.55, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(42, nextY + 2.6, pageWidth - 14, nextY + 2.6);
  doc.setLineWidth(0.2);
  return nextY + 7.6;
}

function drawExecutiveKpiStrip(
  doc: jsPDF,
  analysis: FullCoinAnalysis,
  y: number
): number {
  const f24 = analysis.forecasts.find((f) => f.horizon === '24h');
  const changeUp = analysis.asset.change24hPct >= 0;

  return drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'SPOT PRICE',
        value: formatPrice(analysis.asset.currentPrice),
        sub: `${formatPct(analysis.asset.change24hPct)} (24H)`,
        accent: [14, 165, 233],
        subColor: changeUp ? [5, 150, 105] : [225, 29, 72],
      },
      {
        eyebrow: 'COMPOSITE SIGNAL',
        value: `${analysis.signal.score}/100`,
        sub: analysis.signal.label.toUpperCase(),
        accent:
          analysis.signal.score >= 60
            ? [16, 185, 129]
            : analysis.signal.score <= 40
              ? [244, 63, 94]
              : [245, 158, 11],
        subColor:
          analysis.signal.score >= 60
            ? [5, 150, 105]
            : analysis.signal.score <= 40
              ? [225, 29, 72]
              : [180, 83, 9],
      },
      {
        eyebrow: '24H ML FORECAST',
        value: f24 ? formatPrice(f24.predictedPrice) : '—',
        sub: f24 ? `${formatPct(f24.expectedChangePct)} · ${f24.confidence}% Conf` : 'No data',
        accent: [99, 102, 241],
        subColor: f24 && f24.expectedChangePct >= 0 ? [5, 150, 105] : [225, 29, 72],
      },
      {
        eyebrow: 'MARKET & FLOW',
        value: formatCompactUsd(analysis.asset.marketCap),
        sub: `OI: ${formatCompactUsd(analysis.derivatives.openInterestUsd)}`,
        accent: [71, 85, 105],
        subColor: [71, 85, 105],
      },
    ],
    y
  );
}

function drawExecutiveThesisBox(doc: jsPDF, analysis: FullCoinAnalysis, y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxWidth = pageWidth - 36;
  const bullets = [
    ...analysis.signal.reasoning.slice(0, 3),
    `SMC Regime: ${analysis.smc.currentBias} bias inside ${analysis.smc.dealingRange.currentZone} zone (${analysis.smc.dealingRange.positionPct.toFixed(0)}% of dealing range).`,
    `Derivatives (${analysis.derivatives.exchangeSource}): Funding ${analysis.derivatives.fundingRatePct ?? '—'}% · L/S ${analysis.derivatives.longShortRatio ?? '—'} · ${analysis.derivatives.marketRegimes.join(', ')}.`,
  ].map((b) => `- ${sanitizePdfText(b)}`);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const wrappedLines = bullets.flatMap((b) => doc.splitTextToSize(b, maxWidth) as string[]);
  const boxH = 21 + wrappedLines.length * 4.0;
  const curY = ensureSpace(doc, y, boxH + 4);

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, curY, pageWidth - 28, boxH, 1.5, 1.5, 'FD');

  // Left vertical accent stripe
  doc.setFillColor(79, 70, 229);
  doc.rect(14, curY, 1.8, boxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(55, 48, 163);
  doc.text('QUANTITATIVE EXECUTIVE SNAPSHOT & SIGNAL DRIVERS', 19, curY + 5.6);

  // Right-side conviction badge
  const convLabel = `${(analysis.signal.conviction ?? 'Moderate').toUpperCase()} CONVICTION`;
  doc.setFillColor(224, 231, 255);
  doc.roundedRect(pageWidth - 52, curY + 2.4, 34, 4.8, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(55, 48, 163);
  doc.text(convLabel, pageWidth - 35, curY + 5.7, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  let textY = curY + 10.2;
  for (const line of wrappedLines) {
    doc.text(line, 19, textY);
    textY += 4.0;
  }

  // Dealing Range Position Visual Gauge
  const gaugeY = curY + boxH - 7.5;
  const gaugeX = 48;
  const gaugeW = pageWidth - 88;
  const posPct = Math.max(0, Math.min(100, analysis.smc.dealingRange.positionPct));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(71, 85, 105);
  doc.text('DEALING RANGE:', 19, gaugeY + 2.3);

  doc.setFillColor(226, 232, 240);
  doc.roundedRect(gaugeX, gaugeY, gaugeW, 2.8, 1, 1, 'F');
  // Discount (left 35%) and Premium (right 35%) shading
  doc.setFillColor(16, 185, 129);
  doc.rect(gaugeX, gaugeY, gaugeW * 0.35, 2.8, 'F');
  doc.setFillColor(244, 63, 94);
  doc.rect(gaugeX + gaugeW * 0.65, gaugeY, gaugeW * 0.35, 2.8, 'F');

  // Equilibrium center tick & spot position marker
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.35);
  doc.line(gaugeX + gaugeW * 0.5, gaugeY - 0.8, gaugeX + gaugeW * 0.5, gaugeY + 3.6);

  const markerX = gaugeX + (posPct / 100) * gaugeW;
  doc.setFillColor(15, 23, 42);
  doc.circle(markerX, gaugeY + 1.4, 1.9, 'F');
  doc.setFillColor(56, 189, 248);
  doc.circle(markerX, gaugeY + 1.4, 0.9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    sanitizePdfText(`${posPct.toFixed(0)}% (${analysis.smc.dealingRange.currentZone})`),
    pageWidth - 18,
    gaugeY + 2.3,
    { align: 'right' }
  );

  return curY + boxH + 6;
}

function drawProbabilityStrip(doc: jsPDF, forecasts: HorizonForecast[], y: number): number {
  const targetHorizons = ['1h', '2h', '6h', '24h', '7d', '30d'];
  const selected = targetHorizons
    .map((h) => forecasts.find((f) => f.horizon === h))
    .filter((f): f is HorizonForecast => Boolean(f));

  if (selected.length === 0) return y;

  const boxH = 13 + selected.length * 6.4;
  const curY = ensureSpace(doc, y, boxH + 4);
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, curY, pageWidth - 28, boxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('KEY HORIZON PROBABILITY SPECTRUM (BULLISH / NEUTRAL / BEARISH)', 18, curY + 5.6);

  // Legend
  doc.setFillColor(16, 185, 129);
  doc.rect(pageWidth - 78, curY + 3.2, 3, 3, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text('Bullish', pageWidth - 73.5, curY + 5.6);

  doc.setFillColor(148, 163, 184);
  doc.rect(pageWidth - 58, curY + 3.2, 3, 3, 'F');
  doc.text('Neutral', pageWidth - 53.5, curY + 5.6);

  doc.setFillColor(244, 63, 94);
  doc.rect(pageWidth - 37, curY + 3.2, 3, 3, 'F');
  doc.text('Bearish', pageWidth - 32.5, curY + 5.6);

  const barX = 36;
  const barW = pageWidth - 96;
  let rowY = curY + 10.2;

  for (const f of selected) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(30, 41, 59);
    doc.text(f.horizon.toUpperCase(), 18, rowY + 2.8);

    const total = Math.max(1, f.bullishProb + f.neutralProb + f.bearishProb);
    const bullW = (f.bullishProb / total) * barW;
    const neutW = (f.neutralProb / total) * barW;
    const bearW = Math.max(0, barW - bullW - neutW);

    if (bullW > 0) {
      doc.setFillColor(16, 185, 129);
      doc.rect(barX, rowY, bullW, 3.6, 'F');
    }
    if (neutW > 0) {
      doc.setFillColor(148, 163, 184);
      doc.rect(barX + bullW, rowY, neutW, 3.6, 'F');
    }
    if (bearW > 0) {
      doc.setFillColor(244, 63, 94);
      doc.rect(barX + bullW + neutW, rowY, bearW, 3.6, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `${f.bullishProb}% / ${f.neutralProb}% / ${f.bearishProb}%  (${formatPct(f.expectedChangePct)})`,
      pageWidth - 18,
      rowY + 2.8,
      { align: 'right' }
    );
    rowY += 6.2;
  }

  return curY + boxH + 7;
}

function drawAiArticleBlock(doc: jsPDF, label: string, body: string, y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxWidth = pageWidth - 34;
  const cleanBody = sanitizePdfText(body);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  const lines = doc.splitTextToSize(cleanBody || '—', maxWidth) as string[];
  let curY = ensureSpace(doc, y, Math.min(24, 10 + lines.length * 4.1));

  // Section sub-bar
  doc.setFillColor(14, 165, 233);
  doc.rect(14, curY - 3.3, 1.5, 4.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(label), 18, curY);
  curY += 4.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  for (const line of lines) {
    curY = ensureSpace(doc, curY, 6);
    doc.text(line, 18, curY);
    curY += 4.1;
  }
  return curY + 3.2;
}

function getDirectionalColor(text: string): [number, number, number] | null {
  const lower = text.toLowerCase();
  if (lower.includes('bullish') || lower.startsWith('+') || lower.includes('strong buy') || lower === 'buy') {
    return [5, 150, 105];
  }
  if (lower.includes('bearish') || lower.startsWith('-') || lower.includes('strong sell') || lower === 'sell') {
    return [225, 29, 72];
  }
  return null;
}

function drawConsensusPlanBox(doc: jsPDF, analysis: FullCoinAnalysis, y: number): number {
  const cp = analysis.consensusPlan;
  const f24 = analysis.forecasts.find((f) => f.horizon === '24h') ?? analysis.forecasts[0];
  const pi = f24?.priceIdea;
  if (!cp && !pi) return y;

  const pageWidth = doc.internal.pageSize.getWidth();
  const actionLabel = cp
    ? `${cp.action} (${cp.alignedTimeframes}/${cp.totalTimeframes} TFs)`
    : (pi?.bias ?? 'Neutral').toUpperCase();
  const entryZoneStr = cp
    ? `${formatPrice(cp.entryZoneLow)} - ${formatPrice(cp.entryZoneHigh)}`
    : `${formatPrice(pi!.entryZoneLow)} - ${formatPrice(pi!.entryZoneHigh)}`;
  const slPrice = cp ? cp.stopLoss : pi!.stopLoss;
  const tp1Price = cp ? cp.takeProfit1 : pi!.takeProfit1;
  const tp2Price = cp ? cp.takeProfit2 : pi!.takeProfit2;
  const rr1 = cp ? cp.riskReward1 : pi!.riskRewardRatio;
  const rr2 = cp ? cp.riskReward2 : Number((pi!.riskRewardRatio * 1.55).toFixed(2));
  const oddsStr = cp
    ? `${cp.tp1HitProbPct}% TP1 Odds · ${cp.confidencePct}% Conf`
    : pi?.tp1HitProbPct != null
      ? `${pi.tp1HitProbPct}% TP1 Odds`
      : 'Quantitative Reference';
  const noteStr = sanitizePdfText(
    cp?.validUntilCondition || cp?.headline || pi?.rationale || 'MTF consensus setup anchored to live price & VPVR.'
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  const noteLines = doc.splitTextToSize(noteStr, pageWidth - 36) as string[];
  const boxH = 26 + noteLines.length * 3.6;
  const curY = ensureSpace(doc, y, boxH + 4);

  const isBear = actionLabel.includes('SHORT');
  const isBull = actionLabel.includes('LONG');
  const stripeRgb: RgbColor = isBear ? [225, 29, 72] : isBull ? [16, 185, 129] : [245, 158, 11];

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, curY, pageWidth - 28, boxH, 1.5, 1.5, 'FD');
  doc.setFillColor(stripeRgb[0], stripeRgb[1], stripeRgb[2]);
  doc.rect(14, curY, 1.8, boxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('UNIFIED MTF CONSENSUS TRADE PLAN (ENTRY / SL / TP1 / TP2)', 19, curY + 5.6);

  doc.setTextColor(stripeRgb[0], stripeRgb[1], stripeRgb[2]);
  doc.text(sanitizePdfText(`${actionLabel} · ${oddsStr}`), pageWidth - 18, curY + 5.6, { align: 'right' });

  const colW = (pageWidth - 38) / 5;
  const metrics = [
    { label: 'ENTRY ZONE', val: entryZoneStr, color: [15, 23, 42] as RgbColor },
    { label: 'STOP LOSS (SL)', val: formatPrice(slPrice), color: [225, 29, 72] as RgbColor },
    { label: 'PRIMARY TP1', val: formatPrice(tp1Price), color: [5, 150, 105] as RgbColor },
    { label: 'STRETCH TP2', val: formatPrice(tp2Price), color: [4, 120, 87] as RgbColor },
    { label: 'RISK / REWARD', val: `${rr1}:1 / ${rr2}:1`, color: [3, 105, 161] as RgbColor },
  ];

  metrics.forEach((m, idx) => {
    const mx = 19 + idx * colW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    doc.text(m.label, mx, curY + 11.4);

    doc.setFontSize(8.1);
    doc.setTextColor(m.color[0], m.color[1], m.color[2]);
    doc.text(sanitizePdfText(m.val), mx, curY + 16.0);
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  let ny = curY + 21.8;
  for (const line of noteLines) {
    doc.text(line, 19, ny);
    ny += 3.6;
  }

  return curY + boxH + 6;
}

export function downloadCoinReportPdf(
  analysis: FullCoinAnalysis,
  aiReport: StructuredAiReport | null,
  aiMeta: {
    provider: string;
    modelName: string;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
  } | null
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedStr = new Date().toLocaleString();

  let y = drawReportMasthead(doc, {
    badgeLabel: 'QUANTITATIVE RESEARCH NOTE',
    statusTag: aiReport ? 'QUANT + AI SYNTHESIS' : '0 AI TOKENS · QUANT ONLY',
    title: `${analysis.asset.name} (${analysis.asset.primaryPair})`,
    metadataItems: [
      `TF: ${analysis.timeframe.toUpperCase()}`,
      `Feed: ${analysis.candleSource}`,
      `24H Vol: ${formatCompactUsd(analysis.asset.volume24h)}`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [14, 165, 233],
      [99, 102, 241],
      [16, 185, 129],
    ],
  });
  y = drawExecutiveKpiStrip(doc, analysis, y);
  y = drawExecutiveThesisBox(doc, analysis, y);
  y = drawConsensusPlanBox(doc, analysis, y);

  // 1. Multi-Timeframe Confluence
  if (analysis.multiTimeframeConfluence?.length) {
    y = drawSectionHeading(doc, '01', 'Multi-Timeframe Trend & Structure Confluence', y);
    autoTable(doc, {
      startY: y,
      margin: { top: 18, bottom: 18, left: 14, right: 14 },
      styles: {
        fontSize: 7.8,
        cellPadding: 2.3,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [241, 245, 249],
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      head: [['TF', 'Trend', 'EMA 20/50', 'Supertrend', 'SMC Bias', 'RSI(14)', 'Nearest Sup', 'Nearest Res']],
      body: analysis.multiTimeframeConfluence.map((m) => [
        m.timeframe.toUpperCase(),
        m.trend,
        m.emaAlignment,
        m.supertrend,
        m.smcBias,
        m.rsi14 !== null ? String(m.rsi14) : '—',
        formatPrice(m.nearestSupport),
        formatPrice(m.nearestResistance),
      ]),
      didParseCell: (data) => {
        if (data.section === 'body' && [1, 2, 3, 4].includes(data.column.index)) {
          const color = getDirectionalColor(String(data.cell.raw ?? ''));
          if (color) {
            data.cell.styles.textColor = color;
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });
    y = getLastTableY(doc, y) + 7;
  }

  // 2. All-Timeframe Forecasts + Probability Spectrum
  y = drawSectionHeading(doc, '02', 'All-Timeframe ML Forecasts & Calibrated Price Ideas (15m - 30d)', y);
  y = drawProbabilityStrip(doc, analysis.forecasts, y);

  autoTable(doc, {
    startY: y,
    margin: { top: 18, bottom: 18, left: 14, right: 14 },
    styles: {
      fontSize: 7.1,
      cellPadding: 2.0,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [241, 245, 249],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    head: [
      ['Horizon', 'Bias', 'Predicted', 'Exp %', 'Entry Zone', 'Stop Loss', 'TP1', 'TP2', 'R:R', 'TP1 Odds', 'Bull/Neut/Bear', 'Conf'],
    ],
    body: analysis.forecasts.map((f) => {
      const pi = f.priceIdea;
      const entryStr = pi
        ? `${formatPrice(pi.entryZoneLow)} - ${formatPrice(pi.entryZoneHigh)}`
        : formatPrice(f.currentPrice);
      const slStr = pi ? formatPrice(pi.stopLoss) : formatPrice(f.bearishTarget);
      const tp1Str = pi ? formatPrice(pi.takeProfit1) : formatPrice(f.predictedPrice);
      const tp2Str = pi ? formatPrice(pi.takeProfit2) : formatPrice(f.bullishTarget);
      return [
        f.horizon.toUpperCase(),
        pi?.bias ?? 'Neutral',
        formatPrice(f.predictedPrice),
        formatPct(f.expectedChangePct),
        entryStr,
        slStr,
        tp1Str,
        tp2Str,
        pi ? `${pi.riskRewardRatio}:1` : '—',
        pi?.tp1HitProbPct != null ? `${pi.tp1HitProbPct}%` : '—',
        `${f.bullishProb}/${f.neutralProb}/${f.bearishProb}%`,
        `${f.confidence}%`,
      ];
    }),
    didParseCell: (data) => {
      if (data.section === 'body' && (data.column.index === 1 || data.column.index === 3)) {
        const color = getDirectionalColor(String(data.cell.raw ?? ''));
        if (color) {
          data.cell.styles.textColor = color;
          data.cell.styles.fontStyle = 'bold';
        }
      }
      if (data.section === 'body' && data.column.index === 0) {
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });
  y = getLastTableY(doc, y) + 7;

  // 3. Technical, SMC & Derivatives Telemetry
  y = drawSectionHeading(doc, '03', 'Technical, Smart Money & Derivatives Telemetry', y);
  autoTable(doc, {
    startY: y,
    margin: { top: 18, bottom: 18, left: 14, right: 14 },
    styles: {
      fontSize: 7.6,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [241, 245, 249],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 56, fontStyle: 'bold', textColor: [15, 23, 42] } },
    head: [['Module / Indicator', 'Quantitative Reading']],
    body: [
      [
        'Market Regime & Conviction',
        `${analysis.indicators.regime} · Signal: ${analysis.signal.label} (${analysis.signal.score}/100, ${analysis.signal.conviction ?? 'Moderate'} Conviction)`,
      ],
      [
        'HMA (20) & Choppiness (14)',
        `HMA(20): ${formatPrice(analysis.indicators.trend.hma20)} (${formatPct(analysis.indicators.trend.hmaSlopePct)}) · CHOP(14): ${analysis.indicators.trend.chop14?.toFixed(1) ?? '—'} · Ichimoku: ${analysis.indicators.trend.ichimoku.cloudBias}`,
      ],
      [
        'Moving Averages (SMA 20/50/200)',
        `${formatPrice(analysis.indicators.trend.sma20)} / ${formatPrice(analysis.indicators.trend.sma50)} / ${formatPrice(analysis.indicators.trend.sma200)}`,
      ],
      [
        'EMAs (9 / 20 / 50) & Supertrend',
        `${formatPrice(analysis.indicators.trend.ema9)} / ${formatPrice(analysis.indicators.trend.ema20)} / ${formatPrice(analysis.indicators.trend.ema50)} · Supertrend: ${analysis.indicators.trend.supertrend.direction}`,
      ],
      [
        'Momentum & Divergence',
        `RSI ${analysis.indicators.momentum.rsi7?.toFixed(1) ?? '—'}/${analysis.indicators.momentum.rsi14?.toFixed(1) ?? '—'}/${analysis.indicators.momentum.rsi21?.toFixed(1) ?? '—'} (Div: ${analysis.indicators.momentum.rsiDivergence}) · Fisher: ${analysis.indicators.momentum.fisherTransform?.toFixed(2) ?? '—'} · TRIX(15): ${analysis.indicators.momentum.trix15?.toFixed(3) ?? '—'}% · MACD: ${analysis.indicators.trend.macd.crossover} · ADX: ${analysis.indicators.trend.adx.adx?.toFixed(1) ?? '—'}`,
      ],
      [
        'Volatility, Squeeze & Flow',
        `TTM Squeeze: ${analysis.indicators.volatility.ttmSqueeze ? 'ACTIVE' : 'Off'} · Z-Score(20): ${analysis.indicators.volatility.zScore20?.toFixed(2) ?? '—'} · ATR(14): ${formatPrice(analysis.indicators.volatility.atr14)} (${analysis.indicators.volatility.atrPct?.toFixed(2) ?? '—'}%) · VWAP: ${formatPrice(analysis.indicators.volume.vwap)} (${formatPct(analysis.indicators.volume.vwapDistancePct)}) · Buy Press: ${analysis.indicators.volume.buyingPressurePct?.toFixed(1) ?? '—'}%`,
      ],
      [
        'Smart Money Concepts (Structure & Range)',
        `Bias: ${analysis.smc.currentBias} · Zone: ${analysis.smc.dealingRange.currentZone} (${analysis.smc.dealingRange.positionPct.toFixed(0)}%) · FVGs: ${analysis.smc.fairValueGaps.length} · OBs: ${analysis.smc.orderBlocks.length} · Sweeps: ${analysis.smc.liquiditySweeps.length}`,
      ],
      [
        'Support & Resistance Clusters',
        `Supports: ${analysis.smc.supportLevels.map((s) => formatPrice(s)).join(', ') || 'None'} | Resistances: ${analysis.smc.resistanceLevels.map((r) => formatPrice(r)).join(', ') || 'None'}`,
      ],
      [
        `Derivatives (${analysis.derivatives.exchangeSource})`,
        `OI: ${formatCompactUsd(analysis.derivatives.openInterestUsd)} (24H ${formatPct(analysis.derivatives.openInterestChange24hPct)}) · Funding: ${analysis.derivatives.fundingRatePct ?? '—'}% · L/S: ${analysis.derivatives.longShortRatio ?? '—'} · Regimes: ${analysis.derivatives.marketRegimes.join(', ')}`,
      ],
      [
        'Composite VWAP & Mark/Index',
        `Composite: ${formatPrice(analysis.asset.compositePrice ?? analysis.asset.currentPrice)} · Dispersion: ${analysis.asset.priceDispersionPct ?? '—'}% (${analysis.asset.outliersExcluded ?? 0} excl.) · Mark/Idx Spread: ${analysis.asset.markIndexSpreadBps ?? '—'} bps`,
      ],
      [
        'Cross-Exchange Liquidity Venues',
        analysis.asset.pairs.length > 0
          ? analysis.asset.pairs.map((p) => `${p.exchange}: ${formatPrice(p.lastPrice)} (${formatCompactUsd(p.volume24hUsd)})`).join(' | ')
          : analysis.asset.exchanges.join(', '),
      ],
    ],
  });
  y = getLastTableY(doc, y) + 7;

  // 4. Walk-Forward Validation
  const bt24 = analysis.backtestsByHorizon['24h'];
  if (bt24) {
    y = drawSectionHeading(doc, '04', 'Walk-Forward Out-of-Sample Model Validation (24H)', y);
    autoTable(doc, {
      startY: y,
      margin: { top: 18, bottom: 18, left: 14, right: 14 },
      styles: {
        fontSize: 7.5,
        cellPadding: 2.1,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [241, 245, 249],
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      head: [['Model', 'Dir Acc', 'MAE', 'RMSE', 'MAPE', 'Brier', 'Win Rate', 'Max DD', 'Sharpe']],
      body: Object.values(bt24).map((m) => [
        m.model,
        `${m.directionalAccuracyPct}%`,
        String(m.mae),
        String(m.rmse),
        `${m.mapePct}%`,
        String(m.brierScore),
        `${m.strategyWinRatePct}%`,
        `${m.maxDrawdownPct}%`,
        String(m.sharpeRatio),
      ]),
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 0) {
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    y = getLastTableY(doc, y) + 7;
  }

  // 5 & 6. AI Intelligence Synthesis
  if (aiReport) {
    y = drawSectionHeading(doc, '05', 'Qubrix AI Quantitative Intelligence Synthesis', y);
    if (aiMeta) {
      y = ensureSpace(doc, y, 12);
      doc.setFillColor(238, 242, 255);
      doc.setDrawColor(199, 210, 254);
      doc.roundedRect(14, y - 2, pageWidth - 28, 7.5, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(55, 48, 163);
      doc.text(
        sanitizePdfText(
          `Model: ${aiMeta.provider} (${aiMeta.modelName})   |   Tokens: ${aiMeta.promptTokens + aiMeta.completionTokens}   |   Est. Cost: $${aiMeta.estimatedCostUsd.toFixed(5)}`
        ),
        17.5,
        y + 3
      );
      y += 9;
    }

    // Highlighted Execution Reference Strip
    const execY = ensureSpace(doc, y, 22);
    const execCardW = (pageWidth - 28 - 9) / 4;
    const execItems: Array<[string, string]> = [
      ['POTENTIAL ENTRY ZONE', aiReport.potentialEntryZone],
      ['STOP-LOSS REFERENCE', aiReport.stopLossReference],
      ['TAKE-PROFIT TARGETS', (aiReport.takeProfitTargets || []).join(' / ')],
      ['RISK / REWARD', aiReport.riskRewardRatio],
    ];
    execItems.forEach(([lbl, val], idx) => {
      const cx = 14 + idx * (execCardW + 3);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(cx, execY, execCardW, 18, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(lbl, cx + 2.5, execY + 4.8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      const wrappedVal = doc.splitTextToSize(sanitizePdfText(val), execCardW - 5) as string[];
      doc.text(wrappedVal.slice(0, 2), cx + 2.5, execY + 9.5);
    });
    y = execY + 23;

    const aiSections: Array<[string, string]> = [
      ['Market Overview', aiReport.marketOverview],
      ['Trend Classification', aiReport.trendClassification],
      ['Technical Analysis', aiReport.technicalAnalysis],
      ['Smart Money Concepts Analysis', aiReport.smartMoneyConceptsAnalysis],
      ['Derivatives Analysis', aiReport.derivativesAnalysis],
      ['Quantitative Forecast', aiReport.quantitativeForecast],
      ['Bullish Scenario', aiReport.bullishScenario],
      ['Bearish Scenario', aiReport.bearishScenario],
      ['Neutral Scenario', aiReport.neutralScenario],
      ['Market Risks', (aiReport.marketRisks || []).map((r) => `- ${r}`).join('\n')],
      ['Final AI Assessment', aiReport.finalAiAssessment],
    ];

    for (const [title, body] of aiSections) {
      y = drawAiArticleBlock(doc, title, body, y);
    }

    if (aiReport.horizonPriceIdeas && aiReport.horizonPriceIdeas.length > 0) {
      y = drawSectionHeading(doc, '06', 'AI Synthesized Multi-Horizon Price Ideas', y + 2);
      autoTable(doc, {
        startY: y,
        margin: { top: 18, bottom: 18, left: 14, right: 14 },
        styles: {
          fontSize: 7.1,
          cellPadding: 2,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.15,
        },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [241, 245, 249],
          fontStyle: 'bold',
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        head: [['Horizon', 'Bias', 'Entry Zone', 'Stop Loss', 'TP1', 'TP2', 'R:R', 'Rationale']],
        body: aiReport.horizonPriceIdeas.map((h) => [
          h.horizon.toUpperCase(),
          h.bias,
          sanitizePdfText(h.entryZone),
          sanitizePdfText(h.stopLoss),
          sanitizePdfText(h.takeProfit1),
          sanitizePdfText(h.takeProfit2),
          sanitizePdfText(h.riskReward),
          sanitizePdfText(h.rationale),
        ]),
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 1) {
            const color = getDirectionalColor(String(data.cell.raw ?? ''));
            if (color) {
              data.cell.styles.textColor = color;
              data.cell.styles.fontStyle = 'bold';
            }
          }
          if (data.section === 'body' && data.column.index === 0) {
            data.cell.styles.fontStyle = 'bold';
          }
        },
      });
    }
  }

  addPdfRunningChrome(
    doc,
    `${analysis.asset.symbol}/USDT (${analysis.timeframe.toUpperCase()}) Quantitative Intelligence Note`,
    generatedStr
  );
  doc.save(`qubrix-${analysis.asset.symbol.toLowerCase()}-${analysis.timeframe}-full-report.pdf`);
}

export function downloadResearchTranscriptPdf(
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    meta?: { provider: string; modelName: string; tokens: number; costUsd: number };
  }>
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedStr = new Date().toLocaleString();
  const totalTokens = messages.reduce((acc, m) => acc + (m.meta?.tokens ?? 0), 0);

  let y = drawReportMasthead(doc, {
    badgeLabel: 'AI RESEARCH BRIEFING',
    statusTag: totalTokens > 0 ? `${totalTokens} TOKENS LOGGED` : 'QUANT BRIEFING',
    title: 'Quantitative Research Terminal — Briefing',
    metadataItems: [
      `Entries: ${messages.length}`,
      `Total Tokens: ${totalTokens}`,
      `Exported: ${generatedStr}`,
    ],
    accentStops: [
      [56, 189, 248],
      [99, 102, 241],
      [16, 185, 129],
    ],
  });

  for (let idx = 0; idx < messages.length; idx++) {
    const m = messages[idx];
    const isUser = m.role === 'user';
    const cleanContent = sanitizePdfText(m.content);
    const maxW = pageWidth - 36;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(cleanContent, maxW) as string[];
    const blockH = 12 + lines.length * 4.1;

    y = ensureSpace(doc, y, Math.min(blockH + 4, 42));

    if (blockH < doc.internal.pageSize.getHeight() - y - 18) {
      doc.setFillColor(isUser ? 238 : 248, isUser ? 242 : 250, isUser ? 255 : 252);
      doc.setDrawColor(isUser ? 199 : 226, isUser ? 210 : 232, isUser ? 254 : 240);
      doc.roundedRect(14, y, pageWidth - 28, blockH, 1.5, 1.5, 'FD');

      doc.setFillColor(isUser ? 99 : 14, isUser ? 102 : 165, isUser ? 241 : 233);
      doc.rect(14, y, 1.8, blockH, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(isUser ? 55 : 15, isUser ? 48 : 23, isUser ? 163 : 42);
    const title = isUser
      ? `0${idx + 1}  ·  ANALYST QUERY`
      : `0${idx + 1}  ·  QUBRIX AI SYNTHESIS${m.meta ? ` (${m.meta.provider} · ${m.meta.modelName} · ${m.meta.tokens} tokens)` : ''}`;
    doc.text(sanitizePdfText(title), 19, y + 5.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    let lineY = y + 10.8;
    for (const line of lines) {
      lineY = ensureSpace(doc, lineY, 6);
      doc.text(line, 19, lineY);
      lineY += 4.1;
    }
    y = lineY + 5.5;
  }

  addPdfRunningChrome(doc, 'AI Quantitative Research Terminal Briefing', generatedStr);
  doc.save(`qubrix-terminal-briefing-${Date.now()}.pdf`);
}

export function formatCoinReportAsMarkdown(
  analysis: FullCoinAnalysis,
  aiReport: StructuredAiReport | null,
  aiMeta: {
    provider: string;
    modelName: string;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
  } | null
): string {
  const lines: string[] = [
    `# ${COMPANY_NAME}`,
    `## Quantitative Intelligence Report: ${analysis.asset.name} (${analysis.asset.primaryPair})`,
    `Generated: ${new Date().toISOString()} | Chart Timeframe: ${analysis.timeframe} | Spot Price: ${formatPrice(analysis.asset.currentPrice)} | 24H: ${formatPct(analysis.asset.change24hPct)}`,
    `Market Cap: ${formatCompactUsd(analysis.asset.marketCap)} | 24H Volume: ${formatCompactUsd(analysis.asset.volume24h)} | Composite Signal: ${analysis.signal.label} (${analysis.signal.score}/100)`,
    '',
    '> Disclaimer: All forecasts, probabilities, and price ideas are probabilistic quantitative estimates, not financial advice or guaranteed outcomes.',
    '',
  ];

  const cp = analysis.consensusPlan;
  const f24 = analysis.forecasts.find((f) => f.horizon === '24h') ?? analysis.forecasts[0];
  const pi24 = f24?.priceIdea;
  if (cp || pi24) {
    lines.push('## MTF Consensus Trade Plan (Entry / SL / TP1 / TP2)');
    if (cp) {
      lines.push(`- **Action & Alignment**: ${cp.action} (${cp.alignedTimeframes}/${cp.totalTimeframes} TFs Aligned · ${cp.tp1HitProbPct}% TP1 Odds · ${cp.confidencePct}% Conf)`);
      lines.push(`- **Entry Reference & Zone**: ${formatPrice(cp.entryPrice)} (Zone ${formatPrice(cp.entryZoneLow)} – ${formatPrice(cp.entryZoneHigh)})`);
      lines.push(`- **Stop Loss (Invalidation)**: ${formatPrice(cp.stopLoss)} (-${cp.slPct.toFixed(2)}%)`);
      lines.push(`- **Take Profit 1 (TP1)**: ${formatPrice(cp.takeProfit1)} (+${cp.tp1Pct.toFixed(2)}% · R:R ${cp.riskReward1}:1)`);
      lines.push(`- **Take Profit 2 (TP2)**: ${formatPrice(cp.takeProfit2)} (+${cp.tp2Pct.toFixed(2)}% · R:R ${cp.riskReward2}:1)`);
      lines.push(`- **Validity**: ${cp.validUntilCondition}`);
    } else if (pi24) {
      lines.push(`- **Bias**: ${pi24.bias}`);
      lines.push(`- **Entry Zone**: ${formatPrice(pi24.entryZoneLow)} – ${formatPrice(pi24.entryZoneHigh)}`);
      lines.push(`- **Stop Loss (SL)**: ${formatPrice(pi24.stopLoss)}`);
      lines.push(`- **Take Profit 1 (TP1)**: ${formatPrice(pi24.takeProfit1)} (R:R ${pi24.riskRewardRatio}:1)`);
      lines.push(`- **Take Profit 2 (TP2)**: ${formatPrice(pi24.takeProfit2)}`);
    }
    lines.push('');
  }

  if (analysis.multiTimeframeConfluence?.length) {
    lines.push('## Multi-Timeframe Confluence');
    lines.push('| Timeframe | Trend | EMA 20/50 | Supertrend | SMC Bias | RSI(14) | Nearest Support | Nearest Resistance |');
    lines.push('|---|---|---|---|---|---|---|---|');
    for (const mtf of analysis.multiTimeframeConfluence) {
      lines.push(
        `| ${mtf.timeframe} | ${mtf.trend} | ${mtf.emaAlignment} | ${mtf.supertrend} | ${mtf.smcBias} | ${mtf.rsi14 ?? '—'} | ${formatPrice(mtf.nearestSupport)} | ${formatPrice(mtf.nearestResistance)} |`
      );
    }
    lines.push('');
  }

  lines.push('## All-Timeframe ML Forecasts & Actionable Price Ideas (15m to 30d)');
  lines.push(
    '| Horizon | Bias | Predicted | Exp % | Entry Zone | Stop Loss | TP1 | TP2 | R:R | Bull / Neut / Bear | Conf | Setup |'
  );
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const f of analysis.forecasts) {
    const pi = f.priceIdea;
    const entry = pi ? `${formatPrice(pi.entryZoneLow)} – ${formatPrice(pi.entryZoneHigh)}` : formatPrice(f.currentPrice);
    const sl = pi ? formatPrice(pi.stopLoss) : formatPrice(f.bearishTarget);
    const tp1 = pi ? formatPrice(pi.takeProfit1) : formatPrice(f.predictedPrice);
    const tp2 = pi ? formatPrice(pi.takeProfit2) : formatPrice(f.bullishTarget);
    const rr = pi ? `${pi.riskRewardRatio}:1` : '—';
    lines.push(
      `| ${f.horizon} | ${pi?.bias ?? 'Neutral'} | ${formatPrice(f.predictedPrice)} | ${formatPct(f.expectedChangePct)} | ${entry} | ${sl} | ${tp1} | ${tp2} | ${rr} | ${f.bullishProb}% / ${f.neutralProb}% / ${f.bearishProb}% | ${f.confidence}% | ${pi?.setupType ?? '—'} |`
    );
  }
  lines.push('');

  lines.push('## Quantitative Technical, SMC & Derivatives Telemetry');
  lines.push(`- **Market Regime & Conviction**: ${analysis.indicators.regime} (${analysis.signal.conviction ?? 'Moderate'} Conviction)`);
  lines.push(`- **HMA(20) / Choppiness(14)**: ${formatPrice(analysis.indicators.trend.hma20)} (${formatPct(analysis.indicators.trend.hmaSlopePct)}) | CHOP ${analysis.indicators.trend.chop14?.toFixed(1) ?? '—'}`);
  lines.push(`- **SMA 20 / 50 / 200**: ${formatPrice(analysis.indicators.trend.sma20)} / ${formatPrice(analysis.indicators.trend.sma50)} / ${formatPrice(analysis.indicators.trend.sma200)}`);
  lines.push(`- **EMA 9 / 20 / 50**: ${formatPrice(analysis.indicators.trend.ema9)} / ${formatPrice(analysis.indicators.trend.ema20)} / ${formatPrice(analysis.indicators.trend.ema50)}`);
  lines.push(`- **RSI 7 / 14 / 21 & Divergence**: ${analysis.indicators.momentum.rsi7?.toFixed(1) ?? '—'} / ${analysis.indicators.momentum.rsi14?.toFixed(1) ?? '—'} / ${analysis.indicators.momentum.rsi21?.toFixed(1) ?? '—'} (Divergence: ${analysis.indicators.momentum.rsiDivergence})`);
  lines.push(`- **Fisher Transform / TRIX(15)**: ${analysis.indicators.momentum.fisherTransform?.toFixed(2) ?? '—'} / ${analysis.indicators.momentum.trix15?.toFixed(3) ?? '—'}%`);
  lines.push(`- **MACD**: Line ${analysis.indicators.trend.macd.line?.toFixed(4) ?? '—'} | Signal ${analysis.indicators.trend.macd.signal?.toFixed(4) ?? '—'} | Crossover: ${analysis.indicators.trend.macd.crossover}`);
  lines.push(`- **Volatility & Squeeze**: TTM Squeeze ${analysis.indicators.volatility.ttmSqueeze ? 'ACTIVE' : 'Off'} | Z-Score(20): ${analysis.indicators.volatility.zScore20?.toFixed(2) ?? '—'} | ATR(14): ${formatPrice(analysis.indicators.volatility.atr14)} (${analysis.indicators.volatility.atrPct?.toFixed(2) ?? '—'}%)`);
  lines.push(`- **VWAP & Buying Pressure**: VWAP ${formatPrice(analysis.indicators.volume.vwap)} (${formatPct(analysis.indicators.volume.vwapDistancePct)}) | 10-Bar Buy Pressure: ${analysis.indicators.volume.buyingPressurePct?.toFixed(1) ?? '—'}%`);
  lines.push(`- **SMC Bias**: ${analysis.smc.currentBias} (${analysis.smc.dealingRange.currentZone} zone, ${analysis.smc.dealingRange.positionPct.toFixed(0)}%)`);
  lines.push(`- **Support Levels**: ${analysis.smc.supportLevels.map((s) => formatPrice(s)).join(', ') || 'None'}`);
  lines.push(`- **Resistance Levels**: ${analysis.smc.resistanceLevels.map((r) => formatPrice(r)).join(', ') || 'None'}`);
  lines.push(`- **Derivatives (${analysis.derivatives.exchangeSource})**: OI ${formatCompactUsd(analysis.derivatives.openInterestUsd)} (24H ${formatPct(analysis.derivatives.openInterestChange24hPct)}) | Funding ${analysis.derivatives.fundingRatePct ?? '—'}% | L/S ${analysis.derivatives.longShortRatio ?? '—'} | Regimes: ${analysis.derivatives.marketRegimes.join(', ')}`);
  lines.push(`- **Connected Exchanges**: ${analysis.asset.exchanges.join(', ')}`);
  lines.push('');

  if (aiReport) {
    lines.push('## AI Market Intelligence Synthesis');
    if (aiMeta) {
      lines.push(
        `*Model: ${aiMeta.provider} (${aiMeta.modelName}) | Tokens: ${aiMeta.promptTokens + aiMeta.completionTokens} | Est. Cost: $${aiMeta.estimatedCostUsd.toFixed(5)}*`
      );
      lines.push('');
    }
    const sections: Array<[string, string]> = [
      ['Market Overview', aiReport.marketOverview],
      ['Trend Classification', aiReport.trendClassification],
      ['Technical Analysis', aiReport.technicalAnalysis],
      ['Smart Money Concepts Analysis', aiReport.smartMoneyConceptsAnalysis],
      ['Derivatives Analysis', aiReport.derivativesAnalysis],
      ['Quantitative Forecast', aiReport.quantitativeForecast],
      ['Bullish Scenario', aiReport.bullishScenario],
      ['Bearish Scenario', aiReport.bearishScenario],
      ['Neutral Scenario', aiReport.neutralScenario],
    ];
    for (const [title, body] of sections) {
      lines.push(`### ${title}`);
      lines.push(body);
      lines.push('');
    }

    lines.push('### Execution Reference Levels');
    lines.push(`- **Potential Entry Zone**: ${aiReport.potentialEntryZone}`);
    lines.push(`- **Stop-Loss Reference**: ${aiReport.stopLossReference}`);
    lines.push(`- **Take-Profit Targets**: ${aiReport.takeProfitTargets.join(' · ')}`);
    lines.push(`- **Risk/Reward Ratio**: ${aiReport.riskRewardRatio}`);
    lines.push('');

    if (aiReport.horizonPriceIdeas && aiReport.horizonPriceIdeas.length > 0) {
      lines.push('### AI Multi-Horizon Price Ideas');
      lines.push('| Horizon | Bias | Entry Zone | Stop Loss | TP1 | TP2 | R:R | Rationale |');
      lines.push('|---|---|---|---|---|---|---|---|');
      for (const h of aiReport.horizonPriceIdeas) {
        lines.push(
          `| ${h.horizon} | ${h.bias} | ${h.entryZone} | ${h.stopLoss} | ${h.takeProfit1} | ${h.takeProfit2} | ${h.riskReward} | ${h.rationale.replace(/\|/g, '/')} |`
        );
      }
      lines.push('');
    }

    lines.push('### Market Risks');
    for (const risk of aiReport.marketRisks) {
      lines.push(`- ${risk}`);
    }
    lines.push('');
    lines.push('### Final AI Assessment');
    lines.push(aiReport.finalAiAssessment);
    lines.push('');
  }

  return lines.join('\n');
}

export function formatForecastsAsCsv(symbol: string, forecasts: HorizonForecast[]): string {
  const header = [
    'Company',
    'Symbol',
    'Horizon',
    'SourceInterval',
    'CurrentPrice',
    'PredictedPrice',
    'ExpectedChangePct',
    'Bias',
    'EntryZoneLow',
    'EntryZoneHigh',
    'StopLoss',
    'TakeProfit1',
    'TakeProfit2',
    'RiskRewardRatio',
    'TP1HitProbPct',
    'SLHitProbPct',
    'LiquiditySnapped',
    'BullishTarget',
    'BearishTarget',
    'LowerBound90',
    'UpperBound90',
    'BullishProbPct',
    'NeutralProbPct',
    'BearishProbPct',
    'ConfidencePct',
    'VolatilityPct',
    'SetupType',
  ].join(',');

  const rows = forecasts.map((f) =>
    [
      `"${COMPANY_NAME}"`,
      symbol,
      f.horizon,
      f.sourceInterval ?? '1h',
      f.currentPrice,
      f.predictedPrice,
      f.expectedChangePct,
      f.priceIdea?.bias ?? 'Neutral',
      f.priceIdea?.entryZoneLow ?? '',
      f.priceIdea?.entryZoneHigh ?? '',
      f.priceIdea?.stopLoss ?? '',
      f.priceIdea?.takeProfit1 ?? '',
      f.priceIdea?.takeProfit2 ?? '',
      f.priceIdea?.riskRewardRatio ?? '',
      f.priceIdea?.tp1HitProbPct ?? '',
      f.priceIdea?.slHitProbPct ?? '',
      f.priceIdea?.liquiditySnapped ?? false,
      f.bullishTarget,
      f.bearishTarget,
      f.lowerBound,
      f.upperBound,
      f.bullishProb,
      f.neutralProb,
      f.bearishProb,
      f.confidence,
      f.volatilityPct,
      `"${(f.priceIdea?.setupType ?? '').replace(/"/g, '""')}"`,
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function formatResearchTranscriptAsMarkdown(
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    meta?: { provider: string; modelName: string; tokens: number; costUsd: number };
  }>
): string {
  const lines = [
    `# ${COMPANY_NAME}`,
    '## Research Terminal Transcript',
    `Exported: ${new Date().toISOString()}`,
    '',
    '> Disclaimer: All forecasts and price ideas are probabilistic quantitative estimates, not financial advice.',
    '',
  ];
  messages.forEach((m) => {
    if (m.role === 'user') {
      lines.push(`## Analyst Query`);
      lines.push(m.content);
      lines.push('');
    } else {
      lines.push(`## Qubrix AI Synthesis`);
      if (m.meta) {
        lines.push(
          `*${m.meta.provider} · ${m.meta.modelName} · ${m.meta.tokens} tokens · $${m.meta.costUsd.toFixed(5)}*`
        );
        lines.push('');
      }
      lines.push(m.content);
      lines.push('\n---\n');
    }
  });
  return lines.join('\n');
}

export interface BullBearReportCandidate {
  summary: CoinSummaryQuant;
  direction: 'bullish' | 'bearish';
  probabilityScore: number;
  reasons: string[];
}

export interface BullBearReportPayload {
  bullish: BullBearReportCandidate[];
  bearish: BullBearReportCandidate[];
  totalTracked: number;
  minProbability: number;
  focusView: 'both' | 'bullish' | 'bearish';
  searchQuery?: string;
  scanMode: 'WS Live' | 'REST Poll';
  lastScanAt: number;
}

export function downloadBullBearReportPdf(payload: BullBearReportPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedStr = new Date().toLocaleString();
  const scanStr = new Date(payload.lastScanAt).toLocaleTimeString();

  const includeBull = payload.focusView !== 'bearish';
  const includeBear = payload.focusView !== 'bullish';
  const bullList = includeBull ? payload.bullish : [];
  const bearList = includeBear ? payload.bearish : [];
  const highConvCount =
    bullList.filter((c) => c.probabilityScore >= 72).length +
    bearList.filter((c) => c.probabilityScore >= 72).length;

  const titleLabel =
    payload.focusView === 'bullish'
      ? 'Bullish Trajectory Radar Report'
      : payload.focusView === 'bearish'
        ? 'Bearish Trajectory Radar Report'
        : 'Bull & Bear Trajectory Intelligence Report';

  const filterNote = payload.searchQuery?.trim()
    ? `Filter: "${payload.searchQuery.trim()}"`
    : `Threshold >= ${payload.minProbability}%`;

  let y = drawReportMasthead(doc, {
    badgeLabel: 'BULL & BEAR RADAR BRIEF',
    statusTag: '0 AI TOKENS · LIVE TELEMETRY',
    title: titleLabel,
    metadataItems: [
      `Feed: ${payload.scanMode}`,
      `Universe: ${payload.totalTracked} Coins`,
      filterNote,
      `Scan: ${scanStr}`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [16, 185, 129],
      [14, 165, 233],
      [244, 63, 94],
    ],
  });

  const topBull = payload.bullish[0];
  const topBear = payload.bearish[0];

  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'COINS SCANNED',
        value: `${payload.totalTracked}`,
        sub: `${payload.scanMode} Auto-Scan`,
        accent: [14, 165, 233],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'LIKELY BULLISH',
        value: `${bullList.length} Coins`,
        sub: topBull
          ? `Leader: ${topBull.summary.asset.symbol} (${topBull.probabilityScore}%)`
          : 'None above threshold',
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
      },
      {
        eyebrow: 'LIKELY BEARISH',
        value: `${bearList.length} Coins`,
        sub: topBear
          ? `Leader: ${topBear.summary.asset.symbol} (${topBear.probabilityScore}%)`
          : 'None above threshold',
        accent: [244, 63, 94],
        subColor: [225, 29, 72],
      },
      {
        eyebrow: 'HIGH CONVICTION',
        value: `${highConvCount} Setups`,
        sub: 'Likelihood Score >= 72%',
        accent: [99, 102, 241],
        subColor: [79, 70, 229],
      },
    ],
    y
  );

  // Market Bull/Bear Breadth Balance Gauge
  const totalCandidates = Math.max(1, bullList.length + bearList.length);
  const bullSharePct = Math.round((bullList.length / totalCandidates) * 100);
  const bearSharePct = 100 - bullSharePct;
  const barBoxH = 20;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, y, pageWidth - 28, barBoxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('MARKET BREADTH & DIRECTIONAL IMBALANCE', 18, y + 6.0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(5, 150, 105);
  doc.text(`Bullish ${bullSharePct}% (${bullList.length})`, pageWidth - 52, y + 6.0, {
    align: 'right',
  });
  doc.setTextColor(225, 29, 72);
  doc.text(`Bearish ${bearSharePct}% (${bearList.length})`, pageWidth - 18, y + 6.0, {
    align: 'right',
  });

  const barW = pageWidth - 36;
  const bullBarW = (bullList.length / totalCandidates) * barW;
  const bearBarW = Math.max(0, barW - bullBarW);
  if (bullBarW > 0) {
    doc.setFillColor(16, 185, 129);
    doc.rect(18, y + 9.8, bullBarW, 4.6, 'F');
  }
  if (bearBarW > 0) {
    doc.setFillColor(244, 63, 94);
    doc.rect(18 + bullBarW, y + 9.8, bearBarW, 4.6, 'F');
  }
  // 50% equilibrium center crosshair
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(18 + barW * 0.5, y + 8.8, 18 + barW * 0.5, y + 15.4);

  y += barBoxH + 7;

  const mtfAlignedTotal =
    bullList.filter((c) => (c.summary.mtfConfluence?.length ?? 0) >= 6 && c.summary.consensusPlan).length +
    bearList.filter((c) => (c.summary.mtfConfluence?.length ?? 0) >= 6 && c.summary.consensusPlan).length;
  const totalShown = bullList.length + bearList.length;

  const extractCandidatePlan = (s: CoinSummaryQuant, isBullDir: boolean) => {
    const cp = s.consensusPlan;
    const pi = s.forecast24h?.priceIdea;
    const spot = s.asset.currentPrice;

    if (cp && cp.entryPrice > 0) {
      const validDir = isBullDir
        ? cp.bias !== 'Short' && cp.stopLoss < cp.entryPrice && cp.takeProfit1 > cp.entryPrice
        : cp.bias !== 'Long' && cp.stopLoss > cp.entryPrice && cp.takeProfit1 < cp.entryPrice;
      if (validDir) {
        return {
          entryPrice: cp.entryPrice,
          entryLow: Math.min(cp.entryZoneLow, cp.entryZoneHigh),
          entryHigh: Math.max(cp.entryZoneLow, cp.entryZoneHigh),
          stopLoss: cp.stopLoss,
          tp1: cp.takeProfit1,
          tp2: isBullDir ? Math.max(cp.takeProfit1, cp.takeProfit2) : Math.min(cp.takeProfit1, cp.takeProfit2),
          rr: cp.riskReward1,
        };
      }
    }

    if (pi) {
      const mid = (pi.entryZoneLow + pi.entryZoneHigh) / 2;
      const biasMatch = isBullDir ? pi.bias === 'Long' : pi.bias === 'Short';
      const validDir = isBullDir
        ? pi.stopLoss < mid && pi.takeProfit1 > mid
        : pi.stopLoss > mid && pi.takeProfit1 < mid;
      if (biasMatch && validDir && mid > 0) {
        return {
          entryPrice: spot > 0 ? spot : mid,
          entryLow: Math.min(pi.entryZoneLow, pi.entryZoneHigh),
          entryHigh: Math.max(pi.entryZoneLow, pi.entryZoneHigh),
          stopLoss: pi.stopLoss,
          tp1: pi.takeProfit1,
          tp2: isBullDir ? Math.max(pi.takeProfit1, pi.takeProfit2) : Math.min(pi.takeProfit1, pi.takeProfit2),
          rr: pi.riskRewardRatio,
        };
      }
    }

    const f24 = s.forecast24h;
    if (f24 && spot > 0) {
      if (isBullDir) {
        const rawSl = f24.bearishTarget > 0 && f24.bearishTarget < spot * 0.992 ? f24.bearishTarget : spot * 0.96;
        const stopLoss = Math.min(spot * 0.99, Math.max(spot * 0.85, rawSl));
        const risk = Math.max(spot * 0.008, spot - stopLoss);
        const tp1 = Math.max(
          spot + risk * 1.25,
          f24.predictedPrice > spot * 1.005 ? f24.predictedPrice : spot + risk * 1.5
        );
        const tp2 = Math.max(
          tp1 + risk * 0.6,
          f24.bullishTarget > tp1 ? f24.bullishTarget : tp1 + risk * 0.9
        );
        return {
          entryPrice: spot,
          entryLow: spot * 0.996,
          entryHigh: spot * 1.004,
          stopLoss,
          tp1,
          tp2,
          rr: Number(((tp1 - spot) / Math.max(1e-12, spot - stopLoss)).toFixed(2)),
        };
      } else {
        const rawSl = f24.bullishTarget > spot * 1.008 ? f24.bullishTarget : spot * 1.04;
        const stopLoss = Math.max(spot * 1.01, Math.min(spot * 1.15, rawSl));
        const risk = Math.max(spot * 0.008, stopLoss - spot);
        const tp1 = Math.max(
          1e-12,
          Math.min(
            spot - risk * 1.25,
            f24.predictedPrice > 0 && f24.predictedPrice < spot * 0.995 ? f24.predictedPrice : spot - risk * 1.5
          )
        );
        const tp2 = Math.max(
          1e-12,
          Math.min(
            tp1 - risk * 0.6,
            f24.bearishTarget > 0 && f24.bearishTarget < tp1 ? f24.bearishTarget : tp1 - risk * 0.9
          )
        );
        return {
          entryPrice: spot,
          entryLow: spot * 0.996,
          entryHigh: spot * 1.004,
          stopLoss,
          tp1,
          tp2,
          rr: Number(((spot - tp1) / Math.max(1e-12, stopLoss - spot)).toFixed(2)),
        };
      }
    }
    return null;
  };

  const formatMtfBadge = (s: CoinSummaryQuant): string => {
    const cp = s.consensusPlan;
    const tfCount = s.mtfConfluence?.length ?? 0;
    if (!cp) return tfCount > 0 ? `${tfCount}TF` : 'Lite';
    const total = Math.max(1, cp.totalTimeframes || tfCount || 6);
    const fullPrefix = tfCount >= 6 ? 'Full ' : '';
    return `${fullPrefix}${cp.alignedTimeframes}/${total} ${cp.action}`;
  };

  const mapRows = (list: BullBearReportCandidate[], isBullDir: boolean) =>
    list.map((item, idx) => {
      const s = item.summary;
      const f24 = s.forecast24h;
      const plan = extractCandidatePlan(s, isBullDir);
      const mlTarget = f24
        ? `${formatPrice(f24.predictedPrice)} (${formatPct(f24.expectedChangePct)})`
        : '-';
      const entryZone = plan ? `${formatPrice(plan.entryLow)} - ${formatPrice(plan.entryHigh)}` : '-';
      return [
        String(idx + 1),
        `${s.asset.symbol}/USDT`,
        formatPrice(s.asset.currentPrice),
        formatPct(s.asset.change24hPct),
        `${item.probabilityScore}%`,
        formatMtfBadge(s),
        mlTarget,
        entryZone,
        plan ? formatPrice(plan.stopLoss) : '-',
        plan ? formatPrice(plan.tp1) : '-',
        plan ? formatPrice(plan.tp2) : '-',
        plan ? `${plan.rr}:1` : '-',
        sanitizePdfText(item.reasons.slice(0, 2).join(' | ')),
      ];
    });

  let sectionNum = 1;

  const radarColStyles = {
    0: { cellWidth: 5.5 },
    1: { cellWidth: 14, fontStyle: 'bold' as const },
    2: { cellWidth: 13 },
    3: { cellWidth: 10.5 },
    4: { cellWidth: 9.5 },
    5: { cellWidth: 14 },
    6: { cellWidth: 17.5 },
    7: { cellWidth: 20 },
    8: { cellWidth: 13 },
    9: { cellWidth: 13 },
    10: { cellWidth: 13 },
    11: { cellWidth: 9.5 },
    12: { cellWidth: 29.5 },
  };

  if (includeBull) {
    y = drawSectionHeading(
      doc,
      `0${sectionNum++}`,
      `Coins Likely Going Bullish (${bullList.length} Detected · ${mtfAlignedTotal}/${totalShown} Full 6-TF MTF)`,
      y
    );
    if (bullList.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `No coins matched bullish criteria at >= ${payload.minProbability}% likelihood.`,
        14,
        y + 3
      );
      y += 12;
    } else {
      autoTable(doc, {
        startY: y,
        margin: { top: 18, bottom: 18, left: 14, right: 14 },
        styles: {
          fontSize: 5.9,
          cellPadding: 1.35,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.15,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [6, 78, 59],
          textColor: [236, 253, 245],
          fontStyle: 'bold',
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: radarColStyles,
        head: [
          ['#', 'Pair', 'Spot', '24H %', 'Bull %', 'MTF Setup', '24H Target', 'Entry Zone', 'Stop Loss', 'TP1', 'TP2', 'R:R', 'Drivers'],
        ],
        body: mapRows(bullList, true),
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 4) {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.section === 'body' && data.column.index === 5) {
            const rawMtf = String(data.cell.raw ?? '');
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor = rawMtf.includes('LONG')
              ? [5, 150, 105]
              : rawMtf.includes('WAIT')
                ? [180, 83, 9]
                : [100, 116, 139];
          }
          if (data.section === 'body' && data.column.index === 8) {
            data.cell.styles.textColor = [225, 29, 72];
          }
          if (data.section === 'body' && (data.column.index === 9 || data.column.index === 10)) {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.section === 'body' && data.column.index === 3) {
            const color = getDirectionalColor(String(data.cell.raw ?? ''));
            if (color) data.cell.styles.textColor = color;
          }
        },
      });
      y = getLastTableY(doc, y) + 7;
    }
  }

  if (includeBear) {
    y = drawSectionHeading(
      doc,
      `0${sectionNum++}`,
      `Coins Likely Going Bearish (${bearList.length} Detected)`,
      y
    );
    if (bearList.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `No coins matched bearish criteria at >= ${payload.minProbability}% likelihood.`,
        14,
        y + 3
      );
      y += 12;
    } else {
      autoTable(doc, {
        startY: y,
        margin: { top: 18, bottom: 18, left: 14, right: 14 },
        styles: {
          fontSize: 5.9,
          cellPadding: 1.35,
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.15,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [136, 19, 55],
          textColor: [255, 241, 242],
          fontStyle: 'bold',
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: radarColStyles,
        head: [
          ['#', 'Pair', 'Spot', '24H %', 'Bear %', 'MTF Setup', '24H Target', 'Entry Zone', 'Stop Loss', 'TP1', 'TP2', 'R:R', 'Drivers'],
        ],
        body: mapRows(bearList, false),
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 4) {
            data.cell.styles.textColor = [225, 29, 72];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.section === 'body' && data.column.index === 5) {
            const rawMtf = String(data.cell.raw ?? '');
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor = rawMtf.includes('SHORT')
              ? [225, 29, 72]
              : rawMtf.includes('WAIT')
                ? [180, 83, 9]
                : [100, 116, 139];
          }
          if (data.section === 'body' && data.column.index === 8) {
            data.cell.styles.textColor = [225, 29, 72];
          }
          if (data.section === 'body' && (data.column.index === 9 || data.column.index === 10)) {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.section === 'body' && data.column.index === 3) {
            const color = getDirectionalColor(String(data.cell.raw ?? ''));
            if (color) data.cell.styles.textColor = color;
          }
        },
      });
      y = getLastTableY(doc, y) + 7;
    }
  }

  // Methodology Box
  const methLines = doc.splitTextToSize(
    'Scoring combines real-time multi-exchange price feeds, Full 6-Timeframe (15m, 1H, 2H, 4H, 6H, 1D) MTF Consensus plans, L2 order-book walls, 24H walk-forward ML directional probabilities, composite indicator scores, MACD crossovers, RSI overbought/oversold thresholds, and Smart Money Concepts structure breaks/sweeps. Computed deterministically on live market telemetry (0 AI tokens required). Probabilistic estimates only, not financial advice.',
    pageWidth - 36
  ) as string[];
  const methBoxH = 10 + methLines.length * 4;
  y = ensureSpace(doc, y, methBoxH + 4);
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, pageWidth - 28, methBoxH, 1.5, 1.5, 'FD');
  doc.setFillColor(14, 165, 233);
  doc.rect(14, y, 1.8, methBoxH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('QUANTITATIVE RADAR METHODOLOGY', 19, y + 5.3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  let my = y + 9.6;
  for (const line of methLines) {
    doc.text(line, 19, my);
    my += 4;
  }

  addPdfRunningChrome(doc, titleLabel, generatedStr);
  const slug =
    payload.focusView === 'bullish'
      ? 'bullish'
      : payload.focusView === 'bearish'
        ? 'bearish'
        : 'bull-bear';
  const dateTag = new Date().toISOString().slice(0, 10);
  doc.save(`qubrix-${slug}-radar-report-${dateTag}.pdf`);
}

function extractSummaryPlan(s: CoinSummaryQuant, isBullDir?: boolean) {
  const cp = s.consensusPlan;
  const pi = s.forecast24h?.priceIdea;
  const bullDir = isBullDir ?? (cp ? cp.bias !== 'Short' : s.trend !== 'Bearish');
  if (cp && cp.entryPrice > 0) {
    const validDir = bullDir
      ? cp.bias !== 'Short' && cp.stopLoss < cp.entryPrice && cp.takeProfit1 > cp.entryPrice
      : cp.bias !== 'Long' && cp.stopLoss > cp.entryPrice && cp.takeProfit1 < cp.entryPrice;
    if (validDir) {
      return {
        entryPrice: cp.entryPrice,
        entryZoneLow: Math.min(cp.entryZoneLow, cp.entryZoneHigh),
        entryZoneHigh: Math.max(cp.entryZoneLow, cp.entryZoneHigh),
        stopLoss: cp.stopLoss,
        takeProfit1: cp.takeProfit1,
        takeProfit2: bullDir ? Math.max(cp.takeProfit1, cp.takeProfit2) : Math.min(cp.takeProfit1, cp.takeProfit2),
        riskRewardRatio: cp.riskReward1,
      };
    }
  }
  if (pi) {
    const mid = (pi.entryZoneLow + pi.entryZoneHigh) / 2;
    const validDir = bullDir
      ? pi.bias === 'Long' && pi.stopLoss < mid && pi.takeProfit1 > mid
      : pi.bias === 'Short' && pi.stopLoss > mid && pi.takeProfit1 < mid;
    if (validDir && mid > 0) {
      return {
        entryPrice: s.asset.currentPrice > 0 ? s.asset.currentPrice : mid,
        entryZoneLow: Math.min(pi.entryZoneLow, pi.entryZoneHigh),
        entryZoneHigh: Math.max(pi.entryZoneLow, pi.entryZoneHigh),
        stopLoss: pi.stopLoss,
        takeProfit1: pi.takeProfit1,
        takeProfit2: bullDir ? Math.max(pi.takeProfit1, pi.takeProfit2) : Math.min(pi.takeProfit1, pi.takeProfit2),
        riskRewardRatio: pi.riskRewardRatio,
      };
    }
  }
  return null;
}

export function formatBullBearAsCsv(payload: BullBearReportPayload): string {
  const header = [
    'Company',
    'GeneratedAt',
    'Direction',
    'Rank',
    'Symbol',
    'Name',
    'SpotPrice',
    'Change24hPct',
    'ProbabilityScorePct',
    'MtfAction',
    'MtfAlignedTimeframes',
    'MtfTotalTimeframes',
    'BullishMLProbPct',
    'BearishMLProbPct',
    'Expected24hTargetPrice',
    'Expected24hMovePct',
    'EntryPrice',
    'EntryZoneLow',
    'EntryZoneHigh',
    'StopLoss',
    'TakeProfit1',
    'TakeProfit2',
    'RiskRewardRatio',
    'CompositeSignalLabel',
    'CompositeSignalScore',
    'RSI14',
    'Volume24hUsd',
    'TriggerDrivers',
  ].join(',');

  const generatedAt = new Date().toISOString();
  const rows: string[] = [];

  const pushGroup = (list: BullBearReportCandidate[], dirLabel: 'Bullish' | 'Bearish') => {
    list.forEach((item, idx) => {
      const s = item.summary;
      const f24 = s.forecast24h;
      const cp = s.consensusPlan;
      const plan = extractSummaryPlan(s, dirLabel === 'Bullish');
      rows.push(
        [
          `"${COMPANY_NAME}"`,
          generatedAt,
          dirLabel,
          idx + 1,
          s.asset.symbol,
          `"${s.asset.name.replace(/"/g, '""')}"`,
          s.asset.currentPrice,
          s.asset.change24hPct,
          item.probabilityScore,
          cp?.action ?? '',
          cp?.alignedTimeframes ?? '',
          cp?.totalTimeframes ?? (s.mtfConfluence?.length ?? ''),
          f24?.bullishProb ?? '',
          f24?.bearishProb ?? '',
          f24?.predictedPrice ?? '',
          f24?.expectedChangePct ?? '',
          plan?.entryPrice ?? '',
          plan?.entryZoneLow ?? '',
          plan?.entryZoneHigh ?? '',
          plan?.stopLoss ?? '',
          plan?.takeProfit1 ?? '',
          plan?.takeProfit2 ?? '',
          plan?.riskRewardRatio ?? '',
          `"${s.signal.label}"`,
          s.signal.score,
          s.rsi14 ?? '',
          s.asset.volume24h,
          `"${item.reasons.join(' | ').replace(/"/g, '""')}"`,
        ].join(',')
      );
    });
  };

  if (payload.focusView !== 'bearish') pushGroup(payload.bullish, 'Bullish');
  if (payload.focusView !== 'bullish') pushGroup(payload.bearish, 'Bearish');

  return [header, ...rows].join('\n');
}

export function formatBullBearAsMarkdown(payload: BullBearReportPayload): string {
  const includeBull = payload.focusView !== 'bearish';
  const includeBear = payload.focusView !== 'bullish';
  const lines: string[] = [
    `# ${COMPANY_NAME}`,
    `## Bull & Bear Market Trajectory Radar Report`,
    `Generated: ${new Date().toISOString()} | Feed: ${payload.scanMode} | Universe: ${payload.totalTracked} Coins | Min Likelihood: ${payload.minProbability}%`,
    `Bullish Setups: ${includeBull ? payload.bullish.length : 0} | Bearish Setups: ${includeBear ? payload.bearish.length : 0}`,
    '',
    '> Disclaimer: Deterministic quantitative radar outputs are probabilistic estimates, not financial advice.',
    '',
  ];

  const appendTable = (heading: string, list: BullBearReportCandidate[], isBullDir: boolean) => {
    lines.push(`## ${heading} (${list.length})`);
    if (list.length === 0) {
      lines.push(`No coins met the >= ${payload.minProbability}% threshold.`);
      lines.push('');
      return;
    }
    lines.push('| # | Asset | Spot | 24H % | Score | MTF Setup | Bull/Bear ML | 24H Target | Entry Zone | Stop Loss | TP1 | TP2 | R:R | Signal | RSI(14) | Trigger Drivers |');
    lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    list.forEach((item, idx) => {
      const s = item.summary;
      const f24 = s.forecast24h;
      const cp = s.consensusPlan;
      const plan = extractSummaryPlan(s, isBullDir);
      const mtfLabel = cp ? `${cp.alignedTimeframes}/${Math.max(1, cp.totalTimeframes)} ${cp.action}` : 'Lite';
      const target = f24 ? `${formatPrice(f24.predictedPrice)} (${formatPct(f24.expectedChangePct)})` : '—';
      const split = f24 ? `${f24.bullishProb}% / ${f24.bearishProb}%` : '—';
      const entryZone = plan ? `${formatPrice(plan.entryZoneLow)} – ${formatPrice(plan.entryZoneHigh)}` : '—';
      lines.push(
        `| ${idx + 1} | ${s.asset.symbol}/USDT | ${formatPrice(s.asset.currentPrice)} | ${formatPct(s.asset.change24hPct)} | ${item.probabilityScore}% | ${mtfLabel} | ${split} | ${target} | ${entryZone} | ${plan ? formatPrice(plan.stopLoss) : '—'} | ${plan ? formatPrice(plan.takeProfit1) : '—'} | ${plan ? formatPrice(plan.takeProfit2) : '—'} | ${plan ? `${plan.riskRewardRatio}:1` : '—'} | ${s.signal.label} (${s.signal.score}) | ${s.rsi14?.toFixed(1) ?? '—'} | ${item.reasons.join('; ').replace(/\|/g, '/')} |`
      );
    });
    lines.push('');
  };

  if (includeBull) appendTable('Coins Likely Going Bullish', payload.bullish, true);
  if (includeBear) appendTable('Coins Likely Going Bearish', payload.bearish, false);

  return lines.join('\n');
}

function formatGoalStatusLabel(c: BullBearCallRecord): string {
  switch (c.status) {
    case 'STRETCH_GOAL_HIT':
      return 'STRETCH HIT (TP2)';
    case 'GOAL_HIT':
      return 'GOAL HIT (TP1)';
    case 'DIR_CORRECT':
      return 'DIR CORRECT';
    case 'STOP_HIT':
      return 'STOP HIT';
    case 'MISSED':
      return 'MISSED';
    default:
      return c.progressToGoalPct != null ? `PENDING (${c.progressToGoalPct}%)` : 'PENDING · ACTIVE';
  }
}

function formatCallReturnDisplay(c: BullBearCallRecord): string {
  if (c.status === 'PENDING') {
    return c.progressToGoalPct != null ? `Pending (${c.progressToGoalPct}%)` : 'Pending';
  }
  return c.returnPct != null ? formatPct(c.returnPct) : '—';
}

function formatBullBearCohortLabel(report: BullBearAccuracyReport): string {
  switch (report.appliedWindow) {
    case 'today':
      return 'Today';
    case 'last_1d':
      return '1-Day Range (Last 24h)';
    case '1d_ago':
      return 'Yesterday (1D Ago)';
    case '2d_ago':
      return '2 Days Ago';
    case '3d_ago':
      return '3 Days Ago';
    case 'last_3d':
      return '3-Day Range (Last 72h)';
    case 'last_7d':
      return '7-Day Range (Last 7 Days)';
    case 'date':
      return report.appliedDate ? `Date: ${report.appliedDate}` : 'Custom Date';
    default:
      return 'All History';
  }
}

function safeIsoSlice(ts: string | number | null | undefined, start: number, end: number): string {
  if (ts === null || ts === undefined || ts === '') return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) {
    const raw = String(ts);
    return raw.slice(start, end) || '—';
  }
  return d.toISOString().slice(start, end).replace('T', ' ');
}

export interface ShortGoalAccuracyExportOptions {
  longOnlyMode?: boolean;
  searchQuery?: string;
  filterSummaryLabel?: string;
}

export function downloadBullBearAccuracyPdf(
  report: BullBearAccuracyReport,
  filteredCalls?: BullBearCallRecord[],
  options?: ShortGoalAccuracyExportOptions
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedStr = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const longOnlyMode = Boolean(options?.longOnlyMode);
  const q = options?.searchQuery?.trim().toLowerCase() ?? '';
  const calls = (filteredCalls ?? report.calls).filter((c) => {
    if (longOnlyMode && c.direction !== 'bullish') return false;
    if (q && !c.symbol.toLowerCase().includes(q) && !c.pair.toLowerCase().includes(q)) return false;
    return true;
  });
  const s = report.summary;
  const cohortLabel = formatBullBearCohortLabel(report);

  let y = drawReportMasthead(doc, {
    badgeLabel: 'SHORT REPORT · GOAL ACCURACY AUDIT',
    statusTag: longOnlyMode ? '0 AI TOKENS · LONGS-ONLY SHORT BRIEF' : '0 AI TOKENS · EXECUTIVE SHORT BRIEF',
    title: 'Bull & Bear Goal Accuracy Short Report',
    metadataItems: [
      `Cohort: ${cohortLabel}${report.appliedHorizon && report.appliedHorizon !== 'all' ? ` (${report.appliedHorizon})` : ''}`,
      `Graded Calls: ${s.gradedCalls}`,
      `Live Pending: ${s.pendingCalls}`,
      options?.filterSummaryLabel
        ? options.filterSummaryLabel
        : `Avg Dir Return: ${s.avgDirectionalReturnPct != null ? formatPct(s.avgDirectionalReturnPct) : '—'}`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [16, 185, 129],
      [56, 189, 248],
      [99, 102, 241],
    ],
  });

  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'OVERALL ACCURACY',
        value: s.overallAccuracyPct != null ? `${s.overallAccuracyPct}%` : '—',
        sub: `${s.goalHitCount + s.dirCorrectCount} of ${s.gradedCalls} accurate`,
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
      },
      {
        eyebrow: 'GOAL HIT RATE (TP1)',
        value: s.goalHitRatePct != null ? `${s.goalHitRatePct}%` : '—',
        sub: `${s.goalHitCount} reached Goal`,
        accent: [14, 165, 233],
        subColor: [3, 105, 161],
      },
      {
        eyebrow: 'BULLISH CALLS ACC.',
        value: s.bullishAccuracyPct != null ? `${s.bullishAccuracyPct}%` : '—',
        sub: `Goal Hit: ${s.bullishGoalHitRatePct ?? '—'}% (${s.bullishGraded})`,
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
      },
      longOnlyMode
        ? {
            eyebrow: 'SHORT SIGNALS MODE',
            value: 'OFF',
            sub: 'Longs-Only filter active',
            accent: [100, 116, 139],
            subColor: [71, 85, 105],
          }
        : {
            eyebrow: 'BEARISH CALLS ACC.',
            value: s.bearishAccuracyPct != null ? `${s.bearishAccuracyPct}%` : '—',
            sub: `Goal Hit: ${s.bearishGoalHitRatePct ?? '—'}% (${s.bearishGraded})`,
            accent: [244, 63, 94],
            subColor: [225, 29, 72],
          },
    ],
    y
  );

  // Outcome Calibration Distribution Bar
  const totalGraded = Math.max(1, s.gradedCalls);
  const goalW = (s.goalHitCount / totalGraded) * (pageWidth - 36);
  const dirW = (s.dirCorrectCount / totalGraded) * (pageWidth - 36);
  const stopW = (s.stopHitCount / totalGraded) * (pageWidth - 36);
  const missW = Math.max(0, pageWidth - 36 - goalW - dirW - stopW);

  const distBoxH = 21;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, y, pageWidth - 28, distBoxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('GRADED OUTCOME CALIBRATION BREAKDOWN', 18, y + 6.0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Goal Hit: ${s.goalHitCount}   |   Dir Correct: ${s.dirCorrectCount}   |   Stop Hit: ${s.stopHitCount}   |   Missed: ${s.missedCount}`,
    pageWidth - 18,
    y + 6.0,
    { align: 'right' }
  );

  let curBarX = 18;
  const barY = y + 9.6;
  if (goalW > 0) {
    doc.setFillColor(16, 185, 129);
    doc.rect(curBarX, barY, goalW, 4.6, 'F');
    curBarX += goalW;
  }
  if (dirW > 0) {
    doc.setFillColor(14, 165, 233);
    doc.rect(curBarX, barY, dirW, 4.6, 'F');
    curBarX += dirW;
  }
  if (stopW > 0) {
    doc.setFillColor(244, 63, 94);
    doc.rect(curBarX, barY, stopW, 4.6, 'F');
    curBarX += stopW;
  }
  if (missW > 0) {
    doc.setFillColor(148, 163, 184);
    doc.rect(curBarX, barY, missW, 4.6, 'F');
  }

  // Mini color key beneath bar
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  const keyItems: Array<[string, RgbColor, number]> = [
    ['Goal Hit (TP1/TP2)', [5, 150, 105], 18],
    ['Direction Correct', [3, 105, 161], 56],
    ['Stop Hit', [225, 29, 72], 93],
    ['Missed', [100, 116, 139], 118],
  ];
  for (const [label, col, kx] of keyItems) {
    doc.setFillColor(col[0], col[1], col[2]);
    doc.rect(kx, barY + 6.4, 2.3, 2.3, 'F');
    doc.setTextColor(71, 85, 105);
    doc.text(label, kx + 3.4, barY + 8.3);
  }

  y += distBoxH + 7;

  // Compact Section 01: Top Coins Accuracy Snapshot
  const topCoins = report.bySymbol
    .filter((row) => !q || row.symbol.toLowerCase().includes(q))
    .slice(0, 18);

  if (topCoins.length > 0) {
    y = drawSectionHeading(doc, '01', `Top Coins Goal Accuracy Snapshot (${topCoins.length} Coins)`, y);
    autoTable(doc, {
      startY: y,
      margin: { top: 18, bottom: 18, left: 14, right: 14 },
      head: [['Coin', 'Calls', 'Graded', 'Goal Hits', 'Goal Hit %', 'Accuracy %', 'Avg Dir Return']],
      body: topCoins.map((row) => [
        `${row.symbol}/USDT`,
        String(row.totalCalls),
        String(row.gradedCalls),
        String(row.goalHits),
        row.goalHitRatePct != null ? `${row.goalHitRatePct}%` : '—',
        row.accuracyPct != null ? `${row.accuracyPct}%` : '—',
        row.avgReturnPct != null ? formatPct(row.avgReturnPct) : '—',
      ]),
      styles: {
        fontSize: 7.0,
        cellPadding: 1.7,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const val = String(data.cell.raw ?? '');
        if (data.column.index === 0) {
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 5 && val !== '—') {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 6) {
          const col = getDirectionalColor(val);
          if (col) {
            data.cell.styles.textColor = col;
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });
    y = getLastTableY(doc, y) + 7;
  }

  y = drawSectionHeading(
    doc,
    topCoins.length > 0 ? '02' : '01',
    `Recent Verified Call Outcomes (${Math.min(calls.length, 45)} of ${calls.length})`,
    y
  );

  autoTable(doc, {
    startY: y,
    margin: { top: 18, bottom: 18, left: 14, right: 14 },
    head: [['Time (UTC)', 'Asset', 'Call', 'Hz', 'Entry', 'Goal (TP1)', 'Actual/Live', 'Return %', 'Result']],
    body: calls.slice(0, 45).map((c) => [
      safeIsoSlice(c.createdAt, 5, 16),
      c.symbol,
      c.direction === 'bullish' ? 'BULLISH' : 'BEARISH',
      c.horizon,
      formatPrice(c.entryPrice),
      formatPrice(c.goalPrice),
      formatPrice(c.settledPrice ?? c.livePrice ?? c.entryPrice),
      formatCallReturnDisplay(c),
      formatGoalStatusLabel(c),
    ]),
    styles: {
      fontSize: 7.0,
      cellPadding: 1.8,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const val = String(data.cell.raw ?? '');
      if (data.column.index === 1) {
        data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 2 || data.column.index === 7) {
        const col = getDirectionalColor(val);
        if (col) {
          data.cell.styles.textColor = col;
          data.cell.styles.fontStyle = 'bold';
        }
      } else if (data.column.index === 8) {
        data.cell.styles.fontStyle = 'bold';
        if (val.includes('STRETCH') || val.includes('GOAL HIT')) {
          data.cell.styles.textColor = [5, 150, 105];
        } else if (val.includes('DIR CORRECT')) {
          data.cell.styles.textColor = [3, 105, 161];
        } else if (val.includes('STOP') || val.includes('MISSED')) {
          data.cell.styles.textColor = [225, 29, 72];
        } else {
          data.cell.styles.textColor = [180, 83, 9];
        }
      }
    },
  });

  addPdfRunningChrome(doc, 'Goal Accuracy Short Report', generatedStr);
  doc.save(`qubrix-goal-accuracy-short-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

function getCheckpointCsvValue(c: BullBearCallRecord, day: 1 | 2 | 3): string {
  const cp = c.multiDayCheckpoints?.find((item) => item.day === day);
  if (!cp) return '';
  return cp.returnPct != null ? `${cp.state} (${formatPct(cp.returnPct)})` : cp.state;
}

export function formatBullBearAccuracyAsCsv(calls: BullBearCallRecord[]): string {
  const header = [
    'CreatedAt',
    'Source',
    'Symbol',
    'Direction',
    'Horizon',
    'ScorePct',
    'EntryPrice',
    'GoalPriceTP1',
    'StretchGoalTP2',
    'StopLoss',
    'SettledOrLivePrice',
    'DirectionalReturnPct',
    'AbsErrorPct',
    'OutcomeStatus',
    'Day1_Outcome',
    'Day2_Outcome',
    'Day3_Outcome',
  ].join(',');
  const rows = calls.map((c) =>
    [
      c.createdAt,
      c.source,
      c.symbol,
      c.direction.toUpperCase(),
      c.horizon,
      c.probabilityScore,
      c.entryPrice,
      c.goalPrice,
      c.stretchGoalPrice,
      c.stopLossPrice,
      c.settledPrice ?? c.livePrice ?? '',
      c.status === 'PENDING' ? 'Pending' : (c.returnPct ?? ''),
      c.absErrorPct ?? '',
      formatGoalStatusLabel(c),
      getCheckpointCsvValue(c, 1),
      getCheckpointCsvValue(c, 2),
      getCheckpointCsvValue(c, 3),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

export function formatBullBearAccuracyAsMarkdown(
  report: BullBearAccuracyReport,
  filteredCalls?: BullBearCallRecord[],
  options?: ShortGoalAccuracyExportOptions
): string {
  const s = report.summary;
  const longOnlyMode = Boolean(options?.longOnlyMode);
  const q = options?.searchQuery?.trim().toLowerCase() ?? '';
  const calls = (filteredCalls ?? report.calls).filter((c) => {
    if (longOnlyMode && c.direction !== 'bullish') return false;
    if (q && !c.symbol.toLowerCase().includes(q) && !c.pair.toLowerCase().includes(q)) return false;
    return true;
  });
  const cohortLabel = formatBullBearCohortLabel(report);
  const topCoins = report.bySymbol.filter((r) => !q || r.symbol.toLowerCase().includes(q)).slice(0, 18);

  const lines: string[] = [
    `# ${COMPANY_NAME}`,
    `## Goal Accuracy Short Report (Executive Audit)`,
    `Cohort: ${cohortLabel}${report.appliedHorizon && report.appliedHorizon !== 'all' ? ` · Horizon: ${report.appliedHorizon}` : ''} | Mode: ${longOnlyMode ? 'Longs-Only (Short Signals OFF)' : 'Full Bull & Bear'} | Generated: ${new Date().toISOString()}`,
    '',
    `- **Overall Accuracy**: ${s.overallAccuracyPct ?? '—'}% (${s.goalHitCount + s.dirCorrectCount} of ${s.gradedCalls} graded)`,
    `- **Goal Hit Rate (TP1)**: ${s.goalHitRatePct ?? '—'}% (${s.goalHitCount} hit goal)`,
    `- **Bullish Accuracy**: ${s.bullishAccuracyPct ?? '—'}% (Goal Hit: ${s.bullishGoalHitRatePct ?? '—'}% across ${s.bullishGraded} graded)`,
    longOnlyMode
      ? `- **Short Signals**: OFF (Longs-Only Mode)`
      : `- **Bearish Accuracy**: ${s.bearishAccuracyPct ?? '—'}% (Goal Hit: ${s.bearishGoalHitRatePct ?? '—'}% across ${s.bearishGraded} graded)`,
    `- **Avg Directional Return**: ${s.avgDirectionalReturnPct != null ? formatPct(s.avgDirectionalReturnPct) : '—'} | **Live Pending**: ${s.pendingCalls}`,
    '',
    `### Top Coins Accuracy Snapshot (${topCoins.length} Coins)`,
    '| Coin | Calls | Graded | Goal Hits | Goal Hit % | Accuracy % | Avg Dir Return |',
    '|---|---|---|---|---|---|---|',
    ...topCoins.map(
      (r) =>
        `| ${r.symbol}/USDT | ${r.totalCalls} | ${r.gradedCalls} | ${r.goalHits} | ${r.goalHitRatePct ?? '—'}% | ${r.accuracyPct ?? '—'}% | ${r.avgReturnPct != null ? formatPct(r.avgReturnPct) : '—'} |`
    ),
    '',
    `### Recent Verified Call Outcomes (${Math.min(calls.length, 45)} of ${calls.length})`,
    '| Time (UTC) | Asset | Call | Horizon | Entry | Goal (TP1) | Actual / Live | Return % | 1D · 2D · 3D | Status |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...calls.slice(0, 45).map((c) => {
      const trail = (c.multiDayCheckpoints ?? [])
        .map((cp) => `${cp.label}:${cp.state === 'GOAL_HIT' ? 'HIT' : cp.state === 'STRETCH_HIT' ? 'TP2' : cp.state === 'STOP_HIT' ? 'SL' : cp.state === 'AWAITING' ? 'LIVE' : cp.state}`)
        .join(' · ') || '—';
      return `| ${safeIsoSlice(c.createdAt, 0, 16)} | ${c.symbol}/USDT | ${c.direction.toUpperCase()} | ${c.horizon} | ${formatPrice(c.entryPrice)} | ${formatPrice(c.goalPrice)} | ${formatPrice(c.settledPrice ?? c.livePrice ?? c.entryPrice)} | ${formatCallReturnDisplay(c)} | ${trail} | ${formatGoalStatusLabel(c)} |`;
    }),
  ];
  return lines.join('\n');
}

export interface DetailedGoalAccuracyExportOptions {
  filteredCalls?: BullBearCallRecord[];
  longOnlyMode?: boolean;
  searchQuery?: string;
  filterSummaryLabel?: string;
}

export function buildFallbackGoalAccuracyDetailedPayload(
  report: BullBearAccuracyReport,
  summaries: CoinSummaryQuant[] = [],
  overview?: GlobalMarketOverview | null
): GoalAccuracyDetailedReportPayload {
  const accuracyBySym = new Map(
    report.bySymbol.map((row) => [
      row.symbol.toUpperCase(),
      {
        totalCalls: row.totalCalls,
        gradedCalls: row.gradedCalls,
        goalHits: row.goalHits,
        accurateCount: row.accurateCount,
        goalHitRatePct: row.goalHitRatePct,
        accuracyPct: row.accuracyPct,
        avgReturnPct: row.avgReturnPct,
      },
    ])
  );

  const summaryMap = new Map<string, CoinSummaryQuant>();
  for (const s of summaries) {
    summaryMap.set(s.asset.symbol.toUpperCase(), s);
  }

  const orderedSyms: string[] = [];
  const seen = new Set<string>();
  const push = (sym: string) => {
    const clean = sym.toUpperCase();
    if (!seen.has(clean)) {
      seen.add(clean);
      orderedSyms.push(clean);
    }
  };
  report.bySymbol.forEach((r) => push(r.symbol));
  report.calls.forEach((c) => push(c.symbol));
  summaries.forEach((s) => push(s.asset.symbol));

  const coinDetails: GoalAccuracyCoinDetailBundle[] = orderedSyms.slice(0, 150).map((sym) => {
    const s = summaryMap.get(sym);
    const accStats = accuracyBySym.get(sym) ?? null;
    if (s) {
      const f24 = s.forecast24h;
      const cp = s.consensusPlan;
      const predictions: CoinPredictionDigest[] = f24
        ? [
            {
              horizon: f24.horizon,
              horizonHours: f24.horizonHours,
              currentPrice: f24.currentPrice,
              predictedPrice: f24.predictedPrice,
              expectedChangePct: f24.expectedChangePct,
              bullishProb: f24.bullishProb,
              neutralProb: f24.neutralProb,
              bearishProb: f24.bearishProb,
              confidence: f24.confidence,
              lowerBound: f24.lowerBound,
              upperBound: f24.upperBound,
              bias: f24.priceIdea?.bias ?? (cp?.action === 'SHORT' ? 'Short' : cp?.action === 'LONG' ? 'Long' : 'Neutral'),
              entryZoneLow: f24.priceIdea?.entryZoneLow ?? cp?.entryZoneLow ?? null,
              entryZoneHigh: f24.priceIdea?.entryZoneHigh ?? cp?.entryZoneHigh ?? null,
              stopLoss: f24.priceIdea?.stopLoss ?? cp?.stopLoss ?? null,
              takeProfit1: f24.priceIdea?.takeProfit1 ?? cp?.takeProfit1 ?? null,
              takeProfit2: f24.priceIdea?.takeProfit2 ?? cp?.takeProfit2 ?? null,
              riskRewardRatio: f24.priceIdea?.riskRewardRatio ?? cp?.riskReward1 ?? null,
              tp1HitProbPct: f24.priceIdea?.tp1HitProbPct ?? cp?.tp1HitProbPct ?? null,
              setupType: f24.priceIdea?.setupType ?? cp?.headline ?? 'Quantitative Ensemble',
            },
          ]
        : cp
          ? [
              {
                horizon: '24h',
                horizonHours: 24,
                currentPrice: s.asset.currentPrice,
                predictedPrice: cp.takeProfit1,
                expectedChangePct: cp.action === 'SHORT' ? -Math.abs(cp.tp1Pct) : Math.abs(cp.tp1Pct),
                bullishProb: cp.action === 'SHORT' ? Math.max(10, 100 - cp.tp1HitProbPct) : cp.tp1HitProbPct,
                neutralProb: 20,
                bearishProb: cp.action === 'SHORT' ? cp.tp1HitProbPct : Math.max(10, 80 - cp.tp1HitProbPct),
                confidence: Math.min(92, cp.tp1HitProbPct + 12),
                lowerBound: Math.min(cp.stopLoss, cp.takeProfit2),
                upperBound: Math.max(cp.stopLoss, cp.takeProfit2),
                bias: cp.action === 'SHORT' ? 'Short' : cp.action === 'LONG' ? 'Long' : 'Neutral',
                entryZoneLow: cp.entryZoneLow,
                entryZoneHigh: cp.entryZoneHigh,
                stopLoss: cp.stopLoss,
                takeProfit1: cp.takeProfit1,
                takeProfit2: cp.takeProfit2,
                riskRewardRatio: cp.riskReward1,
                tp1HitProbPct: cp.tp1HitProbPct,
                setupType: cp.headline || 'MTF Consensus Trade Plan',
              },
            ]
          : [];
      return {
        symbol: s.asset.symbol,
        name: s.asset.name,
        pair: s.asset.primaryPair,
        exchanges: s.asset.exchanges,
        spotPrice: s.asset.currentPrice,
        change24hPct: s.asset.change24hPct,
        marketCap: s.asset.marketCap,
        volume24h: s.asset.volume24h,
        signalLabel: s.signal.label,
        signalScore: s.signal.score,
        conviction: s.signal.conviction ?? 'Moderate',
        regime: s.signal.regime ?? s.trend,
        trend: s.trend,
        rsi14: s.rsi14,
        macdCrossover: s.macdCrossover,
        atrPct: null,
        vwap: null,
        smcBias: s.trend === 'Bullish' ? 'bullish' : s.trend === 'Bearish' ? 'bearish' : 'ranging',
        smcZone: '—',
        supportLevels: [],
        resistanceLevels: [],
        openInterestUsd: null,
        fundingRatePct: null,
        longShortRatio: null,
        scannerFlags: s.scannerFlags.slice(0, 5),
        reasoning: s.signal.reasoning.slice(0, 4),
        hasDeepAnalysis: Boolean(f24),
        accuracyStats: accStats,
        predictions,
      };
    }

    const latestCall = report.calls.find((c) => c.symbol.toUpperCase() === sym);
    const isBull = latestCall ? latestCall.direction === 'bullish' : true;
    const price = latestCall?.settledPrice ?? latestCall?.livePrice ?? latestCall?.entryPrice ?? 0;
    return {
      symbol: sym,
      name: sym,
      pair: latestCall?.pair ?? `${sym}/USDT`,
      exchanges: ['Binance', 'Bybit'],
      spotPrice: price,
      change24hPct: latestCall?.returnPct ?? 0,
      marketCap: null,
      volume24h: 0,
      signalLabel: isBull ? 'Buy' : 'Sell',
      signalScore: latestCall?.signalScore ?? 0,
      conviction: 'Moderate',
      regime: 'Recorded Cohort',
      trend: isBull ? 'Bullish' : 'Bearish',
      rsi14: null,
      macdCrossover: 'none',
      atrPct: null,
      vwap: null,
      smcBias: isBull ? 'bullish' : 'bearish',
      smcZone: '—',
      supportLevels: [],
      resistanceLevels: [],
      openInterestUsd: null,
      fundingRatePct: null,
      longShortRatio: null,
      scannerFlags: [],
      reasoning: latestCall?.reasons?.slice(0, 3) ?? ['Tracked in Bull/Bear Goal Accuracy ledger'],
      hasDeepAnalysis: false,
      accuracyStats: accStats,
      predictions: [],
    };
  });

  const fallbackOverview: GlobalMarketOverview = overview ?? {
    totalMarketCapUsd: 0,
    totalVolume24hUsd: 0,
    btcDominancePct: 0,
    ethDominancePct: 0,
    trackedCoinsCount: coinDetails.length,
    bullishCoinsCount: coinDetails.filter((c) => c.trend === 'Bullish').length,
    bearishCoinsCount: coinDetails.filter((c) => c.trend === 'Bearish').length,
    neutralCoinsCount: coinDetails.filter((c) => c.trend === 'Neutral').length,
    fearGreedIndex: null,
    overallSentiment: 'Neutral',
    lastUpdated: Date.now(),
    providers: {},
  };

  return {
    generatedAt: Date.now(),
    report,
    overview: fallbackOverview,
    coinDetails,
  };
}

function getCoinPredictionByHorizon(
  coin: GoalAccuracyCoinDetailBundle,
  horizon: string
): CoinPredictionDigest | undefined {
  return coin.predictions.find((p) => p.horizon === horizon);
}

function getPrimaryPrediction(coin: GoalAccuracyCoinDetailBundle): CoinPredictionDigest | undefined {
  return (
    getCoinPredictionByHorizon(coin, '24h') ??
    getCoinPredictionByHorizon(coin, '4h') ??
    coin.predictions[0]
  );
}

function getEffectiveCoinSignalDisplay(
  coin: GoalAccuracyCoinDetailBundle,
  longOnlyMode: boolean
): { label: string; scoreText: string } {
  const disp = getDisplaySignal(
    { score: coin.signalScore, label: coin.signalLabel },
    longOnlyMode
  );
  return {
    label: disp.displayLabel,
    scoreText: disp.suppressedShort ? 'OFF' : `${disp.score}`,
  };
}

function getEffectivePredictionBias(
  pred: CoinPredictionDigest | undefined,
  longOnlyMode: boolean
): string {
  if (!pred) return '—';
  if (longOnlyMode && pred.bias === 'Short') return 'Short Off';
  return pred.bias;
}

export function prepareDetailedGoalAccuracyExport(
  payload: GoalAccuracyDetailedReportPayload,
  options?: DetailedGoalAccuracyExportOptions
): {
  report: BullBearAccuracyReport;
  calls: BullBearCallRecord[];
  coins: GoalAccuracyCoinDetailBundle[];
  overview: GlobalMarketOverview;
  longOnlyMode: boolean;
} {
  const longOnlyMode = Boolean(options?.longOnlyMode);
  const q = options?.searchQuery?.trim().toLowerCase() ?? '';

  const baseCalls = options?.filteredCalls ?? payload.report.calls;
  const calls = baseCalls.filter((c) => {
    if (longOnlyMode && c.direction !== 'bullish') return false;
    if (q && !c.symbol.toLowerCase().includes(q) && !c.pair.toLowerCase().includes(q)) return false;
    return true;
  });

  const coins = payload.coinDetails.filter((c) => {
    if (
      q &&
      !c.symbol.toLowerCase().includes(q) &&
      !c.name.toLowerCase().includes(q) &&
      !c.pair.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return {
    report: payload.report,
    calls,
    coins,
    overview: payload.overview,
    longOnlyMode,
  };
}

export function downloadDetailedGoalAccuracyPdf(
  payload: GoalAccuracyDetailedReportPayload,
  options?: DetailedGoalAccuracyExportOptions
) {
  const { report, calls, coins, longOnlyMode } = prepareDetailedGoalAccuracyExport(payload, options);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedStr = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const s = report.summary;
  const cohortLabel = formatBullBearCohortLabel(report);
  const coinsWithPreds = coins.filter((c) => c.predictions.length > 0);
  const dossierCoins = coins.filter(
    (c) => c.predictions.length > 0 || c.accuracyStats !== null
  );

  let y = drawReportMasthead(doc, {
    badgeLabel: 'GOAL ACCURACY & COIN DETAILS',
    statusTag: longOnlyMode ? '0 AI TOKENS · LONGS-ONLY MODE' : '0 AI TOKENS · BINANCE & BYBIT VERIFIED',
    title: 'Goal Accuracy, All-Coins Details & Market Predictions',
    metadataItems: [
      `Cohort: ${cohortLabel}${report.appliedHorizon && report.appliedHorizon !== 'all' ? ` (${report.appliedHorizon})` : ''}`,
      `Coins: ${coins.length} (${coinsWithPreds.length} ML Predicts)`,
      `Calls: ${calls.length}`,
      options?.filterSummaryLabel ? options.filterSummaryLabel : `Graded: ${s.gradedCalls}`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [16, 185, 129],
      [56, 189, 248],
      [99, 102, 241],
    ],
  });

  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'OVERALL ACCURACY',
        value: s.overallAccuracyPct != null ? `${s.overallAccuracyPct}%` : '—',
        sub: `${s.goalHitCount + s.dirCorrectCount} of ${s.gradedCalls} accurate`,
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
      },
      {
        eyebrow: 'GOAL HIT RATE (TP1)',
        value: s.goalHitRatePct != null ? `${s.goalHitRatePct}%` : '—',
        sub: `${s.goalHitCount} reached TP1 goal`,
        accent: [14, 165, 233],
        subColor: [3, 105, 161],
      },
      {
        eyebrow: 'BULLISH CALLS ACC.',
        value: s.bullishAccuracyPct != null ? `${s.bullishAccuracyPct}%` : '—',
        sub: `Hit: ${s.bullishGoalHitRatePct ?? '—'}% (${s.bullishGraded} graded)`,
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
      },
      longOnlyMode
        ? {
            eyebrow: 'SHORT SIGNALS MODE',
            value: 'OFF',
            sub: 'Longs-Only filter active',
            accent: [100, 116, 139],
            subColor: [71, 85, 105],
          }
        : {
            eyebrow: 'BEARISH CALLS ACC.',
            value: s.bearishAccuracyPct != null ? `${s.bearishAccuracyPct}%` : '—',
            sub: `Hit: ${s.bearishGoalHitRatePct ?? '—'}% (${s.bearishGraded} graded)`,
            accent: [244, 63, 94],
            subColor: [225, 29, 72],
          },
    ],
    y
  );

  // Outcome Calibration Distribution Bar
  const totalGraded = Math.max(1, s.gradedCalls);
  const goalW = (s.goalHitCount / totalGraded) * (pageWidth - 36);
  const dirW = (s.dirCorrectCount / totalGraded) * (pageWidth - 36);
  const stopW = (s.stopHitCount / totalGraded) * (pageWidth - 36);
  const missW = Math.max(0, pageWidth - 36 - goalW - dirW - stopW);

  const distBoxH = 21;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, y, pageWidth - 28, distBoxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('GRADED OUTCOME CALIBRATION & MULTI-DAY FOLLOW-UP', 18, y + 6.0);

  const follow = report.multiDayFollowUp;
  const followSummary = follow && follow.evaluatedCalls > 0
    ? `1D Hit: ${follow.day1GoalHitRatePct ?? '—'}%  |  2D Hit: ${follow.day2GoalHitRatePct ?? '—'}%  |  3D Hit: ${follow.day3GoalHitRatePct ?? '—'}%`
    : `Goal Hit: ${s.goalHitCount}   |   Dir Correct: ${s.dirCorrectCount}   |   Stop: ${s.stopHitCount}   |   Missed: ${s.missedCount}`;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(sanitizePdfText(followSummary), pageWidth - 18, y + 6.0, { align: 'right' });

  let curBarX = 18;
  const barY = y + 9.6;
  if (goalW > 0) {
    doc.setFillColor(16, 185, 129);
    doc.rect(curBarX, barY, goalW, 4.6, 'F');
    curBarX += goalW;
  }
  if (dirW > 0) {
    doc.setFillColor(14, 165, 233);
    doc.rect(curBarX, barY, dirW, 4.6, 'F');
    curBarX += dirW;
  }
  if (stopW > 0) {
    doc.setFillColor(244, 63, 94);
    doc.rect(curBarX, barY, stopW, 4.6, 'F');
    curBarX += stopW;
  }
  if (missW > 0) {
    doc.setFillColor(148, 163, 184);
    doc.rect(curBarX, barY, missW, 4.6, 'F');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  const keyItems: Array<[string, RgbColor, number]> = [
    [`Goal Hit (${s.goalHitCount})`, [5, 150, 105], 18],
    [`Dir Correct (${s.dirCorrectCount})`, [3, 105, 161], 54],
    [`Stop Hit (${s.stopHitCount})`, [225, 29, 72], 92],
    [`Missed (${s.missedCount})`, [100, 116, 139], 124],
    [`Live Pending (${s.pendingCalls})`, [180, 83, 9], 154],
  ];
  for (const [label, col, kx] of keyItems) {
    doc.setFillColor(col[0], col[1], col[2]);
    doc.rect(kx, barY + 6.4, 2.3, 2.3, 'F');
    doc.setTextColor(71, 85, 105);
    doc.text(label, kx + 3.4, barY + 8.3);
  }

  y += distBoxH + 6;

  // Section 01: All-Coins Goal Accuracy & Market Details Scorecard
  y = drawSectionHeading(
    doc,
    '01',
    `All Coins Goal Accuracy & Live Market Scorecard (${coins.length} Coins)`,
    y
  );

  autoTable(doc, {
    startY: y,
    margin: { top: 18, bottom: 18, left: 14, right: 14 },
    styles: {
      fontSize: 6.6,
      cellPadding: 1.7,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    head: [
      [
        'Asset',
        'Feeds',
        'Spot Price',
        '24H %',
        '24H Vol',
        'Signal',
        'RSI',
        'Graded',
        'Goal Hit %',
        'Acc %',
        '24H Predict',
      ],
    ],
    body: coins.map((c) => {
      const sig = getEffectiveCoinSignalDisplay(c, longOnlyMode);
      const p24 = getPrimaryPrediction(c);
      const pred24Str = p24
        ? `${formatPrice(p24.predictedPrice)} (${formatPct(p24.expectedChangePct)})`
        : '—';
      const acc = c.accuracyStats;
      return [
        `${c.symbol}/USDT`,
        sanitizePdfText(c.exchanges.join('/')),
        formatPrice(c.spotPrice),
        formatPct(c.change24hPct),
        formatCompactUsd(c.volume24h),
        `${sig.label} (${sig.scoreText})`,
        c.rsi14 !== null ? c.rsi14.toFixed(1) : '—',
        acc ? `${acc.gradedCalls}/${acc.totalCalls}` : '—',
        acc?.goalHitRatePct != null ? `${acc.goalHitRatePct}%` : '—',
        acc?.accuracyPct != null ? `${acc.accuracyPct}%` : '—',
        pred24Str,
      ];
    }),
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const raw = String(data.cell.raw ?? '');
      if (data.column.index === 0) {
        data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 3 || data.column.index === 10) {
        const col = getDirectionalColor(raw);
        if (col) {
          data.cell.styles.textColor = col;
          data.cell.styles.fontStyle = 'bold';
        }
      } else if (data.column.index === 5) {
        if (raw.includes('Buy')) data.cell.styles.textColor = [5, 150, 105];
        else if (raw.includes('Sell')) data.cell.styles.textColor = [225, 29, 72];
        data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 9 && raw !== '—') {
        data.cell.styles.textColor = [5, 150, 105];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  y = getLastTableY(doc, y) + 7;

  // Section 02: All-Coins Market Predictions & Trade Plans Matrix
  if (coinsWithPreds.length > 0) {
    y = drawSectionHeading(
      doc,
      '02',
      `All Coins Market Predictions & Trade Plans (${coinsWithPreds.length} Coins)`,
      y
    );

    autoTable(doc, {
      startY: y,
      margin: { top: 18, bottom: 18, left: 14, right: 14 },
      styles: {
        fontSize: 6.4,
        cellPadding: 1.6,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      headStyles: { fillColor: [3, 105, 161], textColor: [240, 249, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      head: [
        [
          'Coin',
          'Bias',
          '1H Predict',
          '4H Predict',
          '24H Predict',
          '7D Predict',
          'Entry Zone',
          'Stop Loss',
          'Goal TP1',
          'Goal TP2',
          'R:R',
          'B/Br Odds',
          'Conf',
        ],
      ],
      body: coinsWithPreds.map((c) => {
        const p1 = getCoinPredictionByHorizon(c, '1h');
        const p4 = getCoinPredictionByHorizon(c, '4h');
        const p24 = getPrimaryPrediction(c);
        const p7d = getCoinPredictionByHorizon(c, '7d');
        const fmtHorizon = (p?: CoinPredictionDigest) =>
          p ? `${formatPrice(p.predictedPrice)} (${formatPct(p.expectedChangePct)})` : '—';

        const effectiveBias = getEffectivePredictionBias(p24, longOnlyMode);
        const suppressShortLevels = longOnlyMode && p24?.bias === 'Short';
        const entryStr =
          !suppressShortLevels && p24?.entryZoneLow != null && p24?.entryZoneHigh != null
            ? `${formatPrice(p24.entryZoneLow)} - ${formatPrice(p24.entryZoneHigh)}`
            : '—';

        return [
          c.symbol,
          effectiveBias,
          fmtHorizon(p1),
          fmtHorizon(p4),
          fmtHorizon(p24),
          fmtHorizon(p7d),
          entryStr,
          !suppressShortLevels && p24?.stopLoss != null ? formatPrice(p24.stopLoss) : '—',
          !suppressShortLevels && p24?.takeProfit1 != null ? formatPrice(p24.takeProfit1) : '—',
          !suppressShortLevels && p24?.takeProfit2 != null ? formatPrice(p24.takeProfit2) : '—',
          !suppressShortLevels && p24?.riskRewardRatio != null ? `${p24.riskRewardRatio}:1` : '—',
          p24 ? `${p24.bullishProb}/${p24.bearishProb}%` : '—',
          p24 ? `${p24.confidence}%` : '—',
        ];
      }),
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const val = String(data.cell.raw ?? '');
        if (data.column.index === 0) {
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 1) {
          if (val === 'Long') {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'Short') {
            data.cell.styles.textColor = [225, 29, 72];
            data.cell.styles.fontStyle = 'bold';
          }
        } else if (data.column.index >= 2 && data.column.index <= 5) {
          const col = getDirectionalColor(val);
          if (col) data.cell.styles.textColor = col;
        }
      },
    });

    y = getLastTableY(doc, y) + 7;
  }

  // Section 03: Verified Bull & Bear Call Outcomes Ledger
  y = drawSectionHeading(
    doc,
    '03',
    `Verified Bull & Bear Call Outcomes Ledger (${calls.length} Calls)`,
    y
  );

  if (calls.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text('No recorded calls matched the active date/direction filter.', 14, y + 3);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { top: 18, bottom: 18, left: 14, right: 14 },
      head: [
        [
          'Time (UTC)',
          'Asset',
          'Call',
          'Hz',
          'Entry',
          'Goal TP1',
          'Stretch TP2',
          'Stop Loss',
          'Actual/Live',
          'Return %',
          '1D/2D/3D',
          'Result',
        ],
      ],
      body: calls.slice(0, 150).map((c) => {
        const trail = (c.multiDayCheckpoints ?? [])
          .map(
            (cp) =>
              `${cp.label}:${
                cp.state === 'STRETCH_HIT'
                  ? 'TP2'
                  : cp.state === 'GOAL_HIT'
                    ? 'HIT'
                    : cp.state === 'STOP_HIT'
                      ? 'SL'
                      : cp.state === 'AWAITING'
                        ? 'LIVE'
                        : cp.state
              }`
          )
          .join(' ');
        return [
          safeIsoSlice(c.createdAt, 5, 16),
          c.symbol,
          c.direction === 'bullish' ? 'BULLISH' : 'BEARISH',
          c.horizon,
          formatPrice(c.entryPrice),
          formatPrice(c.goalPrice),
          formatPrice(c.stretchGoalPrice),
          formatPrice(c.stopLossPrice),
          formatPrice(c.settledPrice ?? c.livePrice ?? c.entryPrice),
          formatCallReturnDisplay(c),
          trail || '—',
          formatGoalStatusLabel(c),
        ];
      }),
      styles: {
        fontSize: 6.3,
        cellPadding: 1.5,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [248, 250, 252], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const val = String(data.cell.raw ?? '');
        if (data.column.index === 1) {
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 2 || data.column.index === 9) {
          const col = getDirectionalColor(val);
          if (col) {
            data.cell.styles.textColor = col;
            data.cell.styles.fontStyle = 'bold';
          }
        } else if (data.column.index === 11) {
          data.cell.styles.fontStyle = 'bold';
          if (val.includes('STRETCH') || val.includes('GOAL HIT')) {
            data.cell.styles.textColor = [5, 150, 105];
          } else if (val.includes('DIR CORRECT')) {
            data.cell.styles.textColor = [3, 105, 161];
          } else if (val.includes('STOP') || val.includes('MISSED')) {
            data.cell.styles.textColor = [225, 29, 72];
          } else {
            data.cell.styles.textColor = [180, 83, 9];
          }
        }
      },
    });
    y = getLastTableY(doc, y) + 8;
  }

  // Section 04: Individual Coin Details & Multi-Horizon Market Prediction Dossiers
  if (dossierCoins.length > 0) {
    y = drawSectionHeading(
      doc,
      '04',
      `Individual Coin Details & Market Prediction Dossiers (${dossierCoins.length} Coins)`,
      y
    );

    for (const coin of dossierCoins) {
      const approxHeight = 38 + Math.max(1, coin.predictions.length) * 5.2;
      y = ensureSpace(doc, y, Math.min(approxHeight, 88));

      const sig = getEffectiveCoinSignalDisplay(coin, longOnlyMode);
      const acc = coin.accuracyStats;

      // Coin Header Banner Strip
      doc.setFillColor(15, 23, 42);
      doc.roundedRect(14, y, pageWidth - 28, 12.5, 1.4, 1.4, 'F');
      doc.setFillColor(
        coin.change24hPct >= 0 ? 16 : 244,
        coin.change24hPct >= 0 ? 185 : 63,
        coin.change24hPct >= 0 ? 129 : 94
      );
      doc.rect(14, y, 1.8, 12.5, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(248, 250, 252);
      doc.text(sanitizePdfText(`${coin.name} (${coin.pair})`), 18, y + 5.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(148, 163, 184);
      doc.text(
        sanitizePdfText(
          `Spot: ${formatPrice(coin.spotPrice)} (${formatPct(coin.change24hPct)})  |  Vol: ${formatCompactUsd(coin.volume24h)}  |  MCap: ${formatCompactUsd(coin.marketCap)}  |  Feeds: ${coin.exchanges.join(', ')}`
        ),
        18,
        y + 10.1
      );

      // Right-aligned Signal & Goal Accuracy summary inside banner
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(56, 189, 248);
      doc.text(
        sanitizePdfText(`Signal: ${sig.label} (${sig.scoreText}/100)`),
        pageWidth - 17,
        y + 5.2,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(52, 211, 153);
      const accLabel = acc
        ? `Goal Proof: ${acc.accuracyPct ?? '—'}% Acc · ${acc.goalHitRatePct ?? '—'}% Hit (${acc.gradedCalls}/${acc.totalCalls})`
        : 'Goal Proof: Live Monitoring';
      doc.text(sanitizePdfText(accLabel), pageWidth - 17, y + 10.1, { align: 'right' });

      y += 14;

      // Telemetry Summary Box
      const supStr = coin.supportLevels.length > 0 ? coin.supportLevels.map((v) => formatPrice(v)).join(', ') : '—';
      const resStr = coin.resistanceLevels.length > 0 ? coin.resistanceLevels.map((v) => formatPrice(v)).join(', ') : '—';
      const derivStr =
        coin.openInterestUsd != null
          ? `OI ${formatCompactUsd(coin.openInterestUsd)} | Fund ${coin.fundingRatePct ?? '—'}% | L/S ${coin.longShortRatio ?? '—'}`
          : 'Spot Exchange Telemetry';
      const driverStr =
        (longOnlyMode
          ? coin.reasoning.filter((r) => !r.toLowerCase().includes('bearish') && !r.toLowerCase().includes('short'))
          : coin.reasoning
        )
          .slice(0, 2)
          .join(' | ') || 'Quantitative multi-factor alignment';

      const telLine1 = sanitizePdfText(
        `Regime: ${coin.regime} (${coin.conviction})  |  RSI(14): ${coin.rsi14 ?? '—'}  |  ATR: ${coin.atrPct != null ? `${coin.atrPct}%` : '—'}  |  MACD: ${coin.macdCrossover}  |  SMC: ${coin.smcBias} (${coin.smcZone})`
      );
      const telLine2 = sanitizePdfText(
        `Support: ${supStr}  |  Resistance: ${resStr}  |  Derivatives: ${derivStr}`
      );
      const telLine3 = sanitizePdfText(`Key Drivers: ${driverStr}`);

      const wrappedDriver = doc.splitTextToSize(telLine3, pageWidth - 36) as string[];
      const boxH = 12.5 + wrappedDriver.length * 3.7;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(14, y, pageWidth - 28, boxH, 1.2, 1.2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.setTextColor(30, 41, 59);
      doc.text(telLine1, 17, y + 4.5);
      doc.text(telLine2, 17, y + 8.7);
      doc.setTextColor(71, 85, 105);
      let dy = y + 12.9;
      for (const dl of wrappedDriver) {
        doc.text(dl, 17, dy);
        dy += 3.7;
      }
      y += boxH + 2;

      if (coin.predictions.length > 0) {
        autoTable(doc, {
          startY: y,
          margin: { top: 18, bottom: 18, left: 14, right: 14 },
          styles: {
            fontSize: 6.2,
            cellPadding: 1.4,
            textColor: [30, 41, 59],
            lineColor: [226, 232, 240],
            lineWidth: 0.12,
          },
          headStyles: { fillColor: [30, 41, 59], textColor: [241, 245, 249], fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          head: [
            [
              'Horizon',
              'Bias',
              'Predicted',
              'Exp %',
              'Entry Zone',
              'Stop Loss',
              'TP1',
              'TP2',
              'R:R',
              'B / N / Br',
              'Conf',
            ],
          ],
          body: coin.predictions.map((p) => {
            const suppressShort = longOnlyMode && p.bias === 'Short';
            const entry =
              !suppressShort && p.entryZoneLow != null && p.entryZoneHigh != null
                ? `${formatPrice(p.entryZoneLow)} - ${formatPrice(p.entryZoneHigh)}`
                : '—';
            return [
              p.horizon,
              getEffectivePredictionBias(p, longOnlyMode),
              formatPrice(p.predictedPrice),
              formatPct(p.expectedChangePct),
              entry,
              !suppressShort && p.stopLoss != null ? formatPrice(p.stopLoss) : '—',
              !suppressShort && p.takeProfit1 != null ? formatPrice(p.takeProfit1) : '—',
              !suppressShort && p.takeProfit2 != null ? formatPrice(p.takeProfit2) : '—',
              !suppressShort && p.riskRewardRatio != null ? `${p.riskRewardRatio}:1` : '—',
              `${p.bullishProb}/${p.neutralProb}/${p.bearishProb}%`,
              `${p.confidence}%`,
            ];
          }),
          didParseCell: (data) => {
            if (data.section !== 'body') return;
            const raw = String(data.cell.raw ?? '');
            if (data.column.index === 0) data.cell.styles.fontStyle = 'bold';
            if (data.column.index === 1) {
              if (raw === 'Long') {
                data.cell.styles.textColor = [5, 150, 105];
                data.cell.styles.fontStyle = 'bold';
              } else if (raw === 'Short') {
                data.cell.styles.textColor = [225, 29, 72];
                data.cell.styles.fontStyle = 'bold';
              }
            }
            if (data.column.index === 3) {
              const col = getDirectionalColor(raw);
              if (col) {
                data.cell.styles.textColor = col;
                data.cell.styles.fontStyle = 'bold';
              }
            }
          },
        });
        y = getLastTableY(doc, y) + 6;
      } else {
        y += 4;
      }
    }
  }

  addPdfRunningChrome(doc, 'Goal Accuracy, All-Coins Details & Market Predictions', generatedStr);
  const dateTag = new Date().toISOString().slice(0, 10);
  doc.save(`qubrix-goal-accuracy-details-predictions-${dateTag}.pdf`);
}

function csvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatDetailedGoalAccuracyCsv(
  payload: GoalAccuracyDetailedReportPayload,
  options?: DetailedGoalAccuracyExportOptions
): string {
  const { calls, coins, longOnlyMode } = prepareDetailedGoalAccuracyExport(payload, options);
  const lines: string[] = [];

  lines.push('01 ALL COINS GOAL ACCURACY & LIVE MARKET SCORECARD');
  lines.push(
    [
      'Symbol',
      'Name',
      'Pair',
      'Exchanges',
      'SpotPrice',
      'Change24hPct',
      'Volume24hUsd',
      'MarketCapUsd',
      'SignalLabel',
      'SignalScore',
      'Regime',
      'Trend',
      'RSI14',
      'MACD_Cross',
      'ATR_Pct',
      'VWAP',
      'SMC_Bias',
      'SMC_Zone',
      'SupportLevels',
      'ResistanceLevels',
      'OpenInterestUsd',
      'FundingRatePct',
      'LongShortRatio',
      'Accuracy_CallsTotal',
      'Accuracy_Graded',
      'Accuracy_GoalHits',
      'Accuracy_GoalHitRatePct',
      'Accuracy_OverallPct',
      'Accuracy_AvgReturnPct',
      'Predict24H_Bias',
      'Predict1H_Price',
      'Predict1H_Pct',
      'Predict4H_Price',
      'Predict4H_Pct',
      'Predict24H_Price',
      'Predict24H_Pct',
      'Predict7D_Price',
      'Predict7D_Pct',
      'Predict24H_EntryLow',
      'Predict24H_EntryHigh',
      'Predict24H_StopLoss',
      'Predict24H_TP1',
      'Predict24H_TP2',
      'Predict24H_RR',
      'Predict24H_BullProbPct',
      'Predict24H_NeutralProbPct',
      'Predict24H_BearProbPct',
      'Predict24H_ConfidencePct',
      'ScannerFlags',
    ].join(',')
  );

  for (const c of coins) {
    const sig = getEffectiveCoinSignalDisplay(c, longOnlyMode);
    const p1 = getCoinPredictionByHorizon(c, '1h');
    const p4 = getCoinPredictionByHorizon(c, '4h');
    const p24 = getPrimaryPrediction(c);
    const p7d = getCoinPredictionByHorizon(c, '7d');
    const suppressShort = longOnlyMode && p24?.bias === 'Short';
    const acc = c.accuracyStats;

    lines.push(
      [
        c.symbol,
        c.name,
        c.pair,
        c.exchanges.join(' | '),
        c.spotPrice,
        c.change24hPct,
        c.volume24h,
        c.marketCap ?? '',
        sig.label,
        sig.scoreText,
        c.regime,
        c.trend,
        c.rsi14 ?? '',
        c.macdCrossover,
        c.atrPct ?? '',
        c.vwap ?? '',
        c.smcBias,
        c.smcZone,
        c.supportLevels.join(' | '),
        c.resistanceLevels.join(' | '),
        c.openInterestUsd ?? '',
        c.fundingRatePct ?? '',
        c.longShortRatio ?? '',
        acc?.totalCalls ?? 0,
        acc?.gradedCalls ?? 0,
        acc?.goalHits ?? 0,
        acc?.goalHitRatePct ?? '',
        acc?.accuracyPct ?? '',
        acc?.avgReturnPct ?? '',
        getEffectivePredictionBias(p24, longOnlyMode),
        p1?.predictedPrice ?? '',
        p1?.expectedChangePct ?? '',
        p4?.predictedPrice ?? '',
        p4?.expectedChangePct ?? '',
        p24?.predictedPrice ?? '',
        p24?.expectedChangePct ?? '',
        p7d?.predictedPrice ?? '',
        p7d?.expectedChangePct ?? '',
        !suppressShort ? p24?.entryZoneLow ?? '' : '',
        !suppressShort ? p24?.entryZoneHigh ?? '' : '',
        !suppressShort ? p24?.stopLoss ?? '' : '',
        !suppressShort ? p24?.takeProfit1 ?? '' : '',
        !suppressShort ? p24?.takeProfit2 ?? '' : '',
        !suppressShort ? p24?.riskRewardRatio ?? '' : '',
        p24?.bullishProb ?? '',
        p24?.neutralProb ?? '',
        p24?.bearishProb ?? '',
        p24?.confidence ?? '',
        c.scannerFlags.join(' | '),
      ]
        .map(csvCell)
        .join(',')
    );
  }

  lines.push('');
  lines.push('02 ALL COINS MARKET PREDICTIONS & TRADE PLANS (MULTI-HORIZON MATRIX)');
  lines.push(
    [
      'Symbol',
      'Horizon',
      'Bias',
      'CurrentPrice',
      'PredictedPrice',
      'ExpectedChangePct',
      'EntryZoneLow',
      'EntryZoneHigh',
      'StopLoss',
      'TakeProfit1',
      'TakeProfit2',
      'RiskRewardRatio',
      'BullishProbPct',
      'NeutralProbPct',
      'BearishProbPct',
      'ConfidencePct',
      'SetupType',
    ].join(',')
  );

  for (const c of coins) {
    for (const p of c.predictions) {
      const suppressShort = longOnlyMode && p.bias === 'Short';
      lines.push(
        [
          c.symbol,
          p.horizon,
          getEffectivePredictionBias(p, longOnlyMode),
          p.currentPrice,
          p.predictedPrice,
          p.expectedChangePct,
          !suppressShort ? p.entryZoneLow ?? '' : '',
          !suppressShort ? p.entryZoneHigh ?? '' : '',
          !suppressShort ? p.stopLoss ?? '' : '',
          !suppressShort ? p.takeProfit1 ?? '' : '',
          !suppressShort ? p.takeProfit2 ?? '' : '',
          !suppressShort ? p.riskRewardRatio ?? '' : '',
          p.bullishProb,
          p.neutralProb,
          p.bearishProb,
          p.confidence,
          p.setupType,
        ]
          .map(csvCell)
          .join(',')
      );
    }
  }

  lines.push('');
  lines.push('03 VERIFIED BULL & BEAR CALL OUTCOMES LEDGER');
  lines.push(formatBullBearAccuracyAsCsv(calls));

  return lines.join('\n');
}

export function formatDetailedGoalAccuracyMarkdown(
  payload: GoalAccuracyDetailedReportPayload,
  options?: DetailedGoalAccuracyExportOptions
): string {
  const { report, calls, coins, longOnlyMode } = prepareDetailedGoalAccuracyExport(payload, options);
  const s = report.summary;
  const cohortLabel = formatBullBearCohortLabel(report);

  const lines: string[] = [
    `# ${COMPANY_NAME}`,
    `## Goal Accuracy Details, All-Coins Report & Market Predictions`,
    `Cohort: ${cohortLabel}${report.appliedHorizon && report.appliedHorizon !== 'all' ? ` · Horizon: ${report.appliedHorizon}` : ''} | Mode: ${longOnlyMode ? 'Longs-Only (Short Signals OFF)' : 'Full Bull & Bear'} | Coins: ${coins.length} | Calls: ${calls.length} | Generated: ${new Date().toISOString()}`,
    '',
    '> Disclaimer: All forecasts, probabilities, and setup targets are deterministic quantitative estimates, not financial advice.',
    '',
    '## Executive Accuracy Summary',
    `- **Overall Accuracy**: ${s.overallAccuracyPct ?? '—'}% (${s.goalHitCount + s.dirCorrectCount} / ${s.gradedCalls} graded)`,
    `- **Goal Hit Rate (TP1)**: ${s.goalHitRatePct ?? '—'}% (${s.goalHitCount} reached TP1 goal)`,
    `- **Bullish Accuracy**: ${s.bullishAccuracyPct ?? '—'}% (Goal Hit: ${s.bullishGoalHitRatePct ?? '—'}% · ${s.bullishGraded} graded)`,
    longOnlyMode
      ? `- **Bearish / Short Signals**: OFF (Longs-Only Mode)`
      : `- **Bearish Accuracy**: ${s.bearishAccuracyPct ?? '—'}% (Goal Hit: ${s.bearishGoalHitRatePct ?? '—'}% · ${s.bearishGraded} graded)`,
    `- **Avg Directional Return**: ${s.avgDirectionalReturnPct != null ? formatPct(s.avgDirectionalReturnPct) : '—'} | **Live Pending**: ${s.pendingCalls}`,
    '',
  ];

  if (report.multiDayFollowUp && report.multiDayFollowUp.evaluatedCalls > 0) {
    lines.push('## Multi-Day Cumulative Goal Hit Follow-Up');
    lines.push(
      `- **1D Hit Rate**: ${report.multiDayFollowUp.day1GoalHitRatePct ?? '—'}% | **2D Cumulative**: ${report.multiDayFollowUp.day2GoalHitRatePct ?? '—'}% | **3D Cumulative**: ${report.multiDayFollowUp.day3GoalHitRatePct ?? '—'}%`
    );
    lines.push('');
  }

  lines.push(`## 01 All Coins Goal Accuracy & Live Market Scorecard (${coins.length} Coins)`);
  lines.push('| Asset | Feeds | Spot | 24H % | 24H Vol | Signal | RSI(14) | Graded | Goal Hit % | Accuracy % | 24H Predict |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const c of coins) {
    const sig = getEffectiveCoinSignalDisplay(c, longOnlyMode);
    const p24 = getPrimaryPrediction(c);
    const acc = c.accuracyStats;
    const pred24 = p24 ? `${formatPrice(p24.predictedPrice)} (${formatPct(p24.expectedChangePct)})` : '—';
    lines.push(
      `| ${c.symbol}/USDT | ${c.exchanges.join('/')} | ${formatPrice(c.spotPrice)} | ${formatPct(c.change24hPct)} | ${formatCompactUsd(c.volume24h)} | ${sig.label} (${sig.scoreText}) | ${c.rsi14 ?? '—'} | ${acc ? `${acc.gradedCalls}/${acc.totalCalls}` : '—'} | ${acc?.goalHitRatePct != null ? `${acc.goalHitRatePct}%` : '—'} | ${acc?.accuracyPct != null ? `${acc.accuracyPct}%` : '—'} | ${pred24} |`
    );
  }
  lines.push('');

  const coinsWithPreds = coins.filter((c) => c.predictions.length > 0);
  if (coinsWithPreds.length > 0) {
    lines.push(`## 02 All Coins Market Predictions & Trade Plans (${coinsWithPreds.length} Coins)`);
    lines.push('| Coin | Bias | 1H Predict | 4H Predict | 24H Predict | 7D Predict | Entry Zone | Stop Loss | Goal TP1 | Goal TP2 | R:R | B/Br Odds | Conf |');
    lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const c of coinsWithPreds) {
      const p1 = getCoinPredictionByHorizon(c, '1h');
      const p4 = getCoinPredictionByHorizon(c, '4h');
      const p24 = getPrimaryPrediction(c);
      const p7d = getCoinPredictionByHorizon(c, '7d');
      const fmtHz = (p?: CoinPredictionDigest) =>
        p ? `${formatPrice(p.predictedPrice)} (${formatPct(p.expectedChangePct)})` : '—';
      const suppressShort = longOnlyMode && p24?.bias === 'Short';
      const entry =
        !suppressShort && p24?.entryZoneLow != null && p24?.entryZoneHigh != null
          ? `${formatPrice(p24.entryZoneLow)} - ${formatPrice(p24.entryZoneHigh)}`
          : '—';
      lines.push(
        `| ${c.symbol} | ${getEffectivePredictionBias(p24, longOnlyMode)} | ${fmtHz(p1)} | ${fmtHz(p4)} | ${fmtHz(p24)} | ${fmtHz(p7d)} | ${entry} | ${!suppressShort && p24?.stopLoss != null ? formatPrice(p24.stopLoss) : '—'} | ${!suppressShort && p24?.takeProfit1 != null ? formatPrice(p24.takeProfit1) : '—'} | ${!suppressShort && p24?.takeProfit2 != null ? formatPrice(p24.takeProfit2) : '—'} | ${!suppressShort && p24?.riskRewardRatio != null ? `${p24.riskRewardRatio}:1` : '—'} | ${p24 ? `${p24.bullishProb}/${p24.bearishProb}%` : '—'} | ${p24 ? `${p24.confidence}%` : '—'} |`
      );
    }
    lines.push('');
  }

  lines.push(`## 03 Verified Bull & Bear Call Outcomes Ledger (${calls.length} Calls)`);
  lines.push('| Time (UTC) | Asset | Call | Horizon | Entry | Goal (TP1) | Stretch (TP2) | Stop Loss | Actual / Live | Return % | 1D · 2D · 3D | Status |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const c of calls.slice(0, 150)) {
    const trail =
      (c.multiDayCheckpoints ?? [])
        .map(
          (cp) =>
            `${cp.label}:${
              cp.state === 'GOAL_HIT'
                ? 'HIT'
                : cp.state === 'STRETCH_HIT'
                  ? 'TP2'
                  : cp.state === 'STOP_HIT'
                    ? 'SL'
                    : cp.state === 'AWAITING'
                      ? 'LIVE'
                      : cp.state
            }`
        )
        .join(' · ') || '—';
    lines.push(
      `| ${safeIsoSlice(c.createdAt, 0, 16)} | ${c.symbol}/USDT | ${c.direction.toUpperCase()} | ${c.horizon} | ${formatPrice(c.entryPrice)} | ${formatPrice(c.goalPrice)} | ${formatPrice(c.stretchGoalPrice)} | ${formatPrice(c.stopLossPrice)} | ${formatPrice(c.settledPrice ?? c.livePrice ?? c.entryPrice)} | ${formatCallReturnDisplay(c)} | ${trail} | ${formatGoalStatusLabel(c)} |`
    );
  }
  lines.push('');

  const dossierCoins = coins.filter((c) => c.predictions.length > 0 || c.accuracyStats !== null);
  lines.push(`## 04 Individual Coin Details & Multi-Horizon Market Predictions (${dossierCoins.length} Coins)`);
  for (const c of dossierCoins) {
    const sig = getEffectiveCoinSignalDisplay(c, longOnlyMode);
    const acc = c.accuracyStats;
    lines.push(`### ${c.name} (${c.pair})`);
    lines.push(
      `- **Market**: Spot ${formatPrice(c.spotPrice)} (${formatPct(c.change24hPct)}) | 24H Vol ${formatCompactUsd(c.volume24h)} | MCap ${formatCompactUsd(c.marketCap)} | Feeds: ${c.exchanges.join(', ')}`
    );
    lines.push(
      `- **Signal & Telemetry**: ${sig.label} (${sig.scoreText}/100) | Regime: ${c.regime} | RSI(14): ${c.rsi14 ?? '—'} | ATR: ${c.atrPct != null ? `${c.atrPct}%` : '—'} | MACD: ${c.macdCrossover} | SMC: ${c.smcBias} (${c.smcZone})`
    );
    if (acc) {
      lines.push(
        `- **Goal Accuracy Track Record**: ${acc.accuracyPct ?? '—'}% Accuracy | ${acc.goalHitRatePct ?? '—'}% Goal Hit | ${acc.gradedCalls}/${acc.totalCalls} graded | Avg Return: ${acc.avgReturnPct != null ? formatPct(acc.avgReturnPct) : '—'}`
      );
    }
    if (c.supportLevels.length || c.resistanceLevels.length || c.openInterestUsd != null) {
      lines.push(
        `- **Levels & Derivatives**: Support [${c.supportLevels.map((v) => formatPrice(v)).join(', ') || '—'}] | Resistance [${c.resistanceLevels.map((v) => formatPrice(v)).join(', ') || '—'}] | OI: ${formatCompactUsd(c.openInterestUsd)} | Funding: ${c.fundingRatePct ?? '—'}%`
      );
    }
    if (c.predictions.length > 0) {
      lines.push('');
      lines.push('| Horizon | Bias | Predicted | Exp % | Entry Zone | Stop Loss | TP1 | TP2 | R:R | B/N/Br | Conf |');
      lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
      for (const p of c.predictions) {
        const suppressShort = longOnlyMode && p.bias === 'Short';
        const entry =
          !suppressShort && p.entryZoneLow != null && p.entryZoneHigh != null
            ? `${formatPrice(p.entryZoneLow)} - ${formatPrice(p.entryZoneHigh)}`
            : '—';
        lines.push(
          `| ${p.horizon} | ${getEffectivePredictionBias(p, longOnlyMode)} | ${formatPrice(p.predictedPrice)} | ${formatPct(p.expectedChangePct)} | ${entry} | ${!suppressShort && p.stopLoss != null ? formatPrice(p.stopLoss) : '—'} | ${!suppressShort && p.takeProfit1 != null ? formatPrice(p.takeProfit1) : '—'} | ${!suppressShort && p.takeProfit2 != null ? formatPrice(p.takeProfit2) : '—'} | ${!suppressShort && p.riskRewardRatio != null ? `${p.riskRewardRatio}:1` : '—'} | ${p.bullishProb}%/${p.neutralProb}%/${p.bearishProb}% | ${p.confidence}% |`
        );
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export interface AlphaLongReportPayload {
  candidates: AlphaLongCandidate[];
  totalTracked: number;
  minProbability: number;
  venueFilter: string;
  catalystFilter: string;
  searchQuery?: string;
  lastScanAt: number;
}

export function downloadAlphaLongRadarPdf(payload: AlphaLongReportPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedStr = new Date().toLocaleString();
  const scanStr = new Date(payload.lastScanAt || Date.now()).toLocaleTimeString();

  const highConvCount = payload.candidates.filter((c) => c.probabilityScore >= 75).length;
  const binanceCount = payload.candidates.filter((c) => c.token.venue === 'Binance Alpha').length;
  const bybitCount = payload.candidates.filter((c) => c.token.venue === 'Bybit Alpha').length;
  const catalystCount = payload.candidates.filter(
    (c) => c.token.hotTag || c.token.onlineTge || c.token.onlineAirdrop || c.token.bnExclusive
  ).length;
  const topLeader = payload.candidates[0];

  const filterNote = payload.searchQuery?.trim()
    ? `Filter: "${payload.searchQuery.trim()}"`
    : `Threshold >= ${payload.minProbability}%`;

  let y = drawReportMasthead(doc, {
    badgeLabel: 'ALPHA LONG RADAR BRIEF',
    statusTag: '0 AI TOKENS · BINANCE & BYBIT ALPHA',
    title: 'Alpha Zone — Long Trajectory Radar Report',
    metadataItems: [
      `Venue: ${payload.venueFilter}`,
      `Catalyst: ${payload.catalystFilter}`,
      `Universe: ${payload.totalTracked} Alpha Tokens`,
      filterNote,
      `Scan: ${scanStr}`,
    ],
    accentStops: [
      [245, 158, 11],
      [16, 185, 129],
      [14, 165, 233],
    ],
  });

  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'ALPHA LONG SETUPS',
        value: `${payload.candidates.length} Tokens`,
        sub: topLeader
          ? `Leader: ${topLeader.token.symbol} (${topLeader.probabilityScore}%)`
          : 'None above threshold',
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
      },
      {
        eyebrow: 'BREAKOUT LEADERS',
        value: `${highConvCount} Setups`,
        sub: 'Conviction Score >= 75%',
        accent: [245, 158, 11],
        subColor: [180, 83, 9],
      },
      {
        eyebrow: 'VENUE SPLIT',
        value: `${binanceCount} BN / ${bybitCount} BY`,
        sub: 'Binance Alpha vs Bybit',
        accent: [14, 165, 233],
        subColor: [2, 132, 199],
      },
      {
        eyebrow: 'ACTIVE CATALYSTS',
        value: `${catalystCount} Tagged`,
        sub: 'Hot · TGE · Airdrop · Excl',
        accent: [99, 102, 241],
        subColor: [79, 70, 229],
      },
    ],
    y
  );

  y = drawSectionHeading(
    doc,
    '01',
    `Alpha Long Trajectory Watchlist (${payload.candidates.length} Setups)`,
    y
  );

  if (payload.candidates.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `No Alpha Long setups met the >= ${payload.minProbability}% threshold under active filters.`,
      14,
      y + 3
    );
    y += 12;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { top: 18, bottom: 18, left: 14, right: 14 },
      styles: {
        fontSize: 6.8,
        cellPadding: 1.8,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [6, 78, 59],
        textColor: [236, 253, 245],
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 7 },
        1: { cellWidth: 20, fontStyle: 'bold' },
        9: { cellWidth: 42 },
      },
      head: [
        [
          '#',
          'Token',
          'Venue / Chain',
          'Price',
          '24H %',
          'Grade / Score',
          'TP1 Odds',
          'Entry Zone',
          'TP1 / SL',
          'Drivers & 1H Audit',
        ],
      ],
      body: payload.candidates.map((item, idx) => {
        const t = item.token;
        const auditNote =
          item.candleAudit?.verified && item.candleAudit.rsi14 !== null
            ? `1H RSI ${item.candleAudit.rsi14.toFixed(1)}`
            : item.candleAudit?.verified
            ? '1H Verified'
            : `${item.confluenceCount}/5 pillars`;
        return [
          String(idx + 1),
          t.symbol,
          sanitizePdfText(`${t.venue === 'Binance Alpha' ? 'Binance' : 'Bybit'} / ${t.chainName}`),
          formatPrice(t.price),
          formatPct(t.change24hPct),
          `${item.researchGrade} ${item.probabilityScore}%`,
          `${item.tp1ReachabilityPct}%`,
          `${formatPrice(item.entryZoneLow)} - ${formatPrice(item.entryZoneHigh)}`,
          `${formatPrice(item.takeProfit1)} / ${formatPrice(item.stopLoss)}`,
          sanitizePdfText(`${auditNote} | ${item.reasons.join(' | ')}`),
        ];
      }),
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 5) {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.section === 'body' && data.column.index === 4) {
          const color = getDirectionalColor(String(data.cell.raw ?? ''));
          if (color) data.cell.styles.textColor = color;
        }
      },
    });
    y = getLastTableY(doc, y) + 7;
  }

  const methLines = doc.splitTextToSize(
    'Alpha Long Radar applies strict multi-pillar screening (liquidity depth, healthy turnover, anti-blowoff, and confluence) plus live 1H candlestick RSI/EMA/ATR/spread verification across Binance Alpha and Bybit Innovation Open APIs to curate only a limited high-probability shortlist. Outputs are probabilistic analytical screening references, not financial advice.',
    pageWidth - 36
  ) as string[];
  const methBoxH = 10 + methLines.length * 4;
  y = ensureSpace(doc, y, methBoxH + 4);
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, pageWidth - 28, methBoxH, 1.5, 1.5, 'FD');
  doc.setFillColor(245, 158, 11);
  doc.rect(14, y, 1.8, methBoxH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('ALPHA LONG RADAR METHODOLOGY', 19, y + 5.3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  let my = y + 9.6;
  for (const line of methLines) {
    doc.text(line, 19, my);
    my += 4;
  }

  addPdfRunningChrome(doc, 'Alpha Long Trajectory Radar Report', generatedStr);
  const dateTag = new Date().toISOString().slice(0, 10);
  doc.save(`qubrix-alpha-long-radar-${dateTag}.pdf`);
}

export function formatAlphaLongAsCsv(payload: AlphaLongReportPayload): string {
  const header = [
    'Company',
    'GeneratedAt',
    'Rank',
    'Symbol',
    'Name',
    'Venue',
    'Chain',
    'Tier',
    'ResearchGrade',
    'ConfluencePillars',
    'TP1ReachabilityPct',
    'CandleVerified1H',
    'RSI14_1H',
    'Price',
    'Change24hPct',
    'LongConvictionPct',
    'Volume24hUsd',
    'LiquidityUsd',
    'EntryLow',
    'EntryHigh',
    'TP1',
    'TP2',
    'StopLoss',
    'RiskReward1',
    'Guarded',
    'Drivers',
    'RiskFlags',
  ].join(',');

  const generatedAt = new Date().toISOString();
  const rows = payload.candidates.map((item, idx) => {
    const t = item.token;
    return [
      `"${COMPANY_NAME}"`,
      generatedAt,
      idx + 1,
      t.symbol,
      `"${t.name.replace(/"/g, '""')}"`,
      `"${t.venue}"`,
      `"${t.chainName}"`,
      `"${item.tier}"`,
      item.researchGrade,
      `${item.confluenceCount}/5`,
      item.tp1ReachabilityPct,
      item.candleAudit?.verified ? 'YES' : 'NO',
      item.candleAudit?.rsi14 ?? '',
      t.price,
      t.change24hPct,
      item.probabilityScore,
      t.volume24hUsd,
      t.liquidityUsd ?? '',
      item.entryZoneLow,
      item.entryZoneHigh,
      item.takeProfit1,
      item.takeProfit2,
      item.stopLoss,
      item.riskReward1,
      item.isGuarded ? 'YES' : 'NO',
      `"${item.reasons.join(' | ').replace(/"/g, '""')}"`,
      `"${item.riskFlags.join(' | ').replace(/"/g, '""')}"`,
    ].join(',');
  });

  return [header, ...rows].join('\n');
}

export function formatAlphaLongAsMarkdown(payload: AlphaLongReportPayload): string {
  const lines: string[] = [
    `# ${COMPANY_NAME}`,
    `## Alpha Zone — Long Trajectory Radar Report`,
    `Generated: ${new Date().toISOString()} | Venue: ${payload.venueFilter} | Catalyst: ${payload.catalystFilter} | Universe: ${payload.totalTracked} Alpha Tokens | Min Score: ${payload.minProbability}%`,
    `Curated Alpha Long Shortlist: ${payload.candidates.length}`,
    '',
    '> Disclaimer: Deterministic quantitative Alpha radar outputs are probabilistic estimates, not financial advice.',
    '',
  ];

  if (payload.candidates.length === 0) {
    lines.push(`No Alpha Long candidates met the >= ${payload.minProbability}% strict institutional threshold.`);
    return lines.join('\n');
  }

  lines.push('| # | Token | Venue / Chain | Tier | Grade | Score | TP1 Odds | Price | 24H % | Entry Zone | TP1 / SL | Drivers |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  payload.candidates.forEach((item, idx) => {
    const t = item.token;
    lines.push(
      `| ${idx + 1} | ${t.symbol} (${t.name.replace(/\|/g, '/')}) | ${t.venue} / ${t.chainName} | ${item.tier} | ${item.researchGrade} | ${item.probabilityScore}% | ${item.tp1ReachabilityPct}% | ${formatPrice(t.price)} | ${formatPct(t.change24hPct)} | ${formatPrice(item.entryZoneLow)} - ${formatPrice(item.entryZoneHigh)} | ${formatPrice(item.takeProfit1)} / ${formatPrice(item.stopLoss)} | ${item.reasons.join('; ').replace(/\|/g, '/')} |`
    );
  });

  return lines.join('\n');
}

export interface DailyPredictionsExportOptions {
  longOnlyMode?: boolean;
  searchQuery?: string;
}

export function formatDailyMatrixCellOneLine(
  cell: DailyPredictionMatrixCell | null | undefined,
  longOnlyMode = false
): string {
  if (!cell) return '—';
  if (longOnlyMode && cell.direction === 'bearish') return 'Short Off';
  const sideLabel = cell.direction === 'bullish' ? 'BUY' : 'SELL';
  const entry = formatPrice(cell.entryPrice);
  const target = formatPrice(cell.goalPrice);

  if (cell.status === 'PENDING') {
    const done = cell.progressToGoalPct != null ? ` · ${cell.progressToGoalPct}% done` : '';
    return `${sideLabel} ${entry} -> ${target} | Pending${done}`;
  }

  const outcome =
    cell.status === 'STRETCH_GOAL_HIT'
      ? 'TP2'
      : cell.status === 'GOAL_HIT'
        ? 'TP1'
        : cell.status === 'STOP_HIT'
          ? 'SL'
          : cell.status === 'DIR_CORRECT'
            ? 'DIR OK'
            : 'MISS';
  const ret = cell.returnPct != null ? ` ${formatPct(cell.returnPct)}` : '';
  return `${sideLabel} ${entry} -> ${target} | ${outcome}${ret}`;
}

function filterMatrixForExport(
  matrix: DailyPredictionMatrixReport,
  options?: DailyPredictionsExportOptions
) {
  const longOnlyMode = Boolean(options?.longOnlyMode);
  const q = options?.searchQuery?.trim().toLowerCase() ?? '';
  const rows = matrix.rows.filter((r) => {
    if (q && !r.symbol.toLowerCase().includes(q) && !r.pair.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
  const ledger = matrix.ledger.filter((c) => {
    if (longOnlyMode && c.direction === 'bearish') return false;
    if (q && !c.symbol.toLowerCase().includes(q) && !c.pair.toLowerCase().includes(q)) return false;
    return true;
  });
  return { longOnlyMode, rows, ledger };
}

type ExcelStyleToken = {
  bg: string;
  fg: string;
  bold?: boolean;
  borderColor?: string;
};

const EXCEL_STATUS_STYLES: Record<string, ExcelStyleToken> = {
  STRETCH_GOAL_HIT: { bg: 'FFBBF7D0', fg: 'FF065F46', bold: true, borderColor: 'FF10B981' }, // Rich Green (TP2)
  GOAL_HIT: { bg: 'FFDCFCE7', fg: 'FF166534', bold: true, borderColor: 'FF34D399' }, // Green (TP1)
  DIR_CORRECT: { bg: 'FFE0F2FE', fg: 'FF075985', bold: true, borderColor: 'FF38BDF8' }, // Sky Blue
  PENDING: { bg: 'FFFEF3C7', fg: 'FF92400E', bold: false, borderColor: 'FFFBBF24' }, // Amber
  STOP_HIT: { bg: 'FFFEE2E2', fg: 'FF991B1B', bold: true, borderColor: 'FFF87171' }, // Red (SL)
  MISSED: { bg: 'FFFFE4E6', fg: 'FF9F1239', bold: true, borderColor: 'FFFB7185' }, // Rose Red (Miss)
  EMPTY: { bg: 'FFF8FAFC', fg: 'FF94A3B8', bold: false },
};

const THIN_GRID_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD8E0EA' } },
  left: { style: 'thin', color: { argb: 'FFD8E0EA' } },
  bottom: { style: 'thin', color: { argb: 'FFD8E0EA' } },
  right: { style: 'thin', color: { argb: 'FFD8E0EA' } },
};

function applyExcelToken(cell: ExcelJS.Cell, token: ExcelStyleToken) {
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: token.bg },
  };
  cell.font = {
    name: 'Calibri',
    size: 10,
    bold: Boolean(token.bold),
    color: { argb: token.fg },
  };
  cell.border = token.borderColor
    ? {
        top: { style: 'thin', color: { argb: 'FFD8E0EA' } },
        bottom: { style: 'thin', color: { argb: 'FFD8E0EA' } },
        right: { style: 'thin', color: { argb: 'FFD8E0EA' } },
        left: { style: 'medium', color: { argb: token.borderColor } },
      }
    : THIN_GRID_BORDER;
}

function applyReturnStyle(cell: ExcelJS.Cell, ret: number | null | undefined) {
  if (ret == null || !Number.isFinite(ret)) {
    applyExcelToken(cell, EXCEL_STATUS_STYLES.PENDING);
  } else if (ret > 0) {
    applyExcelToken(cell, { bg: 'FFDCFCE7', fg: 'FF166534', bold: true });
  } else if (ret < 0) {
    applyExcelToken(cell, { bg: 'FFFEE2E2', fg: 'FF991B1B', bold: true });
  } else {
    applyExcelToken(cell, { bg: 'FFF1F5F9', fg: 'FF334155', bold: false });
  }
}

function applyAccuracyStyle(cell: ExcelJS.Cell, pct: number | null | undefined) {
  if (pct == null || !Number.isFinite(pct)) {
    applyExcelToken(cell, EXCEL_STATUS_STYLES.EMPTY);
  } else if (pct >= 60) {
    applyExcelToken(cell, { bg: 'FFDCFCE7', fg: 'FF166534', bold: true });
  } else if (pct >= 45) {
    applyExcelToken(cell, { bg: 'FFFEF3C7', fg: 'FF92400E', bold: true });
  } else {
    applyExcelToken(cell, { bg: 'FFFEE2E2', fg: 'FF991B1B', bold: true });
  }
}

function styleExcelBanner(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  colCount: number,
  title: string,
  subtitle?: string
) {
  const titleRow = ws.getRow(rowIdx);
  titleRow.getCell(1).value = title;
  titleRow.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = titleRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFF8FAFC' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  }
  if (colCount > 1) ws.mergeCells(rowIdx, 1, rowIdx, colCount);

  if (subtitle) {
    const subRow = ws.getRow(rowIdx + 1);
    subRow.getCell(1).value = subtitle;
    subRow.height = 20;
    for (let c = 1; c <= colCount; c++) {
      const cell = subRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.font = { name: 'Calibri', size: 9.5, italic: false, color: { argb: 'FF334155' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
    if (colCount > 1) ws.mergeCells(rowIdx + 1, 1, rowIdx + 1, colCount);
  }
}

function styleExcelHeaderRow(row: ExcelJS.Row, colCount: number) {
  row.height = 24;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFF8FAFC' } };
    cell.alignment = { vertical: 'middle', horizontal: c <= 2 ? 'left' : 'center', wrapText: true };
    cell.border = THIN_GRID_BORDER;
  }
}

export async function downloadDailyPredictionsExcel(
  matrix: DailyPredictionMatrixReport,
  options?: DailyPredictionsExportOptions
): Promise<void> {
  const { longOnlyMode, rows, ledger } = filterMatrixForExport(matrix, options);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY_NAME;
  wb.created = new Date(matrix.generatedAt);

  // Sheet 1: Complete Color-Coded 1-Line-Per-Asset Date-Based Tabulation Matrix
  const matrixHeaders = [
    'Asset',
    'Pair',
    'Calls',
    'Graded',
    'TP1/TP2 Hits',
    'Avg Locked Return %',
    ...matrix.dates.map((d) => `${d.label}`),
  ];
  const mColCount = matrixHeaders.length;
  const wsMatrix = wb.addWorksheet(`${matrix.days}D Matrix`.slice(0, 31), {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }],
  });

  styleExcelBanner(
    wsMatrix,
    1,
    mColCount,
    `${COMPANY_NAME} — ${matrix.days}-Day Complete Prediction Tabulation Sheet (${matrix.assetClass.toUpperCase()})`,
    `Generated: ${new Date(matrix.generatedAt).toISOString()} | Mode: ${longOnlyMode ? 'Longs-Only' : 'Bull & Bear'} | Assets: ${rows.length} | Calls: ${ledger.length}${matrix.earliestDate ? ` | History Since: ${matrix.earliestDate}` : ''}`
  );

  // Row 3: Color Legend Bar
  const legendRow = wsMatrix.getRow(3);
  legendRow.height = 19;
  const legendItems: Array<{ label: string; token: ExcelStyleToken }> = [
    { label: 'TP2 HIT (Green)', token: EXCEL_STATUS_STYLES.STRETCH_GOAL_HIT },
    { label: 'TP1 HIT (Green)', token: EXCEL_STATUS_STYLES.GOAL_HIT },
    { label: 'DIR OK (Blue)', token: EXCEL_STATUS_STYLES.DIR_CORRECT },
    { label: 'PENDING (Amber)', token: EXCEL_STATUS_STYLES.PENDING },
    { label: 'SL HIT (Red)', token: EXCEL_STATUS_STYLES.STOP_HIT },
    { label: 'MISSED (Red)', token: EXCEL_STATUS_STYLES.MISSED },
  ];
  legendItems.forEach((item, idx) => {
    const c = legendRow.getCell(idx + 1);
    c.value = item.label;
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    applyExcelToken(c, item.token);
  });

  // Row 4: Column Headers
  const mHeaderRow = wsMatrix.getRow(4);
  matrixHeaders.forEach((h, i) => {
    mHeaderRow.getCell(i + 1).value = h;
  });
  styleExcelHeaderRow(mHeaderRow, mColCount);

  // Row 5: Totals Row
  const matrixTotalCalls = rows.reduce((s, r) => s + r.totalCalls, 0);
  const matrixTotalGraded = rows.reduce((s, r) => s + r.gradedCalls, 0);
  const matrixTotalHits = rows.reduce((s, r) => s + r.goalHits, 0);
  const mTotalsRow = wsMatrix.getRow(5);
  mTotalsRow.height = 22;
  const mTotalsVals = [
    `TOTAL (${rows.length})`,
    `${matrix.days} Days`,
    matrixTotalCalls,
    matrixTotalGraded,
    matrixTotalHits,
    matrixTotalGraded > 0 ? `${Math.round((matrixTotalHits / matrixTotalGraded) * 1000) / 10}% hit` : 'Pending',
    ...matrix.dates.map(
      (d) =>
        `${d.totalPredictions} calls | ${d.tp1Hits} TP1 · ${d.tp2Hits} TP2 | ${d.accuracyPct != null ? `${d.accuracyPct}%` : `${d.pendingCount} pend`}`
    ),
  ];
  mTotalsVals.forEach((v, i) => {
    const cell = mTotalsRow.getCell(i + 1);
    cell.value = v;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: i <= 1 ? 'left' : 'center' };
    cell.border = THIN_GRID_BORDER;
    if (i >= 6) {
      const d = matrix.dates[i - 6];
      if (d?.accuracyPct != null) applyAccuracyStyle(cell, d.accuracyPct);
    }
  });

  // Matrix Data Rows with REAL Green/Red/Amber/Blue cell coloring
  rows.forEach((row, rIdx) => {
    const exRow = wsMatrix.getRow(6 + rIdx);
    exRow.height = 20;
    const zebraBg = rIdx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';

    const symCell = exRow.getCell(1);
    symCell.value = row.symbol;
    symCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
    symCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    symCell.border = THIN_GRID_BORDER;
    symCell.alignment = { vertical: 'middle', horizontal: 'left' };

    const pairCell = exRow.getCell(2);
    pairCell.value = row.pair;
    pairCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
    pairCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
    pairCell.border = THIN_GRID_BORDER;
    pairCell.alignment = { vertical: 'middle', horizontal: 'left' };

    const callsCell = exRow.getCell(3);
    callsCell.value = row.totalCalls;
    callsCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
    callsCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
    callsCell.border = THIN_GRID_BORDER;
    callsCell.alignment = { vertical: 'middle', horizontal: 'center' };

    const gradedCell = exRow.getCell(4);
    gradedCell.value = row.gradedCalls;
    gradedCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
    gradedCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
    gradedCell.border = THIN_GRID_BORDER;
    gradedCell.alignment = { vertical: 'middle', horizontal: 'center' };

    const hitsCell = exRow.getCell(5);
    hitsCell.value = row.goalHits;
    if (row.goalHits > 0) {
      applyExcelToken(hitsCell, EXCEL_STATUS_STYLES.GOAL_HIT);
    } else if (row.gradedCalls > 0) {
      applyExcelToken(hitsCell, EXCEL_STATUS_STYLES.STOP_HIT);
    } else {
      applyExcelToken(hitsCell, { bg: zebraBg, fg: 'FF64748B' });
    }
    hitsCell.alignment = { vertical: 'middle', horizontal: 'center' };

    const avgCell = exRow.getCell(6);
    avgCell.value =
      row.avgReturnPct != null
        ? `${row.avgReturnPct >= 0 ? '+' : ''}${row.avgReturnPct.toFixed(2)}%`
        : 'Pending';
    applyReturnStyle(avgCell, row.avgReturnPct);
    avgCell.alignment = { vertical: 'middle', horizontal: 'center' };

    matrix.dates.forEach((d, dIdx) => {
      const cellData = row.cellsByDate[d.date];
      const exCell = exRow.getCell(7 + dIdx);
      exCell.value = formatDailyMatrixCellOneLine(cellData, longOnlyMode);
      exCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

      if (!cellData || (longOnlyMode && cellData.direction === 'bearish')) {
        applyExcelToken(exCell, EXCEL_STATUS_STYLES.EMPTY);
        exCell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        const token =
          EXCEL_STATUS_STYLES[cellData.status] ?? EXCEL_STATUS_STYLES.PENDING;
        applyExcelToken(exCell, token);
      }
    });
  });

  // Column widths
  wsMatrix.getColumn(1).width = 16;
  wsMatrix.getColumn(2).width = 18;
  wsMatrix.getColumn(3).width = 10;
  wsMatrix.getColumn(4).width = 10;
  wsMatrix.getColumn(5).width = 14;
  wsMatrix.getColumn(6).width = 20;
  matrix.dates.forEach((_, idx) => {
    wsMatrix.getColumn(7 + idx).width = 36;
  });
  wsMatrix.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 5 + rows.length, column: mColCount },
  };

  // Sheet 2: Daily Date Summary (All Dates + Cohort Total)
  const summaryHeaders = [
    'Date',
    'Day Label',
    'Total Predictions',
    'Bullish',
    'Bearish',
    'TP1 Hits',
    'TP2 Hits',
    'Stop Hits',
    'Pending',
    'Accuracy %',
    'Avg Locked Return %',
  ];
  const wsSummary = wb.addWorksheet('Daily Summary', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  styleExcelBanner(
    wsSummary,
    1,
    summaryHeaders.length,
    `${COMPANY_NAME} — ${matrix.days}-Day Daily Cohort Accuracy Summary`
  );
  const sHeaderRow = wsSummary.getRow(3);
  summaryHeaders.forEach((h, i) => {
    sHeaderRow.getCell(i + 1).value = h;
  });
  styleExcelHeaderRow(sHeaderRow, summaryHeaders.length);

  const totalPredSum = matrix.dates.reduce((s, d) => s + d.totalPredictions, 0);
  const totalBullSum = matrix.dates.reduce((s, d) => s + d.bullishCount, 0);
  const totalBearSum = longOnlyMode ? 0 : matrix.dates.reduce((s, d) => s + d.bearishCount, 0);
  const totalTp1Sum = matrix.dates.reduce((s, d) => s + d.tp1Hits, 0);
  const totalTp2Sum = matrix.dates.reduce((s, d) => s + d.tp2Hits, 0);
  const totalStopSum = matrix.dates.reduce((s, d) => s + d.stopHits, 0);
  const totalPendSum = matrix.dates.reduce((s, d) => s + d.pendingCount, 0);
  const allGradedRets = ledger
    .filter((c) => c.status !== 'PENDING' && c.returnPct != null && Number.isFinite(c.returnPct))
    .map((c) => c.returnPct as number);
  const cohortAvgRet =
    allGradedRets.length > 0
      ? allGradedRets.reduce((s, v) => s + v, 0) / allGradedRets.length
      : null;
  const cohortGradedCnt = Math.max(0, totalPredSum - totalPendSum);
  const cohortAccPct =
    cohortGradedCnt > 0
      ? Math.round(((totalTp1Sum + totalTp2Sum) / cohortGradedCnt) * 1000) / 10
      : null;

  matrix.dates.forEach((d, idx) => {
    const r = wsSummary.getRow(4 + idx);
    r.height = 19;
    const zebraBg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    const vals = [
      d.date,
      d.label,
      d.totalPredictions,
      d.bullishCount,
      longOnlyMode ? 0 : d.bearishCount,
      d.tp1Hits,
      d.tp2Hits,
      d.stopHits,
      d.pendingCount,
      d.accuracyPct != null ? `${d.accuracyPct}%` : '—',
      d.avgLockedReturnPct != null
        ? `${d.avgLockedReturnPct >= 0 ? '+' : ''}${d.avgLockedReturnPct.toFixed(2)}%`
        : '—',
    ];
    vals.forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.border = THIN_GRID_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: cIdx <= 1 ? 'left' : 'center' };
    });
    if (d.tp1Hits > 0) applyExcelToken(r.getCell(6), EXCEL_STATUS_STYLES.GOAL_HIT);
    if (d.tp2Hits > 0) applyExcelToken(r.getCell(7), EXCEL_STATUS_STYLES.STRETCH_GOAL_HIT);
    if (d.stopHits > 0) applyExcelToken(r.getCell(8), EXCEL_STATUS_STYLES.STOP_HIT);
    if (d.pendingCount > 0) applyExcelToken(r.getCell(9), EXCEL_STATUS_STYLES.PENDING);
    applyAccuracyStyle(r.getCell(10), d.accuracyPct);
    applyReturnStyle(r.getCell(11), d.avgLockedReturnPct);
  });

  const sTotRow = wsSummary.getRow(4 + matrix.dates.length);
  sTotRow.height = 22;
  const sTotVals = [
    'TOTAL',
    `${matrix.dates.length} Days Cohort`,
    totalPredSum,
    totalBullSum,
    totalBearSum,
    totalTp1Sum,
    totalTp2Sum,
    totalStopSum,
    totalPendSum,
    cohortAccPct != null ? `${cohortAccPct}%` : '—',
    cohortAvgRet != null ? `${cohortAvgRet >= 0 ? '+' : ''}${cohortAvgRet.toFixed(2)}%` : '—',
  ];
  sTotVals.forEach((v, cIdx) => {
    const cell = sTotRow.getCell(cIdx + 1);
    cell.value = v;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.border = THIN_GRID_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: cIdx <= 1 ? 'left' : 'center' };
  });
  applyAccuracyStyle(sTotRow.getCell(10), cohortAccPct);
  applyReturnStyle(sTotRow.getCell(11), cohortAvgRet);

  [14, 22, 16, 10, 10, 11, 11, 11, 11, 13, 19].forEach((w, i) => {
    wsSummary.getColumn(i + 1).width = w;
  });
  wsSummary.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: 4 + matrix.dates.length, column: summaryHeaders.length },
  };

  // Sheet 3: Per-Asset Performance Summary
  const assetStatsMap = new Map<
    string,
    { radar: number; forecast: number; stops: number; pending: number }
  >();
  for (const c of ledger) {
    const st = assetStatsMap.get(c.symbol) ?? { radar: 0, forecast: 0, stops: 0, pending: 0 };
    if (c.source === 'radar') st.radar += 1;
    else st.forecast += 1;
    if (c.status === 'STOP_HIT') st.stops += 1;
    if (c.status === 'PENDING') st.pending += 1;
    assetStatsMap.set(c.symbol, st);
  }
  const assetHeaders = [
    'Asset',
    'Pair',
    'Active Days',
    'Total Calls',
    'Radar Calls',
    'ML Calls',
    'Graded',
    'Pending',
    'TP1/TP2 Hits',
    'Stop Hits',
    'Goal Hit Rate %',
    'Avg Locked Return %',
  ];
  const wsAssets = wb.addWorksheet('Asset Summary', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 3 }],
  });
  styleExcelBanner(
    wsAssets,
    1,
    assetHeaders.length,
    `${COMPANY_NAME} — ${matrix.days}-Day Asset Summary (${rows.length} Assets)`
  );
  const aHeaderRow = wsAssets.getRow(3);
  assetHeaders.forEach((h, i) => {
    aHeaderRow.getCell(i + 1).value = h;
  });
  styleExcelHeaderRow(aHeaderRow, assetHeaders.length);

  rows.forEach((row, idx) => {
    const st = assetStatsMap.get(row.symbol) ?? { radar: 0, forecast: 0, stops: 0, pending: 0 };
    const activeDays = matrix.dates.filter((d) => row.cellsByDate[d.date] != null).length;
    const hitRateNum =
      row.gradedCalls > 0 ? Math.round((row.goalHits / row.gradedCalls) * 1000) / 10 : null;
    const r = wsAssets.getRow(4 + idx);
    r.height = 19;
    const zebraBg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    const vals = [
      row.symbol,
      row.pair,
      activeDays,
      row.totalCalls,
      st.radar,
      st.forecast,
      row.gradedCalls,
      st.pending,
      row.goalHits,
      st.stops,
      hitRateNum != null ? `${hitRateNum}%` : 'Pending',
      row.avgReturnPct != null
        ? `${row.avgReturnPct >= 0 ? '+' : ''}${row.avgReturnPct.toFixed(2)}%`
        : 'Pending',
    ];
    vals.forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: cIdx === 0,
        color: { argb: 'FF0F172A' },
      };
      cell.border = THIN_GRID_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: cIdx <= 1 ? 'left' : 'center' };
    });
    if (row.goalHits > 0) applyExcelToken(r.getCell(9), EXCEL_STATUS_STYLES.GOAL_HIT);
    if (st.stops > 0) applyExcelToken(r.getCell(10), EXCEL_STATUS_STYLES.STOP_HIT);
    applyAccuracyStyle(r.getCell(11), hitRateNum);
    applyReturnStyle(r.getCell(12), row.avgReturnPct);
  });

  [14, 16, 12, 12, 12, 12, 10, 10, 13, 10, 15, 19].forEach((w, i) => {
    wsAssets.getColumn(i + 1).width = w;
  });
  wsAssets.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: 3 + rows.length, column: assetHeaders.length },
  };

  // Sheet 4: Complete Color-Coded Calls Ledger
  const ledgerHeaders = [
    'Called At (UTC)',
    'Asset',
    'Announcement Ref',
    'Direction',
    'Horizon',
    'Source',
    'Probability %',
    'Entry Price',
    'Goal TP1',
    'Stretch TP2',
    'Stop Loss',
    'Locked Hit / Settled',
    'Locked Return %',
    'Progress To TP1 %',
    'Status',
  ];
  const wsLedger = wb.addWorksheet('Calls Ledger', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  styleExcelBanner(
    wsLedger,
    1,
    ledgerHeaders.length,
    `${COMPANY_NAME} — ${matrix.days}-Day Complete Verified Call Ledger (${ledger.length} Calls)`
  );
  const lHeaderRow = wsLedger.getRow(3);
  ledgerHeaders.forEach((h, i) => {
    lHeaderRow.getCell(i + 1).value = h;
  });
  styleExcelHeaderRow(lHeaderRow, ledgerHeaders.length);

  for (let i = 0; i < ledger.length; i++) {
    const c = ledger[i];
    const r = wsLedger.getRow(4 + i);
    const zebraBg = i % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    const isBull = c.direction === 'bullish';
    const vals = [
      safeIsoSlice(c.createdAt, 0, 19),
      c.symbol,
      c.announcementRef || '',
      c.direction.toUpperCase(),
      c.horizon,
      c.source,
      c.probabilityScore,
      c.entryPrice,
      c.goalPrice,
      c.stretchGoalPrice,
      c.stopLossPrice,
      c.status === 'PENDING' ? 'Pending' : (c.settledPrice ?? ''),
      c.status === 'PENDING' ? 'Pending' : (c.returnPct != null ? `${c.returnPct >= 0 ? '+' : ''}${c.returnPct.toFixed(2)}%` : ''),
      c.progressToGoalPct ?? '',
      formatGoalStatusLabel(c),
    ];
    vals.forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx <= 2 ? 'left' : 'center' };
    });

    // Direction cell color
    const dirCell = r.getCell(4);
    dirCell.font = {
      name: 'Calibri',
      size: 9.5,
      bold: true,
      color: { argb: isBull ? 'FF065F46' : 'FF991B1B' },
    };

    // Locked Return % color
    if (c.status === 'PENDING') {
      applyExcelToken(r.getCell(13), EXCEL_STATUS_STYLES.PENDING);
    } else if (c.returnPct != null) {
      applyReturnStyle(r.getCell(13), c.returnPct);
    }

    // Status cell color (Green on Hit, Red on SL/Miss, Blue on Dir OK, Amber on Pending)
    const statusToken = EXCEL_STATUS_STYLES[c.status] ?? EXCEL_STATUS_STYLES.PENDING;
    applyExcelToken(r.getCell(15), statusToken);
  }

  [20, 10, 26, 11, 9, 10, 13, 14, 14, 14, 14, 16, 15, 15, 22].forEach((w, i) => {
    wsLedger.getColumn(i + 1).width = w;
  });
  wsLedger.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: 3 + ledger.length, column: ledgerHeaders.length },
  };

  // Sheet 5: Plain-English Metric Guide & Color Legend
  const wsGuide = wb.addWorksheet('Metric Guide');
  styleExcelBanner(
    wsGuide,
    1,
    4,
    `${COMPANY_NAME} — Tabulation Sheet Metric Guide & Color Legend`,
    'Plain-English reference explaining every column, source type, outcome label, and cell color in this workbook.'
  );
  const gHeader = wsGuide.getRow(3);
  ['Term / Status', 'Category', 'Excel Color', 'What It Means'].forEach((h, i) => {
    gHeader.getCell(i + 1).value = h;
  });
  styleExcelHeaderRow(gHeader, 4);

  const guideEntries: Array<[string, string, string, string, ExcelStyleToken?]> = [
    ['Total Calls', 'Count', 'Neutral', 'All logged directional predictions (Radar Calls + ML Calls) recorded for that asset or day.'],
    ['Graded', 'Count', 'Neutral', 'Calls whose target window has completed (or already hit TP1, TP2, or SL) and are officially scored against real OHLCV candles.'],
    ['Hits (TP1 / TP2)', 'Outcome', 'Green', 'Number of graded calls that reached their Take-Profit target before hitting Stop-Loss. Displayed as "Hits / Graded" on the sheet.', EXCEL_STATUS_STYLES.GOAL_HIT],
    ['TP2 HIT (Stretch Goal)', 'Status', 'Rich Green', 'Highest target achieved — price reached the extended TP2 target before Stop-Loss was triggered.', EXCEL_STATUS_STYLES.STRETCH_GOAL_HIT],
    ['TP1 HIT (Primary Goal)', 'Status', 'Green', 'Primary target achieved — price reached the TP1 target before Stop-Loss was triggered.', EXCEL_STATUS_STYLES.GOAL_HIT],
    ['DIR OK', 'Status', 'Blue', 'Price finished in the predicted direction (up for BUY, down for SELL) at expiry, even if it did not touch TP1.', EXCEL_STATUS_STYLES.DIR_CORRECT],
    ['PENDING', 'Status', 'Amber', 'Active call still inside its target window. Shows live % progress toward TP1 and is excluded from final Graded totals and Avg Locked Return.', EXCEL_STATUS_STYLES.PENDING],
    ['SL HIT (Stop Loss)', 'Status', 'Red', 'Price touched the Stop-Loss level before reaching TP1.', EXCEL_STATUS_STYLES.STOP_HIT],
    ['MISSED (MISS)', 'Status', 'Red', 'Call expired moving opposite to the predicted direction without hitting Stop-Loss or TP1.', EXCEL_STATUS_STYLES.MISSED],
    ['Radar Calls', 'Source', 'Neutral', 'Signals captured from the live Bull/Bear Radar or Alpha Long Radar scanners based on multi-timeframe structure.'],
    ['ML Calls', 'Source', 'Neutral', 'Price-idea forecasts logged by the 12-horizon machine learning forecasting engine (when directional bias or |score| >= 10).'],
    ['Active Days', 'Summary', 'Neutral', 'How many distinct calendar days in this report window had at least one logged call for that asset.'],
    ['Goal Hit Rate %', 'Metric', 'Green/Amber/Red', 'Percentage of graded calls that hit TP1 or TP2 (Hits ÷ Graded × 100). Green ≥ 60%, Amber 45–59%, Red < 45%.'],
    ['Avg Locked Return %', 'Metric', 'Green / Red', 'Average finalized percentage return across settled (non-pending) calls only, calculated from Entry Price to the locked Hit/Settled Price.'],
    ['Announcement Ref', 'Audit', 'Neutral', 'Unique immutable reference ID assigned when a call was first logged so results remain auditable.'],
  ];

  guideEntries.forEach(([term, cat, colorLabel, meaning, token], idx) => {
    const r = wsGuide.getRow(4 + idx);
    r.height = 28;
    const zebraBg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    [term, cat, colorLabel, meaning].forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: cIdx === 0,
        color: { argb: 'FF0F172A' },
      };
      cell.border = THIN_GRID_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: cIdx === 1 || cIdx === 2 ? 'center' : 'left',
        wrapText: true,
      };
    });
    if (token) {
      applyExcelToken(r.getCell(3), token);
    }
  });
  [24, 14, 18, 78].forEach((w, i) => {
    wsGuide.getColumn(i + 1).width = w;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `qubrix-${matrix.assetClass}-${matrix.days}d-complete-predictions-sheet-${dateTag}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function formatDailyMatrixCellPdf(
  cell: DailyPredictionMatrixCell | null | undefined,
  longOnlyMode = false
): string {
  if (!cell) return '—';
  if (longOnlyMode && cell.direction === 'bearish') return 'Short Off';
  const sideLabel = cell.direction === 'bullish' ? 'BUY' : 'SELL';
  const entry = formatPrice(cell.entryPrice);
  const target = formatPrice(cell.goalPrice);

  if (cell.status === 'PENDING') {
    const done = cell.progressToGoalPct != null ? ` ${cell.progressToGoalPct}%` : '';
    return sanitizePdfText(`${sideLabel} ${entry} -> ${target}\nPENDING${done}`);
  }

  const outcome =
    cell.status === 'STRETCH_GOAL_HIT'
      ? 'TP2 HIT'
      : cell.status === 'GOAL_HIT'
        ? 'TP1 HIT'
        : cell.status === 'STOP_HIT'
          ? 'SL HIT'
          : cell.status === 'DIR_CORRECT'
            ? 'DIR OK'
            : 'MISS';
  const ret = cell.returnPct != null ? ` (${formatPct(cell.returnPct)})` : '';
  return sanitizePdfText(`${sideLabel} ${entry} -> ${target}\n${outcome}${ret}`);
}

export function downloadDailyPredictionsPdf(
  matrix: DailyPredictionMatrixReport,
  options?: DailyPredictionsExportOptions
) {
  const { longOnlyMode, rows, ledger } = filterMatrixForExport(matrix, options);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedStr = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const classTitle =
    matrix.assetClass === 'alpha'
      ? 'Alpha Zone Tokens'
      : matrix.assetClass === 'stock'
        ? 'US Equities & ETFs'
        : 'Spot & Futures Crypto';

  const totalCalls = ledger.length;
  const totalTp1 = matrix.dates.reduce((s, d) => s + d.tp1Hits, 0);
  const totalTp2 = matrix.dates.reduce((s, d) => s + d.tp2Hits, 0);
  const totalStops = matrix.dates.reduce((s, d) => s + d.stopHits, 0);
  const totalPending = matrix.dates.reduce((s, d) => s + d.pendingCount, 0);
  const gradedCalls = Math.max(0, totalCalls - totalPending);
  const goalHitsTotal = totalTp1 + totalTp2;
  const overallGoalHitPct = gradedCalls > 0 ? Math.round((goalHitsTotal / gradedCalls) * 1000) / 10 : null;
  const lockedReturns = ledger
    .filter((c) => c.status !== 'PENDING' && c.returnPct != null && Number.isFinite(c.returnPct))
    .map((c) => c.returnPct as number);
  const avgLockedRet =
    lockedReturns.length > 0
      ? lockedReturns.reduce((s, v) => s + v, 0) / lockedReturns.length
      : null;

  let y = drawReportMasthead(doc, {
    badgeLabel: `${matrix.days}-DAY PREDICTION TABULATION SHEET`,
    statusTag: longOnlyMode ? 'LONGS-ONLY · LOCKED TARGET LEDGER' : 'BULL & BEAR · LOCKED OUTCOMES',
    title: `${classTitle} — ${matrix.days}-Day Date-Based Tabulation Sheet`,
    metadataItems: [
      `Assets: ${rows.length}`,
      `Logged Calls: ${totalCalls}`,
      `Date Window: ${matrix.dates[matrix.dates.length - 1]?.date ?? ''} to ${matrix.dates[0]?.date ?? ''}`,
      `Generated: ${generatedStr}`,
    ],
    accentStops: [
      [14, 165, 233],
      [16, 185, 129],
      [99, 102, 241],
    ],
  });

  // Top KPI Executive Strip
  y = drawKpiCardGrid(
    doc,
    [
      {
        eyebrow: 'LOGGED PREDICTIONS',
        value: `${totalCalls} Calls`,
        sub: `${rows.length} Assets · ${totalPending} Pending`,
        accent: [14, 165, 233],
        subColor: [71, 85, 105],
      },
      {
        eyebrow: 'TP1 / TP2 HIT RATE',
        value: overallGoalHitPct != null ? `${overallGoalHitPct}%` : 'Pending',
        sub: `${goalHitsTotal} Targets Hit / ${gradedCalls} Graded`,
        accent: [16, 185, 129],
        subColor: [5, 150, 105],
      },
      {
        eyebrow: 'TARGET BREAKDOWN',
        value: `${totalTp1} TP1 · ${totalTp2} TP2`,
        sub: `${totalStops} Stop-Loss Triggered`,
        accent: [99, 102, 241],
        subColor: totalStops > 0 ? [225, 29, 72] : [71, 85, 105],
      },
      {
        eyebrow: 'AVG LOCKED RETURN',
        value: avgLockedRet != null ? formatPct(avgLockedRet) : 'Pending',
        sub: lockedReturns.length > 0 ? `Across ${lockedReturns.length} settled calls` : 'Awaiting settlement',
        accent: (avgLockedRet ?? 0) >= 0 ? [16, 185, 129] : [244, 63, 94],
        subColor: (avgLockedRet ?? 0) >= 0 ? [5, 150, 105] : [225, 29, 72],
      },
    ],
    y
  );

  // Section 01: Daily Date Cohort Summary
  y = drawSectionHeading(doc, '01', `Daily Date Cohort Performance (${matrix.dates.length} Days)`, y);
  autoTable(doc, {
    startY: y,
    margin: { top: 18, bottom: 16, left: 14, right: 14 },
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 2.0, bottom: 2.0, left: 2.4, right: 2.4 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.18,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold',
      fontSize: 7.2,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold' },
      1: { halign: 'right', cellWidth: 18 },
      2: { halign: 'center', cellWidth: 26 },
      3: { halign: 'right', cellWidth: 22 },
      4: { halign: 'right', cellWidth: 22 },
      5: { halign: 'right', cellWidth: 22 },
      6: { halign: 'right', cellWidth: 22 },
      7: { halign: 'right', cellWidth: 28 },
      8: { halign: 'right', cellWidth: 34 },
    },
    head: [
      ['Date Cohort', 'Calls', 'Bull / Bear', 'TP1 Hits', 'TP2 Hits', 'Stop Hits', 'Pending', 'Accuracy %', 'Avg Locked Return'],
    ],
    body: [
      ...matrix.dates.map((d) => [
        sanitizePdfText(d.label),
        String(d.totalPredictions),
        longOnlyMode ? `${d.bullishCount} / 0` : `${d.bullishCount} / ${d.bearishCount}`,
        String(d.tp1Hits),
        String(d.tp2Hits),
        String(d.stopHits),
        String(d.pendingCount),
        d.accuracyPct != null ? `${d.accuracyPct}%` : '—',
        d.avgLockedReturnPct != null ? formatPct(d.avgLockedReturnPct) : '—',
      ]),
      [
        `COHORT TOTAL (${matrix.dates.length} DAYS)`,
        String(totalCalls),
        longOnlyMode
          ? `${matrix.dates.reduce((s, d) => s + d.bullishCount, 0)} / 0`
          : `${matrix.dates.reduce((s, d) => s + d.bullishCount, 0)} / ${matrix.dates.reduce((s, d) => s + d.bearishCount, 0)}`,
        String(totalTp1),
        String(totalTp2),
        String(totalStops),
        String(totalPending),
        overallGoalHitPct != null ? `${overallGoalHitPct}%` : '—',
        avgLockedRet != null ? formatPct(avgLockedRet) : '—',
      ],
    ],
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const isTotalRow = data.row.index === matrix.dates.length;
      if (isTotalRow) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [15, 23, 42];
      }
      const raw = String(data.cell.raw ?? '');
      if (data.column.index === 3 || data.column.index === 4) {
        if (Number(raw) > 0) {
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        }
      } else if (data.column.index === 5 && Number(raw) > 0) {
        data.cell.styles.textColor = [225, 29, 72];
        data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 7 && raw.endsWith('%')) {
        const pct = parseFloat(raw);
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = pct >= 60 ? [5, 150, 105] : pct >= 45 ? [180, 83, 9] : [225, 29, 72];
      } else if (data.column.index === 8 && raw !== '—') {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = raw.startsWith('-') ? [225, 29, 72] : [5, 150, 105];
      }
    },
  });

  // Chunk dates into clean 7-day pages so every date column has generous width (~32mm each)
  const chunkSize = 7;
  const dateChunks: Array<typeof matrix.dates> = [];
  for (let i = 0; i < matrix.dates.length; i += chunkSize) {
    dateChunks.push(matrix.dates.slice(i, i + chunkSize));
  }
  if (dateChunks.length === 0) dateChunks.push([]);

  dateChunks.forEach((dateSlice, chunkIdx) => {
    const prevY = getLastTableY(doc, y);
    if (chunkIdx > 0 || prevY > 125) {
      doc.addPage();
      y = 18;
    } else {
      y = prevY + 7;
    }

    const windowLabel =
      dateChunks.length > 1 ? ` (Window ${chunkIdx + 1}/${dateChunks.length})` : '';
    y = drawSectionHeading(
      doc,
      String(chunkIdx + 2).padStart(2, '0'),
      `One-Line-Per-Asset Date Comparison Sheet${windowLabel} — ${rows.length} Assets × ${dateSlice.length} Days`,
      y
    );

    // Compact color-key legend bar
    const legendItems: Array<{ tag: string; desc: string; bg: RgbColor; fg: RgbColor }> = [
      { tag: 'TP2 / TP1 HIT', desc: 'Target Reached (Locked)', bg: [220, 252, 231], fg: [4, 120, 87] },
      { tag: 'SL / MISS', desc: 'Stop Hit / Missed', bg: [255, 228, 230], fg: [190, 18, 60] },
      { tag: 'PENDING', desc: 'Active Call (% to TP1)', bg: [254, 243, 199], fg: [180, 83, 9] },
      { tag: 'DIR OK', desc: 'Direction Correct', bg: [224, 242, 254], fg: [3, 105, 161] },
    ];
    let lx = 14;
    legendItems.forEach((item) => {
      doc.setFillColor(item.bg[0], item.bg[1], item.bg[2]);
      doc.roundedRect(lx, y - 2.6, 22, 4.4, 0.8, 0.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.7);
      doc.setTextColor(item.fg[0], item.fg[1], item.fg[2]);
      doc.text(item.tag, lx + 11, y + 0.4, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.1);
      doc.setTextColor(71, 85, 105);
      doc.text(item.desc, lx + 23.5, y + 0.4);
      lx += 64;
    });
    y += 5;

    const fixedAssetW = 24;
    const fixedHitsW = 15;
    const fixedRetW = 19;
    const usableW = pageWidth - 20; // 277mm with 10mm left/right margins
    const dateColW = dateSlice.length > 0 ? (usableW - fixedAssetW - fixedHitsW - fixedRetW) / dateSlice.length : 32;

    const colStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold' }> = {
      0: { cellWidth: fixedAssetW, halign: 'left', fontStyle: 'bold' },
      1: { cellWidth: fixedHitsW, halign: 'right' },
      2: { cellWidth: fixedRetW, halign: 'right' },
    };
    dateSlice.forEach((_, idx) => {
      colStyles[3 + idx] = { cellWidth: dateColW, halign: 'left' };
    });

    autoTable(doc, {
      startY: y,
      margin: { top: 18, bottom: 16, left: 10, right: 10 },
      styles: {
        fontSize: 6.0,
        cellPadding: { top: 1.7, bottom: 1.7, left: 2.0, right: 1.8 },
        textColor: [30, 41, 59],
        lineColor: [216, 223, 232],
        lineWidth: 0.16,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [248, 250, 252],
        fontStyle: 'bold',
        fontSize: 6.3,
        cellPadding: { top: 2.2, bottom: 2.2, left: 2.0, right: 1.8 },
      },
      alternateRowStyles: { fillColor: [249, 250, 252] },
      columnStyles: colStyles,
      head: [
        [
          'Asset',
          'Hits / Grd',
          'Avg Return',
          ...dateSlice.map((d) => sanitizePdfText(`${d.label}\n(${d.accuracyPct != null ? `${d.accuracyPct}% Acc` : `${d.pendingCount} Pend`})`)),
        ],
      ],
      body: rows.map((row) => [
        `${row.symbol}\n${row.totalCalls} calls`,
        `${row.goalHits}/${row.gradedCalls}`,
        row.avgReturnPct != null ? formatPct(row.avgReturnPct) : 'Pending',
        ...dateSlice.map((d) => formatDailyMatrixCellPdf(row.cellsByDate[d.date], longOnlyMode)),
      ]),
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const val = String(data.cell.raw ?? '');
        if (data.column.index === 0) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = [15, 23, 42];
        } else if (data.column.index === 1) {
          data.cell.styles.textColor = [3, 105, 161];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 2) {
          if (val === 'Pending') {
            data.cell.styles.textColor = [180, 83, 9];
          } else {
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor = val.startsWith('-') ? [225, 29, 72] : [5, 150, 105];
          }
        } else if (data.column.index >= 3) {
          if (val.includes('TP1 HIT') || val.includes('TP2 HIT')) {
            data.cell.styles.fillColor = [236, 253, 245];
            data.cell.styles.textColor = [4, 120, 87];
            data.cell.styles.fontStyle = 'bold';
          } else if (val.includes('SL HIT') || val.includes('MISS')) {
            data.cell.styles.fillColor = [255, 241, 242];
            data.cell.styles.textColor = [190, 18, 60];
            data.cell.styles.fontStyle = 'bold';
          } else if (val.includes('PENDING')) {
            data.cell.styles.fillColor = [255, 251, 235];
            data.cell.styles.textColor = [180, 83, 9];
          } else if (val.includes('DIR OK')) {
            data.cell.styles.fillColor = [240, 249, 255];
            data.cell.styles.textColor = [3, 105, 161];
          } else if (val === '—' || val === 'Short Off') {
            data.cell.styles.textColor = [148, 163, 184];
            data.cell.styles.halign = 'center';
          }
        }
      },
      didDrawCell: (data) => {
        if (data.section !== 'body' || data.column.index < 3) return;
        const val = String(data.cell.raw ?? '');
        let barColor: RgbColor | null = null;
        if (val.includes('TP1 HIT') || val.includes('TP2 HIT')) barColor = [16, 185, 129];
        else if (val.includes('SL HIT') || val.includes('MISS')) barColor = [244, 63, 94];
        else if (val.includes('PENDING')) barColor = [245, 158, 11];
        else if (val.includes('DIR OK')) barColor = [14, 165, 233];
        if (barColor) {
          doc.setFillColor(barColor[0], barColor[1], barColor[2]);
          doc.rect(data.cell.x, data.cell.y + 0.3, 0.9, data.cell.height - 0.6, 'F');
        }
      },
    });
  });

  addPdfRunningChrome(doc, `${matrix.days}-Day Date-Based Prediction Tabulation Sheet`, generatedStr);
  const dateTag = new Date().toISOString().slice(0, 10);
  doc.save(`qubrix-${matrix.assetClass}-${matrix.days}d-predictions-sheet-${dateTag}.pdf`);
}

export function formatDailyPredictionsCsv(
  matrix: DailyPredictionMatrixReport,
  options?: DailyPredictionsExportOptions
): string {
  const { longOnlyMode, rows } = filterMatrixForExport(matrix, options);
  const header = [
    'Asset',
    'Pair',
    'TotalCalls',
    'GradedCalls',
    'GoalHits',
    'AvgLockedReturnPct',
    ...matrix.dates.map((d) => d.label),
  ].map(csvCell);

  const body = rows.map((row) =>
    [
      row.symbol,
      row.pair,
      row.totalCalls,
      row.gradedCalls,
      row.goalHits,
      row.avgReturnPct != null ? row.avgReturnPct : 'Pending',
      ...matrix.dates.map((d) => formatDailyMatrixCellOneLine(row.cellsByDate[d.date], longOnlyMode)),
    ]
      .map(csvCell)
      .join(',')
  );

  return '\uFEFF' + [header.join(','), ...body].join('\n');
}

export function formatDailyPredictionsMarkdown(
  matrix: DailyPredictionMatrixReport,
  options?: DailyPredictionsExportOptions
): string {
  const { longOnlyMode, rows } = filterMatrixForExport(matrix, options);
  const lines: string[] = [
    `# ${COMPANY_NAME}`,
    `## ${matrix.days}-Day Date-Based Prediction Tabulation Sheet (${matrix.assetClass.toUpperCase()})`,
    `Generated: ${new Date(matrix.generatedAt).toISOString()} | Assets: ${rows.length} | Calls: ${matrix.ledger.length}`,
    '',
    '### Daily Date Cohort Summary',
    '| Date Cohort | Calls | Bull / Bear | TP1 | TP2 | SL | Pending | Accuracy % | Avg Locked Return |',
    '|---|---|---|---|---|---|---|---|---|',
    ...matrix.dates.map(
      (d) =>
        `| ${d.label} | ${d.totalPredictions} | ${d.bullishCount} / ${longOnlyMode ? 0 : d.bearishCount} | ${d.tp1Hits} | ${d.tp2Hits} | ${d.stopHits} | ${d.pendingCount} | ${d.accuracyPct ?? '—'}% | ${d.avgLockedReturnPct != null ? formatPct(d.avgLockedReturnPct) : '—'} |`
    ),
    '',
    '### One-Line-Per-Asset Multi-Day Comparison Sheet',
    `| Asset | Hits/Graded | Avg Return | ${matrix.dates.map((d) => d.label).join(' | ')} |`,
    `|---|---|---|${matrix.dates.map(() => '---').join('|')}|`,
    ...rows.map((row) => {
      const cells = matrix.dates
        .map((d) => formatDailyMatrixCellOneLine(row.cellsByDate[d.date], longOnlyMode).replace(/\|/g, '/'));
      return `| ${row.symbol} | ${row.goalHits}/${row.gradedCalls} | ${row.avgReturnPct != null ? formatPct(row.avgReturnPct) : 'Pending'} | ${cells.join(' | ')} |`;
    }),
  ];
  return lines.join('\n');
}


