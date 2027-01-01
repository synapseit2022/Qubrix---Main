import type { SiteBrandingConfig } from '../context/BrandingContext.tsx';
import {
  buildQubrixEmblemDefs,
  buildQubrixEmblemMarkup,
  escapeBrandXml,
} from './qubrixBrandVector.ts';

export type BrandKitAssetId =
  | 'darkLogo'
  | 'lightLogo'
  | 'horizontalDark'
  | 'transparentMark'
  | 'alternateLogo'
  | 'roundLogo'
  | 'squareLogo'
  | 'favicon'
  | 'loginBanner';

export interface BrandKitAssetSpec {
  id: BrandKitAssetId;
  slotField?: keyof SiteBrandingConfig;
  title: string;
  desc: string;
  filenameBase: string;
  width: number;
  height: number;
  previewBg: 'dark' | 'light' | 'checker';
  svg: string;
  customizable?: boolean;
}

function sanitizeFilename(name: string): string {
  return (
    String(name || 'qubrix')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'qubrix'
  );
}

/**
 * Pure vector wordmark: "Qubrix" (dotless i + purple diamond dot) + flanking lines + "by Zorted Labs".
 * "Trade Analyze Grow" line is intentionally removed.
 */
function wordmarkSvg(
  idPrefix: string,
  opts: {
    mode: 'dark' | 'light';
    x: number;
    y: number;
    fontSize: number;
    subAlign?: 'center' | 'start';
    lineWidth?: number;
  }
): string {
  const fill = opts.mode === 'light' ? `url(#${idPrefix}-wm-light)` : `url(#${idPrefix}-wm-dark)`;
  const byColor = opts.mode === 'light' ? '#6366F1' : '#A5B4FC';
  const labColor = opts.mode === 'light' ? '#0F172A' : '#FFFFFF';
  const ruleColor = opts.mode === 'light' ? '#94A3B8' : '#A5B4FC';
  const fs = opts.fontSize;
  const isCentered = (opts.subAlign || 'center') === 'center';
  const anchor = isCentered ? 'middle' : 'start';
  const subSize = Math.round(fs * 0.28);
  const subY = Math.round(opts.y + fs * 0.42);
  const ruleW = opts.lineWidth ?? Math.round(fs * 0.85);
  const dotX = isCentered ? opts.x + fs * 0.96 : opts.x + fs * 2.57;
  const dotY = opts.y - fs * 0.64;
  const dotS = Math.round(fs * 0.125);

  const subContent = `<tspan fill="${byColor}" font-weight="600">by </tspan><tspan fill="${labColor}" font-weight="800">Zorted Labs</tspan>`;

  const rules = isCentered
    ? `<line x1="${opts.x - fs * 1.15 - ruleW}" y1="${subY - subSize * 0.32}" x2="${opts.x - fs * 1.15}" y2="${subY - subSize * 0.32}" stroke="${ruleColor}" stroke-opacity="0.6" stroke-width="${Math.max(1.5, Math.round(fs * 0.02))}" stroke-linecap="round" />
       <line x1="${opts.x + fs * 1.15}" y1="${subY - subSize * 0.32}" x2="${opts.x + fs * 1.15 + ruleW}" y2="${subY - subSize * 0.32}" stroke="${ruleColor}" stroke-opacity="0.6" stroke-width="${Math.max(1.5, Math.round(fs * 0.02))}" stroke-linecap="round" />`
    : `<line x1="${opts.x}" y1="${subY - subSize * 0.32}" x2="${opts.x + ruleW}" y2="${subY - subSize * 0.32}" stroke="${ruleColor}" stroke-opacity="0.6" stroke-width="${Math.max(1.5, Math.round(fs * 0.02))}" stroke-linecap="round" />
       <line x1="${opts.x + ruleW + fs * 2.15}" y1="${subY - subSize * 0.32}" x2="${opts.x + ruleW * 2 + fs * 2.15}" y2="${subY - subSize * 0.32}" stroke="${ruleColor}" stroke-opacity="0.6" stroke-width="${Math.max(1.5, Math.round(fs * 0.02))}" stroke-linecap="round" />`;

  return `
    <g>
      <text x="${opts.x}" y="${opts.y}" text-anchor="${anchor}" font-family="Plus Jakarta Sans, DM Sans, system-ui, -apple-system, sans-serif" font-size="${fs}" font-weight="800" letter-spacing="${-Math.round(fs * 0.03)}" fill="${fill}">Qubr&#x0131;x</text>
      <rect x="${dotX - dotS}" y="${dotY - dotS}" width="${dotS * 2}" height="${dotS * 2}" rx="2" transform="rotate(45 ${dotX} ${dotY})" fill="url(#${idPrefix}-dot)" />
      ${rules}
      <text x="${isCentered ? opts.x : opts.x + ruleW + fs * 0.16}" y="${subY}" text-anchor="${anchor}" font-family="Plus Jakarta Sans, DM Sans, system-ui, -apple-system, sans-serif" font-size="${subSize}" letter-spacing="1">${subContent}</text>
    </g>
  `;
}

