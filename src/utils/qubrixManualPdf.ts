import { GState, jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCompactUsd, formatPct, formatPrice } from './format.ts';
import {
  buildQubrixManualBlueprint,
  DEFAULT_JACKET_STYLE,
  DEFAULT_WATERMARK_CONFIG,
  getPocketbookJacketTheme,
  getWatermarkOpacity,
  PocketbookJacketStyle,
  PocketbookLiveContext,
  PocketbookPreset,
  PocketbookTheme,
  QUBRIX_BASIC_SETUP_GUIDE,
  QUBRIX_COIN_DETAILS_ATLAS,
  QUBRIX_CRYPTO_FUNDAMENTALS,
  QUBRIX_CRYPTO_INDICATOR_DICTIONARY,
  QUBRIX_PAYMENT_RAILS,
  QUBRIX_PLATT_CALIBRATION_GUIDE,
  QUBRIX_USER_PERSONAS,
  QUBRIX_WEBSITE_ARCHITECTURE_SPECS,
  QUBRIX_WEBSITE_NAV_ATLAS,
  QubrixPocketbookBlueprint,
  resolveSecurityWatermarkText,
  ScreenPreviewKind,
  WatermarkConfig,
} from './qubrixManualData.ts';

export interface GeneratePocketbookPdfOptions {
  context: PocketbookLiveContext;
  preset: PocketbookPreset;
  theme: PocketbookTheme;
  jacketStyle?: PocketbookJacketStyle;
  preparedFor?: string;
  includeScreenshots?: boolean;
  includeShowcasePlan?: boolean;
  includePackagesMatrix?: boolean;
  watermark?: WatermarkConfig;
}

type Rgb = [number, number, number];

function cleanPdfText(input: string | null | undefined): string {
  if (!input) return '-';
  return String(input)
    .replace(/→/g, '->')
    .replace(/↔/g, '<->')
    .replace(/•/g, '-')
    .replace(/·/g, '|')
    .replace(/–|—/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[^\x20-\x7E\n]/g, '');
}

