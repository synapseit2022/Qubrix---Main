import { GState, jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BillingLedgerRecordDto } from '../types/management.ts';
import {
  type AuthorizedSignatoryDto,
  LETTER_TYPE_LABELS,
  type LetterheadLogoStyle,
  type LetterheadPadDto,
  type OfficialLetterDto,
  hexToRgbTuple,
  sanitizeSignatureDataUrl,
} from '../types/documents.ts';
import { DEFAULT_INVOICE_LETTERHEAD, parseInlineBoldSegments } from './docxBuilder.ts';

function cleanPdfText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .replace(/→/g, '->')
    .replace(/•/g, '-')
    .replace(/–|—/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=');
}

function drawVectorEmblem(
  doc: jsPDF,
  style: LetterheadLogoStyle,
  x: number,
  y: number,
  size: number,
  rgb: [number, number, number],
  lightMode: boolean
) {
  const s = size / 44;
  const px = (vx: number) => x + vx * s;
  const py = (vy: number) => y + vy * s;
  const fg: [number, number, number] = lightMode ? [248, 250, 252] : rgb;
  const accent: [number, number, number] = lightMode ? [56, 189, 248] : rgb;

  if (style === 'minimal') {
    doc.setDrawColor(...accent);
    doc.setLineWidth(1.5);
    doc.rect(x, y, size, size);
    doc.setFont('times', 'bold');
    doc.setFontSize(size * 0.42);
    doc.setTextColor(...fg);
    doc.text('Q', x + size / 2, y + size * 0.64, { align: 'center' });
    return;
  }

  if (style === 'monogram') {
    doc.setFillColor(...accent);
    doc.circle(x + size / 2, y + size / 2, size / 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('times', 'bold');
    doc.setFontSize(size * 0.46);
    doc.text('ZL', x + size / 2, y + size * 0.65, { align: 'center' });
    return;
  }

  if (style === 'crest') {
    doc.setDrawColor(...accent);
    doc.setLineWidth(1.4);
    doc.circle(x + size / 2, y + size / 2, size / 2 - 1);
    doc.setLineWidth(0.7);
    doc.circle(x + size / 2, y + size / 2, size / 2 - 4);
    doc.setFont('times', 'bold');
    doc.setFontSize(size * 0.36);
    doc.setTextColor(...fg);
    doc.text('QL', x + size / 2, y + size * 0.62, { align: 'center' });
    return;
  }

  // quantum_cube vector hexagon + inner node
  const hexPts: Array<[number, number]> = [
    [px(22), py(4)],
    [px(38), py(13)],
    [px(38), py(31)],
    [px(22), py(40)],
    [px(6), py(31)],
    [px(6), py(13)],
  ];
  doc.setDrawColor(...accent);
  doc.setLineWidth(1.3);
  const segs: Array<[number, number]> = [];
  for (let i = 1; i < hexPts.length; i++) {
    segs.push([hexPts[i][0] - hexPts[i - 1][0], hexPts[i][1] - hexPts[i - 1][1]]);
  }
  doc.lines(segs, hexPts[0][0], hexPts[0][1], [1, 1], 'S', true);
  doc.setDrawColor(...fg);
  doc.setLineWidth(0.9);
  doc.line(px(22), py(4), px(22), py(22));
  doc.line(px(38), py(13), px(22), py(22));
  doc.line(px(6), py(13), px(22), py(22));
  doc.setFillColor(...accent);
  doc.circle(px(22), py(22), 2.5 * s, 'F');
}

function drawQuantumQMarkPdf(doc: jsPDF, x: number, y: number, size: number) {
  const s = size / 120;
  const px = (vx: number) => x + vx * s;
  const py = (vy: number) => y + vy * s;
  const drawPoly = (pts: Array<[number, number]>, style: 'F' | 'S' | 'FD') => {
    const segs: Array<[number, number]> = [];
    for (let i = 1; i < pts.length; i++) {
      segs.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    }
    doc.lines(segs, pts[0][0], pts[0][1], [1, 1], style, true);
  };

  // Dark inner cavity hexagon
  doc.setFillColor(6, 9, 27);
  drawPoly([[px(60), py(26)], [px(85), py(41)], [px(85), py(73)], [px(60), py(88)], [px(35), py(73)], [px(35), py(41)]], 'F');

  // 3 glowing candlesticks (teal, violet, emerald)
  doc.setLineCap('round');
  doc.setDrawColor(45, 212, 191);
  doc.setLineWidth(Math.max(0.3, 1.8 * s));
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

  // Faceted hexagonal Q walls
  doc.setFillColor(168, 85, 247);
  drawPoly([[px(60), py(11)], [px(21), py(33.5)], [px(21), py(80.5)], [px(37), py(72.8)], [px(37), py(42.8)], [px(60), py(29.2)]], 'F');
  doc.setFillColor(124, 58, 237);
  drawPoly([[px(21), py(80.5)], [px(60), py(103)], [px(60), py(86.2)], [px(37), py(72.8)]], 'F');
  doc.setFillColor(37, 99, 235);
  drawPoly([[px(60), py(103)], [px(81), py(90.8)], [px(72), py(78.2)], [px(60), py(86.2)]], 'F');
  doc.setFillColor(56, 189, 248);
  drawPoly([[px(60), py(11)], [px(99), py(33.5)], [px(99), py(77.5)], [px(85.5), py(69.5)], [px(83), py(51.5)], [px(69.5), py(55.5)], [px(82.5), py(42.8)], [px(60), py(29.2)]], 'F');

  // Diagonal Q ribbon tail
  doc.setFillColor(125, 211, 252);
  drawPoly([[px(58), py(72)], [px(76), py(65)], [px(103.5), py(96.5)], [px(82.5), py(96.5)], [px(64), py(74)]], 'F');

  // Star glint at upper-right
  doc.setFillColor(255, 255, 255);
  doc.circle(px(97), py(29.5), Math.max(0.5, 2.4 * s), 'F');
}

export function drawRoundLogoVerifiedSealPdf(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  accentRgb: [number, number, number],
  subtitle: string
) {
  // Outer double circle + dashed inner track + inner medallion border
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(1.4);
  doc.circle(cx, cy, radius, 'FD');

  doc.setLineWidth(0.55);
  doc.circle(cx, cy, radius - 3);
  doc.circle(cx, cy, radius - 14.5);

  // Radial perimeter dots
  doc.setFillColor(...accentRgb);
  for (let deg = 0; deg < 360; deg += 30) {
    const rad = (deg * Math.PI) / 180;
    const dx = cx + (radius - 8.8) * Math.cos(rad);
    const dy = cy + (radius - 8.8) * Math.sin(rad);
    doc.circle(dx, dy, 0.7, 'F');
  }

  // Top & Bottom seal labels
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.4);
  doc.setTextColor(...accentRgb);
  doc.text('VERIFIED OFFICIAL SEAL', cx, cy - radius + 11.2, { align: 'center' });

  const cleanSub = cleanPdfText(subtitle || 'QUBRIX · ZORTED LABS')
    .toUpperCase()
    .slice(0, 18);
  doc.setFontSize(5.0);
  doc.text(cleanSub, cx, cy + radius - 6.8, { align: 'center' });

  // Center Quantum-Q Cube Brand Mark
  const logoSize = (radius - 17) * 1.48;
  drawQuantumQMarkPdf(doc, cx - logoSize / 2, cy - logoSize / 2, logoSize);
}