function backgroundCandlesSvg(width: number, height: number, opacity = 0.2): string {
  const left = [
    [0.05, 0.44, 0.07, 0.14],
    [0.09, 0.39, 0.09, 0.18],
    [0.13, 0.33, 0.11, 0.21],
    [0.17, 0.36, 0.08, 0.15],
  ];
  const right = [
    [0.82, 0.37, 0.08, 0.17],
    [0.86, 0.31, 0.10, 0.22],
    [0.90, 0.35, 0.09, 0.19],
    [0.94, 0.29, 0.11, 0.24],
  ];
  const draw = (arr: number[][], color: string) =>
    arr
      .map(([xp, yp, wp, hp]) => {
        const cx = Math.round(width * xp);
        const y = Math.round(height * yp);
        const w = Math.max(8, Math.round(width * 0.022));
        const h = Math.round(height * wp);
        const wh = Math.round(height * hp);
        return `<line x1="${cx}" y1="${y - (wh - h) / 2}" x2="${cx}" y2="${y + h + (wh - h) / 2}" stroke="${color}" stroke-opacity="${opacity * 0.7}" stroke-width="2" />
                <rect x="${cx - w / 2}" y="${y}" width="${w}" height="${h}" rx="2" fill="${color}" fill-opacity="${opacity}" />`;
      })
      .join('\n');
  return `${draw(left, '#1E3A8A')}\n${draw(right, '#0EA5E9')}`;
}

function makeHeroDarkSquareSvg(): string {
  const id = 'hd';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0B0520" />
      <stop offset="48%" stop-color="#050817" />
      <stop offset="100%" stop-color="#030A1F" />
    </linearGradient>
    <radialGradient id="${id}-aura" cx="50%" cy="38%" r="42%">
      <stop offset="0%" stop-color="#7C3AED" stop-opacity="0.34" />
      <stop offset="58%" stop-color="#0EA5E9" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#050817" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" rx="64" fill="url(#${id}-bg)" />
  <rect width="1024" height="1024" rx="64" fill="url(#${id}-aura)" />
  ${backgroundCandlesSvg(1024, 1024, 0.22)}
  <g transform="translate(212, 68) scale(5.0)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
  ${wordmarkSvg(id, { mode: 'dark', x: 512, y: 786, fontSize: 168, subAlign: 'center', lineWidth: 118 })}
</svg>`;
}

function makeHorizontalDarkSvg(): string {
  const id = 'hdk';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="360" viewBox="0 0 1200 360" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="1200" y2="360" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0B0622" />
      <stop offset="50%" stop-color="#060919" />
      <stop offset="100%" stop-color="#040A1E" />
    </linearGradient>
    <radialGradient id="${id}-aura" cx="19%" cy="50%" r="28%">
      <stop offset="0%" stop-color="#8B5CF6" stop-opacity="0.3" />
      <stop offset="100%" stop-color="#060919" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="360" rx="28" fill="url(#${id}-bg)" />
  <rect width="1200" height="360" rx="28" fill="url(#${id}-aura)" />
  <rect x="2" y="2" width="1196" height="356" rx="26" stroke="#8B5CF6" stroke-opacity="0.2" stroke-width="2" />
  <g transform="translate(72, 22) scale(2.62)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
  ${wordmarkSvg(id, { mode: 'dark', x: 422, y: 196, fontSize: 132, subAlign: 'start', lineWidth: 52 })}
</svg>`;
}

function makeLightLogoSvg(): string {
  const id = 'hlt';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="360" viewBox="0 0 1200 360" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
  </defs>
  <rect width="1200" height="360" rx="28" fill="#FFFFFF" />
  <rect x="2" y="2" width="1196" height="356" rx="26" stroke="#E2E8F0" stroke-width="2" />
  <g transform="translate(72, 22) scale(2.62)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
  ${wordmarkSvg(id, { mode: 'light', x: 422, y: 196, fontSize: 132, subAlign: 'start', lineWidth: 52 })}
</svg>`;
}

function makeTransparentMarkSvg(): string {
  const id = 'tm';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 120 120" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
  </defs>
  ${buildQubrixEmblemMarkup(id)}
</svg>`;
}

