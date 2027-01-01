export type ChartStyleMode =
  | 'candles'
  | 'hollow'
  | 'heikin_ashi'
  | 'bars'
  | 'line'
  | 'baseline';

export type PriceScaleMode = 'linear' | 'log' | 'percent';

export type DrawingTool =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'hline'
  | 'vline'
  | 'channel'
  | 'fib'
  | 'measure'
  | 'rr_long'
  | 'rr_short'
  | 'callout'
  | 'brush';

export interface DrawingAnchor {
  timestamp: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  tool: Exclude<DrawingTool, 'cursor'>;
  p1: DrawingAnchor;
  p2?: DrawingAnchor;
  p3?: DrawingAnchor;
  points?: DrawingAnchor[];
  text?: string;
  color: string;
  locked?: boolean;
  customStop?: number;
}

export interface MinimalOhlcvBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MeasureStats {
  priceDelta: number;
  pctChange: number;
  barsCount: number;
  durationMs: number;
  durationLabel: string;
  volumeSum: number;
  rangeHigh: number;
  rangeLow: number;
  wickRangePct: number;
  isBull: boolean;
  slopePerDayPct: number | null;
}

export interface RiskRewardMetrics {
  side: 'long' | 'short';
  entry: number;
  target: number;
  stop: number;
  rewardAbs: number;
  riskAbs: number;
  rrRatio: number;
  targetPct: number;
  stopPct: number;
  breakevenWinRatePct: number;
}

export interface ExtendedBarIndicators {
  ema200: Array<number | null>;
  atr14: Array<number | null>;
  stochRsiK: Array<number | null>;
  stochRsiD: Array<number | null>;
}

export interface DrawingHistoryState {
  past: ChartDrawing[][];
  present: ChartDrawing[];
  future: ChartDrawing[][];
}

export const DRAWING_COLORS = [
  '#38BDF8',
  '#F59E0B',
  '#10B981',
  '#F43F5E',
  '#A78BFA',
  '#E2E8F0',
] as const;

