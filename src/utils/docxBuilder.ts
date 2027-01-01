import type { BillingLedgerRecordDto } from '../types/management.ts';
import {
  type AuthorizedSignatoryDto,
  LETTER_TYPE_LABELS,
  type LetterheadPadDto,
  type OfficialLetterDto,
  normalizeHexColor,
  sanitizeSignatureDataUrl,
} from '../types/documents.ts';
import { decodeDataUrlImageBytes, renderRoundLogoSealPngBytes } from './roundSeal.ts';

// ============================================================================
// PURE-TS OOXML (.DOCX) ZIP PACKAGER (STORE METHOD + CRC-32, ZERO DEPS)
// ============================================================================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  name: string;
  content: string | Uint8Array;
}

export interface DocxMediaAsset {
  rId: string;
  filename: string;
  ext: 'png' | 'jpg';
  bytes: Uint8Array;
}

export interface DocxBuildOptions {
  sealPngBytes?: Uint8Array | null;
  signatureBytes?: Uint8Array | null;
  signatureExt?: 'png' | 'jpg';
  fallbackSignatory?: AuthorizedSignatoryDto | null;
}

export function buildZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

export function escapeXml(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripHexPrefix(hex: string | undefined, fallback = '0F172A'): string {
  return normalizeHexColor(hex, `#${fallback}`).slice(1);
}

interface InlineSegment {
  text: string;
  bold: boolean;
}

export function parseInlineBoldSegments(line: string): InlineSegment[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  const out: InlineSegment[] = [];
  for (const p of parts) {
    if (!p) continue;
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
      out.push({ text: p.slice(2, -2), bold: true });
    } else {
      out.push({ text: p, bold: false });
    }
  }
  return out.length > 0 ? out : [{ text: '', bold: false }];
}

function buildRunXml(
  text: string,
  opts?: { bold?: boolean; sizePt?: number; color?: string; italic?: boolean; font?: string }
): string {
  const sz = (opts?.sizePt ?? 10.5) * 2;
  const colorXml = opts?.color ? `<w:color w:val="${escapeXml(opts.color)}"/>` : '';
  const boldXml = opts?.bold ? '<w:b/>' : '';
  const italicXml = opts?.italic ? '<w:i/>' : '';
  const fontName = opts?.font || 'Calibri';
  const fontXml = `<w:rFonts w:ascii="${escapeXml(fontName)}" w:hAnsi="${escapeXml(fontName)}"/>`;
  return `<w:r><w:rPr>${fontXml}${boldXml}${italicXml}${colorXml}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function buildInlineDrawingXml(
  rId: string,
  docPrId: number,
  name: string,
  cxEmu: number,
  cyEmu: number
): string {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cxEmu}" cy="${cyEmu}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${escapeXml(name)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${escapeXml(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${escapeXml(rId)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function buildRichParagraphXml(
  rawLine: string,
  opts?: {
    spaceAfter?: number;
    spaceBefore?: number;
    indentLeft?: number;
    bullet?: boolean;
    sizePt?: number;
    color?: string;
    align?: 'left' | 'center' | 'right' | 'both';
    bottomBorderColor?: string;
  }
): string {
  const segments = parseInlineBoldSegments(rawLine);
  const runs = segments
    .map((s) =>
      buildRunXml(s.text, {
        bold: s.bold,
        sizePt: opts?.sizePt ?? 10.5,
        color: opts?.color ?? '1E293B',
        font: 'Georgia',
      })
    )
    .join('');
  const bulletRun = opts?.bullet
    ? buildRunXml('•  ', { bold: true, sizePt: opts?.sizePt ?? 10.5, color: '0F172A' })
    : '';
  const jc = opts?.align ? `<w:jc w:val="${opts.align}"/>` : '';
  const ind = opts?.indentLeft ? `<w:ind w:left="${opts.indentLeft}"/>` : '';
  const bdr = opts?.bottomBorderColor
    ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${escapeXml(opts.bottomBorderColor)}"/></w:pBdr>`
    : '';
  const spacing = `<w:spacing w:before="${opts?.spaceBefore ?? 0}" w:after="${opts?.spaceAfter ?? 140}" w:line="276" w:lineRule="auto"/>`;
  return `<w:p><w:pPr>${spacing}${jc}${ind}${bdr}</w:pPr>${bulletRun}${runs}</w:p>`;
}