function makeAlternatePillSvg(): string {
  const id = 'alt';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1020" height="300" viewBox="0 0 1020 300" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
    <linearGradient id="${id}-rim" x1="20" y1="30" x2="1000" y2="270" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E879F9" />
      <stop offset="50%" stop-color="#6366F1" />
      <stop offset="100%" stop-color="#22D3EE" />
    </linearGradient>
  </defs>
  <rect x="20" y="34" width="980" height="232" rx="116" fill="#06091B" />
  <rect x="20" y="34" width="980" height="232" rx="116" stroke="url(#${id}-rim)" stroke-width="4" />
  <g transform="translate(68, 56) scale(1.58)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
  <line x1="286" y1="86" x2="286" y2="214" stroke="#818CF8" stroke-opacity="0.32" stroke-width="3" />
  ${wordmarkSvg(id, { mode: 'dark', x: 332, y: 162, fontSize: 102, subAlign: 'start', lineWidth: 44 })}
</svg>`;
}

function makeRoundBadgeSvg(): string {
  const id = 'rnd';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0C0624" />
      <stop offset="55%" stop-color="#050817" />
      <stop offset="100%" stop-color="#040A1E" />
    </linearGradient>
    <linearGradient id="${id}-rim" x1="40" y1="40" x2="472" y2="472" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E879F9" />
      <stop offset="50%" stop-color="#6366F1" />
      <stop offset="100%" stop-color="#22D3EE" />
    </linearGradient>
    <radialGradient id="${id}-aura" cx="50%" cy="48%" r="44%">
      <stop offset="0%" stop-color="#8B5CF6" stop-opacity="0.34" />
      <stop offset="100%" stop-color="#050817" stop-opacity="0" />
    </radialGradient>
  </defs>
  <circle cx="256" cy="256" r="248" fill="url(#${id}-bg)" />
  <circle cx="256" cy="256" r="240" stroke="url(#${id}-rim)" stroke-width="8" />
  <circle cx="256" cy="256" r="222" stroke="#E2E8F0" stroke-opacity="0.14" stroke-width="2" />
  <circle cx="256" cy="256" r="200" fill="url(#${id}-aura)" />
  <g transform="translate(52, 54) scale(3.4)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
</svg>`;
}

function makeSquareIconSvg(): string {
  const id = 'sq';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0C0624" />
      <stop offset="55%" stop-color="#050817" />
      <stop offset="100%" stop-color="#040A1E" />
    </linearGradient>
    <linearGradient id="${id}-rim" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E879F9" stop-opacity="0.55" />
      <stop offset="50%" stop-color="#6366F1" stop-opacity="0.3" />
      <stop offset="100%" stop-color="#22D3EE" stop-opacity="0.55" />
    </linearGradient>
    <radialGradient id="${id}-aura" cx="50%" cy="48%" r="46%">
      <stop offset="0%" stop-color="#7C3AED" stop-opacity="0.35" />
      <stop offset="100%" stop-color="#050817" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#${id}-bg)" />
  <rect x="6" y="6" width="500" height="500" rx="106" stroke="url(#${id}-rim)" stroke-width="4" />
  <circle cx="256" cy="256" r="215" fill="url(#${id}-aura)" />
  <g transform="translate(26, 28) scale(3.83)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
</svg>`;
}

function makeFaviconSvg(): string {
  const id = 'fv';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#09071C" />
      <stop offset="100%" stop-color="#040614" />
    </linearGradient>
    <radialGradient id="${id}-aura" cx="50%" cy="48%" r="48%">
      <stop offset="0%" stop-color="#7C3AED" stop-opacity="0.34" />
      <stop offset="100%" stop-color="#040614" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="96" fill="url(#${id}-bg)" />
  <circle cx="256" cy="256" r="220" fill="url(#${id}-aura)" />
  <g transform="translate(26, 28) scale(3.83)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
</svg>`;
}

function makeHeroBannerSvg(): string {
  const id = 'bn';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(id)}
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="1600" y2="900" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0C0524" />
      <stop offset="52%" stop-color="#050817" />
      <stop offset="100%" stop-color="#030A1F" />
    </linearGradient>
    <radialGradient id="${id}-aura1" cx="72%" cy="48%" r="36%">
      <stop offset="0%" stop-color="#7C3AED" stop-opacity="0.34" />
      <stop offset="60%" stop-color="#0EA5E9" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#050817" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="${id}-aura2" cx="22%" cy="55%" r="36%">
      <stop offset="0%" stop-color="#C026D3" stop-opacity="0.16" />
      <stop offset="100%" stop-color="#050817" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#${id}-bg)" />
  <rect width="1600" height="900" fill="url(#${id}-aura1)" />
  <rect width="1600" height="900" fill="url(#${id}-aura2)" />
  ${backgroundCandlesSvg(1600, 900, 0.2)}
  <g transform="translate(880, 140) scale(5.2)">
    ${buildQubrixEmblemMarkup(id)}
  </g>
  ${wordmarkSvg(id, { mode: 'dark', x: 140, y: 478, fontSize: 162, subAlign: 'start', lineWidth: 74 })}