function tryAddSignatureImagePdf(
  doc: jsPDF,
  dataUrl: string | null | undefined,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  const safe = sanitizeSignatureDataUrl(dataUrl);
  if (!safe) return false;
  try {
    const fmt = safe.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    doc.addImage(safe, fmt, x, y, width, height);
    return true;
  } catch {
    return false;
  }
}

function drawLetterheadMastheadPdf(
  doc: jsPDF,
  pad: LetterheadPadDto,
  pageWidth: number
): number {
  const accentRgb = hexToRgbTuple(pad.accentColor);
  const org = cleanPdfText(pad.organizationName || 'QUBRIX BY ZORTED LABS');
  const tagline = cleanPdfText(pad.tagline);
  const contactRight = [pad.email, pad.phone, pad.website].filter(Boolean).map(cleanPdfText);
  const addrParts = [pad.address, pad.registrationNo ? `Reg: ${pad.registrationNo}` : '']
    .filter(Boolean)
    .map(cleanPdfText);

  if (pad.headerLayout === 'classic_centered') {
    doc.setFillColor(...accentRgb);
    doc.rect(0, 0, pageWidth, 6, 'F');
    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(0.4);
    doc.line(42, 11, pageWidth - 42, 11);

    // Flanking emblem rules
    doc.setLineWidth(0.6);
    doc.line(pageWidth / 2 - 96, 36, pageWidth / 2 - 24, 36);
    doc.line(pageWidth / 2 + 24, 36, pageWidth / 2 + 96, 36);
    drawVectorEmblem(doc, pad.logoStyle, pageWidth / 2 - 15, 21, 30, accentRgb, false);

    doc.setFont('times', 'bold');
    doc.setFontSize(17.5);
    doc.setTextColor(...accentRgb);
    doc.text(org.toUpperCase(), pageWidth / 2, 70, { align: 'center' });

    let curY = 84;
    if (tagline) {
      doc.setFont('times', 'italic');
      doc.setFontSize(9.2);
      doc.setTextColor(71, 85, 105);
      doc.text(tagline, pageWidth / 2, curY, { align: 'center' });
      curY += 14;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    const line = [...contactRight, ...addrParts].join('  |  ');
    if (line) {
      doc.text(line.slice(0, 115), pageWidth / 2, curY, { align: 'center' });
      curY += 13;
    }

    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(1.4);
    doc.line(42, curY, pageWidth - 42, curY);
    doc.setLineWidth(0.45);
    doc.line(42, curY + 3, pageWidth - 42, curY + 3);
    return curY + 24;
  }

  if (pad.headerLayout === 'editorial_split') {
    doc.setFillColor(...accentRgb);
    doc.rect(0, 0, pageWidth, 5.5, 'F');
    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(0.4);
    doc.line(42, 10, pageWidth - 42, 10);

    drawVectorEmblem(doc, pad.logoStyle, 42, 26, 34, accentRgb, false);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...accentRgb);
    doc.text('OFFICIAL CORPORATE STATIONERY', 86, 29);

    doc.setFont('times', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(...accentRgb);
    doc.text(org, 86, 44);

    if (tagline) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(tagline.slice(0, 68), 86, 58);
    }

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    let ry = 31;
    for (const c of contactRight.slice(0, 3)) {
      doc.text(c, pageWidth - 42, ry, { align: 'right' });
      ry += 11;
    }
    if (addrParts[0]) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(addrParts.join(' · ').slice(0, 65), pageWidth - 42, ry, { align: 'right' });
    }

    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(1.3);
    doc.line(42, 78, pageWidth - 42, 78);
    doc.setLineWidth(0.4);
    doc.line(42, 81, pageWidth - 42, 81);
    return 102;
  }

  // Default: 'executive_band'
  doc.setFillColor(...accentRgb);
  doc.rect(0, 0, pageWidth, 98, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(0, 98, pageWidth, 3, 'F');

  drawVectorEmblem(doc, pad.logoStyle, 42, 29, 38, accentRgb, true);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(125, 211, 252);
  doc.text(
    pad.registrationNo ? `OFFICIAL CORRESPONDENCE  ·  ${cleanPdfText(pad.registrationNo)}` : 'OFFICIAL CORRESPONDENCE',
    90,
    31
  );

  doc.setFont('times', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(248, 250, 252);
  doc.text(org, 90, 48);

  if (tagline) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(tagline.slice(0, 65), 90, 64);
  }
  if (pad.address) {
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(cleanPdfText(pad.address).slice(0, 72), 90, 78);
  }

  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  let ry = 37;
  for (const c of contactRight.slice(0, 3)) {
    doc.text(c, pageWidth - 42, ry, { align: 'right' });
    ry += 12;
  }

  return 124;
}

