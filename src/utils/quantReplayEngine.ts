import {
  Candle,
  DerivativesAnalysis,
  HorizonForecast,
  SignalBreakdown,
  SmartMoneyAnalysis,
  TechnicalIndicatorsResult,
} from '../types/quant.ts';
import { calculateTechnicalIndicators } from '../../server/quant/indicators.ts';
import { analyzeSmartMoneyConcepts } from '../../server/quant/smc.ts';
import { computeVolumeProfile } from '../../server/quant/vpvr.ts';
import { generateMultiHorizonForecasts } from '../../server/quant/forecasting.ts';
import { computeDeterministicSignal } from '../../server/quant/signals.ts';

export interface ReplayRealizedAudit {
  barsEvaluated: number;
  hoursCovered: number;
  isComplete24h: boolean;
  evalPrice: number;
  actualChangePct: number;
  peakHighPct: number;
  troughLowPct: number;
  forecastBias: 'Long' | 'Short' | 'Neutral';
  directionMatched: boolean | null;
  tp1Hit: boolean;
  slHit: boolean;
  absForecastErrPct: number | null;
}

export interface ReplaySnapshot {
  replayIndex: number;
  timestamp: number;
  closePrice: number;
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  forecast24h: HorizonForecast | null;
  signal: SignalBreakdown;
  realizedOutcome: ReplayRealizedAudit | null;
}

export interface BarSqueezePoint {
  squeezed: boolean;
  coiledCount: number;
  squeezeMomentum: number;
}

export interface HistoricalAnalogMatch {
  barIndex: number;
  timestamp: number;
  similarityPct: number;
  price: number;
  rsi14: number;
  ret6bPct: number | null;
  ret12bPct: number | null;
  ret24bPct: number | null;
}

export interface HistoricalAnalogSummary {
  targetIndex: number;
  targetTimestamp: number;
  matches: HistoricalAnalogMatch[];
  avgForwardReturnPct: number | null;
  winRatePct: number | null;
}

export function getMinReplayIndex(totalCandles: number): number {
  if (totalCandles <= 1) return 0;
  return Math.min(totalCandles - 1, Math.max(25, Math.min(45, Math.floor(totalCandles * 0.2))));
}

/**
 * Strictly zero-hindsight causal replay snapshot at candle index `replayIndex`.
 * Only candles `0 .. replayIndex` are ever visible to indicators, SMC, VPVR, ML models, and Signal Engine.
 */
