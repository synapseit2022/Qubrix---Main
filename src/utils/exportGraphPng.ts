import { formatPct, formatPrice } from './format.ts';

export interface TelegramPredictionHorizonItem {
  horizon: string;
  targetPrice: number;
  expectedChangePct: number;
  lowerBound?: number;
  upperBound?: number;
  confidence?: number;
  bullishProb?: number;
  bearishProb?: number;
}

export interface TelegramPredictionMessageParams {
  symbol: string;
  assetClass: 'crypto' | 'stock' | 'alpha';
  venueOrExchange?: string;
  timeframe: string;
  horizon?: string;
  action: 'LONG' | 'SHORT' | 'WAIT';
  signalLabel?: string;
  signalScore?: number | null;
  confidencePct?: number | null;
  currentPrice: number;
  entryPrice?: number | null;
  entryZoneLow?: number | null;
  entryZoneHigh?: number | null;
  tp1?: number | null;
  tp2?: number | null;
  stopLoss?: number | null;
  rr1?: number | null;
  rr2?: number | null;
  headline?: string;
  alignmentText?: string;
  statusLine?: string;
  settledPrice?: number | null;
  returnPct?: number | null;
  refId?: string | null;
  timestampIso?: string | null;
  forecasts?: TelegramPredictionHorizonItem[];
}