function drawLetterheadFooterPdf(
  doc: jsPDF,
  pad: LetterheadPadDto,
  pageWidth: number,
  pageHeight: number,
  pageNum: number,
  totalPages: number,
  refLabel: string
) {
  const accentRgb = hexToRgbTuple(pad.accentColor);
  const y = pageHeight - 40;
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.7);
  doc.line(42, y - 10, pageWidth - 42, y - 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const footerCopy = cleanPdfText(
    pad.footerText || `${pad.organizationName} · Official Digital Document`
  );
  doc.text(footerCopy.slice(0, 90), 42, y + 2);
  doc.text(
    `${cleanPdfText(refLabel)}  ·  Page ${pageNum} of ${totalPages}`,
    pageWidth - 42,
    y + 2,
    { align: 'right' }
  );
}

// ============================================================================
// UPGRADED EXECUTIVE BILLING INVOICE PDF
// ============================================================================

export function downloadBillingInvoicePdf(
  record: BillingLedgerRecordDto,
  letterhead?: LetterheadPadDto | null,
  fallbackSignatory?: AuthorizedSignatoryDto | null
) {
  const pad = letterhead || DEFAULT_INVOICE_LETTERHEAD;
  const accentRgb = hexToRgbTuple(pad.accentColor);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Subtle archival background header & crisp letterhead
  let y = drawLetterheadMastheadPdf(doc, pad, pageWidth);

  // Subtle diagonal brand watermark
  try {
    doc.saveGraphicsState();
    doc.setGState(new GState({ opacity: 0.045 }));
    doc.setFont('times', 'bold');
    doc.setFontSize(54);
    doc.setTextColor(...accentRgb);
    doc.text('QUBRIX', pageWidth / 2, pageHeight * 0.56, { align: 'center', angle: 34 });
    doc.restoreGraphicsState();
  } catch {
    // Fallback cleanly if GState unsupported
  }

  // Invoice Title Band
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...accentRgb);
  doc.text('INVOICE', 42, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Official Subscription Tax Receipt & Ledger Verification', 42, y + 20);

  // Invoice Number & Status stamp on right
  doc.setFont('courier', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(cleanPdfText(record.invoiceNumber), pageWidth - 42, y + 2, { align: 'right' });

  const statusUpper = record.status.toUpperCase();
  const statusRgb: [number, number, number] =
    statusUpper === 'COMPLETED'
      ? [22, 163, 74]
      : statusUpper === 'REFUNDED'
      ? [220, 38, 38]
      : statusUpper === 'PENDING'
      ? [217, 119, 6]
      : [100, 116, 139];

  doc.setDrawColor(...statusRgb);
  doc.setLineWidth(1);
  doc.roundedRect(pageWidth - 134, y + 9, 92, 18, 3, 3, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...statusRgb);
  doc.text(statusUpper === 'COMPLETED' ? 'PAID IN FULL' : statusUpper, pageWidth - 88, y + 21, {
    align: 'center',
  });

  y += 40;

  // Hairline structural metadata cards (2 columns)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.75);
  doc.roundedRect(42, y, 248, 86, 4, 4, 'FD');
  doc.roundedRect(304, y, pageWidth - 346, 86, 4, 4, 'FD');

  // Left card: Billed To
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BILLED TO ACCOUNT', 54, y + 17);

  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(cleanPdfText(record.userDisplayName || record.userEmail).slice(0, 34), 54, y + 35);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(cleanPdfText(record.userEmail).slice(0, 38), 54, y + 50);
  if (record.agencyName) {
    doc.text(`Partner Agency: ${cleanPdfText(record.agencyName)}`, 54, y + 66);
  } else {
    doc.text(`Account Tier: ${record.packageSlug.toUpperCase()} Plan`, 54, y + 66);
  }

  // Right card: Invoice & Settlement Metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('SETTLEMENT & TIMELINE', 316, y + 17);

  const issuedStr = new Date(record.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
  const validStr = record.grantedUntil
    ? new Date(record.grantedUntil).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      })
    : 'Standard Term';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Issued Date:`, 316, y + 35);
  doc.text(issuedStr, pageWidth - 54, y + 35, { align: 'right' });

  doc.text(`Valid Through:`, 316, y + 50);
  doc.text(validStr, pageWidth - 54, y + 50, { align: 'right' });

  doc.text(`Settlement Rail:`, 316, y + 65);
  doc.setFont('courier', 'bold');
  doc.text(`${record.paymentMethod.toUpperCase()} (${record.billingCycle.toUpperCase()})`, pageWidth - 54, y + 65, {
    align: 'right',
  });

  y += 108;

  // Itemized Line Table
  const txRef = record.txOrSessionRef ? cleanPdfText(record.txOrSessionRef).slice(0, 26) : 'Direct Grant';
  autoTable(doc, {
    startY: y,
    margin: { left: 42, right: 42 },
    head: [['Service & Plan Description', 'Cycle', 'Payment Rail / Ref', 'Qty', 'Line Total']],
    body: [
      [
        `Qubrix ${record.packageSlug.toUpperCase()} Terminal Subscription\nFull multi-market quantitative desk & intelligence access`,
        record.billingCycle.toUpperCase(),
        `${record.paymentMethod.toUpperCase()}\n${txRef}`,
        '1',
        `$${record.amountUsd.toFixed(2)}`,
      ],
    ],
    headStyles: {
      fillColor: accentRgb,
      textColor: [248, 250, 252],
      fontSize: 8.5,
      fontStyle: 'bold',
      cellPadding: 9,
    },
    styles: {
      fontSize: 9,
      cellPadding: 10,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    columnStyles: {
      3: { halign: 'center', font: 'courier' },
      4: { halign: 'right', font: 'courier', fontStyle: 'bold' },
    },
    theme: 'grid',
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 90) + 20;

  // Totals Summary Box (Right aligned)
  const boxX = pageWidth - 252;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(boxX, finalY, 210, 82, 4, 4, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal:', boxX + 14, finalY + 20);
  doc.setFont('courier', 'normal');
  doc.text(`$${record.amountUsd.toFixed(2)}`, pageWidth - 54, finalY + 20, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.text('Tax / VAT (Digital SaaS):', boxX + 14, finalY + 37);
  doc.setFont('courier', 'normal');
  doc.text('$0.00', pageWidth - 54, finalY + 37, { align: 'right' });

  doc.setDrawColor(203, 213, 225);
  doc.line(boxX + 12, finalY + 48, pageWidth - 52, finalY + 48);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...accentRgb);
  doc.text('Total Settled:', boxX + 14, finalY + 67);
  doc.setFont('courier', 'bold');
  doc.setFontSize(12);
  doc.text(`$${record.amountUsd.toFixed(2)} USD`, pageWidth - 54, finalY + 67, { align: 'right' });

  // Left side compliance & settlement note
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('VERIFICATION & COMPLIANCE NOTES', 42, finalY + 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const notes = [
    `Receipt ID: ${cleanPdfText(record.invoiceNumber)}`,
    record.refundReason ? `Adjustment Note: ${cleanPdfText(record.refundReason)}` : 'Electronic settlement confirmed via Qubrix Ledger.',
    'All digital subscription access is active immediately upon completion.',
  ];
  doc.text(doc.splitTextToSize(notes.join('\n'), 250), 42, finalY + 31);

  // Authorized Signature Block + Round Qubrix Logo Verified Seal
  const authName = cleanPdfText(
    record.authorizedByName || fallbackSignatory?.fullName || pad.signatoryName || 'Authorized Billing Officer'
  );
  const authTitle = cleanPdfText(
    record.authorizedByTitle || fallbackSignatory?.designation || pad.signatoryTitle || pad.organizationName
  );
  const authDept = cleanPdfText(record.authorizedByDepartment || fallbackSignatory?.department || '');
  const authEmail = cleanPdfText(record.authorizedByEmail || fallbackSignatory?.email || pad.email || '');
  const authCode = cleanPdfText(record.authorizedByEmployeeCode || fallbackSignatory?.employeeCode || '');
  const authDate = record.authorizedAt
    ? new Date(record.authorizedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      })
    : issuedStr;
  const sigUrl =
    sanitizeSignatureDataUrl(record.authorizedSignatureDataUrl) ||
    sanitizeSignatureDataUrl(fallbackSignatory?.signatureDataUrl);

  const sigBaseY = Math.min(pageHeight - 92, finalY + 150);
  tryAddSignatureImagePdf(doc, sigUrl, 42, sigBaseY - 40, 128, 36);

  doc.setDrawColor(148, 163, 184);
  doc.line(42, sigBaseY, 232, sigBaseY);
  doc.setFont('times', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(authName, 42, sigBaseY + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(authTitle, 42, sigBaseY + 25);

  const authMeta = [authDept, authCode ? `ID: ${authCode}` : '', `Signed: ${authDate}`]
    .filter(Boolean)
    .join(' · ');
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text(authMeta, 42, sigBaseY + 35);
  if (authEmail) {
    doc.text(authEmail, 42, sigBaseY + 44);
  }

  // Round Qubrix Logo Verified Badge Seal (Right-bottom beside summary)
  drawRoundLogoVerifiedSealPdf(
    doc,
    pageWidth - 88,
    sigBaseY + 4,
    38,
    accentRgb,
    pad.registrationNo || 'QUBRIX · ZORTED'
  );

  drawLetterheadFooterPdf(doc, pad, pageWidth, pageHeight, 1, 1, record.invoiceNumber);
  doc.save(`${record.invoiceNumber}.pdf`);
}

// ============================================================================
// OFFICIAL LETTERHEAD PAD LETTER PDF ENGINE
// ============================================================================

function renderStyledRichLinePdf(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  fontSize: number
): number {
  const segments = parseInlineBoldSegments(cleanPdfText(text));
  // Measure word-by-word across bold/regular runs for clean wrapping
  interface WordToken {
    word: string;
    bold: boolean;
  }
  const tokens: WordToken[] = [];
  for (const seg of segments) {
    const words = seg.text.split(/(\s+)/);
    for (const w of words) {
      if (w.length > 0) tokens.push({ word: w, bold: seg.bold });
    }
  }

  let cursorX = x;
  let cursorY = y;
  doc.setFontSize(fontSize);
  doc.setTextColor(30, 41, 59);

  for (const tk of tokens) {
    doc.setFont('times', tk.bold ? 'bold' : 'normal');
    const wWidth = doc.getTextWidth(tk.word);
    if (cursorX > x && cursorX + wWidth > x + maxWidth && tk.word.trim() !== '') {
      cursorX = x;
      cursorY += lineHeight;
    }
    if (cursorX === x && tk.word.trim() === '') {
      continue;
    }
    doc.text(tk.word, cursorX, cursorY);
    cursorX += wWidth;
  }
  return cursorY + lineHeight;
}

export function downloadOfficialLetterPdf(
  letter: OfficialLetterDto,
  pad: LetterheadPadDto,
  fallbackSignatory?: AuthorizedSignatoryDto | null
) {
  const accentRgb = hexToRgbTuple(pad.accentColor);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 48;
  const maxBodyWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 76;

  let y = drawLetterheadMastheadPdf(doc, pad, pageWidth);

  // Subtle institutional watermark
  try {
    doc.saveGraphicsState();
    doc.setGState(new GState({ opacity: 0.035 }));
    doc.setFont('times', 'bold');
    doc.setFontSize(58);
    doc.setTextColor(...accentRgb);
    doc.text('QUBRIX', pageWidth / 2, pageHeight * 0.56, { align: 'center', angle: 28 });
    doc.restoreGraphicsState();
  } catch {
    // Fallback cleanly if GState unsupported
  }

  const ensurePageSpace = (needed: number) => {
    if (y + needed <= bottomLimit) return;
    doc.addPage();
    doc.setFillColor(...accentRgb);
    doc.rect(0, 0, pageWidth, 5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${cleanPdfText(pad.organizationName)}  ·  ${cleanPdfText(letter.referenceNumber)}`,
      marginX,
      28
    );
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, 36, pageWidth - marginX, 36);
    y = 58;
  };

  // Document Reference & Issuance Dossier Ribbon
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('DOCUMENT REFERENCE', marginX, y);
  doc.text(
    cleanPdfText(LETTER_TYPE_LABELS[letter.letterType] || letter.letterType).toUpperCase(),
    pageWidth - marginX,
    y,
    { align: 'right' }
  );
  y += 12;

  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...accentRgb);
  doc.text(cleanPdfText(letter.referenceNumber), marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Issued: ${cleanPdfText(letter.issuedDate)}  ·  ${cleanPdfText(letter.status).toUpperCase()}`,
    pageWidth - marginX,
    y,
    { align: 'right' }
  );
  y += 9;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 18;

  // Two-column Addressee + Key Schedule Card
  const hasTermsBox = Boolean(letter.effectiveDate || letter.compensationSummary);
  const leftStartY = y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('ADDRESSED TO', marginX, y);
  y += 13;

  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(cleanPdfText(letter.recipientName), marginX, y);
  y += 14;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const addrMaxW = hasTermsBox ? 275 : maxBodyWidth;
  const subDetails = [letter.recipientRole, letter.department].filter(Boolean).map(cleanPdfText).join(' · ');
  if (subDetails) {
    doc.text(doc.splitTextToSize(subDetails, addrMaxW), marginX, y);
    y += 13;
  }
  if (letter.recipientEmail) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.text(cleanPdfText(letter.recipientEmail), marginX, y);
    y += 12;
  }
  if (letter.recipientAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const addrLines = doc.splitTextToSize(cleanPdfText(letter.recipientAddress), addrMaxW);
    doc.text(addrLines, marginX, y);
    y += addrLines.length * 11.5;
  }

  let rightEndY = leftStartY;
  if (hasTermsBox) {
    const boxX = pageWidth - marginX - 198;
    const compWrapped = letter.compensationSummary
      ? doc.splitTextToSize(cleanPdfText(letter.compensationSummary), 178)
      : [];
    const boxH = 26 + (letter.effectiveDate ? 24 : 0) + (compWrapped.length > 0 ? 14 + compWrapped.length * 10.5 : 0);
    doc.setFillColor(246, 243, 236);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.6);
    doc.rect(boxX, leftStartY - 2, 198, boxH, 'FD');

    let ty = leftStartY + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text('KEY SCHEDULE & TERMS', boxX + 10, ty);
    ty += 14;

    if (letter.effectiveDate) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Effective Date', boxX + 10, ty);
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(cleanPdfText(letter.effectiveDate), boxX + 10, ty + 11);
      ty += 24;
    }
    if (compWrapped.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Compensation / Terms', boxX + 10, ty);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(compWrapped, boxX + 10, ty + 11);
    }
    rightEndY = leftStartY + boxH + 6;
  }

  y = Math.max(y, rightEndY) + 12;

  // Architectural Subject Header Banner (top accent bar + bottom hairline)
  const subjWrapped = doc.splitTextToSize(cleanPdfText(letter.subject), maxBodyWidth - 22);
  const subjHeight = subjWrapped.length * 14.5 + 24;
  doc.setFillColor(246, 243, 236);
  doc.rect(marginX, y, maxBodyWidth, subjHeight, 'F');
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(1.6);
  doc.line(marginX, y, pageWidth - marginX, y);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.6);
  doc.line(marginX, y + subjHeight, pageWidth - marginX, y + subjHeight);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...accentRgb);
  doc.text('SUBJECT', marginX + 11, y + 12);

  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(subjWrapped, marginX + 11, y + 25);
  y += subjHeight + 18;

  // Body Paragraphs + Bullets
  const paragraphs = letter.bodyContent.split(/\r?\n/);
  for (const rawLine of paragraphs) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      y += 9;
      continue;
    }
    const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ');
    const lineBody = isBullet ? trimmed.slice(2).trim() : trimmed;
    const estLines = Math.max(1, Math.ceil((lineBody.length * 5.3) / (isBullet ? maxBodyWidth - 18 : maxBodyWidth)));
    ensurePageSpace(estLines * 16.5 + 12);

    if (isBullet) {
      doc.setFillColor(...accentRgb);
      doc.rect(marginX + 4, y - 5.5, 4, 4, 'F');
      y = renderStyledRichLinePdf(doc, lineBody, marginX + 17, y, maxBodyWidth - 17, 16.5, 10.5);
      y += 3;
    } else {
      y = renderStyledRichLinePdf(doc, lineBody, marginX, y, maxBodyWidth, 16.5, 10.5);
      y += 5;
    }
  }

  // Signatory & Acceptance Block
  ensurePageSpace(135);
  y += 22;
  const sigName = cleanPdfText(
    letter.signatoryName || fallbackSignatory?.fullName || pad.signatoryName || 'Authorized Signatory'
  );
  const sigTitle = cleanPdfText(
    letter.signatoryTitle || fallbackSignatory?.designation || pad.signatoryTitle || pad.organizationName
  );
  const sigDept = cleanPdfText(letter.signatoryDepartment || fallbackSignatory?.department || '');
  const sigEmail = cleanPdfText(letter.signatoryEmail || fallbackSignatory?.email || '');
  const sigCode = cleanPdfText(letter.signatoryEmployeeCode || fallbackSignatory?.employeeCode || '');
  const sigDataUrl =
    sanitizeSignatureDataUrl(letter.signatorySignatureDataUrl) ||
    sanitizeSignatureDataUrl(fallbackSignatory?.signatureDataUrl);

  // Round Qubrix Logo Verified Badge Seal in center
  drawRoundLogoVerifiedSealPdf(
    doc,
    pageWidth / 2,
    y + 42,
    36,
    accentRgb,
    pad.registrationNo || 'ZORTED LABS'
  );

  // Left: Authorized Signatory + Handwritten Signature PNG
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Sincerely,', marginX, y);
  tryAddSignatureImagePdf(doc, sigDataUrl, marginX, y + 8, 128, 36);
  doc.setDrawColor(148, 163, 184);
  doc.line(marginX, y + 48, marginX + 175, y + 48);
  doc.setFont('times', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(sigName, marginX, y + 62);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(sigTitle, marginX, y + 73);
  const extraSub = [sigDept, sigCode ? `ID: ${sigCode}` : ''].filter(Boolean).join(' · ');
  if (extraSub) {
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text(extraSub, marginX, y + 83);
  }
  if (sigEmail) {
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text(sigEmail, marginX, extraSub ? y + 92 : y + 83);
  }

  // Right: Recipient Acceptance
  const rightX = pageWidth - marginX - 175;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Accepted & Acknowledged:', rightX, y);
  doc.line(rightX, y + 48, rightX + 175, y + 48);
  doc.setFont('times', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(cleanPdfText(letter.recipientName), rightX, y + 62);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Signature & Date', rightX, y + 75);

  // Add running footer to every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawLetterheadFooterPdf(doc, pad, pageWidth, pageHeight, p, totalPages, letter.referenceNumber);
  }

  const safeSlug = cleanPdfText(letter.recipientName || letter.letterType)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  doc.save(`${letter.referenceNumber}-${safeSlug || 'letter'}.pdf`);
}