export function computeReplaySnapshot(params: {
  candles: Candle[];
  replayIndex: number;
  timeframe: string;
  symbol: string;
  liveDerivatives?: DerivativesAnalysis | null;
}): ReplaySnapshot | null {
  const { candles, timeframe, symbol, liveDerivatives } = params;
  if (!candles || candles.length < 25) return null;

  const idx = Math.max(24, Math.min(candles.length - 1, params.replayIndex));
  const causalSlice = candles.slice(0, idx + 1);
  const currentBar = causalSlice[causalSlice.length - 1];

  const indicators = calculateTechnicalIndicators(causalSlice, timeframe);
  const smc = analyzeSmartMoneyConcepts(causalSlice);
  const vpvr = computeVolumeProfile(causalSlice, 180, 28);
  if (vpvr) {
    smc.vpvr = vpvr;
  }

  let forecast24h: HorizonForecast | null = null;
  if (causalSlice.length >= 30) {
    const { forecasts } = generateMultiHorizonForecasts(causalSlice, 0.35, ['24h'], {
      fastOob: true,
      atr14: indicators.volatility.atr14,
      rsi14: indicators.momentum.rsi14,
      vwap: indicators.volume.vwap,
      supertrendDirection: indicators.trend.supertrend.direction,
      supportLevels: smc.supportLevels,
      resistanceLevels: smc.resistanceLevels,
      orderBlocks: smc.orderBlocks,
      fairValueGaps: smc.fairValueGaps,
      dealingRange: smc.dealingRange,
      vpvr,
    });
    forecast24h = forecasts[0] ?? null;
  }

  // Only pass live order-book/derivatives telemetry at the latest live bar to avoid future leakage
  const isFinalLiveBar = idx === candles.length - 1;
  const signal = computeDeterministicSignal({
    indicators,
    smc,
    forecast24h,
    derivatives: isFinalLiveBar ? liveDerivatives ?? null : null,
    fearGreedValue: null,
    symbol,
  });

  // Compute post-check realized outcome strictly from bars > idx (only shown when user toggles Reveal Future)
  let realizedOutcome: ReplayRealizedAudit | null = null;
  if (idx < candles.length - 1 && currentBar.close > 0) {
    const targetTs = currentBar.timestamp + 24 * 3_600_000;
    let endIdx = idx + 1;
    while (endIdx < candles.length - 1 && candles[endIdx].timestamp < targetTs) {
      endIdx += 1;
    }

    const futureSlice = candles.slice(idx + 1, endIdx + 1);
    const evalBar = candles[endIdx];
    const hoursCovered = Math.max(0.25, (evalBar.timestamp - currentBar.timestamp) / 3_600_000);
    const isComplete24h = evalBar.timestamp >= targetTs - 1_800_000;

    let maxHigh = currentBar.close;
    let minLow = currentBar.close;
    let tp1Hit = false;
    let slHit = false;
    const idea = forecast24h?.priceIdea;

    for (const fb of futureSlice) {
      if (fb.high > maxHigh) maxHigh = fb.high;
      if (fb.low < minLow) minLow = fb.low;
      if (idea && idea.bias === 'Long') {
        if (!slHit && fb.high >= idea.takeProfit1) tp1Hit = true;
        if (!tp1Hit && fb.low <= idea.stopLoss) slHit = true;
      } else if (idea && idea.bias === 'Short') {
        if (!slHit && fb.low <= idea.takeProfit1) tp1Hit = true;
        if (!tp1Hit && fb.high >= idea.stopLoss) slHit = true;
      }
    }

    const actualChangePct = Number((((evalBar.close - currentBar.close) / currentBar.close) * 100).toFixed(2));
    const peakHighPct = Number((((maxHigh - currentBar.close) / currentBar.close) * 100).toFixed(2));
    const troughLowPct = Number((((minLow - currentBar.close) / currentBar.close) * 100).toFixed(2));

    const forecastBias: 'Long' | 'Short' | 'Neutral' =
      idea?.bias ??
      (signal.score >= 14 ? 'Long' : signal.score <= -14 ? 'Short' : 'Neutral');

    const directionMatched =
      forecastBias === 'Neutral'
        ? null
        : forecastBias === 'Long'
          ? actualChangePct > 0
          : actualChangePct < 0;

    const absForecastErrPct =
      forecast24h && evalBar.close > 0
        ? Number((Math.abs(forecast24h.predictedPrice - evalBar.close) / evalBar.close * 100).toFixed(2))
        : null;

    realizedOutcome = {
      barsEvaluated: futureSlice.length,
      hoursCovered: Number(hoursCovered.toFixed(1)),
      isComplete24h,
      evalPrice: evalBar.close,
      actualChangePct,
      peakHighPct,
      troughLowPct,
      forecastBias,
      directionMatched,
      tp1Hit,
      slHit,
      absForecastErrPct,
    };
  }

  return {
    replayIndex: idx,
    timestamp: currentBar.timestamp,
    closePrice: currentBar.close,
    indicators,
    smc,
    forecast24h,
    signal,
    realizedOutcome,
  };
}

/**
 * O(N) causal TTM Squeeze detection across all loaded bars for chart compression dots.
 */
