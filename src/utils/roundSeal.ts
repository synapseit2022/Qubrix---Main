import { normalizeHexColor, sanitizeSignatureDataUrl } from '../types/documents.ts';
import {
  buildQubrixEmblemDefs,
  buildQubrixEmblemMarkup,
} from './qubrixBrandVector.ts';

function escapeAttr(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an SVG string of the circular "VERIFIED OFFICIAL SEAL" badge
 * centered around the official Qubrix hexagonal 3D Q brand mark. Used for
 * offscreen <canvas> rasterization when embedding PNG seals inside Word (.docx) files.
 */
export function buildRoundLogoSealSvgMarkup(
  accentColor: string,
  subtitle = 'ZORTED LABS'
): string {
  const accent = normalizeHexColor(accentColor, '#0F172A');
  const cleanSub = escapeAttr((subtitle || 'ZORTED LABS').toUpperCase().slice(0, 22));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="320" height="320">
  <defs>
    ${buildQubrixEmblemDefs('qbsl')}
    <path id="sealTopArc" d="M 30,100 A 70,70 0 1,1 170,100"/>
    <path id="sealBottomArc" d="M 174,104 A 74,74 0 1,1 26,104"/>
  </defs>
  <circle cx="100" cy="100" r="94" fill="#FFFFFF" fill-opacity="0.95" stroke="${accent}" stroke-width="4.5"/>
  <circle cx="100" cy="100" r="85" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="4 3"/>
  <circle cx="100" cy="100" r="54" fill="#06091B" stroke="${accent}" stroke-width="1.6"/>
  <text font-family="Helvetica, Arial, sans-serif" font-size="11.2" font-weight="700" letter-spacing="2.3" fill="${accent}">
    <textPath href="#sealTopArc" startOffset="50%" text-anchor="middle">VERIFIED OFFICIAL SEAL · QUBRIX</textPath>
  </text>
  <text font-family="Helvetica, Arial, sans-serif" font-size="9.2" font-weight="700" letter-spacing="1.8" fill="${accent}">
    <textPath href="#sealBottomArc" startOffset="50%" text-anchor="middle">${cleanSub}</textPath>
  </text>
  <circle cx="24" cy="100" r="2.6" fill="${accent}"/>
  <circle cx="176" cy="100" r="2.6" fill="${accent}"/>
  <g transform="translate(59 59) scale(0.683)">
    ${buildQubrixEmblemMarkup('qbsl')}
  </g>
</svg>`;
}

/**
 * Decodes a sanitized PNG/JPEG base64 data URL into raw bytes + format extension.
 */
export function decodeDataUrlImageBytes(
  dataUrl: string | null | undefined
): { bytes: Uint8Array; ext: 'png' | 'jpg' } | null {
  const safe = sanitizeSignatureDataUrl(dataUrl);
  if (!safe) return null;
  const match = safe.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const ext: 'png' | 'jpg' = match[1] === 'jpeg' ? 'jpg' : 'png';
  const b64 = match[2];

  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return { bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), ext };
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, ext };
}

/**
 * Browser-only helper: renders the SVG verified round seal onto an offscreen canvas
 * and returns crisp PNG bytes suitable for embedding inside Word (.docx) files.
 */
export async function renderRoundLogoSealPngBytes(
  accentColor: string,
  subtitle = 'ZORTED LABS'
): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  try {
    const svg = buildRoundLogoSealSvgMarkup(accentColor, subtitle);
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 320;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, 320, 320);
      const dataUrl = canvas.toDataURL('image/png');
      const decoded = decodeDataUrlImageBytes(dataUrl);
      return decoded?.bytes ?? null;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}