function buildLetterheadHeaderXml(pad: LetterheadPadDto): string {
  const accent = stripHexPrefix(pad.accentColor, '0F172A');
  const org = pad.organizationName || 'QUBRIX BY ZORTED LABS';
  const contactLine = [pad.email, pad.phone, pad.website].filter(Boolean).join('  ·  ');
  const addrLine = [pad.address, pad.registrationNo ? `Reg: ${pad.registrationNo}` : '']
    .filter(Boolean)
    .join('  ·  ');

  if (pad.headerLayout === 'classic_centered') {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="18" w:space="6" w:color="${accent}"/></w:pBdr><w:jc w:val="center"/><w:spacing w:before="40" w:after="40"/></w:pPr>
    ${buildRunXml(org.toUpperCase(), { bold: true, sizePt: 15.5, color: accent, font: 'Georgia' })}
  </w:p>
  ${
    pad.tagline
      ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr>${buildRunXml(pad.tagline, {
          italic: true,
          sizePt: 9,
          color: '475569',
          font: 'Georgia',
        })}</w:p>`
      : ''
  }
  <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="90"/><w:pBdr><w:bottom w:val="double" w:sz="8" w:space="6" w:color="${accent}"/></w:pBdr></w:pPr>
    ${buildRunXml([contactLine, addrLine].filter(Boolean).join('  |  '), { sizePt: 8, color: '64748B' })}
  </w:p>
</w:hdr>`;
  }

  const isBand = pad.headerLayout === 'executive_band';
  const bgCell = isBand ? `<w:shd w:val="clear" w:color="auto" w:fill="${accent}"/>` : '';
  const primaryTxt = isBand ? 'F8FAFC' : accent;
  const mutedTxt = isBand ? 'CBD5E1' : '475569';
  const borderRule = isBand
    ? `<w:tblBorders><w:bottom w:val="single" w:sz="18" w:space="0" w:color="0EA5E9"/></w:tblBorders>`
    : `<w:tblBorders><w:top w:val="single" w:sz="12" w:space="0" w:color="${accent}"/><w:bottom w:val="double" w:sz="8" w:space="0" w:color="${accent}"/></w:tblBorders>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:tbl>
    <w:tblPr>
      <w:tblW w:w="9360" w:type="dxa"/>
      ${borderRule}
      <w:tblCellMar><w:top w:w="160" w:type="dxa"/><w:left w:w="180" w:type="dxa"/><w:bottom w:w="150" w:type="dxa"/><w:right w:w="180" w:type="dxa"/></w:tblCellMar>
    </w:tblPr>
    <w:tr>
      <w:tc>
        <w:tcPr><w:tcW w:w="5600" w:type="dxa"/>${bgCell}</w:tcPr>
        <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>
          ${buildRunXml(
            isBand ? 'OFFICIAL CORPORATE CORRESPONDENCE' : 'OFFICIAL CORPORATE STATIONERY',
            { bold: true, sizePt: 7, color: isBand ? '7DD3FC' : accent }
          )}
        </w:p>
        <w:p><w:pPr><w:spacing w:after="30"/></w:pPr>
          ${buildRunXml(org, { bold: true, sizePt: 14, color: primaryTxt, font: 'Georgia' })}
        </w:p>
        ${
          pad.tagline
            ? `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${buildRunXml(pad.tagline, {
                sizePt: 8.5,
                color: mutedTxt,
              })}</w:p>`
            : ''
        }
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="3760" w:type="dxa"/>${bgCell}</w:tcPr>
        <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="20"/></w:pPr>
          ${buildRunXml(contactLine || pad.email, { sizePt: 8, color: mutedTxt })}
        </w:p>
        <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="0"/></w:pPr>
          ${buildRunXml(addrLine, { sizePt: 8, color: mutedTxt })}
        </w:p>
      </w:tc>
    </w:tr>
  </w:tbl>
  <w:p><w:pPr><w:spacing w:after="80"/></w:pPr></w:p>
</w:hdr>`;
}

function buildLetterheadFooterXml(pad: LetterheadPadDto): string {
  const accent = stripHexPrefix(pad.accentColor, '0F172A');
  const footerLine =
    pad.footerText ||
    `${pad.organizationName} · Official Document · ${[pad.email, pad.website].filter(Boolean).join(' · ')}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="${accent}"/></w:pBdr><w:spacing w:before="80" w:after="20"/></w:pPr>
    ${buildRunXml(footerLine, { sizePt: 8, color: '64748B' })}
  </w:p>
  <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="0"/></w:pPr>
    ${buildRunXml('Page ', { sizePt: 8, color: '94A3B8' })}
    <w:fldSimple w:instr="PAGE"><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="94A3B8"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
    ${buildRunXml(' of ', { sizePt: 8, color: '94A3B8' })}
    <w:fldSimple w:instr="NUMPAGES"><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="94A3B8"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
  </w:p>
</w:ftr>`;
}

function wrapDocxPackage(
  documentXml: string,
  headerXml: string,
  footerXml: string,
  mediaAssets: DocxMediaAsset[] = []
): Uint8Array {
  const hasPng = mediaAssets.some((a) => a.ext === 'png');
  const hasJpg = mediaAssets.some((a) => a.ext === 'jpg');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  ${hasJpg ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const mediaRelLines = mediaAssets
    .map(
      (a) =>
        `  <Relationship Id="${escapeXml(a.rId)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${escapeXml(a.filename)}"/>`
    )
    .join('\n');

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
${mediaRelLines}
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="21"/><w:color w:val="1E293B"/></w:rPr>
  </w:style>
</w:styles>`;

  const entries: ZipEntryInput[] = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'word/_rels/document.xml.rels', content: docRels },
    { name: 'word/styles.xml', content: stylesXml },
    { name: 'word/header1.xml', content: headerXml },
    { name: 'word/footer1.xml', content: footerXml },
    { name: 'word/document.xml', content: documentXml },
    ...mediaAssets.map((a) => ({ name: `word/media/${a.filename}`, content: a.bytes })),
  ];

  return buildZipArchive(entries);
}

export function buildOfficialLetterDocxBytes(
  letter: OfficialLetterDto,
  pad: LetterheadPadDto,
  opts?: DocxBuildOptions
): Uint8Array {
  const accent = stripHexPrefix(pad.accentColor, '0F172A');
  const headerXml = buildLetterheadHeaderXml(pad);
  const footerXml = buildLetterheadFooterXml(pad);

  const fallback = opts?.fallbackSignatory;
  const sigName = letter.signatoryName || fallback?.fullName || pad.signatoryName || 'Authorized Signatory';
  const sigTitle = letter.signatoryTitle || fallback?.designation || pad.signatoryTitle || pad.organizationName;
  const sigDept = letter.signatoryDepartment || fallback?.department || '';
  const sigEmail = letter.signatoryEmail || fallback?.email || '';
  const sigCode = letter.signatoryEmployeeCode || fallback?.employeeCode || '';

  const decodedSig = opts?.signatureBytes
    ? { bytes: opts.signatureBytes, ext: opts.signatureExt || ('png' as const) }
    : decodeDataUrlImageBytes(
        sanitizeSignatureDataUrl(letter.signatorySignatureDataUrl) ||
          sanitizeSignatureDataUrl(fallback?.signatureDataUrl)
      );

  const mediaAssets: DocxMediaAsset[] = [];
  let sigRId: string | null = null;
  let sealRId: string | null = null;

  if (decodedSig) {
    sigRId = 'rId4';
    mediaAssets.push({
      rId: sigRId,
      filename: `signature.${decodedSig.ext}`,
      ext: decodedSig.ext,
      bytes: decodedSig.bytes,
    });
  }
  if (opts?.sealPngBytes && opts.sealPngBytes.length > 0) {
    sealRId = sigRId ? 'rId5' : 'rId4';
    mediaAssets.push({
      rId: sealRId,
      filename: 'seal.png',
      ext: 'png',
      bytes: opts.sealPngBytes,
    });
  }

  const typeLabel = LETTER_TYPE_LABELS[letter.letterType] || letter.letterType;

  const recipientLines = [
    letter.recipientName,
    [letter.recipientRole, letter.department].filter(Boolean).join(' · '),
    letter.recipientEmail,
    letter.recipientAddress,
  ].filter(Boolean);

  const bodyLines = letter.bodyContent.split(/\r?\n/);
  const bodyParagraphsXml = bodyLines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return `<w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>`;
      }
      if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
        return buildRichParagraphXml(trimmed.slice(2), {
          bullet: true,
          indentLeft: 360,
          spaceAfter: 90,
          sizePt: 10.5,
        });
      }
      return buildRichParagraphXml(trimmed, { spaceAfter: 130, sizePt: 10.5, align: 'both' });
    })
    .join('\n');

  const sigSubBits = [sigDept, sigCode ? `ID: ${sigCode}` : ''].filter(Boolean).join(' · ');
  const hasScheduleCard = Boolean(letter.effectiveDate || letter.compensationSummary);

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
        </w:tblBorders>
        <w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="4680" w:type="dxa"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>${buildRunXml('DOCUMENT REFERENCE', { bold: true, sizePt: 7.5, color: '64748B' })}</w:p>
          <w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${buildRunXml(letter.referenceNumber, { bold: true, sizePt: 9.5, color: accent })}</w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="4680" w:type="dxa"/></w:tcPr>
          <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="20"/></w:pPr>${buildRunXml(typeLabel.toUpperCase(), { bold: true, sizePt: 7.5, color: '64748B' })}</w:p>
          <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="0"/></w:pPr>${buildRunXml(`Issued: ${letter.issuedDate} · ${letter.status.toUpperCase()}`, { sizePt: 9, color: '475569' })}</w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:spacing w:after="100"/></w:pPr></w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
          <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
        <w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="${hasScheduleCard ? 5400 : 9360}" w:type="dxa"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${buildRunXml('ADDRESSED TO', { bold: true, sizePt: 8, color: '64748B' })}</w:p>
          ${recipientLines
            .map((rl, idx) =>
              `<w:p><w:pPr><w:spacing w:after="25"/></w:pPr>${buildRunXml(rl, {
                bold: idx === 0,
                sizePt: idx === 0 ? 11.5 : 9.5,
                color: idx === 0 ? '0F172A' : '475569',
                font: idx === 0 ? 'Georgia' : 'Calibri',
              })}</w:p>`
            )
            .join('\n')}
        </w:tc>
        ${
          hasScheduleCard
            ? `<w:tc>
                <w:tcPr>
                  <w:tcW w:w="3960" w:type="dxa"/>
                  <w:shd w:val="clear" w:color="auto" w:fill="F6F3EC"/>
                  <w:tcBorders>
                    <w:top w:val="single" w:sz="4" w:color="CBD5E1"/>
                    <w:left w:val="single" w:sz="4" w:color="CBD5E1"/>
                    <w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>
                    <w:right w:val="single" w:sz="4" w:color="CBD5E1"/>
                  </w:tcBorders>
                </w:tcPr>
                <w:p><w:pPr><w:ind w:left="140"/><w:spacing w:before="40" w:after="40"/></w:pPr>${buildRunXml('KEY SCHEDULE & TERMS', { bold: true, sizePt: 7.5, color: '64748B' })}</w:p>
                ${
                  letter.effectiveDate
                    ? `<w:p><w:pPr><w:ind w:left="140"/><w:spacing w:after="40"/></w:pPr>${buildRunXml(`Effective: ${letter.effectiveDate}`, { bold: true, sizePt: 9, color: '0F172A' })}</w:p>`
                    : ''
                }
                ${
                  letter.compensationSummary
                    ? `<w:p><w:pPr><w:ind w:left="140"/><w:spacing w:after="40"/></w:pPr>${buildRunXml(letter.compensationSummary, { sizePt: 9, color: '1E293B' })}</w:p>`
                    : ''
                }
              </w:tc>`
            : ''
        }
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:spacing w:before="120" w:after="180"/><w:shd w:val="clear" w:color="auto" w:fill="F6F3EC"/><w:pBdr><w:top w:val="single" w:sz="12" w:space="6" w:color="${accent}"/><w:bottom w:val="single" w:sz="4" w:space="6" w:color="CBD5E1"/></w:pBdr></w:pPr>
      ${buildRunXml('SUBJECT: ', { bold: true, sizePt: 10.5, color: accent })}
      ${buildRunXml(letter.subject, { bold: true, sizePt: 11.5, color: '0F172A', font: 'Georgia' })}
    </w:p>

    ${bodyParagraphsXml}

    <w:p><w:pPr><w:spacing w:before="240" w:after="60"/></w:pPr></w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
          <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="3600" w:type="dxa"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:after="${sigRId ? 60 : 320}"/></w:pPr>${buildRunXml('Sincerely,', { sizePt: 10, color: '475569' })}</w:p>
          ${
            sigRId
              ? `<w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${buildInlineDrawingXml(
                  sigRId,
                  101,
                  'Authorized Signature',
                  1550000,
                  460000
                )}</w:p>`
              : ''
          }
          <w:p><w:pPr><w:spacing w:after="20"/><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="94A3B8"/></w:pBdr></w:pPr>
            ${buildRunXml(sigName, { bold: true, sizePt: 10.5, color: '0F172A', font: 'Georgia' })}
          </w:p>
          <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>${buildRunXml(sigTitle, { sizePt: 9, color: '475569' })}</w:p>
          ${sigSubBits ? `<w:p><w:pPr><w:spacing w:after="15"/></w:pPr>${buildRunXml(sigSubBits, { sizePt: 8, color: '64748B' })}</w:p>` : ''}
          ${sigEmail ? `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${buildRunXml(sigEmail, { sizePt: 8, color: '64748B' })}</w:p>` : ''}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="2160" w:type="dxa"/></w:tcPr>
          ${
            sealRId
              ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="30"/></w:pPr>${buildInlineDrawingXml(
                  sealRId,
                  102,
                  'Qubrix Verified Seal',
                  960000,
                  960000
                )}</w:p>`
              : `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="140" w:after="20"/></w:pPr>${buildRunXml('VERIFIED OFFICIAL SEAL', { bold: true, sizePt: 8, color: accent })}</w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${buildRunXml(pad.registrationNo || 'QUBRIX BY ZORTED LABS', { sizePt: 7.5, color: '64748B' })}</w:p>`
          }
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="3600" w:type="dxa"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:after="320"/></w:pPr>${buildRunXml('Accepted & Acknowledged:', { sizePt: 10, color: '475569' })}</w:p>
          <w:p><w:pPr><w:spacing w:after="20"/><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="94A3B8"/></w:pBdr></w:pPr>
            ${buildRunXml(letter.recipientName, { bold: true, sizePt: 10.5, color: '0F172A', font: 'Georgia' })}
          </w:p>
          <w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${buildRunXml('Signature & Date', { sizePt: 9, color: '64748B' })}</w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:sectPr>
      <w:headerReference w:type="default" r:id="rId2"/>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1800" w:right="1260" w:bottom="1440" w:left="1260" w:header="640" w:footer="640" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return wrapDocxPackage(documentXml, headerXml, footerXml, mediaAssets);
}

export const DEFAULT_INVOICE_LETTERHEAD: LetterheadPadDto = {
  id: 0,
  name: 'Qubrix Official Billing Pad',
  organizationName: 'QUBRIX BY ZORTED LABS',
  tagline: 'Quantitative Market Intelligence & Enterprise Research Systems',
  registrationNo: 'REG-ZL-2026-0891',
  email: 'billing@qubrix.app',
  phone: '+1 (415) 890-4420',
  website: 'https://qubrix.app',
  address: '548 Market St, Suite 41200, San Francisco, CA 94104',
  accentColor: '#0F172A',
  logoStyle: 'quantum_cube',
  headerLayout: 'executive_band',
  footerText: 'Qubrix by Zorted Labs · Official Subscription Tax Invoice & Settlement Receipt',
  signatoryName: 'Shafin Ahmed',
  signatoryTitle: 'Authorized Billing Officer',
  isDefault: true,
  createdByEmail: '',
  createdAt: '',
  updatedAt: '',
};

export function buildInvoiceDocxBytes(
  record: BillingLedgerRecordDto,
  pad: LetterheadPadDto = DEFAULT_INVOICE_LETTERHEAD,
  opts?: DocxBuildOptions
): Uint8Array {
  const accent = stripHexPrefix(pad.accentColor, '0F172A');
  const headerXml = buildLetterheadHeaderXml(pad);
  const footerXml = buildLetterheadFooterXml(pad);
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
    : 'Ongoing / Per Cycle';
  const amountStr = `$${record.amountUsd.toFixed(2)}`;

  const fallback = opts?.fallbackSignatory;
  const authName =
    record.authorizedByName || fallback?.fullName || pad.signatoryName || 'Authorized Billing Officer';
  const authTitle =
    record.authorizedByTitle || fallback?.designation || pad.signatoryTitle || pad.organizationName;
  const authDept = record.authorizedByDepartment || fallback?.department || '';
  const authEmail = record.authorizedByEmail || fallback?.email || pad.email || '';
  const authCode = record.authorizedByEmployeeCode || fallback?.employeeCode || '';
  const authDate = record.authorizedAt
    ? new Date(record.authorizedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      })
    : issuedStr;

  const decodedSig = opts?.signatureBytes
    ? { bytes: opts.signatureBytes, ext: opts.signatureExt || ('png' as const) }
    : decodeDataUrlImageBytes(
        sanitizeSignatureDataUrl(record.authorizedSignatureDataUrl) ||
          sanitizeSignatureDataUrl(fallback?.signatureDataUrl)
      );

  const mediaAssets: DocxMediaAsset[] = [];
  let sigRId: string | null = null;
  let sealRId: string | null = null;

  if (decodedSig) {
    sigRId = 'rId4';
    mediaAssets.push({
      rId: sigRId,
      filename: `signature.${decodedSig.ext}`,
      ext: decodedSig.ext,
      bytes: decodedSig.bytes,
    });
  }
  if (opts?.sealPngBytes && opts.sealPngBytes.length > 0) {
    sealRId = sigRId ? 'rId5' : 'rId4';
    mediaAssets.push({
      rId: sealRId,
      filename: 'seal.png',
      ext: 'png',
      bytes: opts.sealPngBytes,
    });
  }

  const authSubBits = [authDept, authCode ? `Auth ID: ${authCode}` : '', `Signed: ${authDate}`]
    .filter(Boolean)
    .join(' · ');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    <w:p><w:pPr><w:spacing w:before="80" w:after="40"/></w:pPr>
      ${buildRunXml('SUBSCRIPTION TAX INVOICE & OFFICIAL RECEIPT', { bold: true, sizePt: 15, color: accent, font: 'Georgia' })}
    </w:p>
    <w:p><w:pPr><w:spacing w:after="180"/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="${accent}"/></w:pBdr></w:pPr>
      ${buildRunXml(
        `Invoice #: ${record.invoiceNumber}   |   Status: ${record.status.toUpperCase()}   |   Issued: ${issuedStr}`,
        { bold: true, sizePt: 9.5, color: '475569' }
      )}
    </w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="4" w:color="E2E8F0"/><w:bottom w:val="single" w:sz="4" w:color="E2E8F0"/>
          <w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="single" w:sz="4" w:color="E2E8F0"/>
        </w:tblBorders>
        <w:tblCellMar><w:top w:w="120" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tblCellMar>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="4680" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${buildRunXml('BILLED TO ACCOUNT', { bold: true, sizePt: 8.5, color: accent })}</w:p>
          <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>${buildRunXml(record.userDisplayName || record.userEmail, { bold: true, sizePt: 10.5, color: '0F172A' })}</w:p>
          <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>${buildRunXml(record.userEmail, { sizePt: 9.5, color: '475569' })}</w:p>
          ${record.agencyName ? `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${buildRunXml(`Agency Partner: ${record.agencyName}`, { sizePt: 9, color: '475569' })}</w:p>` : ''}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="4680" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${buildRunXml('SETTLEMENT & PLAN DETAILS', { bold: true, sizePt: 8.5, color: accent })}</w:p>
          <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>${buildRunXml(`Plan Tier: Qubrix ${record.packageSlug.toUpperCase()} (${record.billingCycle.toUpperCase()})`, { sizePt: 9.5, color: '0F172A' })}</w:p>
          <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>${buildRunXml(`Payment Rail: ${record.paymentMethod.toUpperCase()}`, { sizePt: 9.5, color: '475569' })}</w:p>
          <w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${buildRunXml(`Valid Through: ${validStr}`, { sizePt: 9.5, color: '475569' })}</w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:spacing w:after="160"/></w:pPr></w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:color="${accent}"/><w:bottom w:val="single" w:sz="6" w:color="${accent}"/>
          <w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="single" w:sz="4" w:color="E2E8F0"/><w:insideV w:val="none"/>
        </w:tblBorders>
        <w:tblCellMar><w:top w:w="110" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="110" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>
      </w:tblPr>
      <w:tr>
        <w:tc><w:tcPr><w:tcW w:w="4200" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${accent}"/></w:tcPr><w:p>${buildRunXml('DESCRIPTION', { bold: true, sizePt: 9, color: 'FFFFFF' })}</w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="1800" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${accent}"/></w:tcPr><w:p>${buildRunXml('RAIL / REF', { bold: true, sizePt: 9, color: 'FFFFFF' })}</w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="1360" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${accent}"/></w:tcPr><w:p>${buildRunXml('CYCLE', { bold: true, sizePt: 9, color: 'FFFFFF' })}</w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${accent}"/></w:tcPr><w:p><w:pPr><w:jc w:val="right"/></w:pPr>${buildRunXml('AMOUNT (USD)', { bold: true, sizePt: 9, color: 'FFFFFF' })}</w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:tcW w:w="4200" w:type="dxa"/></w:tcPr><w:p>${buildRunXml(`Qubrix ${record.packageSlug.toUpperCase()} Institutional Access`, { bold: true, sizePt: 10, color: '0F172A' })}</w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="1800" w:type="dxa"/></w:tcPr><w:p>${buildRunXml(record.txOrSessionRef ? record.txOrSessionRef.slice(0, 22) : 'Direct Ledger', { sizePt: 9, color: '475569' })}</w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="1360" w:type="dxa"/></w:tcPr><w:p>${buildRunXml(record.billingCycle.toUpperCase(), { sizePt: 9, color: '475569' })}</w:p></w:tc>
        <w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:jc w:val="right"/></w:pPr>${buildRunXml(amountStr, { bold: true, sizePt: 10, color: '0F172A' })}</w:p></w:tc>
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="200" w:after="40"/></w:pPr>
      ${buildRunXml(`Subtotal: ${amountStr} USD   ·   Tax (0% Digital): $0.00`, { sizePt: 9.5, color: '475569' })}
    </w:p>
    <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="200"/></w:pPr>
      ${buildRunXml(`TOTAL SETTLED: ${amountStr} USD`, { bold: true, sizePt: 13, color: accent, font: 'Georgia' })}
    </w:p>

    ${
      record.refundReason
        ? `<w:p><w:pPr><w:spacing w:after="160"/><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:pPr>${buildRunXml(`Ledger Note: ${record.refundReason}`, { italic: true, sizePt: 9.5, color: '475569' })}</w:p>`
        : ''
    }

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9360" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
          <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="6200" w:type="dxa"/></w:tcPr>
          <w:p><w:pPr><w:spacing w:after="${sigRId ? 40 : 220}"/></w:pPr>
            ${buildRunXml('AUTHORIZED SIGNATURE & VERIFICATION', { bold: true, sizePt: 8, color: accent })}
          </w:p>
          ${
            sigRId
              ? `<w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${buildInlineDrawingXml(
                  sigRId,
                  201,
                  'Authorized Invoice Signature',
                  1550000,
                  460000
                )}</w:p>`
              : ''
          }
          <w:p><w:pPr><w:spacing w:after="20"/><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="94A3B8"/></w:pBdr></w:pPr>
            ${buildRunXml(authName, { bold: true, sizePt: 10.5, color: '0F172A', font: 'Georgia' })}
          </w:p>
          <w:p><w:pPr><w:spacing w:after="20"/></w:pPr>
            ${buildRunXml(authTitle, { sizePt: 9, color: '475569' })}
          </w:p>
          <w:p><w:pPr><w:spacing w:after="15"/></w:pPr>
            ${buildRunXml(authSubBits, { sizePt: 8, color: '64748B' })}
          </w:p>
          ${
            authEmail
              ? `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${buildRunXml(authEmail, { sizePt: 8, color: '64748B' })}</w:p>`
              : ''
          }
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="3160" w:type="dxa"/></w:tcPr>
          ${
            sealRId
              ? `<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="20"/></w:pPr>${buildInlineDrawingXml(
                  sealRId,
                  202,
                  'Qubrix Verified Seal',
                  960000,
                  960000
                )}</w:p>`
              : `<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="120" w:after="20"/></w:pPr>${buildRunXml('VERIFIED OFFICIAL SEAL', { bold: true, sizePt: 8.5, color: accent })}</w:p><w:p><w:pPr><w:jc w:val="right"/></w:pPr>${buildRunXml(pad.registrationNo || 'QUBRIX BY ZORTED LABS', { sizePt: 8, color: '64748B' })}</w:p>`
          }
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:sectPr>
      <w:headerReference w:type="default" r:id="rId2"/>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1800" w:right="1260" w:bottom="1440" w:left="1260" w:header="640" w:footer="640" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return wrapDocxPackage(documentXml, headerXml, footerXml, mediaAssets);
}

