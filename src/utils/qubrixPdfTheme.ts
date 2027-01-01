import { GState, jsPDF } from 'jspdf';

export const PDF_COMPANY_NAME = 'Qubrix by Zorted Labs';
export const PDF_BRAND_SHORT = 'QUBRIX';
export const PDF_BRAND_SUB = 'BY ZORTED LABS';

export type PdfRgb = [number, number, number];

export interface PdfMastheadConfig {
  badgeLabel: string;
  statusTag: string;
  title: string;
  metadataItems: string[];
  accentStops: [PdfRgb, PdfRgb, PdfRgb];
}

export interface PdfKpiCardSpec {
  eyebrow: string;
  value: string;
  sub?: string;
  accent: PdfRgb;
  subColor?: PdfRgb;
  valueColor?: PdfRgb;
}

export function sanitizePdfText(text: string | number | boolean | null | undefined): string {
  if (text === null || text === undefined || text === '') return '-';
  return String(text)
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/•/g, '-')
    .replace(/·/g, '|')
    .replace(/–|—/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function drawVectorPolygon(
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
export function drawQubrixVectorLogo(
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

export function drawPageWatermark(
  doc: jsPDF,
  pageWidth: number,
  pageHeight: number,
  pageNum: number,
  opts?: { showCornerTicks?: boolean; subtitle?: string }
) {
  doc.saveGraphicsState();
  try {
    doc.setGState(new GState({ opacity: 0.04, 'stroke-opacity': 0.04 }));

    const logoSize = Math.min(86, Math.min(pageWidth, pageHeight) * 0.42);
    const logoX = pageWidth / 2 - logoSize / 2;
    const logoY = pageHeight / 2 - logoSize / 2 - 10;
    drawQubrixVectorLogo(doc, logoX, logoY, logoSize, 'watermark');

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
    doc.text(
      sanitizePdfText(opts?.subtitle || 'QUANTITATIVE INTELLIGENCE ARCHIVE'),
      pageWidth / 2 + 6,
      pageHeight / 2 + 52,
      {
        align: 'center',
        angle: 26,
      }
    );

    if (opts?.showCornerTicks !== false && pageNum > 1) {
      doc.setGState(new GState({ opacity: 0.1, 'stroke-opacity': 0.1 }));
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.25);
      doc.line(9, 15, 12, 15);
      doc.line(9, 15, 9, 18);
      doc.line(pageWidth - 9, 15, pageWidth - 12, 15);
      doc.line(pageWidth - 9, 15, pageWidth - 9, 18);
    }
  } finally {
    doc.restoreGraphicsState();
  }
}

export function drawReportMasthead(doc: jsPDF, config: PdfMastheadConfig): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const bannerH = 38;

  doc.setFillColor(8, 13, 24);
  doc.rect(0, 0, pageWidth, bannerH, 'F');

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

  doc.setFillColor(config.accentStops[0][0], config.accentStops[0][1], config.accentStops[0][2]);
  doc.circle(pageWidth * 0.64, bannerH * 0.45, 0.7, 'F');

  drawQubrixVectorLogo(doc, 14, 6.2, 13.8, 'masthead');

  const brandX = 32;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(56, 189, 248);
  doc.text(PDF_BRAND_SHORT, brandX, 11.4);
  const shortWidth = doc.getTextWidth(PDF_BRAND_SHORT);

  doc.setFillColor(16, 185, 129);
  doc.circle(brandX + shortWidth + 2.6, 10.1, 0.65, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(165, 180, 252);
  doc.text(PDF_BRAND_SUB, brandX + shortWidth + 5.2, 11.4);

  // Top-right classification stamp & telemetry tag
  const badgeText = sanitizePdfText(config.badgeLabel).toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  const badgeW = Math.min(78, Math.max(54, doc.getTextWidth(badgeText) + 10));
  doc.setFillColor(18, 28, 48);
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.25);
  doc.roundedRect(pageWidth - 14 - badgeW, 5.4, badgeW, 6.5, 1.2, 1.2, 'FD');
  doc.setTextColor(226, 232, 240);
  doc.text(badgeText, pageWidth - 14 - badgeW / 2, 9.7, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.3);
  doc.setTextColor(52, 211, 153);
  doc.text(sanitizePdfText(config.statusTag).toUpperCase(), pageWidth - 14, 15.8, {
    align: 'right',
  });

  // Main title clipped safely to avoid overlapping status tag
  const maxTitleW = pageWidth - brandX - 18;
  let titleSize = 15.0;
  const cleanTitle = sanitizePdfText(config.title);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(titleSize);
  while (titleSize > 10.5 && doc.getTextWidth(cleanTitle) > maxTitleW) {
    titleSize -= 0.6;
    doc.setFontSize(titleSize);
  }
  const finalTitle =
    doc.getTextWidth(cleanTitle) > maxTitleW ? cleanTitle.slice(0, 74) + '...' : cleanTitle;
  doc.setTextColor(248, 250, 252);
  doc.text(finalTitle, brandX, 19.8);

  // Structured bottom metadata strip
  doc.setFillColor(13, 21, 37);
  doc.setDrawColor(30, 41, 59);
  doc.roundedRect(14, 24.8, pageWidth - 28, 8.6, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'normal');
  let metaSize = 7.3;
  doc.setFontSize(metaSize);
  const metaJoined = sanitizePdfText(config.metadataItems.join('   |   '));
  const maxMetaW = pageWidth - 35;
  while (metaSize > 5.8 && doc.getTextWidth(metaJoined) > maxMetaW) {
    metaSize -= 0.3;
    doc.setFontSize(metaSize);
  }
  doc.setTextColor(203, 213, 225);
  doc.text(
    doc.getTextWidth(metaJoined) > maxMetaW ? metaJoined.slice(0, 145) + '...' : metaJoined,
    17.5,
    30.3
  );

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

export function drawKpiCardGrid(
  doc: jsPDF,
  cards: PdfKpiCardSpec[],
  y: number,
  opts?: { maxPerRow?: number }
): number {
  if (cards.length === 0) return y;
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const gap = 3.5;
  const maxPerRow = opts?.maxPerRow ?? (pageWidth > 240 ? 6 : 4);

  let curY = y;
  for (let start = 0; start < cards.length; start += maxPerRow) {
    const row = cards.slice(start, start + maxPerRow);
    const cols = row.length;
    const cardW = (pageWidth - margin * 2 - gap * (cols - 1)) / cols;
    const hasSub = row.some((c) => Boolean(c.sub));
    const cardH = hasSub ? 22.5 : 18.5;

    curY = ensureSpace(doc, curY, cardH + 4);

    row.forEach((card, idx) => {
      const globalIdx = start + idx;
      const x = margin + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, curY, cardW, cardH, 1.8, 1.8, 'FD');

      doc.setFillColor(card.accent[0], card.accent[1], card.accent[2]);
      doc.rect(x, curY, cardW, 1.4, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.0);
      doc.setTextColor(148, 163, 184);
      doc.text(`0${globalIdx + 1}`.slice(-2), x + cardW - 2.6, curY + 5.5, { align: 'right' });

      const eyebrow = sanitizePdfText(card.eyebrow).toUpperCase();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(cardW < 38 ? 5.6 : 6.3);
      doc.setTextColor(100, 116, 139);
      const maxEyeChars = Math.max(10, Math.floor((cardW - 10) / 1.7));
      doc.text(eyebrow.slice(0, maxEyeChars), x + 3.0, curY + 5.7);

      const valText = sanitizePdfText(card.value);
      doc.setFont('helvetica', 'bold');
      let valSize = cardW < 38 ? 9.8 : 11.2;
      doc.setFontSize(valSize);
      while (valSize > 7.5 && doc.getTextWidth(valText) > cardW - 6) {
        valSize -= 0.5;
        doc.setFontSize(valSize);
      }
      const vc = card.valueColor ?? [15, 23, 42];
      doc.setTextColor(vc[0], vc[1], vc[2]);
      doc.text(valText, x + 3.0, curY + (hasSub ? 12.8 : 13.4));

      if (card.sub) {
        const subText = sanitizePdfText(card.sub);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        const sc = card.subColor ?? [71, 85, 105];
        doc.setTextColor(sc[0], sc[1], sc[2]);
        const maxSubChars = Math.max(12, Math.floor((cardW - 6) / 1.45));
        doc.text(subText.slice(0, maxSubChars), x + 3.0, curY + 18.4);
      }
    });

    curY += cardH + 4.5;
  }

  return curY + 1.5;
}

export function ensureSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 19) {
    doc.addPage();
    return 18;
  }
  return currentY;
}