export function buildTelegramPredictionMessage(p: TelegramPredictionMessageParams): string {
  const quote = p.assetClass === 'stock' ? 'USD' : p.assetClass === 'alpha' ? 'ALPHA' : 'USDT';
  const assetBadge =
    p.assetClass === 'stock'
      ? `EQUITY${p.venueOrExchange ? ` · ${p.venueOrExchange}` : ''}`
      : p.assetClass === 'alpha'
        ? `ALPHA ZONE${p.venueOrExchange ? ` · ${p.venueOrExchange}` : ''}`
        : `CRYPTO${p.venueOrExchange ? ` · ${p.venueOrExchange}` : ''}`;
  const actionIcon = p.action === 'LONG' ? '🟢' : p.action === 'SHORT' ? '🔴' : '🟡';
  const tfUpper = (p.timeframe || p.horizon || '1h').toUpperCase();
  const horizonUpper = p.horizon ? p.horizon.toUpperCase() : null;

  const lines: string[] = [];
  lines.push(`${actionIcon} QUBRIX MARKET SIGNAL — ${p.symbol.toUpperCase()}/${quote}`);
  lines.push(`Asset: ${assetBadge}`);
  lines.push(
    `Price Timeframe: ${tfUpper}${horizonUpper && horizonUpper !== tfUpper ? ` | Horizon: ${horizonUpper}` : ''}`
  );

  const signalParts = [`Bias: ${p.action}`];
  if (p.signalLabel) {
    signalParts.push(
      `${p.signalLabel}${p.signalScore != null ? ` (${p.signalScore > 0 ? `+${p.signalScore}` : p.signalScore})` : ''}`
    );
  }
  if (p.confidencePct != null && Number.isFinite(p.confidencePct)) {
    signalParts.push(`Conf: ${Math.round(p.confidencePct)}%`);
  }
  lines.push(signalParts.join(' · '));

  if (p.headline) {
    lines.push(`Verdict: ${p.headline}`);
  }
  if (p.alignmentText) {
    lines.push(`Confluence: ${p.alignmentText}`);
  }
  if (p.statusLine) {
    lines.push(`Status: ${p.statusLine}`);
  }

  lines.push('');
  lines.push(`Current Price: ${formatPrice(p.currentPrice)}`);
  if (p.entryPrice != null && p.entryPrice > 0) {
    const zone =
      p.entryZoneLow != null && p.entryZoneHigh != null && p.entryZoneLow > 0 && p.entryZoneHigh > 0
        ? ` (Zone: ${formatPrice(p.entryZoneLow)} – ${formatPrice(p.entryZoneHigh)})`
        : '';
    lines.push(`Entry: ${formatPrice(p.entryPrice)}${zone}`);
  }
  if (p.tp1 != null && p.tp1 > 0) {
    lines.push(
      `TP1: ${formatPrice(p.tp1)}${
        p.tp2 != null && p.tp2 > 0 ? ` | TP2: ${formatPrice(p.tp2)}` : ''
      }`
    );
  }
  if (p.stopLoss != null && p.stopLoss > 0) {
    const rrStr =
      p.rr1 != null && p.rr1 > 0
        ? ` | R:R ${p.rr1.toFixed(2)}R${p.rr2 != null && p.rr2 > 0 ? ` / ${p.rr2.toFixed(2)}R` : ''}`
        : '';
    lines.push(`Stop-Loss: ${formatPrice(p.stopLoss)}${rrStr}`);
  }
  if (p.settledPrice != null && p.settledPrice > 0) {
    lines.push(
      `Settled / Hit Price: ${formatPrice(p.settledPrice)}${
        p.returnPct != null ? ` (${formatPct(p.returnPct)})` : ''
      }`
    );
  }

  if (p.forecasts && p.forecasts.length > 0) {
    lines.push('');
    lines.push('Multi-Horizon Price Predictions:');
    for (const f of p.forecasts.slice(0, 6)) {
      const range =
        f.lowerBound != null && f.upperBound != null && f.lowerBound > 0 && f.upperBound > 0
          ? ` | Range ${formatPrice(f.lowerBound)}–${formatPrice(f.upperBound)}`
          : '';
      const conf = f.confidence != null ? ` | ${Math.round(f.confidence)}% conf` : '';
      lines.push(
        `• ${f.horizon.toUpperCase()}: ${formatPrice(f.targetPrice)} (${formatPct(f.expectedChangePct)})${range}${conf}`
      );
    }
  }

  lines.push('');
  const ts = p.timestampIso
    ? new Date(p.timestampIso).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
    : new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  lines.push(`${p.refId ? `Ref #${p.refId} · ` : ''}${ts}`);
  lines.push('Qubrix by Zorted Labs · Probabilistic quantitative model, not financial advice.');
  return lines.join('\n');
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export async function downloadSvgGraphAsPng(
  svgElement: SVGSVGElement | null,
  filename: string,
  options?: {
    title?: string;
    subtitle?: string;
    footer?: string;
    background?: string;
    scale?: number;
  }
): Promise<boolean> {
  if (!svgElement) return false;
  try {
    const bg = options?.background || '#070B12';
    const scale = options?.scale || 2;
    const vb = svgElement.viewBox?.baseVal;
    const rect = svgElement.getBoundingClientRect();
    const svgW = Math.max(320, Math.round(vb && vb.width > 0 ? vb.width : rect.width || 820));
    const svgH = Math.max(180, Math.round(vb && vb.height > 0 ? vb.height : rect.height || 280));

    const headerH = options?.title ? 68 : 20;
    const footerH = options?.footer ? 38 : 16;
    const padX = 28;
    const canvasW = (svgW + padX * 2) * scale;
    const canvasH = (svgH + headerH + footerH) * scale;

    // Clone SVG and inline light-on-dark stroke/fill colors so exported PNG is crisp
    const cloned = svgElement.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', String(svgW));
    cloned.setAttribute('height', String(svgH));
    cloned.style.color = '#CBD5E1';
    cloned.style.backgroundColor = bg;

    const rawMarkup = new XMLSerializer()
      .serializeToString(cloned)
      .replace(/currentColor/g, '#CBD5E1');
    const svgBlob = new Blob([rawMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(svgBlob);

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = blobUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(blobUrl);
      return false;
    }

    ctx.scale(scale, scale);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvasW / scale, canvasH / scale);

    // Subtle border frame
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    ctx.strokeRect(8, 8, svgW + padX * 2 - 16, svgH + headerH + footerH - 16);

    if (options?.title) {
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 16px "Space Grotesk", "Inter", sans-serif';
      ctx.fillText(options.title, padX, 34);
      if (options?.subtitle) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        ctx.fillText(options.subtitle, padX, 53);
      }
    }

    ctx.drawImage(img, padX, headerH, svgW, svgH);
    URL.revokeObjectURL(blobUrl);

    if (options?.footer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(padX, headerH + svgH + 8);
      ctx.lineTo(padX + svgW, headerH + svgH + 8);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillText(options.footer, padX, headerH + svgH + 24);
    }

    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = safeName.endsWith('.png') ? safeName : `${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}
