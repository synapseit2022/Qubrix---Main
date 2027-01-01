import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Image as ImageIcon, Link2, Send, TrendingUp, X } from 'lucide-react';
import { Candle } from '../types/quant.ts';
import { formatPct, formatPrice } from '../utils/format.ts';
import { buildAnnouncementRef, calculateLockedCallReturnPct } from '../utils/callReturnMath.ts';
import {
  buildTelegramPredictionMessage,
  copyTextSafely,
  TelegramPredictionHorizonItem,
} from '../utils/exportGraphPng.ts';

export type ShareCardKind = 'initial_announcement' | 'tp_achievement' | 'accuracy_proof';

export interface ShareTradeCardData {
  mode?: 'setup' | 'accuracy';
  cardKind?: ShareCardKind;
  symbol: string;
  assetClass: 'crypto' | 'stock' | 'alpha';
  side: 'LONG' | 'SHORT' | 'WAIT';
  entryPrice: number;
  tp1: number | null;
  tp2?: number | null;
  stopLoss: number | null;
  rr?: number | null;
  alignmentText?: string;
  headline?: string;
  horizon?: string;
  timeframe?: string;
  predictedPrice?: number | null;
  settledPrice?: number | null;
  marketPrice?: number | null;
  returnPct?: number | null;
  progressToGoalPct?: number | null;
  status?: string;
  candles?: Candle[];
  sparkline?: number[];
  announcementRef?: string | null;
  announcedAt?: string | null;
  achievedAt?: string | null;
  predictions?: TelegramPredictionHorizonItem[];
  predictionSource?: string;
  signalLabel?: string;
  signalScore?: number | null;
}

interface ShareTradeCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: ShareTradeCardData | null;
}

interface StoredAnnouncementEntry {
  ref: string;
  symbol: string;
  assetClass: string;
  side: string;
  entryPrice: number;
  tp1: number | null;
  tp2: number | null;
  stopLoss: number | null;
  announcedAt: string;
}

type HitVerdictKind = 'tp2_hit' | 'tp1_hit' | 'dir_hit' | 'stop_hit' | 'pending';

interface ResolvedCardMeta {
  cardKind: ShareCardKind;
  stored: StoredAnnouncementEntry | null;
  refId: string;
  announcedAt: string;
  marketOrHitPrice: number;
  lockedReturn: number | null;
  isTp2: boolean;
  hitVerdict: HitVerdictKind;
  hitHeadline: string;
  hitSubline: string;
  hitColor: string;
  hitBg: string;
  gapPct: number | null;
}

const ANNOUNCEMENT_STORE_KEY = 'qubrix_announcement_refs_v1';