</svg>`;
}

export function buildBrandLogoKit(branding: SiteBrandingConfig): BrandKitAssetSpec[] {
  const slug = sanitizeFilename(escapeBrandXml(branding.brandName || 'Qubrix'));

  return [
    {
      id: 'darkLogo',
      slotField: 'darkLogoUrl',
      title: 'Official Stacked Logo (Dark)',
      desc: 'Full centered hexagonal Q emblem, candlesticks, orbital swoosh, Qubrix wordmark, and by Zorted Labs.',
      filenameBase: `${slug}-logo-stacked-dark`,
      width: 1024,
      height: 1024,
      previewBg: 'dark',
      svg: makeHeroDarkSquareSvg(),
    },
    {
      id: 'horizontalDark',
      title: 'Horizontal Logo (Dark)',
      desc: 'Wide header lockup for dark navigation bars, emails, splash screens, and decks.',
      filenameBase: `${slug}-logo-horizontal-dark`,
      width: 1200,
      height: 360,
      previewBg: 'dark',
      svg: makeHorizontalDarkSvg(),
    },
    {
      id: 'lightLogo',
      slotField: 'lightLogoUrl',
      title: 'Horizontal Logo (Light / White)',
      desc: 'High-contrast lockup for white backgrounds, invoices, PDF reports, and print.',
      filenameBase: `${slug}-logo-light`,
      width: 1200,
      height: 360,
      previewBg: 'light',
      svg: makeLightLogoSvg(),
    },
    {
      id: 'transparentMark',
      slotField: 'transparentMarkUrl',
      title: 'Transparent Q Emblem Mark',
      desc: 'No-background hexagonal 3D Q with candlesticks and orbital flare for overlays & sidebars.',
      filenameBase: `${slug}-mark-transparent`,
      width: 512,
      height: 512,
      previewBg: 'checker',
      svg: makeTransparentMarkSvg(),
    },
    {
      id: 'alternateLogo',
      slotField: 'alternateLogoUrl',
      title: 'Alternate Pill / Partner Lockup',
      desc: 'Capsule badge with gradient border for partner decks, social headers, and embeds.',
      filenameBase: `${slug}-logo-pill`,
      width: 1020,
      height: 300,
      previewBg: 'checker',
      svg: makeAlternatePillSvg(),
    },
    {
      id: 'roundLogo',
      title: 'Round / Circle Badge Logo',
      desc: 'Circular avatar emblem for Telegram channels, Discord, X, and profile pictures.',
      filenameBase: `${slug}-logo-round`,
      width: 512,
      height: 512,
      previewBg: 'checker',
      svg: makeRoundBadgeSvg(),
    },
    {
      id: 'squareLogo',
      title: 'Rounded-Square App Icon',
      desc: 'Crushed-obsidian rounded-square icon for mobile launchers, PWA installs, and app stores.',
      filenameBase: `${slug}-logo-square`,
      width: 512,
      height: 512,
      previewBg: 'checker',
      svg: makeSquareIconSvg(),
    },
    {
      id: 'favicon',
      slotField: 'faviconUrl',
      title: 'Favicon / Browser Tab Icon',
      desc: 'High-contrast square vector icon optimized for browser tabs and bookmarks.',
      filenameBase: `${slug}-favicon`,
      width: 512,
      height: 512,
      previewBg: 'light',
      svg: makeFaviconSvg(),
    },
    {
      id: 'loginBanner',
      slotField: 'loginBannerUrl',
      title: 'Widescreen Hero Banner (1600×900)',
      desc: 'Full widescreen brand banner with subtle candlesticks, emblem, and Qubrix by Zorted Labs.',
      filenameBase: `${slug}-hero-banner`,
      width: 1600,
      height: 900,
      previewBg: 'dark',
      svg: makeHeroBannerSvg(),
    },
  ];
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadSvgFile(filenameBase: string, svg: string): void {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, `${filenameBase}.svg`);
}

export function downloadSvgAsPng(
  filenameBase: string,
  svg: string,
  width: number,
  height: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const dataUrl = svgToDataUrl(svg);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not initialize image canvas.'));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (!blob) {
            reject(new Error('PNG export failed.'));
            return;
          }
          triggerBlobDownload(blob, `${filenameBase}.png`);
          resolve();
        }, 'image/png');
      } catch (err) {
        reject(err instanceof Error ? err : new Error('PNG export failed.'));
      }
    };
    img.onerror = () => reject(new Error('Could not render SVG for PNG download.'));
    img.src = dataUrl;
  });
}

export async function downloadUrlFile(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}).`);
  const blob = await res.blob();
  triggerBlobDownload(blob, filename);
}