export function downloadDocxBytes(filename: string, bytes: Uint8Array) {
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.docx') ? filename : `${filename}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export async function exportOfficialLetterDocx(
  letter: OfficialLetterDto,
  pad: LetterheadPadDto,
  fallbackSignatory?: AuthorizedSignatoryDto | null
): Promise<void> {
  const sealPngBytes = await renderRoundLogoSealPngBytes(
    pad.accentColor,
    pad.registrationNo || pad.organizationName || 'ZORTED LABS'
  );
  const bytes = buildOfficialLetterDocxBytes(letter, pad, {
    sealPngBytes,
    fallbackSignatory,
  });
  const slug = (letter.recipientName || letter.letterType)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  downloadDocxBytes(`${letter.referenceNumber}-${slug || 'letter'}.docx`, bytes);
}

export async function exportBillingInvoiceDocx(
  record: BillingLedgerRecordDto,
  pad: LetterheadPadDto = DEFAULT_INVOICE_LETTERHEAD,
  fallbackSignatory?: AuthorizedSignatoryDto | null
): Promise<void> {
  const sealPngBytes = await renderRoundLogoSealPngBytes(
    pad.accentColor,
    pad.registrationNo || 'ZORTED LABS'
  );
  const bytes = buildInvoiceDocxBytes(record, pad, {
    sealPngBytes,
    fallbackSignatory,
  });
  downloadDocxBytes(`${record.invoiceNumber}.docx`, bytes);
}