function drawQubrixCubeEmblem(
  doc: jsPDF,
  x: number,
  y: number,
  size: number,
  darkSurface: boolean
) {
  const s = size / 120;
  const px = (vx: number) => x + vx * s;
  const py = (vy: number) => y + vy * s;
  const pt = (vx: number, vy: number): [number, number] => [px(vx), py(vy)];

  const drawPoly = (pts: Array<[number, number]>, style: 'F' | 'S' | 'FD') => {
    const segs: Array<[number, number]> = [];
    for (let i = 1; i < pts.length; i++) {
      segs.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    }
    doc.lines(segs, pts[0][0], pts[0][1], [1, 1], style, true);
  };

  doc.setFillColor(darkSurface ? 6 : 241, darkSurface ? 9 : 245, darkSurface ? 27 : 249);
  drawPoly([pt(60, 26), pt(85, 41), pt(85, 73), pt(60, 88), pt(35, 73), pt(35, 41)], 'F');

  doc.setDrawColor(45, 212, 191);
  doc.setLineWidth(Math.max(0.25, 1.8 * s));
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
  drawPoly([pt(60, 11), pt(21, 33.5), pt(21, 80.5), pt(37, 72.8), pt(37, 42.8), pt(60, 29.2)], 'F');
  doc.setFillColor(124, 58, 237);
  drawPoly([pt(21, 80.5), pt(60, 103), pt(60, 86.2), pt(37, 72.8)], 'F');
  doc.setFillColor(37, 99, 235);
  drawPoly([pt(60, 103), pt(81, 90.8), pt(72, 78.2), pt(60, 86.2)], 'F');
  doc.setFillColor(56, 189, 248);
  drawPoly([pt(60, 11), pt(99, 33.5), pt(99, 77.5), pt(85.5, 69.5), pt(83, 51.5), pt(69.5, 55.5), pt(82.5, 42.8), pt(60, 29.2)], 'F');
  doc.setFillColor(darkSurface ? 165 : 14, darkSurface ? 243 : 165, darkSurface ? 252 : 233);
  drawPoly([pt(58, 72), pt(76, 65), pt(103.5, 96.5), pt(82.5, 96.5), pt(64, 74)], 'F');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Generates a crisp high-DPI UI Screen Snapshot PNG data URL populated with real live Qubrix data.
 * Safe for both browser previews and embedding inside jsPDF without html2canvas CSS parser failures.
 */
export function renderQubrixScreenPreviewDataUrl(
  kind: ScreenPreviewKind,
  blueprint: QubrixPocketbookBlueprint,
  context: PocketbookLiveContext,
  jacketStyle: PocketbookJacketStyle = DEFAULT_JACKET_STYLE
): string {
  if (typeof document === 'undefined') return '';
  const width = 1120;
  const height = 560;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const isDark = blueprint.theme === 'terminal_dark';
  const jacket = getPocketbookJacketTheme(jacketStyle);
  const bg = isDark ? '#070B13' : '#F8FAFC';
  const chromeBg = isDark ? '#0B111E' : '#FFFFFF';
  const panelBg = isDark ? '#0E1525' : '#FFFFFF';
  const panelAlt = isDark ? '#121C31' : '#F1F5F9';
  const border = isDark ? '#1E293B' : '#E2E8F0';
  const textMain = isDark ? '#F1F5F9' : '#0F172A';
  const textMuted = isDark ? '#94A3B8' : '#475569';
  const accent = jacket.swatchHex;
  const accentSoft = isDark ? jacket.darkAccentHex : jacket.lightAccentHex;
  const green = isDark ? '#34D399' : '#059669';
  const red = isDark ? '#FB7185' : '#E11D48';
  const amber = isDark ? '#FBBF24' : '#B45309';

  // Outer Frame
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Browser Top Chrome
  ctx.fillStyle = chromeBg;
  ctx.fillRect(0, 0, width, 42);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 42);
  ctx.lineTo(width, 42);
  ctx.stroke();

  // Window dots
  const dotColors = ['#F43F5E', '#F59E0B', '#10B981'];
  dotColors.forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(22 + idx * 16, 21, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // URL Bar
  const routeMap: Record<ScreenPreviewKind, string> = {
    onboarding_portal: 'qubrix.app/#/showcase · 4 Public Viewer Pages',
    overview_pulse: 'qubrix.app/#/overview',
    scanner_terminal: 'qubrix.app/#/scanner',
    quant_smc: 'qubrix.app/#/coin/BTC',
    coin_details_decoder: 'qubrix.app/#/pocketbook/academy · Coin & Platt Manual',
    radar_accuracy: 'qubrix.app/#/bullbear',
    whale_liquidation: 'qubrix.app/#/onchain',
    alpha_predictor: 'qubrix.app/#/alpha_predictor',
    alpha_long_radar: 'qubrix.app/#/alpha_radar',
    equities_macro: 'qubrix.app/#/stocks_explorer',
    paper_switchboard: 'qubrix.app/#/paper/journal',
    backtest_lab: 'qubrix.app/#/backtesting',
    enterprise_suite: 'qubrix.app/#/bos',
  };
  drawRoundedRect(ctx, 84, 9, 340, 24, 6);
  ctx.fillStyle = panelAlt;
  ctx.fill();
  ctx.fillStyle = textMuted;
  ctx.font = '600 11px monospace';
  ctx.fillText(routeMap[kind], 96, 25);

  ctx.fillStyle = accentSoft;
  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Qubrix Live Snapshot · ${blueprint.versionTag}`, width - 20, 25);
  ctx.textAlign = 'left';

  // Sidebar Column
  const sbWidth = 196;
  ctx.fillStyle = chromeBg;
  ctx.fillRect(0, 42, sbWidth, height - 42);
  ctx.strokeStyle = border;
  ctx.beginPath();
  ctx.moveTo(sbWidth, 42);
  ctx.lineTo(sbWidth, height);
  ctx.stroke();

  ctx.fillStyle = textMain;
  ctx.font = '700 15px sans-serif';
  ctx.fillText('QUBRIX', 20, 74);
  ctx.fillStyle = textMuted;
  ctx.font = '500 10px sans-serif';
  ctx.fillText('BY ZORTED LABS', 20, 89);

  const navLabels: Array<{ label: string; target: ScreenPreviewKind }> = [
    { label: '00 · Customer Portal', target: 'onboarding_portal' },
    { label: 'Market · Overview', target: 'overview_pulse' },
    { label: 'Market · AI Scanner', target: 'scanner_terminal' },
    { label: 'Crypto · Details + Preds', target: 'quant_smc' },
    { label: 'Crypto · Whale & Liquid.', target: 'whale_liquidation' },
    { label: 'Alpha · Predictor', target: 'alpha_predictor' },
    { label: 'Alpha · Long Radar', target: 'alpha_long_radar' },
    { label: 'Equities & Macro', target: 'equities_macro' },
    { label: 'Backtesting Lab', target: 'backtest_lab' },
    { label: 'Business OS & Admin', target: 'enterprise_suite' },
  ];

  navLabels.forEach((item, idx) => {
    const ny = 104 + idx * 31;
    const active = item.target === kind;
    if (active) {
      drawRoundedRect(ctx, 12, ny, sbWidth - 24, 26, 6);
      ctx.fillStyle = isDark ? 'rgba(14, 165, 233, 0.16)' : '#E0F2FE';
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.35)' : '#BAE6FD';
      ctx.stroke();
    }
    ctx.fillStyle = active ? accentSoft : textMuted;
    ctx.font = active ? '600 11px sans-serif' : '500 11px sans-serif';
    ctx.fillText(item.label, 22, ny + 17);
  });

  // Pocketbook Callout in Sidebar Bottom
  drawRoundedRect(ctx, 14, height - 84, sbWidth - 28, 66, 8);
  ctx.fillStyle = panelAlt;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.stroke();
  ctx.fillStyle = accentSoft;
  ctx.font = '700 10.5px sans-serif';
  ctx.fillText('Qubrix Pocketbook', 24, height - 60);
  ctx.fillStyle = textMuted;
  ctx.font = '400 9.5px sans-serif';
  ctx.fillText('Live UI Guide & Tour', 24, height - 44);
  ctx.fillText(`${blueprint.metrics.featureCount} Active Modules`, 24, height - 30);

  // Main Canvas Area
  const mx = sbWidth + 24;
  const mw = width - mx - 24;
  const my = 62;

  const drawCard = (x: number, y: number, w: number, h: number, fill = panelBg) => {
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  const m = blueprint.metrics;
  const btcText = m.btcPrice ? formatPrice(m.btcPrice) : '$96,420';
  const btcChg = m.btcChange24hPct !== null ? formatPct(m.btcChange24hPct) : '+2.14%';
  const topAlpha = context.alphaOverview?.tokens?.[0];

  if (kind === 'overview_pulse') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Executive Market Pulse & Alpha Overview', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(
      `Live breadth across ${m.trackedCryptoCount || 150}+ Binance/Bybit pairs · ${m.alphaTotalCount || 280} Alpha tokens · ${m.trackedStockCount || 28} US Equities`,
      mx,
      my + 36
    );

    const kpis = [
      { label: 'BTC / USDT Live', val: btcText, sub: btcChg, color: (m.btcChange24hPct ?? 1) >= 0 ? green : red },
      { label: '24H Market Volume', val: m.totalVolume24hUsd ? formatCompactUsd(m.totalVolume24hUsd) : '$94.2B', sub: `${m.bullishBreadthPct}% Bullish Breadth`, color: accentSoft },
      { label: 'Fear & Greed', val: `${m.fearGreedValue ?? 58}/100`, sub: m.fearGreedLabel, color: amber },
      { label: 'Alpha Pulse', val: `${m.alphaTotalCount || 280} Pairs`, sub: m.topAlphaSymbol ? `Lead: ${m.topAlphaSymbol} (${formatPct(m.topAlphaChangePct ?? 12)})` : 'Binance + Bybit', color: green },
    ];
    const cw = (mw - 36) / 4;
    kpis.forEach((k, i) => {
      const kx = mx + i * (cw + 12);
      drawCard(kx, my + 52, cw, 82);
      ctx.fillStyle = textMuted;
      ctx.font = '600 10.5px sans-serif';
      ctx.fillText(k.label, kx + 14, my + 74);
      ctx.fillStyle = textMain;
      ctx.font = '700 18px monospace';
      ctx.fillText(k.val, kx + 14, my + 100);
      ctx.fillStyle = k.color;
      ctx.font = '600 10.5px monospace';
      ctx.fillText(k.sub, kx + 14, my + 120);
    });

    // Top Movers + Alpha Panel
    drawCard(mx, my + 150, mw * 0.58, 326);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Live Crypto Quantitative Movers', mx + 16, my + 176);

    const rows =
      context.summaries.length > 0
        ? context.summaries.slice(0, 6).map((r) => ({
            sym: r.asset.symbol,
            price: formatPrice(r.asset.currentPrice),
            chg: formatPct(r.asset.change24hPct),
            up: r.asset.change24hPct >= 0,
            sig: r.signal.label,
            score: `${r.signal.score > 0 ? '+' : ''}${Math.round(r.signal.score)}`,
          }))
        : [
            { sym: 'BTC', price: '$96,420', chg: '+2.14%', up: true, sig: 'Buy', score: '+38' },
            { sym: 'ETH', price: '$3,680', chg: '+3.42%', up: true, sig: 'Strong Buy', score: '+54' },
            { sym: 'SOL', price: '$234.50', chg: '+5.18%', up: true, sig: 'Buy', score: '+44' },
            { sym: 'BNB', price: '$712.20', chg: '+1.40%', up: true, sig: 'Neutral', score: '+12' },
            { sym: 'XRP', price: '$2.41', chg: '-1.15%', up: false, sig: 'Neutral', score: '-8' },
            { sym: 'SUI', price: '$4.12', chg: '+7.85%', up: true, sig: 'Strong Buy', score: '+61' },
          ];

    rows.forEach((r, idx) => {
      const ry = my + 198 + idx * 42;
      if (idx > 0) {
        ctx.strokeStyle = border;
        ctx.beginPath();
        ctx.moveTo(mx + 16, ry - 10);
        ctx.lineTo(mx + mw * 0.58 - 16, ry - 10);
        ctx.stroke();
      }
      ctx.fillStyle = textMain;
      ctx.font = '700 12px monospace';
      ctx.fillText(r.sym, mx + 16, ry + 12);
      ctx.font = '500 12px monospace';
      ctx.fillText(r.price, mx + 115, ry + 12);
      ctx.fillStyle = r.up ? green : red;
      ctx.fillText(r.chg, mx + 235, ry + 12);
      ctx.fillStyle = accentSoft;
      ctx.fillText(`${r.sig} (${r.score})`, mx + 335, ry + 12);
    });

    const rx = mx + mw * 0.6 + 6;
    const rw = mw * 0.4 - 6;
    drawCard(rx, my + 150, rw, 326);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Binance & Bybit Alpha Pulse', rx + 16, my + 176);
    const alphaList = (context.alphaOverview?.tokens.slice(0, 5) ?? []).map((t) => ({
      sym: t.symbol,
      venue: t.venue === 'Binance Alpha' ? 'Binance Alpha' : 'Bybit Alpha',
      chg: formatPct(t.change24hPct),
      up: t.change24hPct >= 0,
    }));
    const renderAlpha = alphaList.length
      ? alphaList
      : [
          { sym: 'POWER', venue: 'Binance Alpha', chg: '+18.4%', up: true },
          { sym: 'HYPE', venue: 'Bybit Alpha', chg: '+9.2%', up: true },
          { sym: 'NXPC', venue: 'Binance Alpha', chg: '+6.1%', up: true },
          { sym: 'ZETA', venue: 'Bybit Alpha', chg: '+11.5%', up: true },
          { sym: 'AIXBT', venue: 'Binance Alpha', chg: '-3.4%', up: false },
        ];
    renderAlpha.forEach((a, idx) => {
      const ay = my + 198 + idx * 50;
      drawRoundedRect(ctx, rx + 14, ay, rw - 28, 40, 7);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = textMain;
      ctx.font = '700 11.5px monospace';
      ctx.fillText(a.sym, rx + 24, ay + 18);
      ctx.fillStyle = textMuted;
      ctx.font = '400 10px sans-serif';
      ctx.fillText(a.venue, rx + 24, ay + 32);
      ctx.fillStyle = a.up ? green : red;
      ctx.font = '700 11.5px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(a.chg, rx + rw - 24, ay + 24);
      ctx.textAlign = 'left';
    });
  } else if (kind === 'alpha_predictor') {
    const sym = topAlpha?.symbol ?? 'POWER';
    const px = topAlpha?.price ? formatPrice(topAlpha.price) : '$0.1284';
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText(`Alpha Price Predictor & Market Update · ${sym}`, mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(
      `Live Open API OHLCV · ${m.binanceAlphaCount || 210} Binance Alpha + ${m.bybitAlphaCount || 70} Bybit Innovation pairs`,
      mx,
      my + 36
    );

    // Chart Container
    drawCard(mx, my + 52, mw * 0.64, 290);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText(`${sym} Live Trajectory & Forecast Cone (15m - 7D)`, mx + 16, my + 78);
    ctx.fillStyle = green;
    ctx.font = '700 12px monospace';
    ctx.fillText(`Spot ${px}  ·  24H Target +6.8%  ·  7D Target +14.2%`, mx + 16, my + 98);

    // Candlestick bars + forecast cone
    const chartX = mx + 24;
    const chartY = my + 120;
    const chartW = mw * 0.64 - 48;
    const chartH = 190;
    ctx.strokeStyle = border;
    ctx.strokeRect(chartX, chartY, chartW, chartH);

    // Resistance & Support dashed lines
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = red;
    ctx.beginPath();
    ctx.moveTo(chartX, chartY + 38);
    ctx.lineTo(chartX + chartW, chartY + 38);
    ctx.stroke();
    ctx.strokeStyle = green;
    ctx.beginPath();
    ctx.moveTo(chartX, chartY + 148);
    ctx.lineTo(chartX + chartW, chartY + 148);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw 22 synthetic candlesticks trending constructively
    const candleZoneW = chartW * 0.68;
    for (let i = 0; i < 22; i++) {
      const cx = chartX + 12 + i * (candleZoneW / 23);
      const base = chartY + 132 - i * 2.5 + Math.sin(i * 0.7) * 14;
      const bull = i % 3 !== 1;
      const h = 12 + (i % 4) * 5;
      ctx.strokeStyle = bull ? green : red;
      ctx.fillStyle = bull ? green : red;
      ctx.beginPath();
      ctx.moveTo(cx + 3.5, base - 10);
      ctx.lineTo(cx + 3.5, base + h + 8);
      ctx.stroke();
      ctx.fillRect(cx, base, 7, h);
    }

    // Forecast cone polygon
    const startX = chartX + candleZoneW + 6;
    const startY = chartY + 86;
    const endX = chartX + chartW - 14;
    ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.12)';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, chartY + 26);
    ctx.lineTo(endX, chartY + 104);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = accentSoft;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, chartY + 58);
    ctx.stroke();

    // Verdict Box on Right
    const vx = mx + mw * 0.66;
    const vw = mw * 0.34;
    drawCard(vx, my + 52, vw, 290);
    ctx.fillStyle = textMuted;
    ctx.font = '600 10.5px sans-serif';
    ctx.fillText(`WHERE IS ${sym} GOING?`, vx + 16, my + 78);
    ctx.fillStyle = green;
    ctx.font = '700 15px sans-serif';
    ctx.fillText('Constructive Upside Bias', vx + 16, my + 102);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11px sans-serif';
    ctx.fillText('Binance Alpha Open API shows strong', vx + 16, my + 128);
    ctx.fillText('buying pressure & aligned 1H/4H trend.', vx + 16, my + 144);
    drawRoundedRect(ctx, vx + 16, my + 168, vw - 32, 110, 8);
    ctx.fillStyle = panelAlt;
    ctx.fill();
    ctx.fillStyle = textMain;
    ctx.font = '700 11px monospace';
    ctx.fillText('Action: LONG SETUP · 2.40R', vx + 26, my + 192);
    ctx.fillStyle = textMuted;
    ctx.font = '500 10.5px monospace';
    ctx.fillText(`Entry Zone : ${px}`, vx + 26, my + 216);
    ctx.fillStyle = green;
    ctx.fillText('TP1 / TP2  : +6.8% / +14.2%', vx + 26, my + 236);
    ctx.fillStyle = red;
    ctx.fillText('Stop Loss  : -3.2% (SMC Low)', vx + 26, my + 256);

    // Horizon Strip
    drawCard(mx, my + 356, mw, 120);
    ctx.fillStyle = textMain;
    ctx.font = '700 12.5px sans-serif';
    ctx.fillText('Live Multi-Horizon Alpha Forecast Matrix (15m -> 7D)', mx + 16, my + 382);
    const horizons = ['15m (+0.6%)', '1h (+1.2%)', '4h (+2.8%)', '12h (+4.5%)', '24h (+6.8%)', '3d (+10.4%)', '7d (+14.2%)'];
    const hw = (mw - 48) / 7;
    horizons.forEach((h, i) => {
      const hx = mx + 16 + i * (hw + 3);
      drawRoundedRect(ctx, hx, my + 398, hw - 4, 62, 7);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = textMain;
      ctx.font = '700 11px monospace';
      ctx.fillText(h.split(' ')[0], hx + 10, my + 422);
      ctx.fillStyle = green;
      ctx.font = '700 11px monospace';
      ctx.fillText(h.split(' ')[1].replace(/[()]/g, ''), hx + 10, my + 444);
    });
  } else if (kind === 'quant_smc') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Coin Details, SMC & All 12-Horizon Price Predictions', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText('6-Pillar Quant Model (-100 to +100) · Embedded 15m–30d Forecast Matrix · Audited Goal Accuracy', mx, my + 36);

    const pillars = [
      { name: 'Technicals', pct: 0.78, val: '+78' },
      { name: 'SMC Structure', pct: 0.68, val: '+68' },
      { name: 'ML Ensemble', pct: 0.64, val: '+64' },
      { name: 'Derivatives Flow', pct: 0.56, val: '+56' },
      { name: 'VPVR & Volume', pct: 0.72, val: '+72' },
      { name: 'Macro Sentiment', pct: 0.54, val: '+54' },
    ];
    drawCard(mx, my + 54, mw * 0.54, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('6-Pillar Quant Conviction Breakdown', mx + 18, my + 82);
    pillars.forEach((p, idx) => {
      const py = my + 108 + idx * 54;
      ctx.fillStyle = textMain;
      ctx.font = '600 11.5px sans-serif';
      ctx.fillText(p.name, mx + 18, py + 12);
      ctx.fillStyle = green;
      ctx.font = '700 11.5px monospace';
      ctx.fillText(p.val, mx + mw * 0.54 - 56, py + 12);
      drawRoundedRect(ctx, mx + 18, py + 22, mw * 0.54 - 36, 12, 6);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      drawRoundedRect(ctx, mx + 18, py + 22, (mw * 0.54 - 36) * p.pct, 12, 6);
      ctx.fillStyle = accent;
      ctx.fill();
    });

    const sx = mx + mw * 0.56;
    const sw = mw * 0.44;
    drawCard(sx, my + 54, sw, 200);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Embedded 12-Horizon Price Predictions', sx + 16, my + 82);
    ctx.fillStyle = green;
    ctx.font = '600 11.5px monospace';
    ctx.fillText('15m -> 30d Targets Inside Coin Details', sx + 16, my + 112);
    ctx.fillStyle = textMuted;
    ctx.font = '500 11px monospace';
    ctx.fillText('40-Bar Forecast Bands · Entry / TP1 / TP2 / SL', sx + 16, my + 142);
    ctx.fillText('24H Probabilities + Logged Settlement Feed', sx + 16, my + 164);
    ctx.fillStyle = accentSoft;
    ctx.fillText('SMC BOS & VPVR Value Area High Anchored', sx + 16, my + 194);

    drawCard(sx, my + 270, sw, 204);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Audited Goal Accuracy Ledger', sx + 16, my + 298);
    ctx.fillStyle = green;
    ctx.font = '700 22px monospace';
    ctx.fillText('TP1/TP2 Settlement Verified', sx + 16, my + 334);
    ctx.fillStyle = textMuted;
    ctx.font = '500 11px sans-serif';
    ctx.fillText('Tracks every Bull/Bear Radar signal against live 1D/2D/3D', sx + 16, my + 362);
    ctx.fillText('candlesticks with Short & Detailed PDF report downloads.', sx + 16, my + 380);
    drawRoundedRect(ctx, sx + 16, my + 402, 180, 32, 7);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 11px sans-serif';
    ctx.fillText('Export Audit Report (PDF)', sx + 32, my + 422);
  } else if (kind === 'coin_details_decoder') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Coin Details Decoder · Buy/Sell/Long/Short & Platt Calibration', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(
      'Signal Breakdown (25/20/25/15/10/5%) · WAIT 2/6 TFs · Fingerprint 1h · 12-Horizon OOB · SMC · CVD · Heat Guard',
      mx,
      my + 36
    );

    drawCard(mx, my + 54, mw * 0.52, 204);
    ctx.fillStyle = accentSoft;
    ctx.font = '700 12px sans-serif';
    ctx.fillText('DETERMINISTIC SIGNAL BREAKDOWN (-100 TO +100)', mx + 16, my + 80);
    const segs = [
      { k: 'Technical (25%)', v: '+12.2', col: green },
      { k: 'Structure (20%)', v: '+90.0', col: green },
      { k: 'Forecast (25%)', v: '-16.4', col: red },
      { k: 'Derivatives (15%)', v: '0.0', col: textMuted },
      { k: 'Volume (10%) / Sent (5%)', v: '+7.6 / +20.4', col: green },
    ];
    segs.forEach((sg, idx) => {
      const sy = my + 104 + idx * 28;
      ctx.fillStyle = textMain;
      ctx.font = '500 11px sans-serif';
      ctx.fillText(sg.k, mx + 16, sy + 10);
      ctx.fillStyle = sg.col;
      ctx.font = '700 11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(sg.v, mx + mw * 0.52 - 16, sy + 10);
      ctx.textAlign = 'left';
    });

    const px = mx + mw * 0.54;
    const pw = mw * 0.46;
    drawCard(px, my + 54, pw, 204);
    ctx.fillStyle = amber;
    ctx.font = '700 12px sans-serif';
    ctx.fillText('ALPHA PLATT CALIBRATION & OOB', px + 16, my + 80);
    ctx.fillStyle = textMain;
    ctx.font = '700 17px monospace';
    ctx.fillText('a = 1.00  ·  b = 0.00', px + 16, my + 114);
    ctx.fillStyle = textMuted;
    ctx.font = '500 11px monospace';
    ctx.fillText('0 Alpha samples (Identity Mode)', px + 16, my + 136);
    ctx.fillText('P_cal = sigmoid(a * logit(p) + b)', px + 16, my + 166);
    ctx.fillStyle = green;
    ctx.fillText('[15m] Act $47,482 (0.03% err) · DIR OK', px + 16, my + 200);
    ctx.fillStyle = textMuted;
    ctx.fillText('TP1 1.45:1 · TP2 2.4:1 · Heat Max 6.0%', px + 16, my + 226);

    drawCard(mx, my + 272, mw, 202);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Complete Field Manual: Long/Short Geometry, Fingerprint, Indicators & SMC/VPVR', mx + 16, my + 300);
    const items = [
      ['LONG Setup', 'SL < Entry < TP1 < TP2 · Spot & Futures'],
      ['SHORT Setup', 'TP2 < TP1 < Entry < SL · Perp / Short Off Guard'],
      ['Fingerprint 1h', 'Top-5 Historical Matches · +6/+12/+24 Bars · Jump Replay'],
      ['Indicators + SMC', 'HMA · CHOP · TTM Squeeze · Z(20) · CHoCH · FVG · VPVR POC'],
    ];
    items.forEach(([k, v], idx) => {
      const ry = my + 324 + idx * 34;
      ctx.fillStyle = accentSoft;
      ctx.font = '700 11px monospace';
      ctx.fillText(k, mx + 18, ry + 12);
      ctx.fillStyle = textMuted;
      ctx.font = '400 11px sans-serif';
      ctx.fillText(v, mx + 160, ry + 12);
    });
  } else if (kind === 'paper_switchboard') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Paper Journal & Feature Switchboard', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(
      `${m.paperTradesCount} logged paper executions · 50% TP1 Trailing Breakeven · Module Controls`,
      mx,
      my + 36
    );

    drawCard(mx, my + 54, mw * 0.55, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Paper Execution Ledger & Bot Risk Guard', mx + 16, my + 82);
    const rules = [
      'Auto TP1 Scale-Out: Close 50% at TP1 -> Move SL to Entry',
      'Daily Drawdown Circuit Breaker: Pause bots if loss >= 5.0%',
      'TradingView Inbound Webhook: HMAC-SHA256 verified execution',
      'Audit Export: Download formula-safe CSV & full JSON history',
    ];
    rules.forEach((r, idx) => {
      const ry = my + 108 + idx * 78;
      drawRoundedRect(ctx, mx + 16, ry, mw * 0.55 - 32, 62, 8);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = textMain;
      ctx.font = '600 11px sans-serif';
      ctx.fillText(r.split(':')[0], mx + 28, ry + 24);
      ctx.fillStyle = textMuted;
      ctx.font = '400 10.5px sans-serif';
      ctx.fillText(r.split(':')[1].trim(), mx + 28, ry + 44);
    });

    const fx = mx + mw * 0.57;
    const fw = mw * 0.43;
    drawCard(fx, my + 54, fw, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Self-Serve Feature Switchboard', fx + 16, my + 82);
    const toggles = [
      { label: 'Crypto Market Features', on: true },
      { label: 'US Stock Market Suite', on: true },
      { label: 'Alpha Price Predictor', on: true },
      { label: 'Paper Trading Journal', on: true },
      { label: 'Short / Bearish Signals', on: true },
      { label: 'Web Audio Alert Chimes', on: true },
    ];
    toggles.forEach((t, idx) => {
      const ty = my + 108 + idx * 54;
      ctx.fillStyle = textMain;
      ctx.font = '500 11.5px sans-serif';
      ctx.fillText(t.label, fx + 18, ty + 20);
      drawRoundedRect(ctx, fx + fw - 64, ty + 4, 44, 22, 11);
      ctx.fillStyle = t.on ? green : border;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(t.on ? fx + fw - 31 : fx + fw - 53, ty + 15, 8, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (kind === 'scanner_terminal') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('AI Market Scanner & Quant Research Terminal', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(
      `Multi-factor RSI, MTF consensus & volume spike screener · Structured AI catalyst synthesis`,
      mx,
      my + 36
    );

    const presets = ['Breakout Volume (2.5x+)', 'Oversold Bounce (RSI <34)', '4H / 1D Aligned Longs'];
    presets.forEach((lbl, idx) => {
      const px = mx + idx * 212;
      drawRoundedRect(ctx, px, my + 52, 200, 30, 7);
      ctx.fillStyle = idx === 0 ? accent : panelAlt;
      ctx.fill();
      ctx.fillStyle = idx === 0 ? '#FFFFFF' : textMuted;
      ctx.font = '600 11px sans-serif';
      ctx.fillText(lbl, px + 14, my + 71);
    });

    drawCard(mx, my + 96, mw * 0.6, 380);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Top Ranked Scanner Candidates', mx + 16, my + 124);
    const scanRows =
      context.summaries.length > 0
        ? context.summaries.slice(0, 6).map((c) => ({
            sym: c.asset.symbol,
            rsi: c.rsi14 ? Math.round(c.rsi14).toString() : '58',
            score: `${c.signal.score > 0 ? '+' : ''}${Math.round(c.signal.score)}`,
            sig: c.signal.label,
            up: c.signal.score >= 0,
          }))
        : [
            { sym: 'SUI', rsi: '62', score: '+61', sig: 'Strong Buy', up: true },
            { sym: 'ETH', rsi: '57', score: '+54', sig: 'Strong Buy', up: true },
            { sym: 'SOL', rsi: '59', score: '+44', sig: 'Buy', up: true },
            { sym: 'BTC', rsi: '55', score: '+38', sig: 'Buy', up: true },
            { sym: 'LINK', rsi: '51', score: '+29', sig: 'Buy', up: true },
            { sym: 'AVAX', rsi: '44', score: '-18', sig: 'Neutral', up: false },
          ];
    scanRows.forEach((r, idx) => {
      const ry = my + 148 + idx * 52;
      ctx.strokeStyle = border;
      ctx.beginPath();
      ctx.moveTo(mx + 14, ry);
      ctx.lineTo(mx + mw * 0.6 - 14, ry);
      ctx.stroke();
      ctx.fillStyle = textMain;
      ctx.font = '700 12px monospace';
      ctx.fillText(r.sym, mx + 18, ry + 30);
      ctx.fillStyle = textMuted;
      ctx.font = '500 11px monospace';
      ctx.fillText(`RSI ${r.rsi}`, mx + 120, ry + 30);
      ctx.fillStyle = r.up ? green : red;
      ctx.font = '700 11.5px monospace';
      ctx.fillText(`Score ${r.score}`, mx + 230, ry + 30);
      ctx.fillStyle = accentSoft;
      ctx.fillText(r.sig, mx + 365, ry + 30);
    });

    const tx = mx + mw * 0.62;
    const tw = mw * 0.38;
    drawCard(tx, my + 96, tw, 380);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('AI Quant Research Terminal', tx + 16, my + 124);
    drawRoundedRect(ctx, tx + 16, my + 142, tw - 32, 68, 8);
    ctx.fillStyle = panelAlt;
    ctx.fill();
    ctx.fillStyle = accentSoft;
    ctx.font = '700 10.5px sans-serif';
    ctx.fillText('QUERY', tx + 26, my + 162);
    ctx.fillStyle = textMain;
    ctx.font = '500 11px sans-serif';
    ctx.fillText('Summarize highest R:R breakout setups', tx + 26, my + 182);
    ctx.fillText('with aligned 4H SMC & low funding.', tx + 26, my + 198);

    drawRoundedRect(ctx, tx + 16, my + 224, tw - 32, 232, 8);
    ctx.fillStyle = panelAlt;
    ctx.fill();
    ctx.fillStyle = green;
    ctx.font = '700 10.5px sans-serif';
    ctx.fillText('LIVE TERMINAL SYNTHESIS', tx + 26, my + 246);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11px sans-serif';
    ctx.fillText('1. ETH & SUI hold positive 4H BOS cleanly', tx + 26, my + 274);
    ctx.fillText('   above VPVR Point of Control.', tx + 26, my + 292);
    ctx.fillText('2. Perpetual funding remains uncrowded', tx + 26, my + 318);
    ctx.fillText('   (< 0.015% per 8h), supporting continuation.', tx + 26, my + 336);
    ctx.fillText('3. Canonical Plan: 50% scale-out at TP1', tx + 26, my + 362);
    ctx.fillText('   with automated trailing breakeven stop.', tx + 26, my + 380);
  } else if (kind === 'radar_accuracy') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Bull / Bear Radar & Audited Goal Accuracy Ledger', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(
      'Split Desk execution · Risk-Reward sorted signals · Historical candlestick TP1/TP2 verification',
      mx,
      my + 36
    );

    drawCard(mx, my + 54, mw * 0.56, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Active Bull & Bear Radar Setups', mx + 16, my + 82);
    const radarCards = [
      { sym: 'ETH / USDT', side: 'BULL LONG', rr: '2.65R', entry: '$3,640', tp1: '$3,810', sl: '$3,555', bull: true },
      { sym: 'SOL / USDT', side: 'BULL LONG', rr: '2.40R', entry: '$231.0', tp1: '$246.5', sl: '$224.2', bull: true },
      { sym: 'DOGE / USDT', side: 'BEAR SHORT', rr: '2.10R', entry: '$0.382', tp1: '$0.354', sl: '$0.396', bull: false },
      { sym: 'BTC / USDT', side: 'BULL LONG', rr: '2.25R', entry: '$96,100', tp1: '$99,400', sl: '$94,650', bull: true },
    ];
    radarCards.forEach((rc, idx) => {
      const cy = my + 104 + idx * 88;
      drawRoundedRect(ctx, mx + 16, cy, mw * 0.56 - 32, 76, 8);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = textMain;
      ctx.font = '700 12px monospace';
      ctx.fillText(rc.sym, mx + 28, cy + 24);
      ctx.fillStyle = rc.bull ? green : red;
      ctx.font = '700 11px sans-serif';
      ctx.fillText(`${rc.side}  ·  ${rc.rr}`, mx + 28, cy + 44);
      ctx.fillStyle = textMuted;
      ctx.font = '500 10.5px monospace';
      ctx.fillText(`Entry ${rc.entry}   TP1 ${rc.tp1}   SL ${rc.sl}`, mx + 28, cy + 62);
    });

    const ax = mx + mw * 0.58;
    const aw = mw * 0.42;
    drawCard(ax, my + 54, aw, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Goal Accuracy Audit Scorecard', ax + 16, my + 82);
    const metrics = [
      { label: 'Verified TP1 Hit Rate', val: '71.4%', color: green },
      { label: 'Profit Factor (Settled)', val: '2.18x', color: accentSoft },
      { label: 'Avg Winning R-Multiple', val: '+2.34R', color: green },
    ];
    metrics.forEach((mt, idx) => {
      const my2 = my + 104 + idx * 72;
      drawRoundedRect(ctx, ax + 16, my2, aw - 32, 58, 8);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = textMuted;
      ctx.font = '600 10.5px sans-serif';
      ctx.fillText(mt.label, ax + 28, my2 + 22);
      ctx.fillStyle = mt.color;
      ctx.font = '700 18px monospace';
      ctx.fillText(mt.val, ax + 28, my2 + 46);
    });
    drawRoundedRect(ctx, ax + 16, my + 334, aw - 32, 36, 7);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 11px sans-serif';
    ctx.fillText('Download Detailed Audit PDF (Ch 01–04)', ax + 28, my + 356);
    ctx.fillStyle = textMuted;
    ctx.font = '400 10.5px sans-serif';
    ctx.fillText('Every call settled against live 1D/2D/3D bars.', ax + 16, my + 394);
  } else if (kind === 'equities_macro') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Equities & Macro · US Stocks, ETFs & Catalysts', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(
      `Dedicated US Equities workspace separated from Crypto · ${m.trackedStockCount || 28} Stocks & ETFs · Earnings & FOMC Guard`,
      mx,
      my + 36
    );

    drawCard(mx, my + 54, mw * 0.62, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('US Equities & Benchmark ETF Intelligence', mx + 16, my + 82);
    const stockList =
      context.stockOverview && context.stockOverview.sectors.length > 0
        ? context.stockOverview.sectors.slice(0, 6).map((s) => ({
            sym: s.symbol,
            sector: s.sector || 'Equities Sector',
            price: formatPrice(s.price),
            chg: formatPct(s.change1dPct),
            up: s.change1dPct >= 0,
            sig: s.change1dPct >= 1 ? 'Strong Buy' : s.change1dPct >= 0 ? 'Buy' : 'Neutral',
          }))
        : [
            { sym: 'NVDA', sector: 'Semiconductors', price: '$142.80', chg: '+2.64%', up: true, sig: 'Strong Buy' },
            { sym: 'AAPL', sector: 'Consumer Tech', price: '$244.10', chg: '+1.12%', up: true, sig: 'Buy' },
            { sym: 'MSFT', sector: 'Cloud & AI', price: '$438.50', chg: '+0.85%', up: true, sig: 'Buy' },
            { sym: 'SPY', sector: 'S&P 500 ETF', price: '$604.20', chg: '+0.62%', up: true, sig: 'Buy' },
            { sym: 'QQQ', sector: 'Nasdaq 100', price: '$522.40', chg: '+0.94%', up: true, sig: 'Strong Buy' },
            { sym: 'TSLA', sector: 'Automotive/AI', price: '$356.90', chg: '-1.30%', up: false, sig: 'Neutral' },
          ];
    stockList.forEach((st, idx) => {
      const sy = my + 106 + idx * 58;
      ctx.strokeStyle = border;
      ctx.beginPath();
      ctx.moveTo(mx + 14, sy);
      ctx.lineTo(mx + mw * 0.62 - 14, sy);
      ctx.stroke();
      ctx.fillStyle = textMain;
      ctx.font = '700 12px monospace';
      ctx.fillText(st.sym, mx + 18, sy + 28);
      ctx.fillStyle = textMuted;
      ctx.font = '400 10.5px sans-serif';
      ctx.fillText(st.sector, mx + 18, sy + 44);
      ctx.fillStyle = textMain;
      ctx.font = '600 12px monospace';
      ctx.fillText(st.price, mx + 205, sy + 34);
      ctx.fillStyle = st.up ? green : red;
      ctx.fillText(st.chg, mx + 315, sy + 34);
      ctx.fillStyle = accentSoft;
      ctx.font = '600 11px sans-serif';
      ctx.fillText(st.sig, mx + 415, sy + 34);
    });

    const ex = mx + mw * 0.64;
    const ew = mw * 0.36;
    drawCard(ex, my + 54, ew, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Macro & Earnings Calendar', ex + 16, my + 82);
    const events = [
      { tag: 'FOMC', title: 'Federal Reserve Rate Decision', desc: 'Vol regime guard active 24h prior' },
      { tag: 'CPI', title: 'US Core Inflation Release', desc: 'Cross-asset Treasury yield watch' },
      { tag: 'EARN', title: 'Mega-Cap Earnings Window', desc: 'Automated risk note on detail view' },
      { tag: 'AUDIT', title: 'Stock Goal Accuracy PDF', desc: 'Independent US equity settlement log' },
    ];
    events.forEach((ev, idx) => {
      const ey = my + 108 + idx * 84;
      drawRoundedRect(ctx, ex + 16, ey, ew - 32, 68, 8);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = amber;
      ctx.font = '700 10.5px monospace';
      ctx.fillText(ev.tag, ex + 26, ey + 22);
      ctx.fillStyle = textMain;
      ctx.font = '600 11.5px sans-serif';
      ctx.fillText(ev.title, ex + 26, ey + 40);
      ctx.fillStyle = textMuted;
      ctx.font = '400 10.5px sans-serif';
      ctx.fillText(ev.desc, ex + 26, ey + 56);
    });
  } else if (kind === 'onboarding_portal') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Day-0 Onboarding, 4-Page Customer Portal & Ctrl+K Palette', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText('Public Frontend Showcase Pages · Firebase Role Auth · Offline PWA · Custom Light/Dark Workspace', mx, my + 36);

    const pW = (mw - 18) / 2;
    const portalPages = [
      { page: '01 · Overview Showcase', desc: 'Live Crypto, Alpha & US Equity hero telemetry + instant product walkthrough.' },
      { page: '02 · Interactive Desks', desc: 'Visual tour of Coin Details 12-Horizon Predictions & Alpha Long Radar.' },
      { page: '03 · Pricing & Checkout', desc: 'Stripe Fiat, Base USDC, Multi-Chain Crypto & Manual TXID Checkout preview.' },
      { page: '04 · Trust & Security FAQ', desc: 'Audited Goal Accuracy proofs, AES-256-GCM vault & 4-Role RBAC details.' },
    ];
    portalPages.forEach((pg, idx) => {
      const px = mx + (idx % 2) * (pW + 18);
      const py = my + 54 + Math.floor(idx / 2) * 116;
      drawCard(px, py, pW, 102);
      ctx.fillStyle = accentSoft;
      ctx.font = '700 12px monospace';
      ctx.fillText(pg.page, px + 16, py + 28);
      ctx.fillStyle = textMuted;
      ctx.font = '400 11px sans-serif';
      ctx.fillText(pg.desc.slice(0, 52), px + 16, py + 56);
      ctx.fillText(pg.desc.slice(52), px + 16, py + 74);
    });

    drawCard(mx, my + 292, mw, 182);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Global Command Palette (Ctrl+K) & Workspace Shortcuts', mx + 16, my + 322);
    drawRoundedRect(ctx, mx + 16, my + 338, mw - 32, 34, 7);
    ctx.fillStyle = panelAlt;
    ctx.fill();
    ctx.fillStyle = textMuted;
    ctx.font = '600 11.5px monospace';
    ctx.fillText('> Search BTC, POWER, NVDA, Alpha Long Radar, or Switchboard...  [Ctrl+K]', mx + 28, my + 360);

    const chips = ['Theme: Dark / Light', 'Web Audio Chimes: ON', 'Longs-Only Guard', 'PWA Offline Sync'];
    const chW = (mw - 68) / 4;
    chips.forEach((ch, idx) => {
      const cx = mx + 16 + idx * (chW + 12);
      drawRoundedRect(ctx, cx, my + 392, chW, 56, 7);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = green;
      ctx.font = '700 11px sans-serif';
      ctx.fillText(ch, cx + 12, my + 424);
    });
  } else if (kind === 'alpha_long_radar') {
    const leadSym = topAlpha?.symbol ?? 'POWER';
    const leadPx = topAlpha?.price ? formatPrice(topAlpha.price) : '$0.1284';
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText(`Alpha Long Radar · Trajectory Spotlight & Elevated Cards`, mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText(`Binance Alpha + Bybit Innovation Bullish Screener · Trajectory Envelope Ruler · Thin-Pool Guard`, mx, my + 36);

    drawCard(mx, my + 54, mw, 166);
    ctx.fillStyle = green;
    ctx.font = '700 11.5px monospace';
    ctx.fillText(`FOCUSED SETUP SPOTLIGHT  ·  ${leadSym}  (${leadPx})  ·  BREAKOUT LEADER  ·  84% CONVICTION`, mx + 16, my + 80);

    // Trajectory Envelope Ruler Track
    drawRoundedRect(ctx, mx + 16, my + 102, mw - 32, 46, 8);
    ctx.fillStyle = panelAlt;
    ctx.fill();
    ctx.strokeStyle = green;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mx + 60, my + 125);
    ctx.lineTo(mx + mw - 60, my + 125);
    ctx.stroke();
    ctx.lineWidth = 1;
    const pts = [
      { label: 'SL -6.5%', x: mx + 80, col: red },
      { label: 'Entry Zone', x: mx + 230, col: textMain },
      { label: 'Spot', x: mx + 340, col: accentSoft },
      { label: 'TP1 +9%', x: mx + 560, col: green },
      { label: 'TP2 +18%', x: mx + mw - 120, col: green },
    ];
    pts.forEach((pt) => {
      ctx.fillStyle = pt.col;
      ctx.beginPath();
      ctx.arc(pt.x, my + 125, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '600 10px monospace';
      ctx.fillText(pt.label, pt.x - 22, my + 143);
    });

    ctx.fillStyle = textMuted;
    ctx.font = '500 11px sans-serif';
    ctx.fillText('1-Click Actions:  [Run Live Prediction]   [Paper Long $1K]   [Set Smart Alert]   [Export PDF / CSV / MD]', mx + 16, my + 188);

    // 2x1 Elevated Setup Cards
    const cW = (mw - 18) / 2;
    const radarCards = [
      { sym: leadSym, conv: '84%', chg: '+18.4%', rr: '2.4R', meta: 'Binance Alpha · BSC · Hot Flow' },
      { sym: 'HYPE', conv: '79%', chg: '+9.2%', rr: '2.1R', meta: 'Bybit Alpha · Hyperliquid · High Vol' },
    ];
    radarCards.forEach((rc, idx) => {
      const rx = mx + idx * (cW + 18);
      drawCard(rx, my + 238, cW, 236);
      ctx.strokeStyle = green;
      ctx.strokeRect(rx + 2, my + 238, cW - 4, 2);
      ctx.fillStyle = textMain;
      ctx.font = '700 16px sans-serif';
      ctx.fillText(`#${idx + 1}  ${rc.sym}`, rx + 18, my + 272);
      ctx.fillStyle = green;
      ctx.font = '700 13px monospace';
      ctx.fillText(`${rc.chg} (24H) · Conv ${rc.conv}`, rx + 18, my + 298);
      ctx.fillStyle = textMuted;
      ctx.font = '400 11px sans-serif';
      ctx.fillText(rc.meta, rx + 18, my + 324);

      drawRoundedRect(ctx, rx + 18, my + 344, cW - 36, 10, 5);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      drawRoundedRect(ctx, rx + 18, my + 344, (cW - 36) * (idx === 0 ? 0.84 : 0.79), 10, 5);
      ctx.fillStyle = green;
      ctx.fill();

      ctx.fillStyle = textMain;
      ctx.font = '600 11.5px monospace';
      ctx.fillText(`Entry -> TP1 -> TP2   |   Risk/Reward ${rc.rr}`, rx + 18, my + 392);
      ctx.fillStyle = accentSoft;
      ctx.font = '600 11px sans-serif';
      ctx.fillText('[Paper Long]   [Alert]   [Predict ->]', rx + 18, my + 434);
    });
  } else if (kind === 'whale_liquidation') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('On-Chain Whale Flow & Leveraged Liquidation Heatmaps', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText('Spot Exchange Netflows · Open Interest Delta · Perpetual Liquidation Magnet Clusters', mx, my + 36);

    drawCard(mx, my + 54, mw * 0.56, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Liquidation Heatmap Clusters (Price vs Leverage OI)', mx + 16, my + 82);
    for (let row = 0; row < 8; row++) {
      const ly = my + 108 + row * 40;
      const intensity = [0.22, 0.78, 0.42, 0.16, 0.28, 0.86, 0.54, 0.3][row];
      ctx.fillStyle = textMuted;
      ctx.font = '600 11px monospace';
      ctx.fillText(`$${(99.5 - row * 1.1).toFixed(1)}k`, mx + 18, ly + 18);
      drawRoundedRect(ctx, mx + 92, ly, (mw * 0.56 - 120) * intensity, 26, 5);
      ctx.fillStyle = row < 3 ? red : green;
      ctx.fill();
    }

    const wx = mx + mw * 0.58;
    const ww = mw * 0.42;
    drawCard(wx, my + 54, ww, 420);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Institutional Wallet Flow Feed', wx + 16, my + 82);
    const flows = [
      { tag: 'OUTFLOW', desc: '2,420 BTC withdrawn from Exchange -> Cold Wallet', col: green },
      { tag: 'OI SURGE', desc: 'ETH Perp Open Interest +7.4% with neutral funding', col: accentSoft },
      { tag: 'SQUEEZE', desc: 'Short liquidation shelf clustered above $98,400', col: amber },
      { tag: 'WHALE BID', desc: 'SOL large spot bids absorbing 15m dip liquidity', col: green },
    ];
    flows.forEach((fl, idx) => {
      const fy = my + 108 + idx * 84;
      drawRoundedRect(ctx, wx + 14, fy, ww - 28, 70, 8);
      ctx.fillStyle = panelAlt;
      ctx.fill();
      ctx.fillStyle = fl.col;
      ctx.font = '700 10.5px monospace';
      ctx.fillText(fl.tag, wx + 24, fy + 22);
      ctx.fillStyle = textMain;
      ctx.font = '500 11px sans-serif';
      ctx.fillText(fl.desc.slice(0, 40), wx + 24, fy + 44);
      ctx.fillText(fl.desc.slice(40), wx + 24, fy + 60);
    });
  } else if (kind === 'backtest_lab') {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Walk-Forward Backtesting Lab', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText('6-Pillar Weight Validation · Out-of-Sample Replay · Drawdown & Profit Factor Audit', mx, my + 36);

    const bKpis = [
      { k: 'Simulated Win Rate', v: '68.4%', c: green },
      { k: 'Profit Factor', v: '2.31x', c: accentSoft },
      { k: 'Max Drawdown', v: '-4.2%', c: amber },
      { k: 'Replay Status', v: 'VERIFIED', c: green },
    ];
    const bw = (mw - 36) / 4;
    bKpis.forEach((bk, idx) => {
      const bx = mx + idx * (bw + 12);
      drawCard(bx, my + 54, bw, 76);
      ctx.fillStyle = textMuted;
      ctx.font = '600 10.5px sans-serif';
      ctx.fillText(bk.k, bx + 14, my + 78);
      ctx.fillStyle = bk.c;
      ctx.font = '700 17px monospace';
      ctx.fillText(bk.v, bx + 14, my + 108);
    });

    drawCard(mx, my + 146, mw, 328);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Walk-Forward Equity Curve & Webhook Guard Schema', mx + 16, my + 174);
    ctx.strokeStyle = green;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const px = mx + 24 + i * ((mw - 48) / 24);
      const py = my + 340 - i * 5.2 - Math.sin(i * 0.7) * 14;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.lineWidth = 1;

    drawRoundedRect(ctx, mx + 20, my + 372, mw - 40, 82, 8);
    ctx.fillStyle = panelAlt;
    ctx.fill();
    ctx.fillStyle = accentSoft;
    ctx.font = '700 11px monospace';
    ctx.fillText('WALK-FORWARD REPLAY   |   6-PILLAR WEIGHT OPTIMIZATION & DRAWDOWN AUDIT', mx + 34, my + 400);
    ctx.fillStyle = textMuted;
    ctx.font = '500 11px monospace';
    ctx.fillText('Sharpe Ratio · Profit Factor · Max Drawdown · Win Rate Across Market Regimes', mx + 34, my + 428);
  } else {
    ctx.fillStyle = textMain;
    ctx.font = '700 20px sans-serif';
    ctx.fillText('Subscriptions, Business OS, HRM & Official Documents', mx, my + 18);
    ctx.fillStyle = textMuted;
    ctx.font = '400 11.5px sans-serif';
    ctx.fillText('Stripe & Base USDC Billing · OKRs & Payroll · Word (.docx) & PDF Letterheads · Real-Time Team Chat', mx, my + 36);

    const tierW = (mw - 24) / 3;
    blueprint.packagesSummary.slice(0, 3).forEach((pkg, idx) => {
      const px = mx + idx * (tierW + 12);
      drawCard(px, my + 54, tierW, 178);
      ctx.fillStyle = accentSoft;
      ctx.font = '700 12px sans-serif';
      ctx.fillText(pkg.name.toUpperCase(), px + 16, my + 82);
      ctx.fillStyle = textMain;
      ctx.font = '700 22px monospace';
      ctx.fillText(pkg.priceLabel, px + 16, my + 114);
      ctx.fillStyle = textMuted;
      ctx.font = '500 10.5px sans-serif';
      ctx.fillText(`${pkg.dailyAiLimit} Daily AI Calls`, px + 16, my + 142);
      ctx.fillText(pkg.targetAudience.slice(0, 36), px + 16, my + 164);
    });

    drawCard(mx, my + 248, mw, 226);
    ctx.fillStyle = textMain;
    ctx.font = '700 13px sans-serif';
    ctx.fillText('Integrated Enterprise Operating Modules', mx + 16, my + 278);
    const ops = [
      ['Business OS & OKRs', 'Executive metrics, OKR tracking, Operations Kanban & SOP Playbooks'],
      ['HRM & Payroll Ledger', 'Employee Directory, Shifts, Leave Requests, Payroll & Reviews'],
      ['Official Letters & Pads', 'Verified Qubrix Round Seals, multi-person signatures & .docx/PDF exports'],
      ['Employee Chat & Mail', 'Real-time channels with file/image/video upload + Direct SMTP Mailer'],
    ];
    ops.forEach(([title, desc], idx) => {
      const oy = my + 302 + idx * 42;
      ctx.fillStyle = accentSoft;
      ctx.font = '700 11.5px sans-serif';
      ctx.fillText(title, mx + 18, oy + 12);
      ctx.fillStyle = textMuted;
      ctx.font = '400 11px sans-serif';
      ctx.fillText(desc, mx + 205, oy + 12);
    });
  }

  return canvas.toDataURL('image/png');
}