export function computeBarSqueezeSeries(candles: Candle[]): BarSqueezePoint[] {
  const n = candles.length;
  const out: BarSqueezePoint[] = new Array(n);
  if (n === 0) return out;

  const tr = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    if (i === 0) tr[i] = candles[i].high - candles[i].low;
    else {
      const pc = candles[i - 1].close;
      tr[i] = Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - pc),
        Math.abs(candles[i].low - pc)
      );
    }
  }

  let ema20 = candles[0].close;
  let atr20 = tr[0];
  let sum20 = 0;
  let coiled = 0;

  for (let i = 0; i < n; i += 1) {
    const c = candles[i].close;
    sum20 += c;
    if (i >= 20) sum20 -= candles[i - 20].close;

    if (i > 0) {
      ema20 = c * (2 / 21) + ema20 * (19 / 21);
      atr20 = i < 20 ? (atr20 * i + tr[i]) / (i + 1) : (atr20 * 19 + tr[i]) / 20;
    }

    if (i < 19) {
      out[i] = { squeezed: false, coiledCount: 0, squeezeMomentum: 0 };
      continue;
    }

    const sma20 = sum20 / 20;
    let sq = 0;
    let hi20 = -Infinity;
    let lo20 = Infinity;
    for (let j = i - 19; j <= i; j += 1) {
      const diff = candles[j].close - sma20;
      sq += diff * diff;
      if (candles[j].high > hi20) hi20 = candles[j].high;
      if (candles[j].low < lo20) lo20 = candles[j].low;
    }
    const std20 = Math.sqrt(sq / 20);
    const bbUpper = sma20 + 2 * std20;
    const bbLower = sma20 - 2 * std20;
    const kcUpper = ema20 + 1.5 * atr20;
    const kcLower = ema20 - 1.5 * atr20;

    const squeezed = bbUpper < kcUpper && bbLower > kcLower;
    coiled = squeezed ? coiled + 1 : 0;

    const midline = (((hi20 + lo20) / 2) + sma20) / 2;
    const momPct = midline > 0 ? ((c - midline) / midline) * 100 : 0;
    out[i] = { squeezed, coiledCount: coiled, squeezeMomentum: momPct };
  }

  return out;
}

/**
 * Setup "Fingerprint" Historical Analog Matcher:
 * Finds top non-overlapping historical moments on the same asset/timeframe whose
 * 6-factor quantitative state vector (RSI, EMA20 dist, BB width, ATR%, 5b momentum, Volume z)
 * matches the target bar (works seamlessly for both Live bar and Time-Travel Replay bar!).
 */
