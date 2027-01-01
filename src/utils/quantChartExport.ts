export type ChartAssetClass = 'crypto' | 'stock' | 'alpha';

export interface ChartSnapshotMeta {
  assetClass: ChartAssetClass;
  symbol: string;
  timeframe: string;
  liveSpotPrice: number;
  isDark: boolean;
  formatPrice: (price: number) => string;
}

export function buildChartSnapshotFilename(
  assetClass: ChartAssetClass,
  symbol: string,
  timeframe: string
): string {
  const safeAsset = String(assetClass || 'crypto').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'crypto';
  const safeSymbol = String(symbol || 'asset').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'asset';
  const safeTf = String(timeframe || '1h').toLowerCase().replace(/[^a-z0-9_-]/g, '') || '1h';
  return `${safeAsset}-${safeSymbol}-${safeTf}-chart.png`;
}

export function getChartSnapshotLabels(meta: Pick<ChartSnapshotMeta, 'assetClass' | 'symbol' | 'timeframe' | 'liveSpotPrice' | 'formatPrice'>) {
  const quote = meta.assetClass === 'stock' ? 'USD' : meta.assetClass === 'alpha' ? 'ALPHA' : 'USDT';
  const classTag =
    meta.assetClass === 'stock' ? 'EQUITIES' : meta.assetClass === 'alpha' ? 'ALPHA ZONE' : 'CRYPTO';
  const titleText = `${meta.symbol.toUpperCase()}/${quote}  ·  ${meta.timeframe.toUpperCase()}`;
  const priceLabel = meta.liveSpotPrice > 0 ? `SPOT ${meta.formatPrice(meta.liveSpotPrice)}` : '';
  const subText = [classTag, priceLabel].filter(Boolean).join('  ·  ');
  return { quote, classTag, titleText, subText };
}

/**
 * Renders an unbranded PNG snapshot with a clean header bar wrapping the live chart canvas
 * and triggers a browser file download.
 */
export function downloadQuantChartSnapshot(
  canvas: HTMLCanvasElement,
  meta: ChartSnapshotMeta
): void {
  const filename = buildChartSnapshotFilename(meta.assetClass, meta.symbol, meta.timeframe);
  const isLight = !meta.isDark;
  const bg = isLight ? '#F8FAFC' : '#06090F';
  const headerBg = isLight ? '#F1F5F9' : '#0B1019';
  const borderCol = isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.09)';
  const titleCol = isLight ? '#0F172A' : '#F8FAFC';
  const subCol = isLight ? '#475569' : '#94A3B8';
  const accentCol = isLight ? '#0284C7' : '#38BDF8';

  const headerH = 52;
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height + headerH;
  const ctx = out.getContext('2d');
  if (!ctx) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
    return;
  }

  const dpr = Math.max(1, canvas.width / Math.max(1, canvas.clientWidth || canvas.width));
  const drawScale = dpr > 1.05 ? dpr : 1;
  const w = out.width;
  const scaledHeaderH = Math.round(headerH * drawScale);
  out.height = canvas.height + scaledHeaderH;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, out.height);

  ctx.fillStyle = headerBg;
  ctx.fillRect(0, 0, w, scaledHeaderH);
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = Math.max(1, drawScale);
  ctx.beginPath();
  ctx.moveTo(0, scaledHeaderH);
  ctx.lineTo(w, scaledHeaderH);
  ctx.stroke();

  const { titleText, subText } = getChartSnapshotLabels(meta);
  const padX = Math.round(18 * drawScale);

  ctx.fillStyle = titleCol;
  ctx.font = `700 ${Math.round(15 * drawScale)}px "Space Grotesk", "Inter", sans-serif`;
  ctx.fillText(titleText, padX, Math.round(23 * drawScale));

  ctx.fillStyle = accentCol;
  ctx.font = `600 ${Math.round(11 * drawScale)}px "JetBrains Mono", monospace`;
  ctx.fillText(subText, padX, Math.round(41 * drawScale));

  ctx.fillStyle = subCol;
  ctx.font = `500 ${Math.round(11 * drawScale)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.fillText(
    `${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC`,
    w - padX,
    Math.round(31 * drawScale)
  );
  ctx.textAlign = 'left';

  ctx.drawImage(canvas, 0, scaledHeaderH);

  const link = document.createElement('a');
  link.download = filename;
  link.href = out.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