export function drawSectionHeading(
  doc: jsPDF,
  num: string,
  title: string,
  y: number,
  margin = 14
): number {
  const nextY = ensureSpace(doc, y, 14);
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, nextY - 4.3, 8.2, 5.4, 1, 1, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(margin, nextY - 4.3, 1.4, 5.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(56, 189, 248);
  doc.text(num, margin + 4.7, nextY - 0.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(title).toUpperCase(), margin + 10.6, nextY - 0.3);

  doc.setFillColor(14, 165, 233);
  doc.rect(margin, nextY + 2.3, 28, 0.55, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(margin + 28, nextY + 2.6, pageWidth - margin, nextY + 2.6);
  doc.setLineWidth(0.2);
  return nextY + 7.4;
}

export function addPdfRunningChrome(
  doc: jsPDF,
  runningTitle: string,
  generatedStr: string,
  opts?: {
    skipCoverPage?: boolean;
    footerNote?: string;
    watermarkSubtitle?: string;
    margin?: number;
  }
) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = opts?.margin ?? 14;
  const startPage = opts?.skipCoverPage ? 2 : 1;

  for (let i = startPage; i <= pageCount; i++) {
    doc.setPage(i);

    drawPageWatermark(doc, pageWidth, pageHeight, i, {
      showCornerTicks: true,
      subtitle: opts?.watermarkSubtitle,
    });

    // Running header on pages 2+ (or all non-cover interior pages)
    if (i > 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(0, 0, pageWidth, 12.5, 'F');
      doc.setFillColor(14, 165, 233);
      doc.rect(margin, 12.2, 26, 0.55, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(margin + 26, 12.45, pageWidth - margin, 12.45);

      drawQubrixVectorLogo(doc, margin, 3.6, 5.2, 'mini');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${PDF_BRAND_SHORT}  |  ${PDF_BRAND_SUB}`, margin + 7, 7.6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizePdfText(runningTitle).slice(0, 68), pageWidth - margin, 7.6, {
        align: 'right',
      });
    }

    // Precision verification footer
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 13.5, pageWidth - margin, pageHeight - 13.5);
    doc.setFillColor(14, 165, 233);
    doc.rect(margin, pageHeight - 13.6, 18, 0.5, 'F');

    doc.setFillColor(16, 185, 129);
    doc.circle(margin + 1.2, pageHeight - 8.7, 0.75, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(PDF_COMPANY_NAME, margin + 3.6, pageHeight - 7.9);
    const companyWidth = doc.getTextWidth(PDF_COMPANY_NAME);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(100, 116, 139);
    const noteText = sanitizePdfText(
      `  |  ${opts?.footerNote || 'Probabilistic quantitative intelligence, not financial advice'}  |  ${generatedStr}`
    );
    const maxFooterW = pageWidth - margin * 2 - companyWidth - 32;
    doc.text(
      doc.getTextWidth(noteText) > maxFooterW ? noteText.slice(0, 74) + '...' : noteText,
      margin + 3.6 + companyWidth + 1.2,
      pageHeight - 7.9
    );

    // Dark-pill page counter
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(pageWidth - margin - 20, pageHeight - 11.4, 20, 5.2, 1.1, 1.1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(241, 245, 249);
    doc.text(`Page ${i}/${pageCount}`, pageWidth - margin - 10, pageHeight - 7.9, {
      align: 'center',
    });
  }
}

export function getPdfDirectionalColor(raw: string): PdfRgb | null {
  const s = raw.trim().toUpperCase();
  if (!s || s === '-' || s === '0' || s === '0.00%') return null;
  if (
    s.startsWith('+') ||
    s === 'BULLISH' ||
    s === 'LONG' ||
    s === 'BUY' ||
    s === 'UP' ||
    s === 'YES'
  ) {
    return [5, 150, 105];
  }
  if (
    (s.startsWith('-') && /^-\s*\$?\d/.test(s)) ||
    s === 'BEARISH' ||
    s === 'SHORT' ||
    s === 'SELL' ||
    s === 'DOWN'
  ) {
    return [225, 29, 72];
  }
  return null;
}

export function getPdfStatusColor(raw: string): PdfRgb | null {
  const s = raw.trim().toUpperCase();
  if (!s || s === '-') return null;
  if (
    s.includes('CRITICAL') ||
    s.includes('STOP HIT') ||
    s.includes('STOP_HIT') ||
    s.includes('SL HIT') ||
    s.includes('MISSED') ||
    s.includes('FAIL') ||
    s.includes('REFUND') ||
    s.includes('OVERDUE') ||
    s.includes('REJECT') ||
    s.includes('CANCEL') ||
    s.includes('EXPIRED')
  ) {
    return [225, 29, 72];
  }
  if (
    s.includes('GOAL HIT') ||
    s.includes('GOAL_HIT') ||
    s.includes('STRETCH') ||
    s.includes('TP1') ||
    s.includes('TP2') ||
    s.includes('WIN') ||
    s.includes('COMPLETED') ||
    s.includes('ACTIVE') ||
    s.includes('PAID') ||
    s.includes('RESOLVED') ||
    s.includes('SENT') ||
    s.includes('SHIPPED') ||
    s.includes('APPROVED')
  ) {
    return [5, 150, 105];
  }
  if (
    s.includes('DIR CORRECT') ||
    s.includes('DIRECTION') ||
    s.includes('IN_PROGRESS') ||
    s.includes('IN PROGRESS') ||
    s.includes('LOW') ||
    s.includes('INFO')
  ) {
    return [3, 105, 161];
  }
  if (
    s.includes('HIGH') ||
    s.includes('WATCH') ||
    s.includes('PENDING') ||
    s.includes('OPEN') ||
    s.includes('DRAFT') ||
    s.includes('DUE') ||
    s.includes('WARN')
  ) {
    return [180, 83, 9];
  }
  return null;
}