export function findHistoricalAnalogs(
  candles: Candle[],
  targetIndex: number,
  topK = 5
): HistoricalAnalogSummary | null {
  const n = candles.length;
  if (n < 60) return null;

  const target = Math.max(30, Math.min(n - 1, targetIndex));

  // Precompute RSI14, EMA20, SMA20, BB Width, ATR14, AvgVol20 causally
  const rsiArr = new Array<number>(n).fill(50);
  const ema20Arr = new Array<number>(n).fill(candles[0].close);
  const atrArr = new Array<number>(n).fill(0);
  const bbWidthArr = new Array<number>(n).fill(0.04);
  const volRatioArr = new Array<number>(n).fill(1);

  let avgGain = 0;
  let avgLoss = 0;
  let ema20 = candles[0].close;
  let atr14 = candles[0].high - candles[0].low;
  let sum20 = candles[0].close;
  let volSum20 = candles[0].volume;

  for (let i = 1; i < n; i += 1) {
    const c = candles[i].close;
    const pc = candles[i - 1].close;
    const diff = c - pc;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;

    if (i <= 14) {
      avgGain += gain / 14;
      avgLoss += loss / 14;
      if (i === 14) {
        rsiArr[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
      }
    } else {
      avgGain = (avgGain * 13 + gain) / 14;
      avgLoss = (avgLoss * 13 + loss) / 14;
      rsiArr[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }

    ema20 = c * (2 / 21) + ema20 * (19 / 21);
    ema20Arr[i] = ema20;

    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - pc),
      Math.abs(candles[i].low - pc)
    );
    atr14 = i < 14 ? (atr14 * i + tr) / (i + 1) : (atr14 * 13 + tr) / 14;
    atrArr[i] = atr14;

    sum20 += c;
    volSum20 += candles[i].volume;
    if (i >= 20) {
      sum20 -= candles[i - 20].close;
      volSum20 -= candles[i - 20].volume;
      const sma20 = sum20 / 20;
      let sq = 0;
      for (let j = i - 19; j <= i; j += 1) {
        sq += (candles[j].close - sma20) ** 2;
      }
      const std20 = Math.sqrt(sq / 20);
      bbWidthArr[i] = sma20 > 0 ? (4 * std20) / sma20 : 0.04;
      const avgV = volSum20 / 20;
      volRatioArr[i] = avgV > 0 ? Math.min(3.5, candles[i].volume / avgV) : 1;
    }
  }

  const featureAt = (i: number): number[] => {
    const c = candles[i].close || 1;
    const prev5 = candles[Math.max(0, i - 5)].close || c;
    return [
      (rsiArr[i] - 50) / 18,
      ((c - ema20Arr[i]) / Math.max(1e-9, ema20Arr[i])) * 28,
      bbWidthArr[i] * 14,
      (atrArr[i] / c) * 45,
      ((c - prev5) / prev5) * 18,
      (volRatioArr[i] - 1) * 0.75,
    ];
  };

  const targetVec = featureAt(target);
  const maxScanIdx = target - 12;
  if (maxScanIdx < 30) return null;

  const candidates: Array<HistoricalAnalogMatch & { dist: number }> = [];
  for (let i = 25; i <= maxScanIdx; i += 1) {
    const vec = featureAt(i);
    let sqDist = 0;
    for (let d = 0; d < targetVec.length; d += 1) {
      const delta = targetVec[d] - vec[d];
      sqDist += delta * delta;
    }
    const dist = Math.sqrt(sqDist);
    const similarityPct = Number((100 * Math.exp(-0.26 * dist)).toFixed(1));
    const baseClose = candles[i].close;

    // Strict causal boundary: when scoring analogs during Replay, never evaluate forward bars beyond targetIndex if targetIndex < n - 1?
    // Actually in Replay mode, only reveal forward returns that occurred BEFORE `target` (i + 24 <= target) so zero future leakage!
    const maxAllowedForward = target;
    const retFor = (offset: number): number | null => {
      const fi = i + offset;
      if (fi > maxAllowedForward || baseClose <= 0) return null;
      return Number((((candles[fi].close - baseClose) / baseClose) * 100).toFixed(2));
    };

    candidates.push({
      barIndex: i,
      timestamp: candles[i].timestamp,
      similarityPct,
      price: baseClose,
      rsi14: Number(rsiArr[i].toFixed(1)),
      ret6bPct: retFor(6),
      ret12bPct: retFor(12),
      ret24bPct: retFor(24),
      dist,
    });
  }

  candidates.sort((a, b) => a.dist - b.dist);

  // Pick topK non-overlapping windows (at least 8 bars apart)
  const picked: HistoricalAnalogMatch[] = [];
  for (const c of candidates) {
    if (picked.some((p) => Math.abs(p.barIndex - c.barIndex) < 8)) continue;
    picked.push({
      barIndex: c.barIndex,
      timestamp: c.timestamp,
      similarityPct: c.similarityPct,
      price: c.price,
      rsi14: c.rsi14,
      ret6bPct: c.ret6bPct,
      ret12bPct: c.ret12bPct,
      ret24bPct: c.ret24bPct,
    });
    if (picked.length >= topK) break;
  }

  if (picked.length === 0) return null;

  const validOutcomes = picked
    .map((m) => m.ret24bPct ?? m.ret12bPct ?? m.ret6bPct)
    .filter((v): v is number => v !== null);
  const avgForwardReturnPct =
    validOutcomes.length > 0
      ? Number((validOutcomes.reduce((a, b) => a + b, 0) / validOutcomes.length).toFixed(2))
      : null;
  const winRatePct =
    validOutcomes.length > 0
      ? Number(((validOutcomes.filter((v) => v > 0).length / validOutcomes.length) * 100).toFixed(0))
      : null;

  return {
    targetIndex: target,
    targetTimestamp: candles[target].timestamp,
    matches: picked,
    avgForwardReturnPct,
    winRatePct,
  };
}