export function formatDurationCompact(ms: number): string {
  const absMs = Math.max(0, Math.abs(ms));
  const totalMins = Math.round(absMs / 60_000);
  if (totalMins < 60) return `${totalMins}m`;
  const totalHours = absMs / 3_600_000;
  if (totalHours < 24) return `${totalHours.toFixed(1)}h`;
  const days = Math.floor(totalHours / 24);
  const remHours = Math.round(totalHours - days * 24);
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

/**
 * Snap a second screen point to clean multiples of 45 degrees (0°, ±45°, ±90°)
 * relative to the first screen point when holding Shift.
 */
export function snapScreenPointTo45Deg(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { x: number; y: number; angleDeg: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) {
    return { x: x2, y: y2, angleDeg: 0 };
  }
  const rawAngle = Math.atan2(dy, dx);
  const step = Math.PI / 4;
  const snappedAngle = Math.round(rawAngle / step) * step;
  const sx = x1 + Math.cos(snappedAngle) * dist;
  const sy = y1 + Math.sin(snappedAngle) * dist;

  // Convert canvas Y-down angle into intuitive mathematical angle (up = +90, flat = 0)
  let deg = Math.round((-snappedAngle * 180) / Math.PI);
  if (deg === -180) deg = 180;
  return { x: sx, y: sy, angleDeg: deg };
}

/**
 * Compute comprehensive trading stats for the Measure Ruler / Shift+Drag ruler.
 */
export function computeMeasureStats(
  bars: MinimalOhlcvBar[],
  p1: DrawingAnchor,
  p2: DrawingAnchor,
  timestampToIndex: (ts: number) => number
): MeasureStats {
  const basePrice = Math.abs(p1.price) > 1e-12 ? p1.price : 1e-12;
  const priceDelta = p2.price - p1.price;
  const pctChange = (priceDelta / basePrice) * 100;

  const idx1 = timestampToIndex(p1.timestamp);
  const idx2 = timestampToIndex(p2.timestamp);
  const loIdx = Math.max(0, Math.min(bars.length - 1, Math.round(Math.min(idx1, idx2))));
  const hiIdx = Math.max(0, Math.min(bars.length - 1, Math.round(Math.max(idx1, idx2))));
  const barsCount = Math.abs(Math.round(idx2 - idx1));

  let volumeSum = 0;
  let rangeHigh = Math.max(p1.price, p2.price);
  let rangeLow = Math.min(p1.price, p2.price);

  if (bars.length > 0 && loIdx <= hiIdx) {
    let candleHi = -Infinity;
    let candleLo = Infinity;
    for (let i = loIdx; i <= hiIdx; i += 1) {
      const b = bars[i];
      if (!b) continue;
      volumeSum += b.volume || 0;
      if (b.high > candleHi) candleHi = b.high;
      if (b.low < candleLo) candleLo = b.low;
    }
    if (Number.isFinite(candleHi) && Number.isFinite(candleLo)) {
      rangeHigh = candleHi;
      rangeLow = candleLo;
    }
  }

  const wickRangePct = rangeLow > 0 ? ((rangeHigh - rangeLow) / rangeLow) * 100 : 0;
  const durationMs = Math.abs(p2.timestamp - p1.timestamp);
  const durationLabel = formatDurationCompact(durationMs);
  const days = durationMs / 86_400_000;
  const slopePerDayPct = days >= 1 / 24 ? pctChange / days : null;

  return {
    priceDelta,
    pctChange,
    barsCount,
    durationMs,
    durationLabel,
    volumeSum,
    rangeHigh,
    rangeLow,
    wickRangePct,
    isBull: priceDelta >= 0,
    slopePerDayPct,
  };
}

/**
 * Compute Long or Short Risk/Reward metrics, handling default initial SL placement
 * as well as custom adjusted SL levels.
 */
export function computeRiskRewardMetrics(
  tool: 'rr_long' | 'rr_short',
  p1: DrawingAnchor,
  p2: DrawingAnchor,
  customStop?: number
): RiskRewardMetrics {
  const entry = p1.price;
  const isLong = tool === 'rr_long';
  const rawTarget = p2.price;
  const target = isLong
    ? Math.max(rawTarget, entry * 1.0005)
    : Math.min(rawTarget, entry * 0.9995);

  const rewardAbs = Math.max(1e-12, Math.abs(target - entry));
  const defaultRisk = Math.max(rewardAbs * 0.5, entry * 0.003);

  let stop =
    customStop != null && Number.isFinite(customStop) && customStop > 0
      ? customStop
      : isLong
        ? Math.max(1e-12, entry - defaultRisk)
        : entry + defaultRisk;

  if (isLong && stop >= entry) {
    stop = Math.max(1e-12, entry - entry * 0.002);
  } else if (!isLong && stop <= entry) {
    stop = entry + entry * 0.002;
  }

  const riskAbs = Math.max(1e-12, Math.abs(entry - stop));
  const rrRatio = rewardAbs / riskAbs;
  const targetPct = ((target - entry) / Math.max(1e-12, entry)) * 100;
  const stopPct = ((stop - entry) / Math.max(1e-12, entry)) * 100;
  const breakevenWinRatePct = (1 / (1 + rrRatio)) * 100;

  return {
    side: isLong ? 'long' : 'short',
    entry,
    target,
    stop,
    rewardAbs,
    riskAbs,
    rrRatio,
    targetPct,
    stopPct,
    breakevenWinRatePct,
  };
}

/**
 * Compute parallel channel offset in price units between anchor p3 and baseline p1->p2.
 */
export function computeChannelPriceOffset(
  p1: DrawingAnchor,
  p2: DrawingAnchor,
  p3: DrawingAnchor
): number {
  const dt = p2.timestamp - p1.timestamp;
  if (Math.abs(dt) < 1) {
    return p3.price - p1.price;
  }
  const t = (p3.timestamp - p1.timestamp) / dt;
  const baselinePriceAtP3 = p1.price + t * (p2.price - p1.price);
  return p3.price - baselinePriceAtP3;
}

/**
 * Compute EMA(200), ATR(14), and Stochastic RSI (14, 14, 3, 3) causally on bars.
 */
export function computeExtendedIndicators(
  bars: Array<MinimalOhlcvBar & { rsi14?: number | null }>
): ExtendedBarIndicators {
  const n = bars.length;
  const ema200: Array<number | null> = new Array(n).fill(null);
  const atr14: Array<number | null> = new Array(n).fill(null);
  const stochRsiK: Array<number | null> = new Array(n).fill(null);
  const stochRsiD: Array<number | null> = new Array(n).fill(null);

  if (n === 0) {
    return { ema200, atr14, stochRsiK, stochRsiD };
  }

  // EMA 200 (falls back to running EMA seed after 20 bars so shorter histories still show institutional trend smoothly, or strict 200 if available)
  const k200 = 2 / (200 + 1);
  let emaVal: number | null = null;
  const seedLen = Math.min(200, n);
  if (n >= 50) {
    let sum = 0;
    const warm = n >= 200 ? 200 : 50;
    for (let i = 0; i < warm; i += 1) sum += bars[i].close;
    emaVal = sum / warm;
    ema200[warm - 1] = emaVal;
    for (let i = warm; i < n; i += 1) {
      emaVal = bars[i].close * k200 + emaVal * (1 - k200);
      ema200[i] = emaVal;
    }
  } else if (seedLen > 0) {
    ema200[0] = bars[0].close;
    for (let i = 1; i < n; i += 1) {
      ema200[i] = bars[i].close * k200 + (ema200[i - 1] as number) * (1 - k200);
    }
  }

  // ATR(14) via Wilder's RMA
  const tr: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    const b = bars[i];
    if (i === 0) {
      tr[i] = Math.max(0, b.high - b.low);
    } else {
      const prevClose = bars[i - 1].close;
      tr[i] = Math.max(
        b.high - b.low,
        Math.abs(b.high - prevClose),
        Math.abs(b.low - prevClose)
      );
    }
  }
  if (n >= 14) {
    let sumTr = 0;
    for (let i = 0; i < 14; i += 1) sumTr += tr[i];
    let prevAtr = sumTr / 14;
    atr14[13] = prevAtr;
    for (let i = 14; i < n; i += 1) {
      prevAtr = (prevAtr * 13 + tr[i]) / 14;
      atr14[i] = prevAtr;
    }
  }

  // StochRSI (14-period RSI window, smoothed K=3, D=3)
  const rawStoch: Array<number | null> = new Array(n).fill(null);
  for (let i = 13; i < n; i += 1) {
    let minRsi = Infinity;
    let maxRsi = -Infinity;
    let validCount = 0;
    for (let j = i - 13; j <= i; j += 1) {
      const r = bars[j]?.rsi14;
      if (r != null && Number.isFinite(r)) {
        if (r < minRsi) minRsi = r;
        if (r > maxRsi) maxRsi = r;
        validCount += 1;
      }
    }
    const curRsi = bars[i]?.rsi14;
    if (validCount >= 6 && curRsi != null && Number.isFinite(curRsi)) {
      const denom = maxRsi - minRsi;
      rawStoch[i] = denom > 1e-6 ? ((curRsi - minRsi) / denom) * 100 : 50;
    }
  }

  for (let i = 0; i < n; i += 1) {
    if (i >= 2 && rawStoch[i] != null && rawStoch[i - 1] != null && rawStoch[i - 2] != null) {
      stochRsiK[i] = ((rawStoch[i] as number) + (rawStoch[i - 1] as number) + (rawStoch[i - 2] as number)) / 3;
    } else if (rawStoch[i] != null) {
      stochRsiK[i] = rawStoch[i];
    }
  }
  for (let i = 0; i < n; i += 1) {
    if (i >= 2 && stochRsiK[i] != null && stochRsiK[i - 1] != null && stochRsiK[i - 2] != null) {
      stochRsiD[i] = ((stochRsiK[i] as number) + (stochRsiK[i - 1] as number) + (stochRsiK[i - 2] as number)) / 3;
    } else if (stochRsiK[i] != null) {
      stochRsiD[i] = stochRsiK[i];
    }
  }

  return { ema200, atr14, stochRsiK, stochRsiD };
}