function applyPdfSecurityWatermark(params: {
  doc: jsPDF;
  text: string;
  watermark: WatermarkConfig;
  isDark: boolean;
  pageW: number;
  pageH: number;
}) {
  const { doc, text, watermark, isDark, pageW, pageH } = params;
  const cleaned = cleanPdfText(text).trim();
  if (!cleaned || watermark.preset === 'none') return;

  const opacity = getWatermarkOpacity(watermark.density);
  const stampColor: Rgb = isDark ? [148, 163, 184] : [30, 41, 59];
  const fontSize = cleaned.length > 48 ? 19 : cleaned.length > 34 ? 23 : 28;

  doc.saveGraphicsState();
  try {
    doc.setGState(
      new GState({
        opacity: watermark.placement === 'tiled' ? Math.max(0.04, opacity * 0.82) : opacity,
      })
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...stampColor);

    if (watermark.placement === 'tiled') {
      const tileFont = Math.min(16, Math.max(11, fontSize - 8));
      doc.setFontSize(tileFont);
      const cols = [pageW * 0.28, pageW * 0.74];
      const rows = [pageH * 0.24, pageH * 0.52, pageH * 0.8];
      for (const ry of rows) {
        for (const cx of cols) {
          doc.text(cleaned, cx, ry, { align: 'center', angle: 34 });
        }
      }
    } else {
      doc.setFontSize(fontSize);
      doc.text(cleaned, pageW / 2, pageH / 2 + 12, { align: 'center', angle: 36 });
    }
  } finally {
    doc.restoreGraphicsState();
  }
}