function readStoredAnnouncements(): Record<string, StoredAnnouncementEntry> {
  try {
    const raw = localStorage.getItem(ANNOUNCEMENT_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAnnouncementRecord(entry: StoredAnnouncementEntry) {
  try {
    const store = readStoredAnnouncements();
    const key = `${entry.assetClass}:${entry.symbol.toUpperCase()}`;
    store[key] = entry;
    localStorage.setItem(ANNOUNCEMENT_STORE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota failures
  }
}

function lookupStoredAnnouncement(
  symbol: string,
  assetClass: string
): StoredAnnouncementEntry | null {
  const store = readStoredAnnouncements();
  return store[`${assetClass}:${symbol.toUpperCase()}`] ?? null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitCardFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: string | number,
  family: string,
  maxPx: number,
  minPx: number,
  maxWidth: number
): number {
  let sz = maxPx;
  while (sz > minPx) {
    ctx.font = `${weight} ${sz}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return sz;
    sz -= 1;
  }
  ctx.font = `${weight} ${minPx}px ${family}`;
  return minPx;
}

function truncateCardText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = String(text || '').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out.length > 2 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out ? `${out}…` : '';
}

function resolveEffectiveCardKind(data: ShareTradeCardData): ShareCardKind {
  if (data.cardKind) return data.cardKind;
  const st = String(data.status || '').toUpperCase();
  if (
    st.includes('STRETCH') ||
    st.includes('GOAL HIT') ||
    st.includes('GOAL_HIT') ||
    st.includes('TP1') ||
    st.includes('TP2')
  ) {
    return 'tp_achievement';
  }
  if (data.mode === 'setup' || st.includes('PENDING') || st.includes('LIVE') || !st) {
    return 'initial_announcement';
  }
  return 'accuracy_proof';
}

function resolveHitVerdict(data: ShareTradeCardData, cardKind: ShareCardKind): ResolvedCardMeta {
  const stored = lookupStoredAnnouncement(data.symbol, data.assetClass);
  const refId =
    data.announcementRef ||
    stored?.ref ||
    buildAnnouncementRef(data.symbol, data.announcedAt || stored?.announcedAt || new Date());
  const announcedAt = data.announcedAt || stored?.announcedAt || new Date().toISOString();
  const st = String(data.status || '').toUpperCase();

  const isTp2 = st.includes('STRETCH') || st.includes('TP2');
  const isTp1 =
    !isTp2 &&
    (st.includes('GOAL HIT') ||
      st.includes('GOAL_HIT') ||
      st.includes('TP1') ||
      (cardKind === 'tp_achievement' && !st));
  const isStop = st.includes('STOP') || st.includes('SL') || st.includes('MISS');
  const isDir = !isTp2 && !isTp1 && !isStop && st.includes('DIR');

  const fallbackTargetPrice = isTp2
    ? (data.tp2 ?? data.tp1 ?? data.entryPrice)
    : isTp1
      ? (data.tp1 ?? data.entryPrice)
      : isStop
        ? (data.stopLoss ?? data.entryPrice)
        : data.entryPrice;

  const marketOrHitPrice =
    (data.settledPrice != null && data.settledPrice > 0 ? data.settledPrice : null) ??
    (data.marketPrice != null && data.marketPrice > 0 ? data.marketPrice : null) ??
    fallbackTargetPrice;

  const sideForReturn = data.side === 'SHORT' ? 'SHORT' : 'LONG';
  const lockedReturn =
    data.returnPct ??
    (isTp2 || isTp1 || isStop || isDir
      ? calculateLockedCallReturnPct(data.entryPrice, marketOrHitPrice, sideForReturn)
      : null);

  const primaryGoal = data.tp1 ?? data.predictedPrice ?? null;
  let gapPct: number | null = null;
  if (primaryGoal && primaryGoal > 0 && marketOrHitPrice > 0) {
    if (data.side === 'SHORT') {
      gapPct = ((marketOrHitPrice - primaryGoal) / marketOrHitPrice) * 100;
    } else {
      gapPct = ((primaryGoal - marketOrHitPrice) / marketOrHitPrice) * 100;
    }
  }

  if (isTp2) {
    return {
      cardKind,
      stored,
      refId,
      announcedAt,
      marketOrHitPrice,
      lockedReturn,
      isTp2: true,
      hitVerdict: 'tp2_hit',
      hitHeadline: 'PRICE HIT MARKET · TP2 ACHIEVED ✓',
      hitSubline: `Market reached ${formatPrice(marketOrHitPrice)} vs Entry ${formatPrice(data.entryPrice)}`,
      hitColor: '#10B981',
      hitBg: 'rgba(16, 185, 129, 0.16)',
      gapPct: 0,
    };
  }

  if (isTp1) {
    return {
      cardKind,
      stored,
      refId,
      announcedAt,
      marketOrHitPrice,
      lockedReturn,
      isTp2: false,
      hitVerdict: 'tp1_hit',
      hitHeadline: 'PRICE HIT MARKET · TP1 REACHED ✓',
      hitSubline: `Market hit TP1 target @ ${formatPrice(marketOrHitPrice)}`,
      hitColor: '#34D399',
      hitBg: 'rgba(16, 185, 129, 0.15)',
      gapPct: 0,
    };
  }

  if (isDir) {
    return {
      cardKind,
      stored,
      refId,
      announcedAt,
      marketOrHitPrice,
      lockedReturn,
      isTp2: false,
      hitVerdict: 'dir_hit',
      hitHeadline: 'DIRECTION HIT MARKET · SETTLED ✓',
      hitSubline: `Settled ${formatPrice(marketOrHitPrice)} · TP1 ${primaryGoal ? formatPrice(primaryGoal) : '—'} not hit`,
      hitColor: '#38BDF8',
      hitBg: 'rgba(56, 189, 248, 0.15)',
      gapPct,
    };
  }

  if (isStop) {
    return {
      cardKind,
      stored,
      refId,
      announcedAt,
      marketOrHitPrice,
      lockedReturn,
      isTp2: false,
      hitVerdict: 'stop_hit',
      hitHeadline: st.includes('STOP')
        ? 'TARGET NOT HIT · STOP LOSS TRIGGERED ✕'
        : 'TARGET NOT HIT · EXPIRED / MISSED ✕',
      hitSubline: `Market settled @ ${formatPrice(marketOrHitPrice)} before TP1 ${primaryGoal ? formatPrice(primaryGoal) : ''}`,
      hitColor: '#FB7185',
      hitBg: 'rgba(244, 63, 94, 0.15)',
      gapPct,
    };
  }

  const progressText =
    data.progressToGoalPct != null ? `${data.progressToGoalPct}% to TP1` : 'Tracking Live Market';
  const gapText =
    gapPct != null && Number.isFinite(gapPct)
      ? gapPct <= 0
        ? 'At / Beyond Target Zone'
        : `${gapPct.toFixed(2)}% away from TP1`
      : 'Monitoring Target';

  return {
    cardKind,
    stored,
    refId,
    announcedAt,
    marketOrHitPrice,
    lockedReturn,
    isTp2: false,
    hitVerdict: 'pending',
    hitHeadline: 'NOT HIT YET · TRACKING MARKET',
    hitSubline: `${progressText} · ${gapText}`,
    hitColor: '#F59E0B',
    hitBg: 'rgba(245, 158, 11, 0.15)',
    gapPct,
  };
}

function formatUtcTimestamp(ts?: string | null): string {
  const d = ts ? new Date(ts) : new Date();
  const valid = Number.isFinite(d.getTime()) ? d : new Date();
  return valid.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function buildUnifiedSeries(data: ShareTradeCardData, meta: ResolvedCardMeta): number[] {
  const base = data.entryPrice > 0 ? data.entryPrice : 100;
  const target = meta.marketOrHitPrice > 0 ? meta.marketOrHitPrice : base;
  const steps = 26;
  const out: number[] = [];
  const delta = target - base;
  const amp = Math.max(Math.abs(delta) * 0.18, base * 0.008);
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const wave = Math.sin(t * Math.PI * 3.2) * amp * Math.sin(t * Math.PI);
    out.push(Math.max(base * 0.15, base + delta * t + wave));
  }
  out[0] = base;
  out[steps - 1] = target;
  return out;
}

function drawUnifiedPriceChart(
  ctx: CanvasRenderingContext2D,
  data: ShareTradeCardData,
  meta: ResolvedCardMeta,
  x: number,
  y: number,
  w: number,
  h: number
) {
  // Chart container
  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = '#070B12';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Chart header bar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  drawRoundedRect(ctx, x + 1, y + 1, w - 2, 36, 13);
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  const tfText = (data.timeframe || data.horizon || '1H').toUpperCase();
  ctx.fillText(`PRICE GRAPH · ${tfText} MARKET VS TARGET`, x + 16, y + 23);

  // Market-hit status pill inside graph header
  const graphStatusText =
    meta.hitVerdict === 'tp2_hit'
      ? 'MARKET HIT TP2 ✓'
      : meta.hitVerdict === 'tp1_hit'
        ? 'MARKET HIT TP1 ✓'
        : meta.hitVerdict === 'dir_hit'
          ? 'DIRECTION HIT ✓'
          : meta.hitVerdict === 'stop_hit'
            ? 'NOT HIT · STOP ✕'
            : 'LIVE TRACKING';
  ctx.fillStyle = meta.hitColor;
  ctx.textAlign = 'right';
  ctx.fillText(graphStatusText, x + w - 16, y + 23);
  ctx.textAlign = 'left';

  const padLeft = x + 16;
  const padRight = x + w - 134;
  const padTop = y + 52;
  const padBottom = y + h - 24;
  const plotW = Math.max(100, padRight - padLeft);
  const plotH = Math.max(90, padBottom - padTop);

  const candles = (data.candles ?? []).filter(
    (c) =>
      Number.isFinite(c.open) &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low) &&
      Number.isFinite(c.close) &&
      c.close > 0
  );
  const spark = (data.sparkline ?? []).filter((v) => Number.isFinite(v) && v > 0);
  const trajectorySeries = spark.length >= 4 ? spark : buildUnifiedSeries(data, meta);

  let minP = Infinity;
  let maxP = -Infinity;
  if (candles.length >= 4) {
    for (const c of candles.slice(-52)) {
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
    }
  } else {
    for (const p of trajectorySeries) {
      if (p < minP) minP = p;
      if (p > maxP) maxP = p;
    }
  }

  const keyLevels: Array<{ label: string; price: number; color: string; dash: number[] }> = [];
  if (data.tp2 != null && data.tp2 > 0) {
    keyLevels.push({ label: 'TP2', price: data.tp2, color: '#6EE7B7', dash: [4, 4] });
  }
  if (data.tp1 != null && data.tp1 > 0) {
    keyLevels.push({ label: 'TP1', price: data.tp1, color: '#10B981', dash: [6, 4] });
  }
  if (data.entryPrice > 0) {
    keyLevels.push({ label: 'ENTRY', price: data.entryPrice, color: '#38BDF8', dash: [3, 3] });
  }
  if (meta.marketOrHitPrice > 0) {
    keyLevels.push({
      label:
        meta.hitVerdict === 'tp1_hit' || meta.hitVerdict === 'tp2_hit' || meta.hitVerdict === 'stop_hit'
          ? 'HIT'
          : 'MKT',
      price: meta.marketOrHitPrice,
      color: '#FBBF24',
      dash: [2, 2],
    });
  }
  if (data.stopLoss != null && data.stopLoss > 0) {
    keyLevels.push({ label: 'SL', price: data.stopLoss, color: '#FB7185', dash: [5, 4] });
  }

  for (const lvl of keyLevels) {
    if (lvl.price < minP) minP = lvl.price;
    if (lvl.price > maxP) maxP = lvl.price;
  }

  if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP <= minP) {
    minP = data.entryPrice * 0.96;
    maxP = data.entryPrice * 1.04;
  }

  const span = Math.max(maxP - minP, maxP * 0.005, 1e-10);
  const yMin = minP - span * 0.1;
  const yMax = maxP + span * 0.1;
  const yFor = (p: number) => padTop + ((yMax - p) / Math.max(yMax - yMin, 1e-10)) * plotH;

  // Grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let g = 0; g <= 4; g++) {
    const gy = padTop + (g / 4) * plotH;
    ctx.beginPath();
    ctx.moveTo(padLeft, gy);
    ctx.lineTo(padRight, gy);
    ctx.stroke();
  }

  // Draw candlesticks OR trajectory line + market-hit endpoint beacon
  if (candles.length >= 4) {
    const slice = candles.slice(-50);
    const slotW = plotW / slice.length;
    const bodyW = Math.max(3, Math.min(9, slotW * 0.62));

    ctx.beginPath();
    slice.forEach((c, idx) => {
      const cx = padLeft + idx * slotW + slotW / 2;
      const cy = yFor(c.close);
      if (idx === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.lineTo(padLeft + (slice.length - 1) * slotW + slotW / 2, padBottom);
    ctx.lineTo(padLeft + slotW / 2, padBottom);
    ctx.closePath();
    const areaGrad = ctx.createLinearGradient(0, padTop, 0, padBottom);
    areaGrad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
    areaGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
    ctx.fillStyle = areaGrad;
    ctx.fill();

    slice.forEach((c, idx) => {
      const cx = padLeft + idx * slotW + slotW / 2;
      const up = c.close >= c.open;
      const col = up ? '#10B981' : '#F43F5E';
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, yFor(c.high));
      ctx.lineTo(cx, yFor(c.low));
      ctx.stroke();

      const topY = Math.min(yFor(c.open), yFor(c.close));
      const barH = Math.max(2, Math.abs(yFor(c.close) - yFor(c.open)));
      ctx.fillStyle = col;
      ctx.fillRect(cx - bodyW / 2, topY, bodyW, barH);
    });

    ctx.beginPath();
    slice.forEach((c, idx) => {
      const cx = padLeft + idx * slotW + slotW / 2;
      const cy = yFor(c.close);
      if (idx === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else {
    const pts = trajectorySeries;
    const stepX = plotW / Math.max(1, pts.length - 1);
    const isPositivePath =
      meta.hitVerdict === 'tp1_hit' ||
      meta.hitVerdict === 'tp2_hit' ||
      meta.hitVerdict === 'dir_hit' ||
      (meta.hitVerdict === 'pending' && data.side === 'LONG');
    const lineCol =
      meta.hitVerdict === 'stop_hit' ? '#F43F5E' : isPositivePath ? '#10B981' : '#38BDF8';

    ctx.beginPath();
    pts.forEach((p, idx) => {
      const px = padLeft + idx * stepX;
      const py = yFor(p);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.lineTo(padLeft + (pts.length - 1) * stepX, padBottom);
    ctx.lineTo(padLeft, padBottom);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padTop, 0, padBottom);
    grad.addColorStop(
      0,
      meta.hitVerdict === 'stop_hit'
        ? 'rgba(244, 63, 94, 0.24)'
        : isPositivePath
          ? 'rgba(16, 185, 129, 0.25)'
          : 'rgba(56, 189, 248, 0.24)'
    );
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    pts.forEach((p, idx) => {
      const px = padLeft + idx * stepX;
      const py = yFor(p);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Start (Entry) & End (Market / Hit) markers
    const startY = yFor(pts[0]);
    ctx.beginPath();
    ctx.arc(padLeft, startY, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#38BDF8';
    ctx.fill();

    const lastX = padLeft + (pts.length - 1) * stepX;
    const lastY = yFor(pts[pts.length - 1]);
    ctx.beginPath();
    ctx.arc(lastX, lastY, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(lastX, lastY, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();
  }

  // Non-overlapping horizontal reference lines & right-axis price tags
  const placedYs: number[] = [];
  keyLevels
    .sort((a, b) => a.price - b.price)
    .reverse()
    .forEach((lvl) => {
      const ly = yFor(lvl.price);
      ctx.save();
      ctx.strokeStyle = lvl.color;
      ctx.lineWidth = lvl.label === 'HIT' || lvl.label === 'MKT' ? 1.8 : 1.3;
      ctx.setLineDash(lvl.dash);
      ctx.beginPath();
      ctx.moveTo(padLeft, ly);
      ctx.lineTo(padRight, ly);
      ctx.stroke();
      ctx.restore();

      let badgeY = Math.max(padTop + 10, Math.min(padBottom - 10, ly));
      for (const prevY of placedYs) {
        if (Math.abs(badgeY - prevY) < 22) {
          badgeY = prevY + 22;
        }
      }
      badgeY = Math.min(padBottom - 8, badgeY);
      placedYs.push(badgeY);

      drawRoundedRect(ctx, padRight + 6, badgeY - 10, 120, 20, 5);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.fill();
      ctx.strokeStyle = lvl.color;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = lvl.color;
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillText(`${lvl.label} ${formatPrice(lvl.price)}`, padRight + 11, badgeY + 4);
    });
}

export function ShareTradeCardModal({ isOpen, onClose, data }: ShareTradeCardModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [copiedText, setCopiedText] = useState(false);
  const [copiedTelegram, setCopiedTelegram] = useState(false);

  const resolvedMeta = useMemo<ResolvedCardMeta | null>(() => {
    if (!data) return null;
    const cardKind = resolveEffectiveCardKind(data);
    return resolveHitVerdict(data, cardKind);
  }, [data]);

  // Persist initial announcement reference when opening an initial announcement card
  useEffect(() => {
    if (!isOpen || !data || !resolvedMeta) return;
    if (resolvedMeta.cardKind === 'initial_announcement') {
      saveAnnouncementRecord({
        ref: resolvedMeta.refId,
        symbol: data.symbol,
        assetClass: data.assetClass,
        side: data.side,
        entryPrice: data.entryPrice,
        tp1: data.tp1,
        tp2: data.tp2 ?? null,
        stopLoss: data.stopLoss,
        announcedAt: resolvedMeta.announcedAt,
      });
    }
  }, [isOpen, data, resolvedMeta]);

  // Lock body scroll and listen for Escape while open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !data || !resolvedMeta) return;

    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background obsidian gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 1200, 675);
    bgGrad.addColorStop(0, '#06090F');
    bgGrad.addColorStop(0.55, '#0B1220');
    bgGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1200, 675);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 60; x < 1200; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 675);
      ctx.stroke();
    }
    for (let y = 60; y < 675; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1200, y);
      ctx.stroke();
    }

    const accent = resolvedMeta.hitColor;
    const glow = ctx.createRadialGradient(980, 140, 20, 980, 140, 440);
    glow.addColorStop(0, resolvedMeta.hitBg);
    glow.addColorStop(1, 'rgba(6,9,15,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1200, 675);

    // Outer unified card frame
    drawRoundedRect(ctx, 32, 30, 1136, 615, 22);
    ctx.fillStyle = 'rgba(11, 16, 25, 0.9)';
    ctx.fill();
    ctx.strokeStyle =
      resolvedMeta.hitVerdict === 'tp1_hit' || resolvedMeta.hitVerdict === 'tp2_hit'
        ? 'rgba(16, 185, 129, 0.36)'
        : resolvedMeta.hitVerdict === 'stop_hit'
          ? 'rgba(244, 63, 94, 0.34)'
          : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header brand + unified label + timestamp
    ctx.fillStyle = accent;
    ctx.font = '700 16px "JetBrains Mono", monospace';
    const headerTitle =
      resolvedMeta.cardKind === 'tp_achievement'
        ? 'TARGET ACHIEVEMENT & MARKET GRAPH'
        : resolvedMeta.cardKind === 'initial_announcement'
          ? 'TRADE SETUP CHART & MARKET STATUS'
          : 'VERIFIED ACCURACY PROOF & GRAPH';
    ctx.fillText(headerTitle, 64, 78);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    const displayTs =
      resolvedMeta.cardKind === 'tp_achievement'
        ? formatUtcTimestamp(data.achievedAt || new Date().toISOString())
        : formatUtcTimestamp(resolvedMeta.announcedAt);
    ctx.textAlign = 'right';
    ctx.fillText(`REF #${resolvedMeta.refId}  ·  ${displayTs}`, 1136, 78);
    ctx.textAlign = 'left';

    // Divider line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(64, 98);
    ctx.lineTo(1136, 98);
    ctx.stroke();

    const badgeText =
      resolvedMeta.hitVerdict === 'tp2_hit'
        ? `${data.side} · TP2 MARKET HIT ✓`
        : resolvedMeta.hitVerdict === 'tp1_hit'
          ? `${data.side} · TP1 MARKET HIT ✓`
          : resolvedMeta.hitVerdict === 'dir_hit'
            ? `${data.side} · DIR HIT ✓`
            : resolvedMeta.hitVerdict === 'stop_hit'
              ? `${data.side} · NOT HIT (STOP) ✕`
              : `${data.side} · TRACKING MARKET`;

    ctx.font = '700 18px "JetBrains Mono", monospace';
    const badgeWidth = Math.max(250, Math.min(410, ctx.measureText(badgeText).width + 40));

    const pairQuote =
      data.assetClass === 'stock' ? 'USD' : data.assetClass === 'alpha' ? 'ALPHA' : 'USDT';
    const pairLabel = `${data.symbol}/${pairQuote}`;

    const maxPairW = 1136 - badgeWidth - 64 - 24;
    const pairFontSize = fitCardFont(ctx, pairLabel, 800, '"Space Grotesk", "Inter", sans-serif', 38, 24, maxPairW);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${pairFontSize}px "Space Grotesk", "Inter", sans-serif`;
    ctx.fillText(truncateCardText(ctx, pairLabel, maxPairW), 64, 141);

    const tfMetaUpper = (data.timeframe || data.horizon || '1H').toUpperCase();
    const horizonMetaUpper = data.horizon ? data.horizon.toUpperCase() : null;
    const sourceMeta = data.predictionSource
      ? data.predictionSource.toUpperCase()
      : data.assetClass === 'alpha'
        ? 'ALPHA FEED'
        : data.assetClass === 'stock'
          ? 'YAHOO FINANCE'
          : 'SPOT FEED';
    const metaSubline = [
      `PRICE TF: ${tfMetaUpper}`,
      horizonMetaUpper && horizonMetaUpper !== tfMetaUpper ? `HORIZON: ${horizonMetaUpper}` : null,
      sourceMeta,
      data.signalLabel
        ? `${data.signalLabel}${data.signalScore != null ? ` (${data.signalScore > 0 ? '+' : ''}${data.signalScore})` : ''}`
        : null,
    ]
      .filter(Boolean)
      .join('  ·  ');
    ctx.fillStyle = '#38BDF8';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(truncateCardText(ctx, metaSubline, maxPairW), 64, 163);

    drawRoundedRect(ctx, 1136 - badgeWidth, 112, badgeWidth, 46, 12);
    ctx.fillStyle = resolvedMeta.hitBg;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(truncateCardText(ctx, badgeText, badgeWidth - 24), 1136 - badgeWidth / 2, 141);
    ctx.textAlign = 'left';

    // UNIFIED CARD BODY FOR ALL TYPES (Initial, Chart, TP Card, Proof):
    // Left Column (692px wide): Always displays the Embedded Price Action + Market vs Target Graph
    const cardPreds = (data.predictions ?? []).slice(0, 4);
    const hasPredStrip = cardPreds.length > 0;
    drawUnifiedPriceChart(ctx, data, resolvedMeta, 64, 178, 692, hasPredStrip ? 326 : 392);

    if (hasPredStrip) {
      const stripY = 512;
      const stripH = 58;
      const gap = 8;
      const boxW = (692 - gap * (cardPreds.length - 1)) / cardPreds.length;
      cardPreds.forEach((p, idx) => {
        const bx = 64 + idx * (boxW + gap);
        drawRoundedRect(ctx, bx, stripY, boxW, stripH, 10);
        ctx.fillStyle = '#070B12';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const isUp = p.expectedChangePct >= 0;
        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillText(`${p.horizon.toUpperCase()} TARGET`, bx + 10, stripY + 17);

        if (p.confidence != null) {
          ctx.fillStyle = '#64748B';
          ctx.textAlign = 'right';
          ctx.fillText(`${Math.round(p.confidence)}%`, bx + boxW - 10, stripY + 17);
          ctx.textAlign = 'left';
        }

        const priceStr = formatPrice(p.targetPrice);
        const fSz = fitCardFont(ctx, priceStr, 700, '"JetBrains Mono", monospace', 14, 10, boxW - 20);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `700 ${fSz}px "JetBrains Mono", monospace`;
        ctx.fillText(truncateCardText(ctx, priceStr, boxW - 20), bx + 10, stripY + 35);

        ctx.fillStyle = isUp ? '#34D399' : '#FB7185';
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        ctx.fillText(formatPct(p.expectedChangePct), bx + 10, stripY + 50);
      });
    }

    // Right Column (360px wide): Unified Market-Hit Verification Panel
    const rx = 776;
    const rw = 360;
    const innerRw = rw - 32;

    // 1. Top Market-Hit Verdict Callout Card
    drawRoundedRect(ctx, rx, 178, rw, 94, 14);
    ctx.fillStyle = resolvedMeta.hitBg;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = accent;
    const hlFontSize = fitCardFont(ctx, resolvedMeta.hitHeadline, 700, '"JetBrains Mono", monospace', 13, 10, innerRw);
    ctx.font = `700 ${hlFontSize}px "JetBrains Mono", monospace`;
    ctx.fillText(truncateCardText(ctx, resolvedMeta.hitHeadline, innerRw), rx + 16, 206);

    const primaryStat =
      resolvedMeta.lockedReturn != null
        ? `${resolvedMeta.lockedReturn >= 0 ? '+' : ''}${resolvedMeta.lockedReturn.toFixed(2)}% RETURN`
        : data.progressToGoalPct != null
          ? `${data.progressToGoalPct}% TO GOAL`
          : 'ACTIVE CALL';
    const statFontSize = fitCardFont(ctx, primaryStat, 800, '"JetBrains Mono", monospace', 24, 16, innerRw);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${statFontSize}px "JetBrains Mono", monospace`;
    ctx.fillText(truncateCardText(ctx, primaryStat, innerRw), rx + 16, 237);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 12px "Inter", sans-serif';
    ctx.fillText(truncateCardText(ctx, resolvedMeta.hitSubline, innerRw), rx + 16, 259);

    // 2. Four Unified Metric Rows (Entry, Target TP1/TP2, Market / Hit Price, Stop Loss & Result)
    const calcMovePct = (target: number | null | undefined): string | null => {
      if (!target || !data.entryPrice || data.entryPrice <= 0) return null;
      const pct = ((target - data.entryPrice) / data.entryPrice) * 100;
      return `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
    };

    const hitVsTargetText =
      resolvedMeta.hitVerdict === 'tp2_hit'
        ? 'Hit Stretch Target TP2'
        : resolvedMeta.hitVerdict === 'tp1_hit'
          ? 'Hit Primary Target TP1'
          : resolvedMeta.hitVerdict === 'stop_hit'
            ? 'Stopped / Missed Target'
            : resolvedMeta.gapPct != null
              ? resolvedMeta.gapPct <= 0
                ? 'Inside Target Zone'
                : `${resolvedMeta.gapPct.toFixed(2)}% Gap to TP1`
              : 'Live Market Price';

    const metricRows: Array<{ label: string; value: string; sub: string; color: string }> = [
      {
        label: 'ENTRY CALL PRICE',
        value: formatPrice(data.entryPrice),
        sub: `${data.horizon || data.timeframe || 'Multi-Day'} · ${data.side} Setup`,
        color: '#38BDF8',
      },
      {
        label: 'PREDICTED TARGET (TP1 / TP2)',
        value:
          data.tp1 != null
            ? data.tp2 && data.tp2 > 0
              ? `${formatPrice(data.tp1)} · ${formatPrice(data.tp2)}`
              : formatPrice(data.tp1)
            : '—',
        sub: calcMovePct(data.tp1) ? `${calcMovePct(data.tp1)} Target Goal` : 'Target Level',
        color: '#34D399',
      },
      {
        label:
          resolvedMeta.hitVerdict === 'pending'
            ? 'CURRENT MARKET PRICE'
            : 'SETTLED / MARKET HIT PRICE',
        value: formatPrice(resolvedMeta.marketOrHitPrice),
        sub: hitVsTargetText,
        color: '#FBBF24',
      },
      {
        label: 'STOP-LOSS (SL) · LOCKED RESULT',
        value: data.stopLoss != null ? formatPrice(data.stopLoss) : '—',
        sub:
          resolvedMeta.lockedReturn != null
            ? `Locked ${formatPct(resolvedMeta.lockedReturn)}`
            : calcMovePct(data.stopLoss)
              ? `${calcMovePct(data.stopLoss)} Risk Invalid.`
              : 'Active Risk Guard',
        color: '#FB7185',
      },
    ];

    const rowH = 66;
    const rowGap = 8;
    metricRows.forEach((row, idx) => {
      const by = 282 + idx * (rowH + rowGap);
      drawRoundedRect(ctx, rx, by, rw, rowH, 11);
      ctx.fillStyle = '#070B12';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(truncateCardText(ctx, row.label, rw - 28), rx + 14, by + 20);

      const valSize = fitCardFont(ctx, row.value, 700, '"JetBrains Mono", monospace', 19, 13, rw - 28);
      ctx.fillStyle = row.color;
      ctx.font = `700 ${valSize}px "JetBrains Mono", monospace`;
      ctx.fillText(truncateCardText(ctx, row.value, rw - 28), rx + 14, by + 43);

      ctx.fillStyle = '#64748B';
      ctx.font = '500 11px "Inter", sans-serif';
      ctx.fillText(truncateCardText(ctx, row.sub, rw - 28), rx + 14, by + 58);
    });

    // Footer bar
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(64, 588);
    ctx.lineTo(1136, 588);
    ctx.stroke();

    const footerLeft = `${data.alignmentText || 'Quant Model Verified'} · Ref #${resolvedMeta.refId} · R:R ${
      data.rr != null ? `${data.rr.toFixed(2)}:1` : '—'
    }`;
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(truncateCardText(ctx, footerLeft, 560), 64, 619);

    ctx.textAlign = 'left';

    setPreviewUrl(canvas.toDataURL('image/png'));
  }, [isOpen, data, resolvedMeta]);

  if (!isOpen || !data || !resolvedMeta) return null;

  const pairQuote =
    data.assetClass === 'stock' ? 'USD' : data.assetClass === 'alpha' ? 'ALPHA' : 'USDT';
  const pairLabel = `${data.symbol}/${pairQuote}`;

  const formattedText = [
    `${pairLabel} (${data.side} · TF ${(data.timeframe || data.horizon || '1H').toUpperCase()}) — ${resolvedMeta.hitHeadline}`,
    `Entry: ${formatPrice(data.entryPrice)} | Target TP1: ${data.tp1 != null ? formatPrice(data.tp1) : '—'}${data.tp2 ? ` | TP2: ${formatPrice(data.tp2)}` : ''} | SL: ${data.stopLoss != null ? formatPrice(data.stopLoss) : '—'}`,
    `Market / Settled Price: ${formatPrice(resolvedMeta.marketOrHitPrice)} (${resolvedMeta.hitSubline})`,
    `Return: ${resolvedMeta.lockedReturn != null ? formatPct(resolvedMeta.lockedReturn) : `Pending${data.progressToGoalPct != null ? ` (${data.progressToGoalPct}% done)` : ''}`}`,
    `Ref: #${resolvedMeta.refId} · ${formatUtcTimestamp(resolvedMeta.announcedAt)}`,
  ].join('\n');

  const telegramMessage = buildTelegramPredictionMessage({
    symbol: data.symbol,
    assetClass: data.assetClass,
    venueOrExchange: data.predictionSource,
    timeframe: data.timeframe || data.horizon || '1h',
    horizon: data.horizon,
    action: data.side,
    signalLabel: data.signalLabel,
    signalScore: data.signalScore,
    currentPrice: resolvedMeta.marketOrHitPrice || data.entryPrice,
    entryPrice: data.entryPrice,
    tp1: data.tp1 ?? data.predictedPrice ?? null,
    tp2: data.tp2 ?? null,
    stopLoss: data.stopLoss,
    rr1: data.rr ?? null,
    headline: data.headline,
    alignmentText: data.alignmentText,
    statusLine: resolvedMeta.hitHeadline,
    settledPrice: resolvedMeta.hitVerdict === 'pending' ? null : resolvedMeta.marketOrHitPrice,
    returnPct: resolvedMeta.lockedReturn,
    refId: resolvedMeta.refId,
    timestampIso: resolvedMeta.announcedAt,
    forecasts: data.predictions,
  });

  const handleDownloadPng = () => {
    if (!previewUrl) return;
    const suffix =
      resolvedMeta.cardKind === 'tp_achievement'
        ? resolvedMeta.isTp2
          ? 'tp2-card'
          : 'tp1-card'
        : resolvedMeta.cardKind === 'initial_announcement'
          ? 'chart-card'
          : 'proof-card';
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `${data.symbol.toLowerCase()}-${suffix}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyText = () => {
    copyTextSafely(formattedText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleCopyTelegram = () => {
    copyTextSafely(telegramMessage);
    setCopiedTelegram(true);
    setTimeout(() => setCopiedTelegram(false), 2000);
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Shareable Trade Card Preview"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl qb-panel-elevated border border-slate-200 dark:border-white/[0.14] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {resolvedMeta.hitVerdict === 'tp1_hit' || resolvedMeta.hitVerdict === 'tp2_hit' ? (
              <TrendingUp className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
            ) : (
              <ImageIcon className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
            )}
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {pairLabel} · Unified Price Graph &amp; Market-Hit Card
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share card modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-y-auto">
          {previewUrl && (
            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-[#06090F] flex items-center justify-center">
              <img
                src={previewUrl}
                alt={`${data.symbol} share card`}
                className="w-full max-h-[62vh] object-contain block"
              />
            </div>
          )}

          <div className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs font-mono shrink-0">
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <Link2 className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
              <span>Ref #{resolvedMeta.refId}</span>
            </span>
            <span className="text-slate-600 dark:text-slate-300 font-semibold">
              {resolvedMeta.hitHeadline}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              1200 × 675 HD PNG · Unified Chart + Market Hit Proof
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyTelegram}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-400/40 bg-sky-500/15 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
              >
                {copiedTelegram ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Send className="w-3.5 h-3.5" />}
                {copiedTelegram ? 'Copied Telegram!' : 'Copy Telegram'}
              </button>
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
              >
                {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedText ? 'Copied Summary' : 'Copy Text Summary'}
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG Card
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