/**
 * Immutable Undo / Redo drawing history management.
 */
export function createDrawingHistory(initial: ChartDrawing[] = []): DrawingHistoryState {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushDrawingHistory(
  state: DrawingHistoryState,
  next: ChartDrawing[],
  maxPast = 60
): DrawingHistoryState {
  if (JSON.stringify(state.present) === JSON.stringify(next)) {
    return state;
  }
  const nextPast = [...state.past, state.present].slice(-maxPast);
  return {
    past: nextPast,
    present: next,
    future: [],
  };
}

export function undoDrawingHistory(state: DrawingHistoryState): DrawingHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, 60),
  };
}

export function redoDrawingHistory(state: DrawingHistoryState): DrawingHistoryState {
  if (state.future.length === 0) return state;
  const [next, ...rest] = state.future;
  return {
    past: [...state.past, state.present].slice(-60),
    present: next,
    future: rest,
  };
}

/**
 * Migrate any legacy persisted drawings (e.g., `rr_box`) cleanly to typed tools.
 */
export function normalizeLoadedDrawings(raw: unknown): ChartDrawing[] {
  if (!Array.isArray(raw)) return [];
  const out: ChartDrawing[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawTool = String(rec.tool || '');
    const p1 = rec.p1 as DrawingAnchor | undefined;
    const p2 = rec.p2 as DrawingAnchor | undefined;
    if (!p1 || typeof p1.timestamp !== 'number' || typeof p1.price !== 'number') continue;

    let mappedTool: ChartDrawing['tool'] | null = null;
    if (rawTool === 'rr_box') {
      mappedTool = p2 && p2.price < p1.price ? 'rr_short' : 'rr_long';
    } else if (
      rawTool === 'trendline' ||
      rawTool === 'ray' ||
      rawTool === 'hline' ||
      rawTool === 'vline' ||
      rawTool === 'channel' ||
      rawTool === 'fib' ||
      rawTool === 'measure' ||
      rawTool === 'rr_long' ||
      rawTool === 'rr_short' ||
      rawTool === 'callout' ||
      rawTool === 'brush'
    ) {
      mappedTool = rawTool;
    }
    if (!mappedTool) continue;

    out.push({
      id: typeof rec.id === 'string' ? rec.id : `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool: mappedTool,
      p1,
      p2: p2 && typeof p2.timestamp === 'number' && typeof p2.price === 'number' ? p2 : undefined,
      p3:
        rec.p3 &&
        typeof (rec.p3 as DrawingAnchor).timestamp === 'number' &&
        typeof (rec.p3 as DrawingAnchor).price === 'number'
          ? (rec.p3 as DrawingAnchor)
          : undefined,
      points: Array.isArray(rec.points) ? (rec.points as DrawingAnchor[]) : undefined,
      text: typeof rec.text === 'string' ? rec.text : undefined,
      color: typeof rec.color === 'string' ? rec.color : '#38BDF8',
      locked: Boolean(rec.locked),
      customStop: typeof rec.customStop === 'number' ? rec.customStop : undefined,
    });
  }
  return out;
}