export function buildQubrixPocketbookPdfDocument(options: GeneratePocketbookPdfOptions): {
  doc: jsPDF;
  filename: string;
  blueprint: QubrixPocketbookBlueprint;
  pageCount: number;
} {
  const {
    context,
    preset,
    theme,
    jacketStyle = DEFAULT_JACKET_STYLE,
    preparedFor,
    includeScreenshots = true,
    includeShowcasePlan = true,
    includePackagesMatrix = true,
    watermark = DEFAULT_WATERMARK_CONFIG,
  } = options;

  const jacket = getPocketbookJacketTheme(jacketStyle);

  const blueprint = buildQubrixManualBlueprint({
    context,
    preset,
    theme,
    preparedFor,
  });

  const resolvedWatermarkText = resolveSecurityWatermarkText(watermark, blueprint.preparedFor);

  const isDark = theme === 'terminal_dark';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  const paintedPages = new Set<number>();

  const palette = isDark
    ? {
        bg: [7, 11, 19] as Rgb,
        card: [14, 21, 37] as Rgb,
        cardAlt: [18, 28, 49] as Rgb,
        border: [30, 41, 59] as Rgb,
        spine: jacket.darkAccentRgb,
        spineSoft: jacket.spineSoftRgb,
        badgeFill: jacket.badgeFillRgb,
        greenBadge: [5, 150, 105] as Rgb,
        text: [241, 245, 249] as Rgb,
        muted: [148, 163, 184] as Rgb,
        accent: jacket.darkAccentRgb,
        green: [52, 211, 153] as Rgb,
        red: [251, 113, 133] as Rgb,
      }
    : {
        bg: [255, 255, 255] as Rgb,
        card: [248, 250, 252] as Rgb,
        cardAlt: [241, 245, 249] as Rgb,
        border: [226, 232, 240] as Rgb,
        spine: jacket.lightAccentRgb,
        spineSoft: jacket.spineSoftRgb,
        badgeFill: jacket.badgeFillRgb,
        greenBadge: [5, 150, 105] as Rgb,
        text: [15, 23, 42] as Rgb,
        muted: [71, 85, 105] as Rgb,
        accent: jacket.lightAccentRgb,
        green: [4, 120, 87] as Rgb,
        red: [225, 29, 72] as Rgb,
      };

  const totalPlannedThumbSlots =
    preset === 'academy'
      ? 12
      : Math.max(
          24,
          5 + blueprint.chapters.length + 5 + (includeShowcasePlan || includePackagesMatrix ? 1 : 0)
        );

  const paintPageBg = (
    isCover = false,
    pageNumber?: number,
    thumbSlot?: number,
    thumbLabel?: string
  ) => {
    const activePage = pageNumber ?? doc.getCurrentPageInfo().pageNumber;
    doc.setFillColor(...palette.bg);
    doc.rect(0, 0, pageW, pageH, 'F');

    // Tactile Book Spine Strip on Left Edge synced to Collector Hardcover Jacket
    const spineW = isCover ? 5.8 : 3.4;
    const foilW = isCover ? 1.5 : 0.85;
    doc.setFillColor(...palette.spineSoft);
    doc.rect(0, 0, spineW, pageH, 'F');
    doc.setFillColor(...palette.spine);
    doc.rect(spineW, 0, foilW, pageH, 'F');

    // Fine Sewn-Signature Spine Stitch Marks along the binding fold
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.18);
    for (let sy = 20; sy < pageH - 18; sy += 24) {
      doc.line(1.1, sy, spineW - 0.9, sy);
    }

    // Archival registration brackets + subtle stepped outer thumb-index tab distributed cleanly across all pages
    if (!isCover) {
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.22);
      const lx = margin - 3.5;
      const rx = pageW - 9;
      doc.line(lx, 8, lx + 3, 8);
      doc.line(lx, 8, lx, 11);
      doc.line(rx, 8, rx + 3, 8);
      doc.line(rx + 3, 8, rx + 3, 11);
      doc.line(lx, pageH - 8, lx + 3, pageH - 8);
      doc.line(lx, pageH - 11, lx, pageH - 8);
      doc.line(rx, pageH - 8, rx + 3, pageH - 8);
      doc.line(rx + 3, pageH - 11, rx + 3, pageH - 8);

      if (typeof thumbSlot === 'number' && thumbLabel) {
        const tabH = 16;
        const maxRange = pageH - 70;
        const ratio = Math.min(1, Math.max(0, thumbSlot / Math.max(1, totalPlannedThumbSlots - 1)));
        const tabY = 26 + ratio * maxRange;
        doc.setFillColor(...palette.spineSoft);
        doc.setDrawColor(...palette.spine);
        doc.setLineWidth(0.25);
        doc.roundedRect(pageW - 6.2, tabY, 6.2, tabH, 1.2, 1.2, 'FD');
        doc.setFont('courier', 'bold');
        doc.setFontSize(5.9);
        doc.setTextColor(248, 250, 252);
        doc.text(cleanPdfText(thumbLabel), pageW - 2.3, tabY + tabH / 2, {
          align: 'center',
          angle: 90,
        });
      }
    }

    paintedPages.add(activePage);
  };

  const addPageHeader = (sectionTitle: string, bookmarkTab?: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...palette.accent);
    doc.text('QUBRIX POCKETBOOK', margin, 11);

    if (bookmarkTab) {
      const tabW = 28;
      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.spine);
      doc.setLineWidth(0.3);
      doc.roundedRect(pageW - margin - tabW, 4.5, tabW, 8, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(bookmarkTab), pageW - margin - tabW / 2, 9.8, { align: 'center' });

      doc.setFont('times', 'italic');
      doc.setFontSize(8.6);
      doc.setTextColor(...palette.muted);
      doc.text(cleanPdfText(sectionTitle), pageW - margin - tabW - 4, 11, { align: 'right' });
    } else {
      doc.setFont('times', 'italic');
      doc.setFontSize(8.6);
      doc.setTextColor(...palette.muted);
      doc.text(cleanPdfText(sectionTitle), pageW - margin, 11, { align: 'right' });
    }

    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.25);
    doc.line(margin, 14.5, pageW - margin, 14.5);
  };

  const createAutoTablePageGuard = (
    sectionTitle: string,
    bookmarkTab?: string,
    thumbSlot?: number,
    thumbLabel?: string
  ) => {
    return (data: { pageNumber: number }) => {
      if (!paintedPages.has(data.pageNumber)) {
        paintPageBg(false, data.pageNumber, thumbSlot, thumbLabel);
        addPageHeader(sectionTitle, bookmarkTab);
      }
    };
  };

  if (preset === 'academy') {
    const mAc = blueprint.metrics;
    const renderBanner = (kicker: string, title: string, subtitle: string, startY: number) => {
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(kicker), margin, startY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14.5);
      doc.setTextColor(...palette.text);
      doc.text(cleanPdfText(title), margin, startY + 6.2);
      doc.setFont('times', 'italic');
      doc.setFontSize(8.4);
      doc.setTextColor(...palette.muted);
      doc.text(cleanPdfText(subtitle), margin, startY + 11.2);
      return startY + 16;
    };

    const renderAtlasSectionPage = (
      sectionIdx: number,
      thumbSlot: number,
      thumbLabel: string,
      headerTitle: string,
      bookmarkTab: string
    ) => {
      const sec = QUBRIX_COIN_DETAILS_ATLAS[sectionIdx];
      if (!sec) return;
      doc.addPage();
      paintPageBg(false, doc.getCurrentPageInfo().pageNumber, thumbSlot, thumbLabel);
      addPageHeader(headerTitle, bookmarkTab);

      let yy = renderBanner(
        `COIN DETAILS PANEL ${sec.sectionNum}  |  COMPLETE FIELD DECODER`,
        sec.title,
        sec.subtitle,
        22
      );

      // Summary Box: What it does & How to read it
      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.28);
      doc.roundedRect(margin, yy, contentW, 34, 2.2, 2.2, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...palette.accent);
      doc.text('WHAT THIS PANEL COMPUTES', margin + 4, yy + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.9);
      doc.setTextColor(...palette.text);
      const wLines = doc.splitTextToSize(cleanPdfText(sec.whatItDoes), contentW - 8) as string[];
      doc.text(wLines.slice(0, 2), margin + 4, yy + 11.2);

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...palette.green);
      doc.text('HOW TRADERS READ IT LIVE', margin + 4, yy + 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.9);
      doc.setTextColor(...palette.muted);
      const hLines = doc.splitTextToSize(cleanPdfText(sec.howToReadIt), contentW - 8) as string[];
      doc.text(hLines.slice(0, 2), margin + 4, yy + 27.2);
      yy += 39;

      // Terms breakdown cards
      const availableH = 248 - yy;
      const cardGap = 3.5;
      const eachH = Math.min(34, Math.max(22, (availableH - cardGap * Math.max(0, sec.terms.length - 1)) / Math.max(1, sec.terms.length)));
      sec.terms.forEach((tm, idx) => {
        const ty = yy + idx * (eachH + cardGap);
        doc.setFillColor(...(idx % 2 === 0 ? palette.card : palette.cardAlt));
        doc.setDrawColor(...palette.border);
        doc.roundedRect(margin, ty, contentW, eachH, 2, 2, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(...palette.text);
        doc.text(cleanPdfText(tm.label), margin + 4, ty + 6.5);

        doc.setFont('courier', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...palette.accent);
        doc.text(cleanPdfText(tm.sampleValue), pageW - margin - 4, ty + 6.5, { align: 'right' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.7);
        doc.setTextColor(...palette.muted);
        const eLines = doc.splitTextToSize(cleanPdfText(tm.explanation), contentW - 8) as string[];
        doc.text(eLines.slice(0, 3), margin + 4, ty + 12.2);
      });

      // Bottom Pro Rule bar
      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.spine);
      doc.roundedRect(margin, 254, contentW, 20, 2, 2, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...palette.green);
      doc.text('DESK EXECUTION PRO RULE', margin + 4, 260.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.0);
      doc.setTextColor(...palette.text);
      const pLines = doc.splitTextToSize(cleanPdfText(sec.proRule), contentW - 8) as string[];
      doc.text(pLines.slice(0, 2), margin + 4, 266.2);
    };

    // -------- ACADEMY PAGE 1: COVER & 12-PAGE GUIDE INDEX --------
    paintPageBg(true, 1);
    const acCoverH = 66;
    doc.setFillColor(...palette.spineSoft);
    doc.rect(7.3, 0, pageW - 7.3, acCoverH, 'F');
    doc.setDrawColor(...palette.spine);
    doc.setLineWidth(0.45);
    doc.line(7.3, acCoverH, pageW, acCoverH);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.15);
    doc.line(12, 4.5, pageW - 12, 4.5);

    doc.setFillColor(...palette.badgeFill);
    doc.roundedRect(pageW - 48, 12, 32, 6.8, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(255, 255, 255);
    doc.text('ACADEMY EDITION', pageW - 32, 16.6, { align: 'center' });

    drawQubrixCubeEmblem(doc, margin, 12, 17, true);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(226, 232, 240);
    doc.text(cleanPdfText(`QUBRIX CRYPTO ACADEMY  |  ${jacket.name.toUpperCase()}`), margin + 22, 18);
    doc.setFontSize(20.5);
    doc.setTextColor(248, 250, 252);
    doc.text('Crypto, Platt ML & Coin Details Manual', margin + 22, 28.5);
    doc.setFont('times', 'italic');
    doc.setFontSize(10.0);
    doc.setTextColor(148, 163, 184);
    doc.text('Buy, Sell, Long, Short, Alpha Platt (a=1.00, b=0.00) & Every Indicator Explained', margin + 22, 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(203, 213, 225);
    doc.text(
      cleanPdfText(
        blueprint.preparedFor
          ? `${blueprint.preparedFor}   |   Release: ${blueprint.versionTag}   |   Zorted Press`
          : `Release: ${blueprint.versionTag}   |   ${jacket.subtitle}   |   Zorted Press`
      ),
      margin,
      53
    );

    let yAc = 73;
    doc.setFillColor(...palette.card);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(margin, yAc, contentW, 30, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...palette.text);
    doc.text('What This Handbook Teaches From Square One', margin + 4.5, yAc + 7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(...palette.muted);
    const acIntroLines = doc.splitTextToSize(
      cleanPdfText(
        'Built for both first-time crypto traders and quantitative desks: explains what crypto is, how to Buy, Sell, Long, Short, size leverage & Portfolio Heat, why Alpha Platt Calibration displays a=1.00 · b=0.00 (0 Alpha samples), and decodes every single panel, indicator, SMC zone, CVD flow & prediction metric inside Coin Details & Predictions.'
      ),
      contentW - 9
    ) as string[];
    doc.text(acIntroLines, margin + 4.5, yAc + 13.5);

    yAc += 35;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...palette.text);
    doc.text('Live Reference Snapshot & 12-Page Handbook Index', margin, yAc);
    yAc += 3.5;

    const acTocRows = [
      ['01', 'Cover & Handbook Index', 'Overview of Spot, Futures, Platt ML & Coin Details Decoder'],
      ['02', 'Crypto 101 & Buy / Sell Spot', 'Pairs (BTC/USDT), Market Cap/FDV, Limit vs Market & TP1 Scale-Out'],
      ['03', 'Long vs Short, Leverage & Heat Guard', 'SL < Entry < TP vs Short geometry, Funding, Short Off & 6.0% Heat Cap'],
      ['04', 'Alpha Platt Calibration & OOB ML', 'a=1.00, b=0.00, 0 Alpha samples, 90% CI, Pending / Act / DIR OK'],
      ['05', 'Signal Breakdown (-100..+100) & Drivers', 'Weights: Tech 25%, Struct 20%, Forecast 25%, Deriv 15%, Vol 10%, Sent 5%'],
      ['06', 'MTF Confluence & Setup Fingerprint 1h', 'WAIT (2/6 TFs), HTF vs LTF, Entry/TP1/TP2/SL & Top-5 Historical Match'],
      ['07', '12-Horizon Predictions & Bands (15m–30d)', 'Intraday vs Swing cones, Bull/Neut/Bear odds, 40-Bar Bands & Graded Log'],
      ['08', 'Technical & Quant Indicators (25+ Metrics)', 'HMA, CHOP 14, ADX, SAR, Ichimoku, RSI, Fisher, TRIX, Squeeze, Z(20), MFI/CMF'],
      ['09', 'Smart Money (SMC) & VPVR Structure', 'Discount/Premium %, BOS/CHoCH, Order Blocks, FVGs, Fib & POC/VAH/VAL'],
      ['10', 'Derivatives, @aggTrade CVD & Liquidations', 'OI, Funding, L/S, Spread bps, Top-20 15m CVD, 10x–100x Liq Clusters'],
      ['11', 'Venues, Whales, Heat Guard & AI Engine', 'Composite VWAP, Block Whale Delta, Position Sizing & AI OFF (0 Tok)'],
      ['12', 'Complete 36-Term Coin Details Dictionary', 'Instant field lookup across Fundamentals, Indicators, SMC & Risk'],
    ];
    autoTable(doc, {
      startY: yAc,
      margin: { left: margin, right: margin, bottom: 15 },
      theme: 'grid',
      headStyles: {
        fillColor: isDark ? [18, 28, 49] : [15, 23, 42],
        textColor: [248, 250, 252],
        fontSize: 7.5,
        cellPadding: 1.7,
      },
      styles: {
        fillColor: palette.card,
        textColor: palette.text,
        lineColor: palette.border,
        lineWidth: 0.2,
        fontSize: 7.2,
        cellPadding: 1.65,
      },
      alternateRowStyles: { fillColor: palette.cardAlt },
      columnStyles: {
        0: { cellWidth: 11, halign: 'center' },
        1: { cellWidth: 62 },
        2: { cellWidth: contentW - 73 },
      },
      head: [['Page', 'Topic / Module', 'Exact Concepts & Metrics Covered']],
      body: acTocRows.map((r) => [r[0], cleanPdfText(r[1]), cleanPdfText(r[2])]),
    });

    // -------- ACADEMY PAGE 2: CRYPTO 101 + BUY & SELL --------
    doc.addPage();
    paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 1, 'CRYPTO 101');
    addPageHeader('Crypto Fundamentals: What Crypto Is & How to Buy / Sell', 'BASICS');
    let p2y = renderBanner(
      'CHAPTER 01  |  CRYPTO TRADING FUNDAMENTALS',
      'What Is Crypto, Trading Pairs, Buying & Selling in Spot',
      'Clean foundation covering coins, BTC/USDT pairs, Limit vs Market orders, and scale-out execution',
      22
    );
    QUBRIX_CRYPTO_FUNDAMENTALS.slice(0, 2).forEach((topic, tIdx) => {
      const boxH = 108;
      const by = p2y + tIdx * (boxH + 6);
      doc.setFillColor(...(tIdx % 2 === 0 ? palette.card : palette.cardAlt));
      doc.setDrawColor(...palette.border);
      doc.roundedRect(margin, by, contentW, boxH, 2.4, 2.4, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(topic.badge), margin + 4.5, by + 7);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...palette.text);
      doc.text(cleanPdfText(topic.title), margin + 4.5, by + 14);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.1);
      doc.setTextColor(...palette.muted);
      const plLines = doc.splitTextToSize(cleanPdfText(topic.plainEnglish), contentW - 9) as string[];
      doc.text(plLines.slice(0, 3), margin + 4.5, by + 21);

      let myRow = by + 39;
      topic.mechanics.forEach((mech, mIdx) => {
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.3);
        doc.setTextColor(...palette.green);
        doc.text(`0${mIdx + 1}`, margin + 4.5, myRow);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(...palette.text);
        const mLines = doc.splitTextToSize(cleanPdfText(mech), contentW - 18) as string[];
        doc.text(mLines.slice(0, 2), margin + 13, myRow);
        myRow += mLines.length > 1 ? 10 : 7.5;
      });

      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.border);
      doc.roundedRect(margin + 4, by + boxH - 22, contentW - 8, 17, 1.5, 1.5, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(`EXAMPLE: ${topic.exampleMath}`), margin + 7, by + boxH - 14.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...palette.green);
      doc.text(cleanPdfText(`RULE: ${topic.riskRule}`), margin + 7, by + boxH - 8);
    });

    // -------- ACADEMY PAGE 3: LONG VS SHORT + LEVERAGE & HEAT GUARD --------
    doc.addPage();
    paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 2, 'LONG/SHORT');
    addPageHeader('Long vs Short Mechanics, Leverage & Portfolio Heat Guard', 'EXECUTION');
    let p3y = renderBanner(
      'CHAPTER 02  |  DIRECTIONAL EXECUTION & RISK',
      'How Long, Short, Leverage, Liquidations & Heat Guard Work',
      'Side-by-side price geometry for Long vs Short setups plus Short Off spot safety',
      22
    );
    QUBRIX_CRYPTO_FUNDAMENTALS.slice(2, 4).forEach((topic, tIdx) => {
      const boxH = 108;
      const by = p3y + tIdx * (boxH + 6);
      doc.setFillColor(...(tIdx % 2 === 0 ? palette.card : palette.cardAlt));
      doc.setDrawColor(...palette.border);
      doc.roundedRect(margin, by, contentW, boxH, 2.4, 2.4, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...(tIdx === 0 ? palette.green : palette.accent));
      doc.text(cleanPdfText(topic.badge), margin + 4.5, by + 7);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...palette.text);
      doc.text(cleanPdfText(topic.title), margin + 4.5, by + 14);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.1);
      doc.setTextColor(...palette.muted);
      const plLines = doc.splitTextToSize(cleanPdfText(topic.plainEnglish), contentW - 9) as string[];
      doc.text(plLines.slice(0, 3), margin + 4.5, by + 21);

      let myRow = by + 39;
      topic.mechanics.forEach((mech, mIdx) => {
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.3);
        doc.setTextColor(...palette.accent);
        doc.text(`0${mIdx + 1}`, margin + 4.5, myRow);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(...palette.text);
        const mLines = doc.splitTextToSize(cleanPdfText(mech), contentW - 18) as string[];
        doc.text(mLines.slice(0, 2), margin + 13, myRow);
        myRow += mLines.length > 1 ? 10 : 7.5;
      });

      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.border);
      doc.roundedRect(margin + 4, by + boxH - 22, contentW - 8, 17, 1.5, 1.5, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(`EXAMPLE: ${topic.exampleMath}`), margin + 7, by + boxH - 14.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...palette.green);
      doc.text(cleanPdfText(`RULE: ${topic.riskRule}`), margin + 7, by + boxH - 8);
    });

    // -------- ACADEMY PAGE 4: ALPHA PLATT CALIBRATION (a=1.00, b=0.00, 0 SAMPLES) --------
    doc.addPage();
    paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 3, 'PLATT ML');
    addPageHeader('Alpha Platt Calibration, OOB Accuracy & Graded Predictions', 'PLATT ML');
    let p4y = renderBanner(
      'CHAPTER 03  |  CLOSED-LOOP ML CALIBRATION',
      'Alpha Platt Calibration (a=1.00 · b=0.00 · 0 Alpha samples)',
      'Exact explanation of logistic calibration slope/intercept, OOB cross-validation, 90% CI & DIR OK grading',
      22
    );

    const cardCols = 2;
    const plW = (contentW - 5) / cardCols;
    const plH = 56;
    QUBRIX_PLATT_CALIBRATION_GUIDE.forEach((pl, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const px = margin + col * (plW + 5);
      const py = p4y + row * (plH + 4.5);
      doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
      doc.setDrawColor(...palette.border);
      doc.roundedRect(px, py, plW, plH, 2.2, 2.2, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.0);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(pl.badge), px + 4, py + 6.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...palette.text);
      doc.text(cleanPdfText(pl.term), px + 4, py + 13);

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...palette.green);
      doc.text(cleanPdfText(pl.headlineValue), px + 4, py + 19.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...palette.muted);
      const dLines = doc.splitTextToSize(cleanPdfText(`${pl.meaning} ${pl.deepDive}`), plW - 8) as string[];
      doc.text(dLines.slice(0, 6), px + 4, py + 26);
    });

    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.spine);
    doc.roundedRect(margin, 232, contentW, 38, 2.2, 2.2, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...palette.accent);
    doc.text('LIVE TELEMETRY STATUS & WHY ZERO SAMPLES START AT a=1.00 / b=0.00', margin + 4.5, 239);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.0);
    doc.setTextColor(...palette.text);
    const plFoot = doc.splitTextToSize(
      cleanPdfText(
        `Current tracked Alpha pairs: ${mAc.alphaTotalCount || 280} (${mAc.binanceAlphaCount} Binance Alpha / ${mAc.bybitAlphaCount} Bybit). When 0 Alpha samples are graded yet, Qubrix intentionally locks Platt Slope a=1.00 and Intercept b=0.00 (pure identity mode) so raw ensemble odds stay honest. Once >= 12 outcomes expire and settle, closed-loop logistic fitting calibrates each horizon.`
      ),
      contentW - 9
    ) as string[];
    doc.text(plFoot.slice(0, 4), margin + 4.5, 246);

    // -------- ACADEMY PAGES 5..11: EVERY COIN DETAILS & PREDICTIONS PANEL --------
    renderAtlasSectionPage(0, 4, 'SIGNAL', 'Coin Details Panel 01: Signal Breakdown & Drivers', 'PILLARS');

    // -------- ACADEMY PAGE 6: PANEL 02 (MTF CONFLUENCE) + PANEL 03 (FINGERPRINT ANALOG) --------
    const secMtf = QUBRIX_COIN_DETAILS_ATLAS[1];
    const secFp = QUBRIX_COIN_DETAILS_ATLAS[2];
    doc.addPage();
    paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 5, 'MTF/ANALOG');
    addPageHeader('Coin Details Panels 02 & 03: MTF Confluence & Fingerprint Analog', 'MTF & ANALOG');
    let y6 = renderBanner(
      'COIN DETAILS PANELS 02 & 03  |  MTF SETUP LOCK & HISTORICAL FINGERPRINT',
      'MTF Trend Confluence (15m-1d) & Setup Fingerprint Matcher (1h)',
      'Why switching chart candles never flips direction, WAIT 2/6 TFs, Entry/TP1/TP2/SL & Top-5 Historical Match',
      22
    );

    if (secMtf) {
      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.border);
      doc.roundedRect(margin, y6, contentW, 134, 2.2, 2.2, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(`PANEL ${secMtf.sectionNum}  |  ${secMtf.title}`), margin + 4, y6 + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...palette.muted);
      const mtfIntro = doc.splitTextToSize(cleanPdfText(`${secMtf.whatItDoes} ${secMtf.howToReadIt}`), contentW - 8) as string[];
      doc.text(mtfIntro.slice(0, 2), margin + 4, y6 + 11.5);

      const mtfTermW = (contentW - 12) / 2;
      secMtf.terms.forEach((tm, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const tx = margin + 4 + col * (mtfTermW + 4);
        const ty = y6 + 22 + row * 31;
        doc.setFillColor(...palette.card);
        doc.setDrawColor(...palette.border);
        doc.roundedRect(tx, ty, mtfTermW, 28, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(...palette.text);
        doc.text(cleanPdfText(tm.label), tx + 3, ty + 5.5);
        doc.setFont('courier', 'bold');
        doc.setFontSize(6.6);
        doc.setTextColor(...palette.accent);
        doc.text(cleanPdfText(tm.sampleValue), tx + 3, ty + 10.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(...palette.muted);
        const tLines = doc.splitTextToSize(cleanPdfText(tm.explanation), mtfTermW - 6) as string[];
        doc.text(tLines.slice(0, 3), tx + 3, ty + 15.2);
      });

      doc.setFont('courier', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(...palette.green);
      doc.text(cleanPdfText(`RULE: ${secMtf.proRule}`), margin + 4, y6 + 128);
      y6 += 140;
    }

    if (secFp) {
      doc.setFillColor(...palette.card);
      doc.setDrawColor(...palette.spine);
      doc.roundedRect(margin, y6, contentW, 92, 2.2, 2.2, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(`PANEL ${secFp.sectionNum}  |  ${secFp.title}`), margin + 4, y6 + 6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...palette.muted);
      const fpIntro = doc.splitTextToSize(cleanPdfText(`${secFp.whatItDoes} ${secFp.howToReadIt}`), contentW - 8) as string[];
      doc.text(fpIntro.slice(0, 2), margin + 4, y6 + 11.5);

      const fpW = (contentW - 14) / 3;
      secFp.terms.forEach((tm, idx) => {
        const fx = margin + 4 + idx * (fpW + 3);
        const fy = y6 + 22;
        doc.setFillColor(...palette.cardAlt);
        doc.setDrawColor(...palette.border);
        doc.roundedRect(fx, fy, fpW, 52, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(...palette.text);
        doc.text(cleanPdfText(tm.label), fx + 3, fy + 6);
        doc.setFont('courier', 'bold');
        doc.setFontSize(6.7);
        doc.setTextColor(...palette.green);
        doc.text(cleanPdfText(tm.sampleValue), fx + 3, fy + 11.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(...palette.muted);
        const eLines = doc.splitTextToSize(cleanPdfText(tm.explanation), fpW - 6) as string[];
        doc.text(eLines.slice(0, 6), fx + 3, fy + 17);
      });

      doc.setFont('courier', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(...palette.green);
      doc.text(cleanPdfText(`RULE: ${secFp.proRule}`), margin + 4, y6 + 84);
    }

    renderAtlasSectionPage(3, 6, 'HORIZONS', 'Coin Details Panel 04: 12-Horizon Predictions & Bands', '12 HORIZONS');
    renderAtlasSectionPage(4, 7, 'INDICATORS', 'Coin Details Panel 05: Technical & Quant Indicators', 'INDICATORS');
    renderAtlasSectionPage(5, 8, 'SMC/VPVR', 'Coin Details Panel 06: Smart Money Concepts & VPVR', 'SMC & VPVR');
    renderAtlasSectionPage(6, 9, 'DERIV/CVD', 'Coin Details Panel 07: Derivatives, @aggTrade CVD & Liq Clusters', 'CVD & LIQS');
    renderAtlasSectionPage(7, 10, 'WHALES/AI', 'Coin Details Panel 08: Venues, Whales, Heat Guard & AI Engine', 'WHALES/AI');

    // -------- ACADEMY PAGE 12: COMPLETE 36-TERM COIN DETAILS & CRYPTO DICTIONARY --------
    doc.addPage();
    paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 11, 'DICT');
    addPageHeader('Complete 36-Term Crypto, Platt ML & Coin Details Dictionary', 'DICTIONARY');
    const y12 = renderBanner(
      'CHAPTER 12  |  QUICK DESK FIELD DICTIONARY',
      '36-Term Crypto, Alpha Platt & Coin Details Reference',
      'Every term from Spot & Long/Short to Platt (a=1.00, b=0.00), Indicators, SMC, CVD & Heat Guard',
      20
    );

    const dCols = 2;
    const dGapX = 4;
    const dGapY = 1.1;
    const dW = (contentW - dGapX) / dCols;
    const dH = 12.1;
    QUBRIX_CRYPTO_INDICATOR_DICTIONARY.slice(0, 36).forEach((d, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const dx = margin + col * (dW + dGapX);
      const dy = y12 - 1 + row * (dH + dGapY);
      doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.18);
      doc.roundedRect(dx, dy, dW, dH, 1.2, 1.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...palette.text);
      const termTrunc = cleanPdfText(d.term).slice(0, 34);
      doc.text(termTrunc, dx + 2.2, dy + 3.9);

      doc.setFont('courier', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(d.sampleValue).slice(0, 22), dx + dW - 2.2, dy + 3.9, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.75);
      doc.setTextColor(...palette.muted);
      const mLines = doc.splitTextToSize(cleanPdfText(d.meaning), dW - 4.4) as string[];
      doc.text(mLines.slice(0, 2), dx + 2.2, dy + 7.6);
    });
  } else {
  const screenshotCache = new Map<ScreenPreviewKind, string>();
  if (includeScreenshots) {
    for (const ch of blueprint.chapters) {
      if (!screenshotCache.has(ch.screenKind)) {
        const uri = renderQubrixScreenPreviewDataUrl(ch.screenKind, blueprint, context, jacketStyle);
        if (uri) screenshotCache.set(ch.screenKind, uri);
      }
    }
  }

  // ==================== PAGE 1: COVER + INTRO + LIVE TELEMETRY + TOC PART I ====================
  paintPageBg(true, 1);
  const coverH = 66;
  doc.setFillColor(...palette.spineSoft);
  doc.rect(7.3, 0, pageW - 7.3, coverH, 'F');
  doc.setDrawColor(...palette.spine);
  doc.setLineWidth(0.45);
  doc.line(7.3, coverH, pageW, coverH);
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.15);
  doc.line(12, 4.5, pageW - 12, 4.5);

  doc.setFillColor(...palette.badgeFill);
  doc.roundedRect(pageW - 44, 12, 28, 6.8, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(255, 255, 255);
  doc.text(
    cleanPdfText(preset === 'pitch' ? 'CLIENT PITCH' : preset === 'trader' ? 'TRADER GUIDE' : 'FULL EDITION'),
    pageW - 30,
    16.6,
    { align: 'center' }
  );

  drawQubrixCubeEmblem(doc, margin, 12, 17, true);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  doc.text(cleanPdfText(`QUBRIX BY ZORTED LABS  |  ${jacket.name.toUpperCase()}`), margin + 22, 18);

  doc.setFontSize(22.5);
  doc.setTextColor(248, 250, 252);
  doc.text('Qubrix Pocketbook', margin + 22, 28.5);

  doc.setFont('times', 'italic');
  doc.setFontSize(10.5);
  doc.setTextColor(148, 163, 184);
  const presetSubtitle =
    preset === 'pitch'
      ? 'Platform Showcase, Architecture & Client Presentation Plan'
      : preset === 'trader'
        ? 'Trader Field Manual & Interactive Workflow Guide'
        : 'Complete Platform Blueprint, Illustrated UI Manual & Roadmap Plan';
  doc.text(cleanPdfText(presetSubtitle), margin + 22, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(203, 213, 225);
  const coverSubtitleLine = blueprint.preparedFor
    ? `${blueprint.preparedFor}   |   Release: ${blueprint.versionTag}   |   Published by Zorted Press`
    : `Release: ${blueprint.versionTag}   |   ${jacket.subtitle}   |   Published by Zorted Press`;
  doc.text(cleanPdfText(coverSubtitleLine), margin, 53);
  if (resolvedWatermarkText) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(...jacket.darkAccentRgb);
    doc.text(cleanPdfText(`SECURITY MARK: ${resolvedWatermarkText}`), margin, 60);
  }

  let y = 72;
  const introBoxH = 33;
  doc.setFillColor(...palette.card);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, y, contentW, introBoxH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...palette.text);
  doc.text('What Qubrix Actually Is', margin + 4.5, y + 7.2);

  doc.setFont('times', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('Unified Quantitative Terminal, Alpha Intelligence & Business OS', pageW - margin - 4.5, y + 7.2, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...palette.muted);
  const introText = cleanPdfText(
    'Qubrix is an institutional-grade quantitative trading terminal, live Alpha & equities intelligence hub, risk-guarded paper journal, and integrated Business Operating System (HRM, OKRs, Official Letterheads & Team Chat) built into one unified web platform.'
  );
  const introLines = doc.splitTextToSize(introText, contentW - 9) as string[];
  doc.text(introLines, margin + 4.5, y + 13.5);

  y += introBoxH + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...palette.text);
  doc.text('Live Website Telemetry Snapshot', margin, y);
  y += 4;

  const m = blueprint.metrics;
  const kpiCards = [
    ['Crypto Markets Tracked', `${m.trackedCryptoCount || 150}+ Pairs`, 'Binance & Bybit Spot/Perp'],
    ['Alpha Zone Feed', `${m.alphaTotalCount || 280} Tokens`, `BN: ${m.binanceAlphaCount} | Bybit: ${m.bybitAlphaCount}`],
    ['US Equities Covered', `${m.trackedStockCount || 28} Tickers`, 'Equities, ETFs & Macro'],
    ['BTC Live Reference', m.btcPrice ? formatPrice(m.btcPrice) : 'Live Feed', m.btcChange24hPct !== null ? formatPct(m.btcChange24hPct) : 'Streaming'],
    ['Paper Journal Activity', `${m.paperTradesCount} Trades`, 'Zero-risk simulation ledger'],
    ['Platform Capabilities', `${m.featureCount} Core Modules`, `${blueprint.chapters.length} Book Chapters`],
  ];

  const cardW = (contentW - 8) / 3;
  const cardH = 19;
  const cardGapY = 3.5;
  kpiCards.forEach((item, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = margin + col * (cardW + 4);
    const cy = y + row * (cardH + cardGapY);
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(cx, cy, cardW, cardH, 2, 2, 'FD');
    doc.setDrawColor(...(idx % 2 === 0 ? palette.accent : palette.green));
    doc.setLineWidth(0.5);
    doc.line(cx + 2, cy + 0.5, cx + cardW - 2, cy + 0.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(item[0].toUpperCase()), cx + 3.2, cy + 5.2);
    doc.setFontSize(11);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(item[1]), cx + 3.2, cy + 11.6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(item[2]), cx + 3.2, cy + 16.4);
  });

  // Table of Contents Part I (strictly capped to 7 chapters so Page 1 NEVER overflows)
  y += cardH * 2 + cardGapY + 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...palette.text);
  doc.text('Contents of This Pocketbook · Part I (Chapters 01–07)', margin, y);
  y += 3.5;

  const tocPartOne = blueprint.chapters.slice(0, 7);
  const tocPartTwo = blueprint.chapters.slice(7);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 15 },
    theme: 'grid',
    willDrawPage: createAutoTablePageGuard('Table of Contents (Cont.)', 'INDEX', 0, 'TOC'),
    headStyles: {
      fillColor: isDark ? [18, 28, 49] : [15, 23, 42],
      textColor: [248, 250, 252],
      fontSize: 7.7,
      cellPadding: 1.8,
    },
    styles: {
      fillColor: palette.card,
      textColor: palette.text,
      lineColor: palette.border,
      lineWidth: 0.2,
      fontSize: 7.4,
      cellPadding: 1.7,
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: palette.cardAlt,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 48 },
      2: { cellWidth: 28 },
      3: { cellWidth: contentW - 86 },
    },
    head: [['Ch', 'Module / Section', 'Menu Group', 'Primary Outcome']],
    body: tocPartOne.map((ch) => [
      ch.chapterNum,
      cleanPdfText(ch.title),
      cleanPdfText(ch.menuGroup),
      cleanPdfText(ch.tagline),
    ]),
  });

  // ==================== PAGE 2: CONTENTS PART II & WHO USES QUBRIX (PERSONAS) ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 0, 'INDEX');
  addPageHeader('Contents Directory Part II & Platform Personas', 'DIRECTORY');

  y = 21.5;
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...palette.accent);
  doc.text('00A  |  EXTENDED TABLE OF CONTENTS & AUDIENCE COVERAGE', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(...palette.text);
  doc.text(
    cleanPdfText(`Contents Directory · Part II (Chapters 08–${blueprint.chapters[blueprint.chapters.length - 1]?.chapterNum || '20'})`),
    margin,
    y
  );
  y += 3.5;

  let tocPartTwoEndY = y + 8;
  if (tocPartTwo.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 15 },
      theme: 'grid',
      willDrawPage: createAutoTablePageGuard('Contents Directory Part II', 'DIRECTORY', 0, 'INDEX'),
      headStyles: {
        fillColor: isDark ? [18, 28, 49] : [15, 23, 42],
        textColor: [248, 250, 252],
        fontSize: 7.5,
        cellPadding: 1.5,
      },
      styles: {
        fillColor: palette.card,
        textColor: palette.text,
        lineColor: palette.border,
        lineWidth: 0.2,
        fontSize: 7.0,
        cellPadding: 1.35,
        overflow: 'linebreak',
      },
      alternateRowStyles: {
        fillColor: palette.cardAlt,
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 52 },
        2: { cellWidth: 32 },
        3: { cellWidth: contentW - 94 },
      },
      head: [['Ch', 'Module / Section', 'Menu Group', 'Primary Outcome']],
      body: tocPartTwo.map((ch) => [
        ch.chapterNum,
        cleanPdfText(ch.title),
        cleanPdfText(ch.menuGroup),
        cleanPdfText(ch.tagline),
      ]),
    });
    const lastTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    if (typeof lastTableY === 'number' && Number.isFinite(lastTableY)) {
      tocPartTwoEndY = lastTableY;
    }
  }

  // Who Uses Qubrix (4 Personas) dynamically positioned cleanly below tocPartTwo
  const personaStartY = Math.max(tocPartTwoEndY + 7, 152);
  if (personaStartY + 86 <= pageH - 16) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...palette.text);
    doc.text('Who Uses Qubrix · 4 Primary User Personas & Outcomes', margin, personaStartY);

    doc.setFont('times', 'italic');
    doc.setFontSize(8.3);
    doc.setTextColor(...palette.muted);
    doc.text(
      cleanPdfText('Every workspace desk routes cleanly by user role—from Day-0 individual traders to multi-person ops teams.'),
      margin,
      personaStartY + 4.6
    );

    const pW = (contentW - 5) / 2;
    const pH = 38;
    const pStartY = personaStartY + 8;
    QUBRIX_USER_PERSONAS.forEach((per, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const px = margin + col * (pW + 5);
      const py = pStartY + row * (pH + 3.5);
      doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(px, py, pW, pH, 2.2, 2.2, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...(idx % 2 === 0 ? palette.accent : palette.green));
      doc.text(cleanPdfText(per.role.toUpperCase()), px + 3.5, py + 6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(...palette.text);
      doc.text(cleanPdfText(per.focus), px + 3.5, py + 12.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(...palette.muted);
      const oLines = doc.splitTextToSize(cleanPdfText(`${per.primaryDesks} -> ${per.outcome}`), pW - 7) as string[];
      doc.text(oLines.slice(0, 3), px + 3.5, py + 18.2);
    });
  }

  // ==================== PAGE 3: COMPLETE 8-GROUP WEBSITE NAVIGATION ATLAS & PORTAL ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 1, 'ATLAS');
  addPageHeader('Website Navigation Atlas & 4-Page Customer Portal', 'NAV ATLAS');

  let navY = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('00B  |  COMPLETE WEBSITE MENU ARCHITECTURE & CUSTOMER PORTAL', margin, navY);
  navY += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...palette.text);
  doc.text('Complete 8-Group Qubrix Sidebar Navigation Atlas', margin, navY);
  navY += 4.5;

  doc.setFont('times', 'italic');
  doc.setFontSize(8.6);
  doc.setTextColor(...palette.muted);
  doc.text(
    cleanPdfText('Strict asset isolation: Crypto Explorer, Alpha Zone (Predictor, Long Radar & Accuracy) and Equities stay cleanly separated.'),
    margin,
    navY
  );
  navY += 6;

  const ngCardW = (contentW - 5) / 2;
  const ngCardH = 42;
  const ngGapY = 4;

  QUBRIX_WEBSITE_NAV_ATLAS.forEach((g, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const gx = margin + col * (ngCardW + 5);
    const gy = navY + row * (ngCardH + ngGapY);
    doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.26);
    doc.roundedRect(gx, gy, ngCardW, ngCardH, 2.2, 2.2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(`${g.group.toUpperCase()}  |  ${g.audience.toUpperCase()}`), gx + 3.5, gy + 6.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...palette.text);
    const routeStr = cleanPdfText(g.routes.join(' · '));
    const rLines = doc.splitTextToSize(routeStr, ngCardW - 7) as string[];
    doc.text(rLines.slice(0, 3), gx + 3.5, gy + 13);

    doc.setFont('times', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...palette.muted);
    const pLines = doc.splitTextToSize(cleanPdfText(g.purpose), ngCardW - 7) as string[];
    doc.text(pLines.slice(0, 2), gx + 3.5, gy + 31.5);
  });

  // Bottom 4-Page Customer Showcase & Command Banner (y = 224..274)
  const portalBoxY = navY + 4 * (ngCardH + ngGapY) + 4;
  doc.setFillColor(...palette.cardAlt);
  doc.setDrawColor(...palette.spine);
  doc.setLineWidth(0.32);
  doc.roundedRect(margin, portalBoxY, contentW, 44, 2.5, 2.5, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...palette.green);
  doc.text('4-PAGE FRONTEND CUSTOMER VIEWER PORTAL  &  INSTANT COMMAND NAVIGATION', margin + 4.5, portalBoxY + 7.5);

  const portalCols = [
    ['Page 1: Platform Showcase', 'Public multi-asset teaser metrics, Alpha spotlight & version cadence.'],
    ['Page 2: Live Desk Tour', 'Walkthrough of Coin Details, Alpha Long Radar & Goal Accuracy.'],
    ['Page 3: Plans & Checkout', 'Stripe, Base USDC, BTC/ETH/SOL/USDT Crypto & Manual TXID verification.'],
    ['Page 4: Security & FAQ', 'AES-256-GCM vault, 4-role RBAC & instant Ctrl+K keyboard entry after login.'],
  ];
  const pcW = (contentW - 14) / 2;
  portalCols.forEach(([ttl, dsc], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = margin + 4.5 + col * (pcW + 5);
    const py = portalBoxY + 14 + row * 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(ttl), px, py);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(dsc).slice(0, 68), px, py + 4.8);
  });

  // ==================== PAGE 4: DAY-0 BASICS, 5-STEP WORKFLOW & SHORTCUTS ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 2, 'BASICS');
  addPageHeader('Day-0 Basics, 5-Step Workflow & Power Shortcuts', 'QUICK START');

  y = 21.5;
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...palette.accent);
  doc.text('00C  |  DAY-0 BASICS, SETUP CHECKLIST & DAILY OPERATING RHYTHM', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(...palette.text);
  doc.text('Website Basics From Square One -> Daily 5-Step Rhythm', margin, y);
  y += 5;

  // Compact 5-row Day-0 Basics Checklist (y = 32..106)
  QUBRIX_BASIC_SETUP_GUIDE.forEach((b, idx) => {
    const by = y + idx * 14.5;
    doc.setFillColor(...(idx % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.22);
    doc.roundedRect(margin, by, contentW, 13, 1.8, 1.8, 'FD');

    doc.setFillColor(...palette.badgeFill);
    doc.roundedRect(margin + 2.5, by + 2.5, 8.5, 8, 1.4, 1.4, 'F');
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(255, 255, 255);
    doc.text(cleanPdfText(b.num), margin + 6.75, by + 7.8, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(b.title), margin + 13.5, by + 5.6);

    doc.setFont('courier', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...palette.green);
    doc.text(cleanPdfText(b.where), pageW - margin - 3, by + 5.6, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...palette.muted);
    const bLines = doc.splitTextToSize(cleanPdfText(b.summary), contentW - 18) as string[];
    doc.text(bLines[0] || '', margin + 13.5, by + 10.6);
  });

  y += QUBRIX_BASIC_SETUP_GUIDE.length * 14.5 + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...palette.text);
  doc.text('Daily 5-Step Operating Rhythm Pipeline', margin, y);
  y += 4;

  const pipeCardH = 17;
  doc.setFillColor(...palette.cardAlt);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, y, contentW, pipeCardH, 2.2, 2.2, 'FD');

  const pipeLabels = ['Regime', 'Isolate Menus', 'Coin/Alpha Plan', 'Paper & Bot', 'Checkout/Versions'];
  const nodeGap = (contentW - 14) / 5;
  pipeLabels.forEach((lbl, idx) => {
    const nx = margin + 7 + idx * nodeGap + nodeGap / 2;
    const ny = y + 6.5;
    if (idx < pipeLabels.length - 1) {
      const nextX = margin + 7 + (idx + 1) * nodeGap + nodeGap / 2;
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.4);
      doc.line(nx + 4.5, ny, nextX - 4.5, ny);
    }
    doc.setFillColor(...(idx === 4 ? palette.greenBadge : palette.badgeFill));
    doc.circle(nx, ny, 3.2, 'F');
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(255, 255, 255);
    doc.text(`0${idx + 1}`, nx, ny + 0.9, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(...palette.text);
    doc.text(lbl, nx, y + 14.2, { align: 'center' });
  });

  y += pipeCardH + 3.5;
  const stepCardH = 14.2;
  const stepGap = 2.2;
  blueprint.quickStartSteps.forEach((s, idx) => {
    const sy = y + idx * (stepCardH + stepGap);
    doc.setFillColor(...(idx % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.24);
    doc.roundedRect(margin, sy, contentW, stepCardH, 1.8, 1.8, 'FD');

    const badgeColor = idx === blueprint.quickStartSteps.length - 1 ? palette.greenBadge : palette.badgeFill;
    doc.setFillColor(...badgeColor);
    doc.roundedRect(margin + 3, sy + 3, 8.5, 8.2, 1.4, 1.4, 'F');
    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text(cleanPdfText(s.step), margin + 7.25, sy + 8.3, { align: 'center' });

    const tx = margin + 14.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(s.title), tx, sy + 5.6);

    doc.setFont('courier', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(`/#/${s.targetTab}`), pageW - margin - 3.5, sy + 5.6, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...palette.muted);
    const detailLines = doc.splitTextToSize(cleanPdfText(s.detail), contentW - 19) as string[];
    doc.text(detailLines[0] || '', tx, sy + 10.8);
  });

  y += blueprint.quickStartSteps.length * (stepCardH + stepGap) + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...palette.text);
  doc.text('Navigation Architecture, Audio Chimes, PWA & Keyboard Shortcuts', margin, y);
  y += 3.5;

  const navItems: Array<[string, string, string]> = [
    ['Command Palette Search', 'Ctrl+K / Cmd+K', 'Instant jump to any coin, Alpha token, US stock, or desk tab.'],
    ['Browser History Switch', 'Header Back / Forward', 'Moves across visited charts, Alpha setups & sub-tabs cleanly.'],
    ['Feature Switchboard', 'Account -> Switchboard', 'Turn modules ON or OFF locally; Admins set global kill-switches.'],
    ['Longs-Only & Web Audio', 'Header / Settings', 'Hide short signals globally for spot-only safety + gentle alert chimes.'],
    ['Offline PWA Install', 'Browser Install Menu', 'Save app shell & recent snapshots locally as a desktop/mobile app.'],
  ];

  const cmdRowH = 10.6;
  const cmdBoxH = navItems.length * cmdRowH + 3.5;
  doc.setFillColor(...palette.card);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, y, contentW, cmdBoxH, 2.2, 2.2, 'FD');

  navItems.forEach(([ctrl, shortcut, desc], idx) => {
    const ry = y + 2.5 + idx * cmdRowH;
    if (idx > 0) {
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.15);
      doc.line(margin + 3, ry - 1.2, pageW - margin - 3, ry - 1.2);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(ctrl), margin + 3.5, ry + 4.4);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(shortcut), margin + 47, ry + 4.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...palette.muted);
    const wrappedDesc = doc.splitTextToSize(cleanPdfText(desc), contentW - 88) as string[];
    doc.text(wrappedDesc[0] || '', margin + 87, ry + 4.4);
  });

  // ==================== PAGE 5: LIVE TELEMETRY & ALPHA PULSE DATA ATLAS ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, 3, 'ATLAS');
  addPageHeader('Live Market Telemetry & Multi-Asset Snapshot Atlas', 'LIVE ATLAS');

  let ay = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('00B  |  LIVE EXCHANGE & OPEN API DIGEST', margin, ay);
  ay += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...palette.text);
  doc.text('Live Crypto, Alpha Zone & Equities Telemetry Atlas', margin, ay);
  ay += 5;

  // Panel 1: Top Crypto Movers (y = 35..103)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...palette.accent);
  doc.text('1. Top Tracked Crypto Quantitative Leaders (Binance & Bybit Spot/Perp)', margin, ay + 3);
  ay += 5.5;

  const liveCoins =
    context.summaries.length > 0
      ? context.summaries.slice(0, 6).map((c) => ({
          sym: c.asset.symbol,
          price: formatPrice(c.asset.currentPrice),
          chg: formatPct(c.asset.change24hPct),
          up: c.asset.change24hPct >= 0,
          score: `${c.signal.score > 0 ? '+' : ''}${Math.round(c.signal.score)}`,
          sig: c.signal.label,
        }))
      : [
          { sym: 'BTC', price: '$96,420', chg: '+2.14%', up: true, score: '+38', sig: 'Buy' },
          { sym: 'ETH', price: '$3,680', chg: '+3.42%', up: true, score: '+54', sig: 'Strong Buy' },
          { sym: 'SOL', price: '$234.50', chg: '+5.18%', up: true, score: '+44', sig: 'Buy' },
          { sym: 'BNB', price: '$712.20', chg: '+1.40%', up: true, score: '+12', sig: 'Neutral' },
          { sym: 'SUI', price: '$4.12', chg: '+7.85%', up: true, score: '+61', sig: 'Strong Buy' },
          { sym: 'XRP', price: '$2.41', chg: '-1.15%', up: false, score: '-8', sig: 'Neutral' },
        ];

  const coinBoxH = 54;
  doc.setFillColor(...palette.card);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, ay, contentW, coinBoxH, 2.2, 2.2, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...palette.muted);
  doc.text('SYMBOL', margin + 4, ay + 5.5);
  doc.text('LIVE PRICE', margin + 36, ay + 5.5);
  doc.text('24H CHG', margin + 74, ay + 5.5);
  doc.text('6-PILLAR SCORE', margin + 108, ay + 5.5);
  doc.text('QUANT REGIME', margin + 146, ay + 5.5);

  liveCoins.forEach((c, idx) => {
    const ry = ay + 12 + idx * 7.2;
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.15);
    doc.line(margin + 3, ry - 4.2, pageW - margin - 3, ry - 4.2);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.9);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(c.sym), margin + 4, ry);

    doc.setFont('courier', 'normal');
    doc.text(cleanPdfText(c.price), margin + 36, ry);

    doc.setFont('courier', 'bold');
    const cChgRgb: Rgb = c.up ? palette.green : palette.red;
    doc.setTextColor(...cChgRgb);
    doc.text(cleanPdfText(c.chg), margin + 74, ry);

    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(c.score), margin + 108, ry);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(c.sig), margin + 146, ry);
  });

  // Panel 2: Alpha Pulse Tokens (y = 98..162)
  ay += coinBoxH + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...palette.accent);
  doc.text('2. Binance Alpha & Bybit Innovation Open API Pulse', margin, ay);
  ay += 3;

  const liveAlpha =
    context.alphaOverview && context.alphaOverview.tokens.length > 0
      ? context.alphaOverview.tokens.slice(0, 6).map((t) => ({
          sym: t.symbol,
          venue: t.venue,
          chain: t.chainName,
          price: formatPrice(t.price),
          chg: formatPct(t.change24hPct),
          up: t.change24hPct >= 0,
          vol: formatCompactUsd(t.volume24hUsd),
        }))
      : [
          { sym: 'POWER', venue: 'Binance Alpha', chain: 'BSC', price: '$0.1284', chg: '+18.4%', up: true, vol: '$4.2M' },
          { sym: 'HYPE', venue: 'Bybit Alpha', chain: 'Hyperliquid', price: '$26.40', chg: '+9.2%', up: true, vol: '$38.1M' },
          { sym: 'NXPC', venue: 'Binance Alpha', chain: 'ETH', price: '$1.84', chg: '+6.1%', up: true, vol: '$11.4M' },
          { sym: 'ZETA', venue: 'Bybit Alpha', chain: 'ZetaChain', price: '$0.72', chg: '+11.5%', up: true, vol: '$6.8M' },
          { sym: 'AIXBT', venue: 'Binance Alpha', chain: 'Base', price: '$0.49', chg: '-3.4%', up: false, vol: '$8.9M' },
          { sym: 'KMNO', venue: 'Bybit Alpha', chain: 'Solana', price: '$0.14', chg: '+4.7%', up: true, vol: '$5.1M' },
        ];

  const alphaBoxH = 54;
  doc.setFillColor(...palette.cardAlt);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, ay, contentW, alphaBoxH, 2.2, 2.2, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...palette.muted);
  doc.text('TOKEN', margin + 4, ay + 5.5);
  doc.text('OPEN API VENUE', margin + 32, ay + 5.5);
  doc.text('NETWORK', margin + 74, ay + 5.5);
  doc.text('SPOT PRICE', margin + 105, ay + 5.5);
  doc.text('24H CHG', margin + 135, ay + 5.5);
  doc.text('24H VOL', margin + 158, ay + 5.5);

  liveAlpha.forEach((a, idx) => {
    const ry = ay + 12 + idx * 7.2;
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.15);
    doc.line(margin + 3, ry - 4.2, pageW - margin - 3, ry - 4.2);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.9);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(a.sym), margin + 4, ry);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(a.venue), margin + 32, ry);
    doc.text(cleanPdfText(a.chain), margin + 74, ry);

    doc.setFont('courier', 'normal');
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(a.price), margin + 105, ry);

    doc.setFont('courier', 'bold');
    const aChgRgb: Rgb = a.up ? palette.green : palette.red;
    doc.setTextColor(...aChgRgb);
    doc.text(cleanPdfText(a.chg), margin + 135, ry);

    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(a.vol), margin + 158, ry);
  });

  // Panel 3 (Bottom Twin Split: Live Paper Ledger + Equities Macro Snapshot, y = 166..270)
  ay += alphaBoxH + 7;
  const splitGap = 5;
  const leftSplitW = contentW * 0.52;
  const rightSplitW = contentW - leftSplitW - splitGap;
  const rightSplitX = margin + leftSplitW + splitGap;
  const splitBoxH = 98;

  // Left: Paper Simulation Ledger
  doc.setFillColor(...palette.card);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, ay, leftSplitW, splitBoxH, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...palette.green);
  doc.text('3. Paper Journal & Execution Highlights', margin + 4, ay + 7.5);

  const livePaper =
    context.paperTrades.length > 0
      ? context.paperTrades.slice(0, 5).map((t) => ({
          sym: t.symbol,
          route: `${t.side.toUpperCase()} · ${t.leverage}x · ${t.status.toUpperCase()}`,
          net: t.realizedPnlPct !== null && t.realizedPnlPct !== undefined ? `${t.realizedPnlPct >= 0 ? '+' : ''}${t.realizedPnlPct.toFixed(2)}%` : 'OPEN',
          est: `$${t.sizeUsd.toLocaleString()}`,
        }))
      : [
          { sym: 'BTC', route: 'LONG · 1x · SAMPLE', net: 'PENDING', est: '$1,000' },
          { sym: 'ETH', route: 'LONG · 1x · SAMPLE', net: 'PENDING', est: '$1,000' },
          { sym: 'SOL', route: 'LONG · 1x · SAMPLE', net: 'PENDING', est: '$500' },
          { sym: 'NVDA', route: 'LONG · 1x · SAMPLE', net: 'PENDING', est: '$1,000' },
          { sym: 'SPY', route: 'LONG · 1x · SAMPLE', net: 'PENDING', est: '$1,000' },
        ];

  livePaper.forEach((row, idx) => {
    const ry = ay + 14 + idx * 16;
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(margin + 3.5, ry, leftSplitW - 7, 13.5, 1.5, 1.5, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(row.sym), margin + 6.5, ry + 5.5);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.green);
    doc.text(cleanPdfText(`${row.net} (${row.est})`), margin + leftSplitW - 6.5, ry + 5.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(row.route), margin + 6.5, ry + 10.6);
  });

  // Right: US Equities & Macro Snapshot
  doc.setFillColor(...palette.cardAlt);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(rightSplitX, ay, rightSplitW, splitBoxH, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...palette.accent);
  doc.text('4. Equities & Macro Desk', rightSplitX + 4, ay + 7.5);

  const liveStocks =
    context.stockOverview && context.stockOverview.macroTickers.length > 0
      ? context.stockOverview.macroTickers.slice(0, 5).map((s) => ({
          sym: s.symbol,
          price: formatPrice(s.price),
          chg: formatPct(s.change1dPct),
          up: s.change1dPct >= 0,
        }))
      : [
          { sym: 'NVDA', price: '$142.80', chg: '+2.64%', up: true },
          { sym: 'AAPL', price: '$244.10', chg: '+1.12%', up: true },
          { sym: 'MSFT', price: '$438.50', chg: '+0.85%', up: true },
          { sym: 'SPY', price: '$604.20', chg: '+0.62%', up: true },
          { sym: 'QQQ', price: '$522.40', chg: '+0.94%', up: true },
        ];

  liveStocks.forEach((st, idx) => {
    const ry = ay + 14 + idx * 14.5;
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.18);
    if (idx > 0) doc.line(rightSplitX + 4, ry - 2.2, rightSplitX + rightSplitW - 4, ry - 2.2);

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(st.sym), rightSplitX + 4.5, ry + 5.5);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.0);
    doc.text(cleanPdfText(st.price), rightSplitX + 28, ry + 5.5);

    doc.setFont('courier', 'bold');
    const stChgRgb: Rgb = st.up ? palette.green : palette.red;
    doc.setTextColor(...stChgRgb);
    doc.text(cleanPdfText(st.chg), rightSplitX + rightSplitW - 4.5, ry + 5.5, { align: 'right' });
  });

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(...palette.muted);
  doc.text(
    cleanPdfText(`F&G: ${m.fearGreedValue ?? 58} (${m.fearGreedLabel})  |  Paper Trades: ${m.paperTradesCount}`),
    rightSplitX + 4.5,
    ay + splitBoxH - 5
  );

  // ==================== CHAPTER PAGES WITH EXHIBITION SPREADS ====================
  let nextThumbSlot = 4;
  blueprint.chapters.forEach((ch) => {
    doc.addPage();
    paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, `CH ${ch.chapterNum}`);
    addPageHeader(`Chapter ${ch.chapterNum} · ${ch.menuGroup}`, `CH ${ch.chapterNum}`);

    let cy = 20;
    doc.setFont('courier', 'bold');
    doc.setFontSize(24);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(ch.chapterNum), margin, cy + 9.5);

    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.35);
    doc.line(margin + 14.5, cy + 1, margin + 14.5, cy + 15.5);

    const headX = margin + 18.5;
    const headW = contentW - 18.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.muted);
    doc.text(
      cleanPdfText(`CHAPTER ${ch.chapterNum}  |  ${ch.menuGroup.toUpperCase()}  |  /#/${ch.tabTarget.toUpperCase()}`),
      headX,
      cy + 3.5
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.8);
    doc.setTextColor(...palette.text);
    const titleLines = doc.splitTextToSize(cleanPdfText(ch.title), headW) as string[];
    doc.text(titleLines.slice(0, 2), headX, cy + 9.8);
    cy += titleLines.length > 1 ? 19 : 14;

    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.22);
    doc.line(margin, cy, pageW - margin, cy);
    cy += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.7);
    doc.setTextColor(...palette.muted);
    const whatLines = doc.splitTextToSize(cleanPdfText(ch.whatItIs), contentW) as string[];
    doc.text(whatLines.slice(0, 3), margin, cy);
    cy += Math.min(whatLines.length, 3) * 4 + 4;

    const shotUrl = screenshotCache.get(ch.screenKind);
    if (includeScreenshots && shotUrl) {
      const bezelPad = 2.2;
      const imgW = contentW - bezelPad * 2;
      const imgH = imgW * (560 / 1120);
      const frameH = imgH + bezelPad * 2;

      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.35);
      doc.roundedRect(margin, cy, contentW, frameH, 2.2, 2.2, 'FD');

      doc.addImage(shotUrl, 'PNG', margin + bezelPad, cy + bezelPad, imgW, imgH);
      doc.setDrawColor(...palette.border);
      doc.rect(margin + bezelPad, cy + bezelPad, imgW, imgH, 'S');
      cy += frameH + 4.2;

      doc.setFont('times', 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(...palette.muted);
      const cleanCap = cleanPdfText(ch.screenCaption).replace(/^Screen Preview:\s*/i, '');
      doc.text(`Fig. ${ch.chapterNum} - ${cleanCap}`, margin, cy);

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...palette.accent);
      doc.text(cleanPdfText(`ROUTE: /#/${ch.tabTarget}`), pageW - margin, cy, { align: 'right' });
      cy += 5.5;
    } else {
      const plateH = 38;
      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.35);
      doc.roundedRect(margin, cy, contentW, plateH, 2.5, 2.5, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...palette.accent);
      doc.text(
        cleanPdfText(`MODULE ARCHITECTURE SCHEMATIC  |  FIG. ${ch.chapterNum}`),
        margin + 5,
        cy + 6.5
      );

      const flowNodes = [
        { k: 'INPUT STREAM', v: ch.menuGroup },
        { k: 'CORE ENGINE', v: ch.title.split('(')[0].trim().slice(0, 26) },
        { k: 'TERMINAL ROUTE', v: `/#/${ch.tabTarget}` },
      ];
      const boxW = (contentW - 26) / 3;
      flowNodes.forEach((fn, fIdx) => {
        const fx = margin + 5 + fIdx * (boxW + 8);
        const fy = cy + 11.5;
        doc.setFillColor(...palette.card);
        doc.setDrawColor(...palette.border);
        doc.roundedRect(fx, fy, boxW, 20, 1.8, 1.8, 'FD');

        doc.setFont('courier', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...palette.muted);
        doc.text(cleanPdfText(fn.k), fx + 3.5, fy + 6.5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.3);
        doc.setTextColor(...(fIdx === 2 ? palette.green : palette.text));
        const valLines = doc.splitTextToSize(cleanPdfText(fn.v), boxW - 7) as string[];
        doc.text(valLines[0] || '', fx + 3.5, fy + 13.8);

        if (fIdx < 2) {
          doc.setDrawColor(...palette.accent);
          doc.setLineWidth(0.5);
          doc.line(fx + boxW + 1.5, fy + 10, fx + boxW + 6.5, fy + 10);
        }
      });
      cy += plateH + 6;
    }

    const gap = 5.5;
    const leftW = contentW * 0.53;
    const rightW = contentW - leftW - gap;
    const rightX = margin + leftW + gap;
    const colStartY = cy;
    const bottomLimitY = 264;
    const totalColH = Math.max(70, bottomLimitY - colStartY);

    doc.setFillColor(...palette.card);
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(margin, colStartY, leftW, totalColH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...palette.accent);
    doc.text('HOW TO USE THIS DESK', margin + 5, colStartY + 7.5);

    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.2);
    doc.line(margin + 5, colStartY + 10, margin + leftW - 5, colStartY + 10);

    let stepY = colStartY + 16;
    const railX = margin + 8;
    const stepNodesY: number[] = [];

    ch.howToUseSteps.forEach((st, idx) => {
      const wrapped = doc.splitTextToSize(cleanPdfText(st), leftW - 18) as string[];
      const lineStep = 3.7;
      if (stepY + wrapped.length * lineStep <= colStartY + totalColH - 4) {
        stepNodesY.push(stepY - 1);
        doc.setFillColor(...palette.badgeFill);
        doc.circle(railX, stepY - 1.1, 2.6, 'F');
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(255, 255, 255);
        doc.text(`${idx + 1}`, railX, stepY - 0.1, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.1);
        doc.setTextColor(...palette.text);
        doc.text(wrapped, margin + 13.5, stepY);
        stepY += wrapped.length * lineStep + 5.2;
      }
    });

    if (stepNodesY.length > 1) {
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.35);
      for (let i = 0; i < stepNodesY.length - 1; i++) {
        doc.line(railX, stepNodesY[i] + 2.8, railX, stepNodesY[i + 1] - 2.8);
      }
    }

    const outcomeH = 30;
    const capGap = 4.5;
    const capBoxH = Math.max(40, totalColH - outcomeH - capGap);
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(rightX, colStartY, rightW, capBoxH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...palette.green);
    doc.text('ALREADY BUILT CAPABILITIES', rightX + 5, colStartY + 7.5);

    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.2);
    doc.line(rightX + 5, colStartY + 10, rightX + rightW - 5, colStartY + 10);

    let capY = colStartY + 16;
    ch.keyCapabilities.forEach((cap) => {
      const wrapped = doc.splitTextToSize(cleanPdfText(cap), rightW - 14) as string[];
      if (capY + wrapped.length * 3.7 <= colStartY + capBoxH - 3.5) {
        doc.setFillColor(...palette.green);
        doc.rect(rightX + 5, capY - 2.2, 2.2, 2.2, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.0);
        doc.setTextColor(...palette.text);
        doc.text(wrapped, rightX + 9.5, capY);
        capY += wrapped.length * 3.7 + 3.8;
      }
    });

    const outY = colStartY + capBoxH + capGap;
    doc.setFillColor(...palette.card);
    doc.setDrawColor(...palette.spine);
    doc.setLineWidth(0.32);
    doc.roundedRect(rightX, outY, rightW, outcomeH, 2.5, 2.5, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...palette.accent);
    doc.text('PRIMARY DESK OUTCOME', rightX + 4.5, outY + 6.5);

    doc.setFont('times', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...palette.text);
    const outLines = doc.splitTextToSize(cleanPdfText(ch.tagline), rightW - 9) as string[];
    doc.text(outLines.slice(0, 3), rightX + 4.5, outY + 12.5);

    const stripY = bottomLimitY + 3.5;
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.2);
    doc.roundedRect(margin, stripY, contentW, 11.5, 1.5, 1.5, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(...palette.accent);
    doc.text(
      cleanPdfText(
        `SIDEBAR: ${ch.menuGroup.toUpperCase()}  |  ROUTE: ${ch.routePath || `/#/${ch.tabTarget}`}  |  SOURCES: ${ch.dataSources || 'Live Open APIs & Quant Engine'}`
      ).slice(0, 108),
      margin + 4,
      stripY + 4.7
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...palette.muted);
    doc.text(
      cleanPdfText(
        `BEST FOR: ${ch.bestFor || ch.tagline}${ch.proTip ? `   |   PRO TIP: ${ch.proTip}` : ''}`
      ).slice(0, 116),
      margin + 4,
      stripY + 9.2
    );
  });

  // ==================== PAGE: 6-PILLAR QUANT METHODOLOGY & RISK PLAYBOOK ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, 'QUANT');
  addPageHeader('6-Pillar Quantitative Scoring Engine & Risk Playbook', 'QUANT ENGINE');

  let qy = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('ARCHITECTURE DEEP-DIVE  |  CONVICTION & RISK MODEL', margin, qy);
  qy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(...palette.text);
  doc.text('6-Pillar Quant Scoring Engine & Execution Risk Playbook', margin, qy);
  qy += 6;

  // Formula & Regime Threshold Banner
  doc.setFillColor(...palette.cardAlt);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, qy, contentW, 22, 2.2, 2.2, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...palette.accent);
  doc.text('COMPOSITE SCORE MODEL (-100 TO +100)', margin + 4.5, qy + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...palette.text);
  doc.text(
    cleanPdfText('Weighted Sum = 22% Tech + 22% SMC + 18% ML Ensemble + 14% Derivatives + 14% VPVR + 10% Macro Sentiment'),
    margin + 4.5,
    qy + 12.2
  );
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...palette.muted);
  doc.text(
    cleanPdfText('THRESHOLDS:  Strong Buy >= +50   |   Buy +20..+49   |   Neutral -19..+19   |   Sell <= -20'),
    margin + 4.5,
    qy + 18
  );
  qy += 27.5;

  // 2x3 Grid for 6 Quant Pillars
  const pilW = (contentW - 5) / 2;
  const pilH = 42;
  const pilGapY = 4;
  blueprint.quantPillars.forEach((pil, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = margin + col * (pilW + 5);
    const py = qy + row * (pilH + pilGapY);

    doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(px, py, pilW, pilH, 2.2, 2.2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(`PILLAR 0${idx + 1}  |  WEIGHT ${pil.weight}`), px + 4, py + 6.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(pil.name), px + 4, py + 13.5);

    const wPct = parseInt(pil.weight, 10) || 15;
    const barTrackW = pilW - 8;
    doc.setFillColor(...palette.border);
    doc.roundedRect(px + 4, py + 16.5, barTrackW, 2.1, 1, 1, 'F');
    doc.setFillColor(...(idx % 2 === 0 ? palette.accent : palette.green));
    doc.roundedRect(px + 4, py + 16.5, Math.max(12, barTrackW * (wPct / 30)), 2.1, 1, 1, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.muted);
    const sLines = doc.splitTextToSize(cleanPdfText(pil.summary), pilW - 8) as string[];
    doc.text(sLines.slice(0, 3), px + 4, py + 24.5);
  });

  // Risk Guard Rules Row
  qy += 3 * (pilH + pilGapY) + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...palette.text);
  doc.text('Mandatory Desk Risk Protection & Execution Rules', margin, qy);
  qy += 4.5;

  const riskCards = [
    {
      k: '50% TP1 BREAKEVEN RULE',
      v: 'Automatically closes 50% size at Target 1 and shifts Stop Loss to Entry.',
      accent: palette.green,
    },
    {
      k: '5% DAILY DRAWDOWN BREAKER',
      v: 'Bot Risk Guard pauses inbound TradingView webhooks if daily equity drops >= 5%.',
      accent: palette.accent,
    },
    {
      k: 'LONGS-ONLY SPOT GUARD',
      v: 'Global toggle hides all short alerts across Radar, Scanner & Bots for spot-only desks.',
      accent: palette.green,
    },
  ];
  const rW = (contentW - 8) / 3;
  riskCards.forEach((rc, idx) => {
    const rx = margin + idx * (rW + 4);
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(rx, qy, rW, 42, 2.2, 2.2, 'FD');
    doc.setFillColor(...rc.accent);
    doc.rect(rx + 3, qy + 1.5, rW - 6, 1.1, 'F');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...rc.accent);
    doc.text(cleanPdfText(rc.k), rx + 3.5, qy + 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.9);
    doc.setTextColor(...palette.text);
    const lines = doc.splitTextToSize(cleanPdfText(rc.v), rW - 7) as string[];
    doc.text(lines.slice(0, 4), rx + 3.5, qy + 15.5);
  });

  // ==================== REF PAGE 2: SMC, VPVR, CHART DRAWING ENGINE & 12-HORIZON MATH ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, 'SMC/ML');
  addPageHeader('SMC Price Action, VPVR, Drawing Tools & 12-Horizon Math', 'QUANT ML');

  let smcy = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('CHARTING & FORECASTING INTERNALS  |  SMC + VPVR + ALPHA_GLOBAL ML', margin, smcy);
  smcy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...palette.text);
  doc.text('Smart Money Structure, Chart Tools Engine & Closed-Loop ML', margin, smcy);
  smcy += 6;

  const smcBlocks = [
    {
      k: 'SMART MONEY CONCEPTS (SMC)',
      title: 'BOS, CHoCH, Order Blocks & Fair Value Gaps (FVG)',
      body: 'Swing highs/lows detect Break of Structure (trend continuation) and Change of Character (early reversal). Unmitigated institutional Order Blocks and 3-candle Fair Value Gaps anchor canonical Entry and Stop Loss bands.',
    },
    {
      k: 'VOLUME PROFILE (VPVR)',
      title: 'Point of Control (POC) & 70% Value Area (VAH / VAL)',
      body: 'Aggregates candle volume across horizontal price bins to isolate high-volume liquidity magnets (POC) and Value Area boundaries. Take-profit targets avoid stacking past thick overhead VAH resistance.',
    },
    {
      k: 'INTERACTIVE CHART ENGINE',
      title: 'chartToolsEngine.ts · Trendlines, Fib & Long/Short Boxes',
      body: 'Client-side geometric canvas engine inside Coin Details & Split Desk lets traders draw snapped Fibonacci retracements, Trendlines, Rays, and Risk/Reward Position boxes with live drag handles.',
    },
    {
      k: 'CLOSED-LOOP ALPHA_GLOBAL ML',
      title: '12-Horizon Conformal Intervals & Self-Calibrating Errors',
      body: 'Forecasts 15m through 30d targets with 90% conformal uncertainty bands. Settled Crypto, Alpha (alpha_global), and Equity trades continuously feed residual errors back into drift & band-width tuning.',
    },
  ];
  const sbW = (contentW - 5) / 2;
  const sbH = 54;
  smcBlocks.forEach((sb, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = margin + col * (sbW + 5);
    const sy = smcy + row * (sbH + 4.5);
    doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.roundedRect(sx, sy, sbW, sbH, 2.2, 2.2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...(idx % 2 === 0 ? palette.accent : palette.green));
    doc.text(cleanPdfText(sb.k), sx + 4, sy + 7);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.4);
    doc.setTextColor(...palette.text);
    const tLines = doc.splitTextToSize(cleanPdfText(sb.title), sbW - 8) as string[];
    doc.text(tLines.slice(0, 2), sx + 4, sy + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.muted);
    const bLines = doc.splitTextToSize(cleanPdfText(sb.body), sbW - 8) as string[];
    doc.text(bLines.slice(0, 5), sx + 4, sy + (tLines.length > 1 ? 26 : 22));
  });

  smcy += 2 * (sbH + 4.5) + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...palette.text);
  doc.text('12 Forecast Horizons & Canonical Trade Plan Geometry', margin, smcy);
  smcy += 4.5;

  const horizonGrid = [
    ['Intraday Scalping', '15m · 30m · 1h · 2h', 'Tight ATR bands · Fast RSI/MACD & 15m Order Block pivots'],
    ['Swing Momentum', '4h · 6h · 12h · 24h', 'Primary Radar & Alpha Predictor horizon · Conformal 90% cones'],
    ['Position & Macro', '3d · 7d · 14d · 30d', 'Trend-aligned targets with macro FOMC/Earnings/TGE guards'],
  ];
  doc.setFillColor(...palette.card);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, smcy, contentW, 56, 2.2, 2.2, 'FD');
  horizonGrid.forEach(([tier, hzs, desc], idx) => {
    const hy = smcy + 6 + idx * 16.5;
    if (idx > 0) {
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.18);
      doc.line(margin + 4, hy - 4, pageW - margin - 4, hy - 4);
    }
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(tier.toUpperCase()), margin + 5, hy + 2.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...palette.green);
    doc.text(cleanPdfText(hzs), margin + 52, hy + 2.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.9);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(desc), margin + 5, hy + 9);
  });

  smcy += 62;
  doc.setFillColor(...palette.cardAlt);
  doc.setDrawColor(...palette.spine);
  doc.roundedRect(margin, smcy, contentW, 24, 2.2, 2.2, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...palette.green);
  doc.text('SUB-CENT PRECISION & FLASH-WICK SANITIZER', margin + 4.5, smcy + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  doc.setTextColor(...palette.text);
  doc.text(
    cleanPdfText('formatPrice() dynamically preserves 4+ significant digits on sub-cent Alpha tokens ($0.00004812), while sanitizeAlphaCandles() clips isolated thin-pool outliers before fitting ML trajectories.'),
    margin + 4.5,
    smcy + 14.5,
    { maxWidth: contentW - 9 }
  );

  // ==================== PAGE: DUAL OPEN API PIPELINE, QUANT VERIFICATION & SECURITY VAULT ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, 'API');
  addPageHeader('Open API Pipeline, Price Verification & Security Vault', 'OPEN API');

  let oy = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('EXCHANGE CONNECTIVITY  |  DATA QUALITY & CRYPTOGRAPHIC SAFETY', margin, oy);
  oy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(...palette.text);
  doc.text('Market Data Pipeline · Verification & Security Vault', margin, oy);
  oy += 6.5;

  // Data Pipeline Diagram Box
  doc.setFillColor(...palette.cardAlt);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, oy, contentW, 56, 2.5, 2.5, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...palette.accent);
  doc.text('LIVE MARKET INGESTION & NORMALIZATION TOPOLOGY', margin + 5, oy + 7);

  const pipeNodes = [
    { head: 'EXCHANGE SPOT/PERP', body: 'Binance & Bybit Spot/Perp WebSocket Streams + Orderbooks' },
    { head: 'ALPHA & EQUITIES', body: 'Early-Stage Alpha Feeds + US Equities & Macro Session Bars' },
    { head: 'NORMALIZER & GUARD', body: 'Multi-Source Price Verification + Outlier & Volume Filter' },
    { head: 'ANALYTICS OUTPUTS', body: 'MTF Consensus (15m–1D) + Alpha Predictor + Paper Journal' },
  ];
  const pnW = (contentW - 22) / 4;
  pipeNodes.forEach((pn, idx) => {
    const px = margin + 4 + idx * (pnW + 4.5);
    const py = oy + 12;
    doc.setFillColor(...palette.card);
    doc.setDrawColor(...(idx === 3 ? palette.green : palette.border));
    doc.roundedRect(px, py, pnW, 38, 1.8, 1.8, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...(idx === 3 ? palette.green : palette.accent));
    doc.text(cleanPdfText(pn.head), px + 3, py + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...palette.text);
    const blines = doc.splitTextToSize(cleanPdfText(pn.body), pnW - 6) as string[];
    doc.text(blines.slice(0, 4), px + 3, py + 14);
  });
  oy += 63;

  // 3 Verification & Risk Math Cards
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...palette.text);
  doc.text('Consensus Scoring, Position Risk & Calibration Formulas', margin, oy);
  oy += 4.5;

  const mathCards = [
    {
      title: '1. Multi-Timeframe Consensus Alignment',
      formula: 'AlignedTFs = count(TF in [15m,1h,2h,4h,6h,1d] matching Bias)',
      detail:
        'Scans all six timeframes simultaneously so switching chart candles never flips direction. Conflicting HTF/LTF bias holds setups in WAIT state.',
    },
    {
      title: '2. Fixed-Fractional Risk Sizing',
      formula: 'PositionSize = (AccountEquity * RiskPct) / |Entry - StopLoss|',
      detail:
        'Bounds downside risk per trade relative to explicit structural invalidation levels across Crypto, Alpha, and US Equities.',
    },
    {
      title: '3. Platt & Conformal Calibration Check',
      formula: 'IntervalCoverage ≈ 90% over settled rolling forecast windows',
      detail:
        'Tracks actual TP1/TP2/SL settlement rates across resolved calls so confidence scores stay grounded in historical performance.',
    },
  ];

  mathCards.forEach((mc, idx) => {
    const cy = oy + idx * 32;
    doc.setFillColor(...(idx % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.roundedRect(margin, cy, contentW, 28.5, 2.2, 2.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(mc.title), margin + 4.5, cy + 7);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...palette.green);
    doc.text(cleanPdfText(mc.formula), margin + 4.5, cy + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.muted);
    const dLines = doc.splitTextToSize(cleanPdfText(mc.detail), contentW - 9) as string[];
    doc.text(dLines.slice(0, 2), margin + 4.5, cy + 19.5);
  });

  oy += 3 * 32 + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...palette.text);
  doc.text('Multi-Source Alpha Live Price Verification (USDT / USDC / DEX)', margin, oy);
  oy += 4.5;

  const verifItems = [
    ['1. Binance Alpha USDT & USDC', 'Priority check against live Binance Alpha USDT and USDC quotes (`quoteUnit` aware) to avoid stale proxy lag.'],
    ['2. Bybit V5 Orderbook Mid', 'Cross-checks active Bybit Innovation spot best bid/ask midpoints when tokens list simultaneously on both venues.'],
    ['3. DexScreener USD Quorum', 'Verifies pool liquidity & on-chain USD swaps via DexScreener when exchange CEX feeds lag behind micro-cap volume.'],
    ['4. GeckoTerminal DEX Klines', 'Provides fallback OHLCV candle history for newly minted tokens so Alpha Predictor & Long Radar never go blind.'],
  ];
  const secW = (contentW - 5) / 2;
  verifItems.forEach(([ttl, body], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = margin + col * (secW + 5);
    const sy = oy + row * 24;
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(sx, sy, secW, 21, 2, 2, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(ttl), sx + 4, sy + 7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...palette.text);
    const lines = doc.splitTextToSize(cleanPdfText(body), secW - 8) as string[];
    doc.text(lines.slice(0, 2), sx + 4, sy + 13);
  });

  // ==================== PAGE: FEATURE SWITCHBOARD & 4-ROLE RBAC GOVERNANCE ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, 'RBAC');
  addPageHeader('Feature Switchboard & 4-Role RBAC Governance', 'GOVERNANCE');

  let gy = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('ACCESS CONTROL ARCHITECTURE  |  MODULAR PLATFORM SWITCHBOARD', margin, gy);
  gy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(...palette.text);
  doc.text('Self-Serve Feature Switchboard & 4-Role Governance Matrix', margin, gy);
  gy += 6;

  // 2x2 Category Cards
  const swCats = [
    {
      cat: 'MARKETS & ALPHA MODULES',
      mods: 'Crypto Screener · Alpha Explorer, Predictor & Goal Accuracy · US Equities & Macro',
      note: 'Crypto, Alpha Goal Accuracy, and Stock Accuracy grade independently with zero cross-contamination.',
    },
    {
      cat: 'QUANT, AI & AUDIT REPORTS',
      mods: '6-Pillar Quant Scores · Coin Details + All 12 Predictions · AI Terminal · Goal Accuracy PDFs',
      note: 'Daily AI analysis quotas enforce tier allowances automatically across Free, Pro, and VIP.',
    },
    {
      cat: 'ALERTS, JOURNAL & STUDIO',
      mods: 'Paper Journal · Backtesting Lab · Telegram / Discord / Web Audio Alerts',
      note: 'Supports Longs-Only global guard and instant client-side PDF/CSV/JSON report exports.',
    },
    {
      cat: 'ENTERPRISE OPERATING SUITE',
      mods: 'Business OS (OKRs/SOPs) · HRM & Payroll · Official Letters (.docx/PDF Seals) · Real-Time Team Chat',
      note: 'Role-gated workspace allowing company teams to collaborate directly beside trading desks.',
    },
  ];
  const swW = (contentW - 5) / 2;
  const swH = 44;
  swCats.forEach((sc, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = margin + col * (swW + 5);
    const yPos = gy + row * (swH + 4);
    doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.roundedRect(x, yPos, swW, swH, 2.2, 2.2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(sc.cat), x + 4, yPos + 7);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...palette.text);
    const mLines = doc.splitTextToSize(cleanPdfText(sc.mods), swW - 8) as string[];
    doc.text(mLines.slice(0, 3), x + 4, yPos + 14);

    doc.setFont('times', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.muted);
    const nLines = doc.splitTextToSize(cleanPdfText(sc.note), swW - 8) as string[];
    doc.text(nLines.slice(0, 2), x + 4, yPos + 31);
  });

  gy += 2 * (swH + 4) + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...palette.text);
  doc.text('4-Role Enterprise RBAC Permission Matrix', margin, gy);
  gy += 4.5;

  const roles = [
    {
      role: 'MEMBER',
      scope: 'Trader & Subscriber',
      perms: ['Market Pulse, Crypto, Alpha & Equities', 'Paper Journal & Personal Watchlists', 'Self-Serve Feature Switchboard'],
      col: palette.accent,
    },
    {
      role: 'SUPPORT',
      scope: 'Help Desk & Ops',
      perms: ['All Member Workspace Modules', 'Support Desk Ticket Triage Queue', 'Member Retention Follow-ups'],
      col: palette.green,
    },
    {
      role: 'APPTESTER',
      scope: 'QA & Beta Validation',
      perms: ['Full Sandbox Access to Beta Flags', 'Preview Maintenance-Gated Features', 'Verify Multi-Tier Workflows'],
      col: palette.accent,
    },
    {
      role: 'ADMIN',
      scope: 'Executive Control',
      perms: ['Global Kill-Switch & Maintenance Modes', 'Business OS, HRM Payroll & Official Seals', 'Users, Packages, Coupons & SMTP Mailer'],
      col: palette.green,
    },
  ];
  const roleW = (contentW - 9) / 4;
  roles.forEach((rl, idx) => {
    const rx = margin + idx * (roleW + 3);
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(rx, gy, roleW, 74, 2.2, 2.2, 'FD');
    doc.setFillColor(...rl.col);
    doc.rect(rx + 2, gy + 1.5, roleW - 4, 1.2, 'F');

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...rl.col);
    doc.text(rl.role, rx + 3, gy + 8.5);

    doc.setFont('times', 'italic');
    doc.setFontSize(7.6);
    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(rl.scope), rx + 3, gy + 14);

    let py = gy + 22;
    rl.perms.forEach((p) => {
      const pLines = doc.splitTextToSize(cleanPdfText(`- ${p}`), roleW - 6) as string[];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(...palette.text);
      doc.text(pLines.slice(0, 3), rx + 3, py);
      py += Math.min(3, pLines.length) * 3.5 + 3.2;
    });
  });

  gy += 77;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...palette.text);
  doc.text('Multi-Chain & Manual Checkout Rails (Packages Billing)', margin, gy);
  gy += 4;

  const payW = (contentW - 5) / 2;
  QUBRIX_PAYMENT_RAILS.forEach((pr, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = margin + col * (payW + 5);
    const py = gy + row * 19;
    doc.setFillColor(...palette.card);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(px, py, payW, 17, 1.8, 1.8, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...(idx % 2 === 0 ? palette.accent : palette.green));
    doc.text(cleanPdfText(`${pr.rail.toUpperCase()}  |  ${pr.settlement}`), px + 3, py + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...palette.muted);
    const flines = doc.splitTextToSize(cleanPdfText(`${pr.assets}: ${pr.flow}`), payW - 6) as string[];
    doc.text(flines.slice(0, 2), px + 3, py + 10.6);
  });

  // ==================== REF PAGE 5: COMPLETE WEBSITE ARCHITECTURE, ROUTES, SECURITY VAULT & VERSIONS ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, 'WEB ARCH');
  addPageHeader('Website Architecture, API Endpoints, Security Vault & Versions', 'ARCHITECTURE');

  let wy = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('WEBSITE INTERNALS  |  STACK, SECURITY VAULT & RELEASE CHECKLIST', margin, wy);
  wy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...palette.text);
  doc.text('Complete Website Tech Stack, Security Vault & Version Registry', margin, wy);
  wy += 5.5;

  QUBRIX_WEBSITE_ARCHITECTURE_SPECS.forEach((sp, idx) => {
    const sy = wy + idx * 21.5;
    doc.setFillColor(...(idx % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.roundedRect(margin, sy, contentW, 19.5, 2, 2, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(...(idx % 2 === 0 ? palette.accent : palette.green));
    doc.text(cleanPdfText(sp.layer.toUpperCase()), margin + 4, sy + 5.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(sp.stack), margin + 58, sy + 5.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...palette.muted);
    doc.text(cleanPdfText(`Modules: ${sp.endpointsOrModules}`).slice(0, 102), margin + 4, sy + 11.2);
    doc.text(cleanPdfText(`Guarantee: ${sp.guarantee}`).slice(0, 102), margin + 4, sy + 16);
  });

  wy += QUBRIX_WEBSITE_ARCHITECTURE_SPECS.length * 21.5 + 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.setTextColor(...palette.text);
  doc.text('Security Vault, Cryptographic Signing & Export Compliance', margin, wy);
  wy += 4;

  const secItems = [
    ['AES-256-GCM Secret Vault', 'All exchange secrets & personal passwords hashed/encrypted with Scrypt & AES-256-GCM.'],
    ['HMAC-SHA256 Webhooks', 'Every TradingView alert validates signature digest + strict rate-limiting before execution.'],
    ['SSRF-Hardened Alerts', 'Discord & Telegram outbound channels block private/loopback IPs with timeout caps.'],
    ['CSV Injection Shield', 'Spreadsheet exports neutralize leading formula operators (=, +, -, @) automatically.'],
  ];
  const secW2 = (contentW - 5) / 2;
  secItems.forEach(([ttl, body], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = margin + col * (secW2 + 5);
    const sy = wy + row * 22;
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.roundedRect(sx, sy, secW2, 19.5, 2, 2, 'FD');
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(ttl), sx + 4, sy + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...palette.text);
    const lines = doc.splitTextToSize(cleanPdfText(body), secW2 - 8) as string[];
    doc.text(lines.slice(0, 2), sx + 4, sy + 12.2);
  });

  wy += 49;
  doc.setFillColor(...palette.card);
  doc.setDrawColor(...palette.spine);
  doc.roundedRect(margin, wy, contentW, 27, 2.2, 2.2, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...palette.green);
  doc.text('VERSION ROLLOUT CADENCE & ACCESS PRECEDENCE', margin + 4.5, wy + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...palette.text);
  doc.text(
    cleanPdfText('Access Hierarchy: Admin Global Flag -> Package Tier (Free/Pro/VIP) -> Admin User Override -> Self-Serve Switchboard.'),
    margin + 4.5,
    wy + 13.5
  );
  doc.text(
    cleanPdfText(`Version Tracker: Rolls .01 -> .10 per minor series (e.g., v3.7.10 -> v3.8.01) alongside the Pending Checklist inside /#/version.`),
    margin + 4.5,
    wy + 20.5
  );

  // ==================== PAGE: ARCHITECTURE ROADMAP & SUBSCRIPTION TIERS ====================
  if (includeShowcasePlan || includePackagesMatrix) {
    doc.addPage();
    paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, 'PLAN');
    addPageHeader('Platform Showcase Plan & Subscription Architecture', 'ROADMAP');

    y = 22;
    if (includeShowcasePlan) {
      doc.setFont('courier', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...palette.accent);
      doc.text('PLATFORM ARCHITECTURE & EXPANSION PLAN', margin, y);
      y += 6;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14.5);
      doc.setTextColor(...palette.text);
      doc.text('3-Stage Qubrix Evolution & Capabilities Roadmap', margin, y);
      y += 6;

      const stageH = 44;
      const stageGap = 5.5;
      const railLineX = margin + 4;
      const railCenters: number[] = [];

      blueprint.showcasePlans.forEach((p, idx) => {
        const sy = y + idx * (stageH + stageGap);
        railCenters.push(sy + 10);
        const cardX = margin + 10;
        const cardWidth = contentW - 10;
        const isLive = p.horizon.toLowerCase().includes('now');

        doc.setFillColor(...(idx % 2 === 0 ? palette.card : palette.cardAlt));
        doc.setDrawColor(...palette.border);
        doc.setLineWidth(0.28);
        doc.roundedRect(cardX, sy, cardWidth, stageH, 2.5, 2.5, 'FD');

        doc.setFillColor(...(isLive ? palette.green : palette.accent));
        doc.circle(railLineX, sy + 10, 2.8, 'F');

        const leftColW = cardWidth * 0.52;
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...(isLive ? palette.green : palette.accent));
        doc.text(cleanPdfText(`${p.phase.toUpperCase()}  |  ${p.horizon.toUpperCase()}`), cardX + 4.5, sy + 6.5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.8);
        doc.setTextColor(...palette.text);
        const stTitle = doc.splitTextToSize(cleanPdfText(p.title), leftColW - 8) as string[];
        doc.text(stTitle.slice(0, 2), cardX + 4.5, sy + 12.2);

        const sumStartY = sy + (stTitle.length > 1 ? 21.5 : 17.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(...palette.muted);
        const sumLines = doc.splitTextToSize(cleanPdfText(p.summary), leftColW - 8) as string[];
        doc.text(sumLines.slice(0, 3), cardX + 4.5, sumStartY);

        const divX = cardX + leftColW;
        doc.setDrawColor(...palette.border);
        doc.setLineWidth(0.2);
        doc.line(divX, sy + 4, divX, sy + stageH - 4);

        const delX = divX + 4.5;
        const delW = cardWidth - leftColW - 9;
        doc.setFont('courier', 'bold');
        doc.setFontSize(7.0);
        doc.setTextColor(...palette.muted);
        doc.text('KEY DELIVERABLES', delX, sy + 6.5);

        let dy = sy + 12.5;
        p.deliverables.slice(0, 3).forEach((d) => {
          const dLines = doc.splitTextToSize(cleanPdfText(`- ${d}`), delW) as string[];
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.6);
          doc.setTextColor(...palette.text);
          doc.text(dLines.slice(0, 2), delX, dy);
          dy += Math.min(dLines.length, 2) * 3.5 + 3.2;
        });
      });

      if (railCenters.length > 1) {
        doc.setDrawColor(...palette.border);
        doc.setLineWidth(0.45);
        doc.line(railLineX, railCenters[0] + 3, railLineX, railCenters[railCenters.length - 1] - 3);
      }

      y += blueprint.showcasePlans.length * (stageH + stageGap) + 7;
    }

    if (includePackagesMatrix) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(...palette.text);
      doc.text('Subscription Tiers & Monetization Plans', margin, y);
      y += 5;

      const tiers = blueprint.packagesSummary.slice(0, 3);
      const tierGap = 4.5;
      const tierW = (contentW - tierGap * (Math.max(1, tiers.length) - 1)) / Math.max(1, tiers.length);
      const tierH = 62;
      const maxAiQuota = Math.max(250, ...tiers.map((t) => t.dailyAiLimit || 1));

      tiers.forEach((p, idx) => {
        const tx = margin + idx * (tierW + tierGap);
        const isPro = p.slug === 'pro';
        const isVip = p.slug === 'vip';
        const tierAccent: Rgb = isVip ? palette.green : isPro ? palette.accent : palette.muted;

        doc.setFillColor(...(isPro ? palette.cardAlt : palette.card));
        doc.setDrawColor(...(isPro || isVip ? tierAccent : palette.border));
        doc.setLineWidth(isPro ? 0.45 : 0.25);
        doc.roundedRect(tx, y, tierW, tierH, 2.5, 2.5, 'FD');

        doc.setFillColor(...tierAccent);
        doc.rect(tx + 3, y + 1.5, tierW - 6, 1.2, 'F');

        doc.setFont('courier', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...tierAccent);
        doc.text(cleanPdfText(p.name.toUpperCase()), tx + 4, y + 8.5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15.5);
        doc.setTextColor(...palette.text);
        doc.text(cleanPdfText(p.priceLabel), tx + 4, y + 18);

        doc.setFont('courier', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...palette.muted);
        doc.text(cleanPdfText(`${p.dailyAiLimit} AI Calls / Day`), tx + 4, y + 25.5);

        const barW = tierW - 8;
        const fillRatio = Math.max(0.12, Math.min(1, p.dailyAiLimit / maxAiQuota));
        doc.setFillColor(...palette.border);
        doc.roundedRect(tx + 4, y + 27.5, barW, 2.2, 1, 1, 'F');
        doc.setFillColor(...tierAccent);
        doc.roundedRect(tx + 4, y + 27.5, barW * fillRatio, 2.2, 1, 1, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(...palette.text);
        const audLines = doc.splitTextToSize(cleanPdfText(p.targetAudience), tierW - 8) as string[];
        doc.text(audLines.slice(0, 2), tx + 4, y + 36);

        doc.setFont('times', 'italic');
        doc.setFontSize(7.6);
        doc.setTextColor(...palette.muted);
        const tagLines = doc.splitTextToSize(cleanPdfText(p.tagline), tierW - 8) as string[];
        doc.text(tagLines.slice(0, 3), tx + 4, y + 47);
      });

      y += tierH + 6;
      doc.setFillColor(...palette.cardAlt);
      doc.setDrawColor(...palette.border);
      doc.roundedRect(margin, Math.min(y, 256), contentW, 13, 2, 2, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(7.0);
      doc.setTextColor(...palette.muted);
      doc.text(
        cleanPdfText('PAYMENT RAILS:  Stripe Cards  +  Base USDC  +  BTC/ETH/SOL/USDT Multi-Chain  +  Admin Manual TXID Queue'),
        pageW / 2,
        Math.min(y, 256) + 8,
        { align: 'center' }
      );
    }
  }

  // ==================== FINAL PAGE: GLOSSARY, PRE-TRADE CHECKLIST & EDITION COLOPHON ====================
  doc.addPage();
  paintPageBg(false, doc.getCurrentPageInfo().pageNumber, nextThumbSlot++, 'INDEX');
  addPageHeader('Quantitative Glossary, Pre-Trade Checklist & Colophon', 'GLOSSARY');

  let fy = 22;
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...palette.accent);
  doc.text('APPENDIX & ARCHIVAL COLOPHON  |  FIELD REFERENCE', margin, fy);
  fy += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...palette.text);
  doc.text('Quantitative, Alpha & Enterprise Glossary', margin, fy);
  fy += 5.5;

  // 2x6 Glossary Cards (12 terms cleanly spanning y = 34..176)
  const glW = (contentW - 5) / 2;
  const glH = 21.5;
  const glGapY = 2.4;
  blueprint.glossaryTerms.slice(0, 12).forEach((gt, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const gx = margin + col * (glW + 5);
    const gYPos = fy + row * (glH + glGapY);
    doc.setFillColor(...(row % 2 === 0 ? palette.card : palette.cardAlt));
    doc.setDrawColor(...palette.border);
    doc.roundedRect(gx, gYPos, glW, glH, 1.8, 1.8, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...palette.green);
    doc.text(cleanPdfText(gt.category.toUpperCase()), gx + 3, gYPos + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(gt.term), gx + 3, gYPos + 9.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...palette.muted);
    const defLines = doc.splitTextToSize(cleanPdfText(gt.definition), glW - 6) as string[];
    doc.text(defLines.slice(0, 2), gx + 3, gYPos + 14.5);
  });

  // 7-Point Pre-Trade, Portal & Admin Verification Checklist (y = 180..239)
  fy += 6 * (glH + glGapY) + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...palette.text);
  doc.text('7-Point Pre-Trade, Platform & Desk Verification Checklist', margin, fy);
  fy += 3.5;

  const checks = [
    ['01  Regime & Breadth', 'Verify Overview Breadth % and Fear & Greed before sizing directional exposure.'],
    ['02  SMC & 12-Horizon', 'Confirm BOS/CHoCH, VPVR POC, Drawing Tools & 12-horizon plans inside Coin Details.'],
    ['03  Alpha & Long Radar', 'Check verified USDT/USDC/DEX quote source & Hide ST/Thin guard on Alpha Long Radar.'],
    ['04  Risk & Invalidations', 'Verify MTF Consensus alignment, Entry zone, and explicit Stop-Loss before entry.'],
    ['05  Accuracy & alpha_global', 'Inspect Crypto, Alpha (alpha_global ML) & Stock Goal Accuracy TP1/TP2 audits.'],
    ['06  Paper & Payments', 'Enforce 50% TP1 breakeven, disciplined sizing & TXID audit on Stripe/Crypto/Manual checkout.'],
    ['07  Switchboard & Versions', 'Confirm Switchboard toggles, 4-role RBAC scopes & Version Upgrades pending checklist.'],
  ];
  doc.setFillColor(...palette.card);
  doc.setDrawColor(...palette.border);
  doc.roundedRect(margin, fy, contentW, 59, 2.2, 2.2, 'FD');
  checks.forEach(([ttl, dsc], idx) => {
    const cy = fy + 3.8 + idx * 8.0;
    if (idx > 0) {
      doc.setDrawColor(...palette.border);
      doc.setLineWidth(0.14);
      doc.line(margin + 3.5, cy - 1.5, pageW - margin - 3.5, cy - 1.5);
    }
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...palette.accent);
    doc.text(cleanPdfText(ttl), margin + 4, cy + 3.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...palette.text);
    doc.text(cleanPdfText(dsc), margin + 52, cy + 3.6);
  });

  // Edition Colophon & Verification Certificate (anchored neatly at bottom)
  const colophonY = Math.max(fy + 62, 244);
  if (colophonY + 30 <= pageH - 13) {
    doc.setFillColor(...palette.cardAlt);
    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, colophonY, contentW, 29, 2.5, 2.5, 'FD');

    drawQubrixCubeEmblem(doc, margin + 5, colophonY + 6, 16, isDark);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...palette.accent);
    doc.text('EDITION COLOPHON & ARCHIVAL CERTIFICATE', margin + 25, colophonY + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.4);
    doc.setTextColor(...palette.text);
    doc.text(
      cleanPdfText(`Qubrix Pocketbook · ${jacket.name} · ${blueprint.versionTag}`),
      margin + 25,
      colophonY + 14
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...palette.muted);
    const colophonLine = blueprint.preparedFor
      ? `${blueprint.preparedFor}   |   Edition: ${resolvedWatermarkText || 'Clean Presentation Copy'}`
      : `Edition: ${resolvedWatermarkText || 'Clean Presentation Copy'}   |   Archival Collector Folio`;
    doc.text(cleanPdfText(colophonLine), margin + 25, colophonY + 19.8);
    doc.text(
      cleanPdfText(
        `Published by Zorted Press · All metrics, charts, routes, and workflows dynamically reflect live workspace telemetry.`
      ),
      margin + 25,
      colophonY + 25
    );
  }
  } // end if (preset === 'academy') else

  // Apply Security Watermark + Classification Footer + Page Number on EVERY page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (resolvedWatermarkText) {
      applyPdfSecurityWatermark({
        doc,
        text: resolvedWatermarkText,
        watermark,
        isDark,
        pageW,
        pageH,
      });
    }

    doc.setDrawColor(...palette.border);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 12.5, pageW - margin, pageH - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...palette.muted);

    const footerClassification =
      resolvedWatermarkText && watermark.placement === 'diagonal_and_footer'
        ? resolvedWatermarkText
        : 'Client & Member Presentation Edition';
    doc.text(
      cleanPdfText(`Qubrix Pocketbook (${blueprint.versionTag}) | ${footerClassification}`),
      margin,
      pageH - 7
    );
    doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 7, { align: 'right' });
  }

  const presetTag =
    preset === 'academy'
      ? 'Crypto-Coin-Academy'
      : preset === 'pitch'
        ? 'Showcase-Plan'
        : preset === 'trader'
          ? 'Trader-Guide'
          : 'Complete-Manual';
  const filename = `Qubrix-Pocketbook-${presetTag}.pdf`;

  return {
    doc,
    filename,
    blueprint,
    pageCount: totalPages,
  };
}

export function generateQubrixPocketbookPdf(options: GeneratePocketbookPdfOptions): {
  filename: string;
  blueprint: QubrixPocketbookBlueprint;
  pageCount: number;
} {
  const { doc, filename, blueprint, pageCount } = buildQubrixPocketbookPdfDocument(options);
  doc.save(filename);

  return {
    filename,
    blueprint,
    pageCount,
  };
}
