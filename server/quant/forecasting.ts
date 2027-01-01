import {
  Candle,
  CatalystEvent,
  EdgeGateResult,
  ForecastHorizon,
  HorizonForecast,
  HorizonPriceIdea,
  LiquidationSweepSignal,
  ModelBacktestMetrics,
  ModelName,
  VolumeProfileMetrics,
} from '../../src/types/quant.ts';
import {
  applyIsotonicProbability,
  computeCryptoLeadLagSpillover,
  computeCryptoLiquidationTermModel,
  computeStockGapPeadModel,
  computeStockIdiosyncraticFactor,
  computeStockOptionsSkewGex,
  CryptoExecutionFilterResult,
  CryptoLeadLagSpilloverResult,
  CryptoLiquidationTermResult,
  detectHmmMarketRegime,
  estimateKalmanOuMeanReversion,
  evaluateCryptoExecutionFilter,
  extractTemporalSequenceSignals,
  forecastHarRvGarchVolatility,
  scoreMicrostructureBreakout,
  StockOptionsSkewGexResult,
  trainQuantileGbmBounds,
  trainTemporalSequenceEncoder,
} from './advancedMlModels.ts';
import {
  computeAdaptiveConformalBounds,
  computeBstsMacroForecast,
  computeHawkesOrderBookImbalance,
  computePatchTstCrossHorizonForecast,
  computeSafeRlFractionalKelly,
  computeTemporalGnnContagion,
  evaluatePpoDynamicExitPolicy,
  scoreBoostedMetaLabeler,
  scoreCatalystNewsSentiment,
} from './nextGenMlSuite.ts';
import { getUpcomingMacroAndCryptoCatalysts } from '../services/catalystService.ts';

export interface ForecastCalibrationContext {
  atr14?: number | null;
  rsi14?: number | null;
  vwap?: number | null;
  supertrendDirection?: 'bullish' | 'bearish';
  mtfBiasScore?: number; // -1 to +1 from multi-timeframe alignment
  supportLevels?: number[];
  resistanceLevels?: number[];
  orderBlocks?: Array<{ direction: 'bullish' | 'bearish'; high: number; low: number }>;
  fairValueGaps?: Array<{ direction: 'bullish' | 'bearish'; top: number; bottom: number; mitigated: boolean }>;
  dealingRange?: {
    high: number;
    low: number;
    equilibrium: number;
    currentZone: 'premium' | 'discount' | 'equilibrium';
  };
  vpvr?: VolumeProfileMetrics | null;
  fundingRatePct?: number | null;
  bidAskImbalance?: number | null;
  longShortRatio?: number | null;
  orderBook?: {
    bidDepthUsd?: number;
    askDepthUsd?: number;
    spreadBps?: number;
    topBids: Array<{ price: number; quantity: number; totalUsd: number }>;
    topAsks: Array<{ price: number; quantity: number; totalUsd: number }>;
  } | null;
  btcCandles?: Candle[];
  ethCandles?: Candle[];
  fundingHistory?: Array<{ timestamp: number; fundingRatePct: number }>;
  openInterestHistory?: Array<{ timestamp: number; openInterestUsd: number }>;
  takerRatioHistory?: Array<{ timestamp: number; buySellRatio: number }>;
  basisHistory?: Array<{ timestamp: number; basisPct: number }>;
  whaleRatioHistory?: Array<{ timestamp: number; longShortRatio: number }>;
  crossExchangeFundingMeanPct?: number | null;
  basisVelocityPct?: number | null;
  venueLeadBps?: number | null;
  liquidationSweep?: LiquidationSweepSignal | null;
  orderBookSlope?: number | null;
  smoothedOrderBookImbalance?: number | null;
  liveLiquidationImbalancePct?: number | null;
  liveCvdImbalancePct?: number | null;
  cvdDivergence?: 'bullish' | 'bearish' | 'none';
  optionsDvolPct?: number | null;
  optionsSkewBias?: 'put_heavy' | 'call_heavy' | 'balanced';
  btcDominancePct?: number | null;
  marketBreadthScore?: number | null; // -1 (all bear) to +1 (all bull)
  plattCalibration?: { slope: number; intercept: number } | null;
  plattCalibrationByHorizon?: Partial<
    Record<ForecastHorizon, { slope: number; intercept: number; samples?: number }>
  >;
  empirical90ErrorPctByHorizon?: Partial<Record<ForecastHorizon, number>>;
  regimeAccuracy?: Record<
    string,
    { gradedCount: number; accuracyPct: number | null; goalHitRatePct: number | null }
  >;
  isotonicBins?: Array<{ maxProb: number; calibratedProb: number; count: number }>;
  horizonModelWeights?: Record<string, Record<string, number>>;
  crossSectionalRankPct?: number | null;
  oiChange1hPct?: number | null;
  horizonCandles?: {
    candles15m?: Candle[];
    candles1h?: Candle[];
    candles4h?: Candle[];
    candles1d?: Candle[];
    primaryInterval?: string;
  };
  symbol?: string;
  catalystEvents?: CatalystEvent[];
  extraHeadlines?: string[];
  fastOob?: boolean;
  // Equity / Stock Market Accuracy Context
  marketType?: 'crypto' | 'stock';
  spyCandles?: Candle[];
  sectorCandles?: Candle[];
  vixLevel?: number | null;
  vixChangePct?: number | null;
  daysToEarnings?: number | null;
  lastEpsSurprisePct?: number | null;
  optionsAtmIvPct?: number | null;
  optionsPutCallRatio?: number | null;
  shortFloatPct?: number | null;
  overnightGapPct?: number | null;
  relativeVolume?: number | null;
  beta?: number | null;
  analystUpsidePct?: number | null;
  // Alpha Market Microstructure & Liquidity Context
  alphaContext?: {
    liquidityUsd?: number | null;
    volume24hUsd?: number | null;
    fdvToMcapRatio?: number | null;
    txCount24h?: number | null;
    crossSourceSpreadPct?: number | null;
    bidAskSpreadPct?: number | null;
    listingCex?: boolean;
    onlineTge?: boolean;
    hotTag?: boolean;
    chainName?: string | null;
    venue?: string | null;
    dexBuySellRatio1h?: number | null;
    dexNetBuyShare1hPct?: number | null;
    dexFlowAcceleration?: number | null;
    hoursSinceListing?: number | null;
    onlineAirdrop?: boolean;
    bnExclusive?: boolean;
    change24hPct?: number | null;
    momentumDecayFactor?: number | null;
    thompsonPriorTilt?: number | null;
    thompsonConfidenceMult?: number | null;
  };
}

export interface LiquidityBarrierProfile {
  liquidityTier: 'thin_liq' | 'mid_liq' | 'deep_liq';
  chainClass: 'dex_micro' | 'cex_major';
  sampleWindows: number;
  slBufferMult: number;
  tpReachMult: number;
  longSlFloorPct: number;
  longTp1CapPct: number;
  shortSlFloorPct: number;
  shortTp1CapPct: number;
  barrierModelLabel: string;
}

function pickQuantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const clamped = Math.max(0, Math.min(1, q));
  const idx = (sorted.length - 1) * clamped;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function computeLiquidityAdjustedBarrierProfile(params: {
  candles: Candle[];
  barsInHorizon: number;
  liquidityUsd?: number | null;
  chainName?: string | null;
}): LiquidityBarrierProfile {
  const { candles, barsInHorizon, liquidityUsd = null, chainName = null } = params;
  const liq = typeof liquidityUsd === 'number' && Number.isFinite(liquidityUsd) && liquidityUsd > 0 ? liquidityUsd : null;

  let liquidityTier: LiquidityBarrierProfile['liquidityTier'] = 'deep_liq';
  let slBufferMult = 1.0;
  let tpReachMult = 1.0;
  let tierLabel = 'Deep Liq ($1M+)';
  if (liq !== null && liq < 250_000) {
    liquidityTier = 'thin_liq';
    slBufferMult = 1.18;
    tpReachMult = 0.88;
    tierLabel = 'Thin Liq (<$250K)';
  } else if (liq !== null && liq < 1_000_000) {
    liquidityTier = 'mid_liq';
    slBufferMult = 1.06;
    tpReachMult = 0.96;
    tierLabel = 'Mid Liq ($250K–$1M)';
  }

  const isDexMicroChain = Boolean(
    chainName && /sol|bsc|bnb|base|sui|sonic|arbitrum|avax|eth|polygon/i.test(chainName)
  );
  const chainClass: LiquidityBarrierProfile['chainClass'] = isDexMicroChain ? 'dex_micro' : 'cex_major';
  const chainMult = isDexMicroChain ? 1.05 : 1.0;

  const winBars = Math.max(2, Math.min(24, Math.round(barsInHorizon)));
  const startIdx = Math.max(0, candles.length - 160);
  const longMaes: number[] = [];
  const longMfes: number[] = [];
  const shortMaes: number[] = [];
  const shortMfes: number[] = [];

  for (let t = startIdx; t < candles.length - winBars; t++) {
    const entry = candles[t]?.close;
    if (!entry || entry <= 0) continue;
    let minLow = entry;
    let maxHigh = entry;
    for (let s = t + 1; s <= t + winBars; s++) {
      const bar = candles[s];
      if (!bar) continue;
      if (bar.low > 0 && bar.low < minLow) minLow = bar.low;
      if (bar.high > 0 && bar.high > maxHigh) maxHigh = bar.high;
    }
    longMaes.push(Math.max(0, (entry - minLow) / entry));
    longMfes.push(Math.max(0, (maxHigh - entry) / entry));
    shortMaes.push(Math.max(0, (maxHigh - entry) / entry));
    shortMfes.push(Math.max(0, (entry - minLow) / entry));
  }

  longMaes.sort((a, b) => a - b);
  longMfes.sort((a, b) => a - b);
  shortMaes.sort((a, b) => a - b);
  shortMfes.sort((a, b) => a - b);

  const sampleWindows = longMaes.length;
  const rawLongMae = sampleWindows >= 8 ? pickQuantile(longMaes, 0.72) : 0.028;
  const rawLongMfe = sampleWindows >= 8 ? pickQuantile(longMfes, 0.65) : 0.055;
  const rawShortMae = sampleWindows >= 8 ? pickQuantile(shortMaes, 0.72) : 0.028;
  const rawShortMfe = sampleWindows >= 8 ? pickQuantile(shortMfes, 0.65) : 0.055;

  const longSlFloorPct = Number(
    Math.max(0.01, Math.min(0.14, rawLongMae * slBufferMult * chainMult)).toFixed(4)
  );
  const longTp1CapPct = Number(
    Math.max(0.015, Math.min(0.35, rawLongMfe * tpReachMult)).toFixed(4)
  );
  const shortSlFloorPct = Number(
    Math.max(0.01, Math.min(0.14, rawShortMae * slBufferMult * chainMult)).toFixed(4)
  );
  const shortTp1CapPct = Number(
    Math.max(0.015, Math.min(0.35, rawShortMfe * tpReachMult)).toFixed(4)
  );

  return {
    liquidityTier,
    chainClass,
    sampleWindows,
    slBufferMult,
    tpReachMult,
    longSlFloorPct,
    longTp1CapPct,
    shortSlFloorPct,
    shortTp1CapPct,
    barrierModelLabel: `MAE/MFE Quantile · ${tierLabel}`,
  };
}

const HORIZON_CONFIG: Record<ForecastHorizon, { hours: number; stepsOn1h: number }> = {
  '15m': { hours: 0.25, stepsOn1h: 0.25 },
  '30m': { hours: 0.5, stepsOn1h: 0.5 },
  '1h': { hours: 1, stepsOn1h: 1 },
  '2h': { hours: 2, stepsOn1h: 2 },
  '4h': { hours: 4, stepsOn1h: 4 },
  '6h': { hours: 6, stepsOn1h: 6 },
  '12h': { hours: 12, stepsOn1h: 12 },
  '24h': { hours: 24, stepsOn1h: 24 },
  '3d': { hours: 72, stepsOn1h: 72 },
  '7d': { hours: 168, stepsOn1h: 168 },
  '14d': { hours: 336, stepsOn1h: 336 },
  '30d': { hours: 720, stepsOn1h: 720 },
};

// US Equities trade 6.5 regular hours/day and ~5 sessions/week (21 sessions/month)
const STOCK_HORIZON_TRADING_HOURS: Record<ForecastHorizon, number> = {
  '15m': 0.25,
  '30m': 0.5,
  '1h': 1,
  '2h': 2,
  '4h': 4,
  '6h': 6,
  '12h': 13,
  '24h': 6.5, // 1 full regular trading session
  '3d': 19.5, // 3 trading sessions
  '7d': 32.5, // 5 trading sessions (1 week)
  '14d': 65, // 10 trading sessions (2 weeks)
  '30d': 136.5, // 21 trading sessions (1 month)
};

export const ALL_HORIZONS: ForecastHorizon[] = [
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '12h',
  '24h',
  '3d',
  '7d',
  '14d',
  '30d',
];

interface FeatureRow {
  x: number[]; // Strictly backward-looking features at index t
  y: number; // Volatility-normalized forward return at t + horizonSteps
  yRaw: number; // Raw forward log-return at t + horizonSteps
  localStepVol: number; // Local step volatility at t
  t: number;
  weight: number; // Exponential time-decay * regime similarity weight
  metaHit?: number; // 1 if TP1 barrier hit before SL barrier, 0 otherwise
}

// Normal CDF approximation (Abramowitz & Stegun)
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p =
    d *
    t *
    (0.3193815 +
      t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

function buildBtcReturnLookup(btcCandles?: Candle[]): Map<number, { r1: number; r6: number }> {
  const map = new Map<number, { r1: number; r6: number }>();
  if (!btcCandles || btcCandles.length < 8) return map;
  for (let i = 1; i < btcCandles.length; i++) {
    const c = btcCandles[i].close;
    const p1 = btcCandles[i - 1].close;
    const p6 = i >= 6 ? btcCandles[i - 6].close : p1;
    const r1 = c > 0 && p1 > 0 ? Math.log(c / p1) : 0;
    const r6 = c > 0 && p6 > 0 ? Math.log(c / p6) : r1;
    const bucket = Math.round(btcCandles[i].timestamp / 900_000) * 900_000;
    map.set(bucket, { r1, r6 });
  }
  return map;
}

function buildFundingLookup(
  history?: Array<{ timestamp: number; fundingRatePct: number }>
): Map<number, number> {
  const map = new Map<number, number>();
  if (!history || history.length === 0) return map;
  for (const h of history) {
    const bucket = Math.round(h.timestamp / 3_600_000) * 3_600_000;
    map.set(bucket, h.fundingRatePct);
  }
  return map;
}

function buildOiDeltaLookup(
  history?: Array<{ timestamp: number; openInterestUsd: number }>
): Map<number, number> {
  const map = new Map<number, number>();
  if (!history || history.length < 2) return map;
  const sorted = [...history].sort((a, b) => a.timestamp - b.timestamp);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[Math.max(0, i - 4)].openInterestUsd;
    const cur = sorted[i].openInterestUsd;
    const delta = prev > 0 ? Math.max(-0.25, Math.min(0.25, (cur - prev) / prev)) : 0;
    const bucket = Math.round(sorted[i].timestamp / 3_600_000) * 3_600_000;
    map.set(bucket, delta);
  }
  return map;
}

function buildTakerRatioLookup(
  history?: Array<{ timestamp: number; buySellRatio: number }>
): Map<number, number> {
  const map = new Map<number, number>();
  if (!history || history.length === 0) return map;
  for (const h of history) {
    const bucket = Math.round(h.timestamp / 3_600_000) * 3_600_000;
    map.set(bucket, h.buySellRatio);
  }
  return map;
}

function buildBasisLookup(
  history?: Array<{ timestamp: number; basisPct: number }>
): Map<number, number> {
  const map = new Map<number, number>();
  if (!history || history.length === 0) return map;
  for (const h of history) {
    const bucket = Math.round(h.timestamp / 3_600_000) * 3_600_000;
    map.set(bucket, h.basisPct);
  }
  return map;
}

function buildWhaleRatioLookup(
  history?: Array<{ timestamp: number; longShortRatio: number }>
): Map<number, number> {
  const map = new Map<number, number>();
  if (!history || history.length === 0) return map;
  for (const h of history) {
    const bucket = Math.round(h.timestamp / 3_600_000) * 3_600_000;
    map.set(bucket, h.longShortRatio);
  }
  return map;
}

function computeBackwardPocDist(candles: Candle[], idx: number, lookback = 48): number {
  const start = Math.max(0, idx - lookback + 1);
  if (idx - start < 8) return 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = start; i <= idx; i++) {
    if (candles[i].low < lo) lo = candles[i].low;
    if (candles[i].high > hi) hi = candles[i].high;
  }
  const span = hi - lo;
  if (span <= 0) return 0;
  const bins = 12;
  const step = span / bins;
  const vols = new Array<number>(bins).fill(0);
  for (let i = start; i <= idx; i++) {
    const mid = (candles[i].high + candles[i].low) / 2;
    const b = Math.max(0, Math.min(bins - 1, Math.floor((mid - lo) / step)));
    vols[b] += Math.max(0, candles[i].volume);
  }
  let bestB = 0;
  for (let b = 1; b < bins; b++) {
    if (vols[b] > vols[bestB]) bestB = b;
  }
  const poc = lo + (bestB + 0.5) * step;
  const c = candles[idx].close;
  return c > 0 ? Math.max(-0.15, Math.min(0.15, (c - poc) / c)) : 0;
}

function buildFeatureVector(
  candles: Candle[],
  idx: number,
  btcLookup?: Map<number, { r1: number; r6: number }>,
  ethLookup?: Map<number, { r1: number; r6: number }>,
  context?: ForecastCalibrationContext,
  fundingLookup?: Map<number, number>,
  oiDeltaLookup?: Map<number, number>,
  takerRatioLookup?: Map<number, number>,
  basisLookup?: Map<number, number>,
  whaleRatioLookup?: Map<number, number>
): number[] {
  const c = candles[idx].close;
  const r1 = idx >= 1 && candles[idx - 1].close > 0 ? Math.log(c / candles[idx - 1].close) : 0;
  const r3 = idx >= 3 && candles[idx - 3].close > 0 ? Math.log(c / candles[idx - 3].close) : r1;
  const r6 = idx >= 6 && candles[idx - 6].close > 0 ? Math.log(c / candles[idx - 6].close) : r3;
  const r12 = idx >= 12 && candles[idx - 12].close > 0 ? Math.log(c / candles[idx - 12].close) : r6;

  // Backward SMA20 ratio
  const start20 = Math.max(0, idx - 19);
  let sum20 = 0;
  for (let i = start20; i <= idx; i++) sum20 += candles[i].close;
  const sma20 = sum20 / (idx - start20 + 1);
  const maRatio20 = sma20 > 0 ? (c - sma20) / sma20 : 0;

  // Backward SMA50 ratio
  const start50 = Math.max(0, idx - 49);
  let sum50 = 0;
  for (let i = start50; i <= idx; i++) sum50 += candles[i].close;
  const sma50 = sum50 / (idx - start50 + 1);
  const maRatio50 = sma50 > 0 ? (c - sma50) / sma50 : 0;

  // Backward Bollinger %B & Bandwidth
  let sqDiff20 = 0;
  for (let i = start20; i <= idx; i++) sqDiff20 += (candles[i].close - sma20) ** 2;
  const std20 = Math.sqrt(sqDiff20 / Math.max(1, idx - start20 + 1));
  const bbPos = std20 > 0 ? Math.max(-2, Math.min(2, (c - sma20) / (2 * std20))) : 0;
  const zScore20 = std20 > 0 ? Math.max(-3.5, Math.min(3.5, (c - sma20) / std20)) : 0;

  // Backward EMA9 vs EMA20 normalized spread
  const emaStart = Math.max(0, idx - 24);
  let e9 = candles[emaStart].close;
  let e20 = candles[emaStart].close;
  for (let i = emaStart + 1; i <= idx; i++) {
    e9 = candles[i].close * (2 / 10) + e9 * (8 / 10);
    e20 = candles[i].close * (2 / 21) + e20 * (19 / 21);
  }
  const emaCross = e20 > 0 ? (e9 - e20) / e20 : 0;

  // Backward realized volatility & ATR(14) + Choppiness(14)
  const volStart = Math.max(1, idx - 13);
  const rets: number[] = [];
  let sumTr = 0;
  let maxHi = -Infinity;
  let minLo = Infinity;
  for (let i = volStart; i <= idx; i++) {
    if (candles[i - 1].close > 0) {
      rets.push(Math.log(candles[i].close / candles[i - 1].close));
    }
    const prevC = candles[i - 1].close;
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - prevC),
      Math.abs(candles[i].low - prevC)
    );
    sumTr += tr;
    if (candles[i].high > maxHi) maxHi = candles[i].high;
    if (candles[i].low < minLo) minLo = candles[i].low;
  }
  const meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdR =
    rets.length > 1
      ? Math.sqrt(rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / (rets.length - 1))
      : 0.01;

  // Normalized Choppiness Index [-1 = pure trend, +1 = pure chop]
  const range14 = maxHi - minLo;
  const chopRaw = range14 > 0 && sumTr > 0 ? (100 * Math.log10(sumTr / range14)) / Math.log10(14) : 50;
  const chopNorm = Math.max(-1, Math.min(1, (chopRaw - 50) / 25));

  // Backward TTM Squeeze proxy (2*std20 < 1.5*ATR14)
  const atr14Local = sumTr / Math.max(1, idx - volStart + 1);
  const ttmSqueezeFlag = atr14Local > 0 && 2 * std20 < 1.5 * atr14Local ? 1 : 0;

  // Backward RSI-like momentum ratio
  let gains = 0;
  let losses = 0;
  for (let i = volStart; i <= idx; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff > 0) gains += diff;
    else losses -= diff;
  }
  const rsiNorm = gains + losses === 0 ? 0 : (gains / (gains + losses)) * 2 - 1;

  // Backward volume z-score & 5-bar OBV directional flow
  let volSum = 0;
  for (let i = start20; i <= idx; i++) volSum += candles[i].volume;
  const volMean = volSum / (idx - start20 + 1);
  const volRatio = volMean > 0 ? Math.min(3, (candles[idx].volume - volMean) / volMean) : 0;

  let obvDelta = 0;
  const obvStart = Math.max(1, idx - 4);
  for (let i = obvStart; i <= idx; i++) {
    if (candles[i].close > candles[i - 1].close) obvDelta += candles[i].volume;
    else if (candles[i].close < candles[i - 1].close) obvDelta -= candles[i].volume;
  }
  const obvMomentum = volMean > 0 ? Math.max(-3, Math.min(3, obvDelta / (5 * volMean))) : 0;

  // 10-bar Close-Location Buying Pressure [-1, +1]
  const bpStart = Math.max(0, idx - 9);
  let buyVol = 0;
  let totVol = 0;
  for (let i = bpStart; i <= idx; i++) {
    const hl = candles[i].high - candles[i].low;
    const ratio = hl > 0 ? (candles[i].close - candles[i].low) / hl : 0.5;
    buyVol += candles[i].volume * ratio;
    totVol += candles[i].volume;
  }
  const buyingPressure = totVol > 0 ? (buyVol / totVol) * 2 - 1 : 0;

  // Intrabar range / close
  const rangePct = c > 0 ? (candles[idx].high - candles[idx].low) / c : 0;

  // Cross-Asset BTC Beta / Lead-Lag features (strictly backward-looking at timestamp t)
  const bucket = Math.round(candles[idx].timestamp / 900_000) * 900_000;
  const btcMatch =
    btcLookup?.get(bucket) ??
    btcLookup?.get(bucket - 900_000) ??
    btcLookup?.get(bucket + 900_000);
  const btcR1 = btcMatch ? btcMatch.r1 : r1;
  const btcR6 = btcMatch ? btcMatch.r6 : r6;
  const relPerfVsBtc = r6 - btcR6;

  // Historical time-aligned Funding Rate & Open-Interest Δ% (no future leakage)
  const hourBucket = Math.round(candles[idx].timestamp / 3_600_000) * 3_600_000;
  const histFunding =
    fundingLookup?.get(hourBucket) ??
    fundingLookup?.get(hourBucket - 3_600_000) ??
    (idx === candles.length - 1 ? context?.fundingRatePct ?? 0 : 0);
  const fundingNorm = Math.max(-1, Math.min(1, histFunding / 0.05));

  const histOiDelta =
    oiDeltaLookup?.get(hourBucket) ??
    oiDeltaLookup?.get(hourBucket - 3_600_000) ??
    0;
  const oiPriceDiv = Math.max(-1, Math.min(1, histOiDelta * (r3 >= 0 ? 4 : -4)));

  // UTC Session & 8h Funding Settlement Clock Cyclicals
  const utcDate = new Date(candles[idx].timestamp);
  const utcHour = utcDate.getUTCHours() + utcDate.getUTCMinutes() / 60;
  const sessionSin = Math.sin((2 * Math.PI * utcHour) / 24);
  const sessionCos = Math.cos((2 * Math.PI * utcHour) / 24);
  const fundingCycleCos = Math.cos((2 * Math.PI * (utcHour % 8)) / 8);

  const ethMatch =
    ethLookup?.get(bucket) ??
    ethLookup?.get(bucket - 900_000) ??
    ethLookup?.get(bucket + 900_000);
  const ethR6 = ethMatch ? ethMatch.r6 : btcR6;
  const ethBtcRot6 = ethR6 - btcR6;

  // Historical time-aligned Binance Taker Ratio, Bybit Whale Ratio & Binance Futures Basis (non-zero across history!)
  const histTaker =
    takerRatioLookup?.get(hourBucket) ??
    takerRatioLookup?.get(hourBucket - 3_600_000) ??
    null;
  const histWhale =
    whaleRatioLookup?.get(hourBucket) ??
    whaleRatioLookup?.get(hourBucket - 3_600_000) ??
    null;
  const takerNorm =
    histTaker !== null
      ? Math.max(-1, Math.min(1, (histTaker - 1) * 2.5))
      : buyingPressure * 0.45;
  const whaleNorm =
    histWhale !== null
      ? Math.max(-1, Math.min(1, (histWhale - 1) * 2.0))
      : 0;
  const flowMomentumSignal = 0.65 * takerNorm + 0.35 * whaleNorm;

  const histBasis =
    basisLookup?.get(hourBucket) ??
    basisLookup?.get(hourBucket - 3_600_000) ??
    null;
  const basisNorm =
    histBasis !== null ? Math.max(-1, Math.min(1, histBasis / 0.08)) : fundingNorm * 0.5;
  const localPocDist = computeBackwardPocDist(candles, idx, 48);
  const structureValueFeature = 0.55 * basisNorm - 0.45 * Math.max(-1, Math.min(1, localPocDist * 12));

  // Causal OHLCV microstructure features (indices 28..29): Volume-Pressure Absorption & Wick Rejection Asymmetry
  const volAbsorptionShock = Math.max(-2, Math.min(2, volRatio * buyingPressure));
  const curHl = Math.max(1e-12, candles[idx].high - candles[idx].low);
  const upperWick = candles[idx].high - Math.max(candles[idx].open, candles[idx].close);
  const lowerWick = Math.min(candles[idx].open, candles[idx].close) - candles[idx].low;
  const wickRejectionRatio = Math.max(-1, Math.min(1, (lowerWick - upperWick) / curHl));

  // Causal multi-scale TCN sequence features (indices 30..33) for TCN-Seq model
  const seqSig = extractTemporalSequenceSignals(candles, idx, context?.mtfBiasScore ?? 0);

  return [
    r1,
    r3,
    r6,
    r12,
    maRatio20,
    maRatio50,
    emaCross,
    bbPos,
    stdR,
    rsiNorm,
    volRatio,
    obvMomentum,
    rangePct,
    zScore20,
    chopNorm,
    ttmSqueezeFlag,
    buyingPressure,
    btcR1,
    btcR6,
    relPerfVsBtc,
    fundingNorm,
    oiPriceDiv,
    sessionSin,
    sessionCos,
    fundingCycleCos,
    flowMomentumSignal,
    structureValueFeature,
    (r6 - 0.85 * btcR6) + 0.2 * ethBtcRot6,
    volAbsorptionShock,
    wickRejectionRatio,
    seqSig.mtfStackAlignment,
    seqSig.tcnMicroImpulse,
    seqSig.tcnSwingWave,
    seqSig.tcnMacroRegime,
  ];
}

// Decision Stump / Depth-2 Tree node for gradient boosting & RF
interface TreeNode {
  featureIdx: number;
  threshold: number;
  leftVal: number;
  rightVal: number;
  left?: TreeNode;
  right?: TreeNode;
}

function fitStump(
  rows: Array<{ x: number[]; target: number; weight?: number }>,
  allowedFeatures: number[],
  l2Reg: number,
  hessianWeight = 1
): TreeNode {
  const n = rows.length;
  let totalWeight = 0;
  let totalSum = 0;
  for (const r of rows) {
    const w = r.weight ?? 1;
    totalWeight += w;
    totalSum += w * r.target;
  }
  const baseVal = totalSum / (totalWeight * hessianWeight + l2Reg);
  if (n < 6) {
    return { featureIdx: 0, threshold: 0, leftVal: baseVal, rightVal: baseVal };
  }

  let bestGain = -Infinity;
  let bestNode: TreeNode = { featureIdx: 0, threshold: 0, leftVal: baseVal, rightVal: baseVal };

  for (const fIdx of allowedFeatures) {
    const vals = rows.map((r) => r.x[fIdx]).sort((a, b) => a - b);
    const quantiles = [0.25, 0.5, 0.75];
    for (const q of quantiles) {
      const thresh = vals[Math.min(vals.length - 1, Math.floor(vals.length * q))];
      let leftSum = 0;
      let leftW = 0;
      let leftCnt = 0;
      let rightSum = 0;
      let rightW = 0;
      let rightCnt = 0;
      for (const r of rows) {
        const w = r.weight ?? 1;
        if (r.x[fIdx] <= thresh) {
          leftSum += w * r.target;
          leftW += w;
          leftCnt++;
        } else {
          rightSum += w * r.target;
          rightW += w;
          rightCnt++;
        }
      }
      if (leftCnt < 3 || rightCnt < 3) continue;
      const gain =
        (leftSum * leftSum) / (leftW * hessianWeight + l2Reg) +
        (rightSum * rightSum) / (rightW * hessianWeight + l2Reg) -
        (totalSum * totalSum) / (totalWeight * hessianWeight + l2Reg);

      if (gain > bestGain) {
        bestGain = gain;
        bestNode = {
          featureIdx: fIdx,
          threshold: thresh,
          leftVal: leftSum / (leftW * hessianWeight + l2Reg),
          rightVal: rightSum / (rightW * hessianWeight + l2Reg),
        };
      }
    }
  }
  return bestNode;
}

function predictTree(node: TreeNode, x: number[]): number {
  if (x[node.featureIdx] <= node.threshold) {
    return node.left ? predictTree(node.left, x) : node.leftVal;
  }
  return node.right ? predictTree(node.right, x) : node.rightVal;
}

function weightedMeanY(train: FeatureRow[]): number {
  let num = 0;
  let den = 0;
  for (const r of train) {
    num += r.weight * r.y;
    den += r.weight;
  }
  return den > 0 ? num / den : 0;
}

// 1. LightGBM-style Leaf-Wise GBDT (time-decayed & regime-weighted splits + shrinkage)
function trainLightGBM(train: FeatureRow[], xTest: number[]): number {
  if (train.length < 12) return 0;
  const meanY = weightedMeanY(train);
  const preds = new Array(train.length).fill(meanY);
  const lr = 0.1;
  const trees: TreeNode[] = [];
  const allFeatures = train[0].x.map((_, i) => i);

  for (let m = 0; m < 9; m++) {
    const residuals = train.map((r, i) => ({ x: r.x, target: r.y - preds[i], weight: r.weight }));
    const stump = fitStump(residuals, allFeatures, 4.0);
    const leftRows = residuals.filter((r) => r.x[stump.featureIdx] <= stump.threshold);
    const rightRows = residuals.filter((r) => r.x[stump.featureIdx] > stump.threshold);
    if (leftRows.length >= rightRows.length && leftRows.length >= 10) {
      stump.left = fitStump(leftRows, allFeatures, 4.0);
    } else if (rightRows.length >= 10) {
      stump.right = fitStump(rightRows, allFeatures, 4.0);
    }
    trees.push(stump);
    for (let i = 0; i < train.length; i++) {
      preds[i] += lr * predictTree(stump, train[i].x);
    }
  }

  let out = meanY;
  for (const t of trees) out += lr * predictTree(t, xTest);
  return out;
}

// 2. XGBoost-style Depth-Wise Regularized GBDT (second-order L2 penalty)
function trainXGBoost(train: FeatureRow[], xTest: number[]): number {
  if (train.length < 12) return 0;
  const meanY = weightedMeanY(train);
  const preds = new Array(train.length).fill(meanY);
  const lr = 0.09;
  const trees: TreeNode[] = [];
  const allFeatures = train[0].x.map((_, i) => i);

  for (let m = 0; m < 9; m++) {
    const residuals = train.map((r, i) => ({ x: r.x, target: r.y - preds[i], weight: r.weight }));
    const root = fitStump(residuals, allFeatures, 6.0, 1.0);
    const leftRows = residuals.filter((r) => r.x[root.featureIdx] <= root.threshold);
    const rightRows = residuals.filter((r) => r.x[root.featureIdx] > root.threshold);
    if (leftRows.length >= 8) root.left = fitStump(leftRows, allFeatures, 6.0, 1.0);
    if (rightRows.length >= 8) root.right = fitStump(rightRows, allFeatures, 6.0, 1.0);
    trees.push(root);
    for (let i = 0; i < train.length; i++) {
      preds[i] += lr * predictTree(root, train[i].x);
    }
  }

  let out = meanY;
  for (const t of trees) out += lr * predictTree(t, xTest);
  return out;
}

// 3. CatBoost-style Oblivious / Symmetric Trees
function trainCatBoost(train: FeatureRow[], xTest: number[]): number {
  if (train.length < 12) return 0;
  const meanY = weightedMeanY(train);
  const preds = new Array(train.length).fill(meanY);
  const lr = 0.08;
  const trees: Array<{
    f1: number;
    t1: number;
    f2: number;
    t2: number;
    leaves: [number, number, number, number];
  }> = [];
  const allFeatures = train[0].x.map((_, i) => i);

  for (let m = 0; m < 9; m++) {
    const residuals = train.map((r, i) => ({ x: r.x, target: r.y - preds[i], weight: r.weight }));
    const s1 = fitStump(residuals, allFeatures, 5.0);
    const s2 = fitStump(residuals, allFeatures.filter((f) => f !== s1.featureIdx), 5.0);
    const sums = [0, 0, 0, 0];
    const cnts = [0, 0, 0, 0];
    for (const r of residuals) {
      const b1 = r.x[s1.featureIdx] <= s1.threshold ? 0 : 1;
      const b2 = r.x[s2.featureIdx] <= s2.threshold ? 0 : 1;
      const cell = b1 * 2 + b2;
      sums[cell] += r.weight * r.target;
      cnts[cell] += r.weight;
    }
    const leaves: [number, number, number, number] = [
      sums[0] / (cnts[0] + 5),
      sums[1] / (cnts[1] + 5),
      sums[2] / (cnts[2] + 5),
      sums[3] / (cnts[3] + 5),
    ];
    trees.push({ f1: s1.featureIdx, t1: s1.threshold, f2: s2.featureIdx, t2: s2.threshold, leaves });
    for (let i = 0; i < train.length; i++) {
      const b1 = train[i].x[s1.featureIdx] <= s1.threshold ? 0 : 1;
      const b2 = train[i].x[s2.featureIdx] <= s2.threshold ? 0 : 1;
      preds[i] += lr * leaves[b1 * 2 + b2];
    }
  }

  let out = meanY;
  for (const t of trees) {
    const b1 = xTest[t.f1] <= t.t1 ? 0 : 1;
    const b2 = xTest[t.f2] <= t.t2 ? 0 : 1;
    out += lr * t.leaves[b1 * 2 + b2];
  }
  return out;
}

// 4. Random Forest (deterministic stratified bagging across feature subsets)
function trainRandomForest(train: FeatureRow[], xTest: number[]): number {
  if (train.length < 12) return 0;
  const numTrees = 10;
  const numFeatures = train[0].x.length;
  let totalPred = 0;

  for (let b = 0; b < numTrees; b++) {
    const sample: Array<{ x: number[]; target: number; weight: number }> = [];
    for (let i = 0; i < train.length; i++) {
      const idx = (i * 7 + b * 13) % train.length;
      sample.push({ x: train[idx].x, target: train[idx].y, weight: train[idx].weight });
    }
    const subsetFeatures: number[] = [];
    for (let f = 0; f < numFeatures; f++) {
      if ((f + b) % 3 === 0 || subsetFeatures.length < 6) {
        subsetFeatures.push(f);
      }
    }
    const root = fitStump(sample, subsetFeatures, 2.0);
    const leftRows = sample.filter((r) => r.x[root.featureIdx] <= root.threshold);
    const rightRows = sample.filter((r) => r.x[root.featureIdx] > root.threshold);
    if (leftRows.length >= 6) root.left = fitStump(leftRows, subsetFeatures, 2.0);
    if (rightRows.length >= 6) root.right = fitStump(rightRows, subsetFeatures, 2.0);
    totalPred += predictTree(root, xTest);
  }
  return totalPred / numTrees;
}

// 5. ARIMA(3,1,1)-style regularized autoregressive model on stationary returns + cross-asset & funding lead-lag
function trainARIMA(train: FeatureRow[], xTest: number[]): number {
  if (train.length < 12) return 0;
  const meanY = weightedMeanY(train);
  const dims = 7;
  const weights = [meanY * 0.4, 0, 0, 0, 0, 0, 0];
  const lr = 0.05;
  let totalW = 0;
  for (const r of train) totalW += r.weight;
  totalW = Math.max(1, totalW);

  for (let epoch = 0; epoch < 22; epoch++) {
    const grad = new Array(dims).fill(0);
    for (const row of train) {
      const feats = [1, row.x[0], row.x[1], row.x[4], row.x[13] ?? 0, row.x[17] ?? 0, row.x[20] ?? 0];
      let pred = 0;
      for (let d = 0; d < dims; d++) pred += weights[d] * feats[d];
      const err = pred - row.y;
      for (let d = 0; d < dims; d++) {
        grad[d] += row.weight * err * feats[d] + 0.025 * weights[d];
      }
    }
    for (let d = 0; d < dims; d++) {
      weights[d] -= (lr * grad[d]) / totalW;
    }
  }
  const testFeats = [1, xTest[0], xTest[1], xTest[4], xTest[13] ?? 0, xTest[17] ?? 0, xTest[20] ?? 0];
  let out = 0;
  for (let d = 0; d < dims; d++) out += weights[d] * testFeats[d];
  return out;
}

/**
 * Direct Triple-Barrier Meta-Labeling Classifier (L2 Regularized Logistic Regression):
 * Predicts P(TP1 barrier hit before SL barrier | features) from historical intrabar path excursions.
 */
function trainTripleBarrierMetaModel(train: FeatureRow[], xTest: number[]): number {
  const labeled = train.filter((r) => r.metaHit === 0 || r.metaHit === 1);
  if (labeled.length < 14) return 55;
  const dims = 10;
  const w = new Array(dims).fill(0);
  const lr = 0.14;
  const extract = (x: number[]) => [
    1,
    Math.max(-2, Math.min(2, x[13] ?? 0)), // zScore20
    x[14] ?? 0, // chopNorm
    x[15] ?? 0, // ttmSqueezeFlag
    x[16] ?? 0, // buyingPressure
    Math.max(-1, Math.min(1, (x[19] ?? 0) * 15)), // relPerfVsBtc
    x[20] ?? 0, // fundingNorm
    x[21] ?? 0, // oiPriceDiv
    Math.max(-2, Math.min(2, x[28] ?? 0)), // volAbsorptionShock
    x[29] ?? 0, // wickRejectionRatio
  ];

  for (let epoch = 0; epoch < 24; epoch++) {
    const grad = new Array(dims).fill(0);
    let wSum = 0;
    for (const row of labeled) {
      const f = extract(row.x);
      let z = 0;
      for (let d = 0; d < dims; d++) z += w[d] * f[d];
      const p = 1 / (1 + Math.exp(-Math.max(-8, Math.min(8, z))));
      const diff = (p - (row.metaHit ?? 0)) * row.weight;
      wSum += row.weight;
      for (let d = 0; d < dims; d++) {
        grad[d] += diff * f[d] + 0.04 * w[d];
      }
    }
    const denom = Math.max(1, wSum);
    for (let d = 0; d < dims; d++) {
      w[d] -= (lr * grad[d]) / denom;
    }
  }

  const tf = extract(xTest);
  let zOut = 0;
  for (let d = 0; d < dims; d++) zOut += w[d] * tf[d];
  const prob = 1 / (1 + Math.exp(-Math.max(-6, Math.min(6, zOut))));
  return Number((prob * 100).toFixed(1));
}

function clampReturn(r: number, maxAbsReturn: number): number {
  return Math.max(-maxAbsReturn, Math.min(maxAbsReturn, r));
}

function roundPrice(p: number): number {
  if (!Number.isFinite(p) || p === 0) return 0;
  const abs = Math.abs(p);
  if (abs >= 1000) return Number(p.toFixed(2));
  if (abs >= 10) return Number(p.toFixed(3));
  if (abs >= 1) return Number(p.toFixed(4));
  if (abs >= 0.01) return Number(p.toFixed(5));
  if (abs >= 0.0001) return Number(p.toFixed(7));
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
  const decimals = Math.min(12, Math.max(7, leadingZeros + 5));
  return Number(p.toFixed(decimals));
}

function fmtUsd(p: number): string {
  const r = roundPrice(p);
  const abs = Math.abs(r);
  if (abs === 0) return '$0.00';
  if (abs < 0.0001) {
    const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
    const decimals = Math.min(10, Math.max(6, leadingZeros + 4));
    return `$${r.toFixed(decimals).replace(/0+$/, '')}`;
  }
  return `$${r.toLocaleString('en-US', {
    minimumFractionDigits: abs >= 100 ? 2 : abs >= 1 ? 3 : 4,
    maximumFractionDigits: abs >= 100 ? 2 : abs >= 1 ? 3 : 6,
  })}`;
}

/**
 * Path-Dependent Triple-Barrier Simulation:
 * Simulates 240 bootstrapped return paths (using empirical recent log-returns centered around model drift)
 * to calculate the true path-dependent probability of hitting TP1 before Stop Loss within the horizon.
 */
function simulatePathBarrierProbabilities(params: {
  bias: 'Long' | 'Short' | 'Neutral';
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  ensembleReturn: number;
  recentReturns: number[];
  barsInHorizon: number;
  seedPrice: number;
}): { tp1HitProbPct: number; slHitProbPct: number } {
  const {
    bias,
    entryPrice,
    stopLoss,
    takeProfit1,
    ensembleReturn,
    recentReturns,
    barsInHorizon,
    seedPrice,
  } = params;

  const isShort = bias === 'Short';
  const steps = Math.max(4, Math.min(48, Math.round(barsInHorizon * (barsInHorizon <= 2 ? 4 : 1))));
  const emp = recentReturns.length >= 8 ? recentReturns : [-0.008, -0.004, 0, 0.004, 0.008, 0.011, -0.011];
  const empMean = emp.reduce((a, b) => a + b, 0) / emp.length;
  const centered = emp.map((r) => r - empMean);
  const perStepDrift = ensembleReturn / steps;

  const paths = 240;
  let tp1Hits = 0;
  let slHits = 0;
  let state = Math.max(1, Math.floor(seedPrice * 10000)) % 2147483647;
  const nextRand = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };

  for (let p = 0; p < paths; p++) {
    let px = entryPrice;
    let outcome: 'tp' | 'sl' | 'open' = 'open';
    for (let s = 0; s < steps; s++) {
      const idx = Math.floor(nextRand() * centered.length);
      const shock = centered[idx];
      // Simulate intrabar high/low excursion using typical 0.45x shock envelope
      const stepReturn = perStepDrift + shock * Math.sqrt(Math.max(0.25, barsInHorizon / steps));
      const nextPx = px * Math.exp(stepReturn);
      const hi = Math.max(px, nextPx) * (1 + Math.abs(shock) * 0.28);
      const lo = Math.min(px, nextPx) * (1 - Math.abs(shock) * 0.28);

      if (!isShort) {
        if (lo <= stopLoss) {
          outcome = 'sl';
          break;
        }
        if (hi >= takeProfit1) {
          outcome = 'tp';
          break;
        }
      } else {
        if (hi >= stopLoss) {
          outcome = 'sl';
          break;
        }
        if (lo <= takeProfit1) {
          outcome = 'tp';
          break;
        }
      }
      px = nextPx;
    }
    if (outcome === 'tp') tp1Hits++;
    else if (outcome === 'sl') slHits++;
  }

  return {
    tp1HitProbPct: Number(((tp1Hits / paths) * 100).toFixed(1)),
    slHitProbPct: Number(((slHits / paths) * 100).toFixed(1)),
  };
}

function findStrongestLiquidityWall(
  levels: Array<{ price: number; quantity: number; totalUsd: number }> | undefined,
  minPrice: number,
  maxPrice: number
): { price: number; totalUsd: number } | null {
  if (!levels || levels.length === 0) return null;
  const inRange = levels.filter((l) => l.price >= minPrice && l.price <= maxPrice && l.totalUsd > 0);
  if (inRange.length === 0) return null;
  const avgUsd = levels.reduce((a, l) => a + l.totalUsd, 0) / levels.length;
  const strongest = [...inRange].sort((a, b) => b.totalUsd - a.totalUsd)[0];
  // Require wall to be >= 1.35x average level size to be meaningful
  return strongest && strongest.totalUsd >= avgUsd * 1.35 ? strongest : null;
}

function buildHorizonPriceIdea(params: {
  horizon: ForecastHorizon;
  currentPrice: number;
  predictedPrice: number;
  bullishTarget: number;
  bearishTarget: number;
  expectedChangePct: number;
  ensembleReturn: number;
  bullishProb: number;
  bearishProb: number;
  horizonVol: number;
  localAtr14: number;
  barsInHorizon: number;
  recentReturns: number[];
  context?: ForecastCalibrationContext;
  barrierProfile?: LiquidityBarrierProfile | null;
  slMagnetMultiplier?: number;
}): HorizonPriceIdea {
  const {
    horizon,
    currentPrice,
    predictedPrice,
    bullishTarget,
    bearishTarget,
    expectedChangePct,
    ensembleReturn,
    bullishProb,
    bearishProb,
    horizonVol,
    localAtr14,
    barsInHorizon,
    recentReturns,
    context,
    barrierProfile,
    slMagnetMultiplier = 1.0,
  } = params;

  const hSigma = Math.max(currentPrice * 0.002, currentPrice * horizonVol);
  const atr = localAtr14 > 0 ? localAtr14 : context?.atr14 && context.atr14 > 0 ? context.atr14 : hSigma * 0.6;
  const mtfScore = context?.mtfBiasScore ?? 0;

  const probEdge = bullishProb - bearishProb;
  let bias: 'Long' | 'Short' | 'Neutral' = 'Neutral';
  if ((expectedChangePct >= 0.15 && probEdge >= 1.5) || (probEdge >= 5 && mtfScore >= 0.15)) {
    bias = 'Long';
  } else if ((expectedChangePct <= -0.15 && probEdge <= -1.5) || (probEdge <= -5 && mtfScore <= -0.15)) {
    bias = 'Short';
  }

  const supports = [...(context?.supportLevels ?? [])].filter((s) => s > 0 && s < currentPrice).sort((a, b) => b - a);
  const resistances = [...(context?.resistanceLevels ?? [])].filter((r) => r > currentPrice).sort((a, b) => a - b);

  const bullOBs = (context?.orderBlocks ?? [])
    .filter((ob) => ob.direction === 'bullish' && ob.high <= currentPrice * 1.01)
    .sort((a, b) => b.high - a.high);
  const bearOBs = (context?.orderBlocks ?? [])
    .filter((ob) => ob.direction === 'bearish' && ob.low >= currentPrice * 0.99)
    .sort((a, b) => a.low - b.low);

  const bullFVGs = (context?.fairValueGaps ?? [])
    .filter((f) => f.direction === 'bullish' && !f.mitigated && f.top <= currentPrice * 1.005)
    .sort((a, b) => b.top - a.top);
  const bearFVGs = (context?.fairValueGaps ?? [])
    .filter((f) => f.direction === 'bearish' && !f.mitigated && f.bottom >= currentPrice * 0.995)
    .sort((a, b) => a.bottom - b.bottom);

  const maxPullbackDist = Math.min(hSigma * 1.25, Math.max(hSigma * 0.85, atr * Math.sqrt(Math.max(0.5, barsInHorizon))));
  let liquiditySnapped = false;
  const vpvr = context?.vpvr;

  if (bias === 'Long') {
    let entryHigh = currentPrice * 1.0005;
    let entryLow = currentPrice - 0.35 * hSigma;
    let anchorLabel = 'ML Trend Continuation Pullback';

    if (bullFVGs[0] && currentPrice - bullFVGs[0].top <= maxPullbackDist) {
      entryLow = Math.max(bullFVGs[0].bottom, currentPrice - maxPullbackDist);
      entryHigh = Math.min(currentPrice, bullFVGs[0].top);
      anchorLabel = 'Unmitigated Bullish FVG Demand';
    } else if (bullOBs[0] && currentPrice - bullOBs[0].high <= maxPullbackDist) {
      entryLow = Math.max(bullOBs[0].low, currentPrice - maxPullbackDist);
      entryHigh = Math.min(currentPrice, bullOBs[0].high);
      anchorLabel = 'Bullish Order Block Retest';
    } else if (supports[0] && currentPrice - supports[0] <= maxPullbackDist) {
      entryLow = supports[0];
      entryHigh = Math.min(currentPrice, supports[0] + 0.28 * hSigma);
      anchorLabel = 'Clustered Support Demand';
    } else if (vpvr && vpvr.valPrice > 0 && vpvr.valPrice < currentPrice && currentPrice - vpvr.valPrice <= maxPullbackDist) {
      entryLow = vpvr.valPrice;
      entryHigh = Math.min(currentPrice, vpvr.valPrice + 0.25 * hSigma);
      anchorLabel = 'VPVR Value Area Low Support';
    } else if (context?.vwap && context.vwap < currentPrice && currentPrice - context.vwap <= maxPullbackDist) {
      entryLow = context.vwap;
      entryHigh = currentPrice - 0.1 * hSigma;
      anchorLabel = 'VWAP Equilibrium Pullback';
    }

    // L2 Bid Wall Snapping: front-run institutional bid wall just below spot
    const bidWall = findStrongestLiquidityWall(
      context?.orderBook?.topBids,
      currentPrice - maxPullbackDist,
      currentPrice * 0.999
    );
    if (bidWall) {
      entryLow = Math.max(entryLow, bidWall.price * 1.0008);
      entryHigh = Math.max(entryLow * 1.001, Math.min(currentPrice, bidWall.price * 1.0025));
      anchorLabel = `${anchorLabel} + L2 Bid Wall`;
      liquiditySnapped = true;
    }

    if (entryLow > entryHigh) {
      const tmp = entryLow;
      entryLow = entryHigh * 0.996;
      entryHigh = tmp;
    }
    const entryMid = (entryLow + entryHigh) / 2;

    const empiricalP90 = context?.empirical90ErrorPctByHorizon?.[horizon];
    const conformalWickFloor =
      empiricalP90 && empiricalP90 > 0
        ? Math.min(hSigma * 1.45, currentPrice * (empiricalP90 / 100) * 0.42)
        : 0;
    const liqBarrierSlFloor =
      barrierProfile && barrierProfile.sampleWindows >= 8
        ? currentPrice * barrierProfile.longSlFloorPct * 0.72
        : 0;
    const minStopDist =
      Math.max(0.65 * hSigma, 0.45 * atr, conformalWickFloor, liqBarrierSlFloor) *
      Math.max(1.0, Math.min(1.25, slMagnetMultiplier));

    const maxShortHorizonStopDist =
      barsInHorizon <= 24
        ? Math.max(minStopDist, 1.35 * hSigma)
        : Math.max(minStopDist, 1.55 * hSigma);
    const vpvrSupportFloor = vpvr && vpvr.valPrice < entryLow * 0.997 ? vpvr.valPrice : null;
    const nearestSupportBelow = supports.find((s) => s < entryLow * 0.998) ?? vpvrSupportFloor;
    const rawStop = nearestSupportBelow
      ? Math.max(entryLow - maxShortHorizonStopDist, nearestSupportBelow - 0.25 * atr)
      : entryLow - minStopDist;
    const stopLossRaw = Math.min(entryLow * 0.997, rawStop);
    const risk = Math.max(entryMid * 0.001, entryMid - stopLossRaw);

    let tp1Candidate = resistances[0] && resistances[0] > entryMid + 0.7 * risk ? Math.min(bullishTarget, resistances[0]) : predictedPrice;
    // VPVR POC / VAH Wall Snapping: set TP1 slightly ahead of heavy Volume-by-Price supply shelf
    if (vpvr) {
      const vpvrWalls = [vpvr.pocPrice, vpvr.vahPrice]
        .filter((w) => w > entryMid + 0.7 * risk && w <= bullishTarget * 1.03)
        .sort((a, b) => a - b);
      if (vpvrWalls[0]) {
        tp1Candidate = Math.min(tp1Candidate, vpvrWalls[0] * 0.9985);
      }
    }
    // L2 Ask Wall Snapping: take profit slightly ahead of heavy overhead ask liquidity
    const askWall = findStrongestLiquidityWall(
      context?.orderBook?.topAsks,
      entryHigh + 0.5 * risk,
      bullishTarget * 1.02
    );
    if (askWall) {
      tp1Candidate = Math.min(tp1Candidate, askWall.price * 0.9992);
      liquiditySnapped = true;
    }

    const barrierTp1Cap =
      barrierProfile && barrierProfile.sampleWindows >= 8
        ? Math.max(entryHigh + 0.65 * risk, entryMid * (1 + barrierProfile.longTp1CapPct))
        : Infinity;
    const tp1Upper = Math.min(barrierTp1Cap, Math.max(entryHigh * 1.004, bullishTarget * 1.08));
    const takeProfit1Raw = Math.max(
      entryHigh + 0.35 * risk,
      Math.min(tp1Upper, Math.max(tp1Candidate, entryMid + 1.12 * risk))
    );
    const boundedStructRes2 =
      resistances[1] && resistances[1] <= Math.max(takeProfit1Raw * 1.03, bullishTarget * 1.25)
        ? resistances[1]
        : bullishTarget;
    const rawTp2 = Math.max(takeProfit1Raw + 0.55 * risk, bullishTarget, boundedStructRes2);
    const tp2Cap = horizonVol >= 0.06 ? Math.max(takeProfit1Raw * 1.02, entryMid + 2.95 * risk) : rawTp2;
    const takeProfit2Raw = Math.min(tp2Cap, rawTp2);

    let rEntryLow = roundPrice(entryLow);
    let rEntryHigh = roundPrice(entryHigh);
    let rStop = roundPrice(stopLossRaw);
    let rTp1 = roundPrice(takeProfit1Raw);
    let rTp2 = roundPrice(takeProfit2Raw);
    if (rEntryLow > rEntryHigh) {
      const tmp = rEntryLow;
      rEntryLow = rEntryHigh;
      rEntryHigh = tmp;
    }
    const tick = Math.max(1e-12, rEntryHigh * 0.002);
    if (rStop >= rEntryLow) {
      rStop = roundPrice(Math.max(1e-12, rEntryLow - tick));
    }
    if (rTp1 <= rEntryHigh) {
      rTp1 = roundPrice(rEntryHigh + tick);
    }
    if (rTp2 <= rTp1) {
      rTp2 = roundPrice(rTp1 + tick);
    }
    const rMid = Math.max(1e-12, (rEntryLow + rEntryHigh) / 2);
    const roundedRisk = Math.max(1e-12, rMid - rStop);
    const rr = Number(((rTp1 - rMid) / roundedRisk).toFixed(2));

    const barrierProbs = simulatePathBarrierProbabilities({
      bias,
      entryPrice: rMid,
      stopLoss: rStop,
      takeProfit1: rTp1,
      ensembleReturn,
      recentReturns,
      barsInHorizon,
      seedPrice: currentPrice,
    });

    const rationale = `${anchorLabel} on ${horizon}. Path TP1 odds ${barrierProbs.tp1HitProbPct}% vs SL ${barrierProbs.slHitProbPct}%. Target ${fmtUsd(rTp1)}–${fmtUsd(rTp2)}; invalidation < ${fmtUsd(rStop)}.`;

    return {
      bias,
      entryZoneLow: rEntryLow,
      entryZoneHigh: rEntryHigh,
      stopLoss: rStop,
      takeProfit1: rTp1,
      takeProfit2: rTp2,
      riskRewardRatio: rr,
      invalidationPrice: rStop,
      setupType: anchorLabel,
      rationale,
      tp1HitProbPct: barrierProbs.tp1HitProbPct,
      slHitProbPct: barrierProbs.slHitProbPct,
      liquiditySnapped,
      barrierModelLabel: barrierProfile?.barrierModelLabel,
    };
  }

  if (bias === 'Short') {
    let entryLow = currentPrice * 0.9995;
    let entryHigh = currentPrice + 0.35 * hSigma;
    let anchorLabel = 'Bearish Supply Rejection';

    if (bearFVGs[0] && bearFVGs[0].bottom - currentPrice <= maxPullbackDist) {
      entryLow = Math.max(currentPrice, bearFVGs[0].bottom);
      entryHigh = Math.min(bearFVGs[0].top, currentPrice + maxPullbackDist);
      anchorLabel = 'Unmitigated Bearish FVG Supply';
    } else if (bearOBs[0] && bearOBs[0].low - currentPrice <= maxPullbackDist) {
      entryLow = Math.max(currentPrice, bearOBs[0].low);
      entryHigh = Math.min(bearOBs[0].high, currentPrice + maxPullbackDist);
      anchorLabel = 'Bearish Order Block Rejection';
    } else if (resistances[0] && resistances[0] - currentPrice <= maxPullbackDist) {
      entryLow = Math.max(currentPrice, resistances[0] - 0.28 * hSigma);
      entryHigh = resistances[0];
      anchorLabel = 'Clustered Resistance Supply';
    } else if (context?.vwap && context.vwap > currentPrice && context.vwap - currentPrice <= maxPullbackDist) {
      entryLow = currentPrice + 0.1 * hSigma;
      entryHigh = context.vwap;
      anchorLabel = 'VWAP Overhead Rejection';
    }

    const askWall = findStrongestLiquidityWall(
      context?.orderBook?.topAsks,
      currentPrice * 1.001,
      currentPrice + maxPullbackDist
    );
    if (askWall) {
      entryHigh = Math.min(entryHigh, askWall.price * 0.9992);
      entryLow = Math.min(entryHigh * 0.999, Math.max(currentPrice, askWall.price * 0.9975));
      anchorLabel = `${anchorLabel} + L2 Ask Wall`;
      liquiditySnapped = true;
    }

    if (entryLow > entryHigh) {
      const tmp = entryLow;
      entryLow = entryHigh;
      entryHigh = tmp * 1.004;
    }
    const entryMid = (entryLow + entryHigh) / 2;

    const empiricalP90 = context?.empirical90ErrorPctByHorizon?.[horizon];
    const conformalWickFloor =
      empiricalP90 && empiricalP90 > 0
        ? Math.min(hSigma * 1.45, currentPrice * (empiricalP90 / 100) * 0.42)
        : 0;
    const liqBarrierSlFloor =
      barrierProfile && barrierProfile.sampleWindows >= 8
        ? currentPrice * barrierProfile.shortSlFloorPct * 0.72
        : 0;
    const minStopDist =
      Math.max(0.65 * hSigma, 0.45 * atr, conformalWickFloor, liqBarrierSlFloor) *
      Math.max(1.0, Math.min(1.25, slMagnetMultiplier));

    const maxShortHorizonStopDist =
      barsInHorizon <= 24
        ? Math.max(minStopDist, 1.35 * hSigma)
        : Math.max(minStopDist, 1.55 * hSigma);
    const vpvrResFloor = vpvr && vpvr.vahPrice > entryHigh * 1.003 ? vpvr.vahPrice : null;
    const nearestResAbove = resistances.find((r) => r > entryHigh * 1.002) ?? vpvrResFloor;
    const rawStop = nearestResAbove
      ? Math.min(entryHigh + maxShortHorizonStopDist, nearestResAbove + 0.25 * atr)
      : entryHigh + minStopDist;
    const stopLossRaw = Math.max(entryHigh * 1.003, rawStop);
    const risk = Math.max(entryMid * 0.001, stopLossRaw - entryMid);

    let tp1Candidate = supports[0] && supports[0] < entryMid - 0.7 * risk ? Math.max(bearishTarget, supports[0]) : predictedPrice;
    if (vpvr) {
      const vpvrFloors = [vpvr.pocPrice, vpvr.valPrice]
        .filter((w) => w < entryMid - 0.7 * risk && w >= bearishTarget * 0.97)
        .sort((a, b) => b - a);
      if (vpvrFloors[0]) {
        tp1Candidate = Math.max(tp1Candidate, vpvrFloors[0] * 1.0015);
      }
    }
    const bidWall = findStrongestLiquidityWall(
      context?.orderBook?.topBids,
      bearishTarget * 0.98,
      entryLow - 0.5 * risk
    );
    if (bidWall) {
      tp1Candidate = Math.max(tp1Candidate, bidWall.price * 1.0008);
      liquiditySnapped = true;
    }

    const barrierTp1Floor =
      barrierProfile && barrierProfile.sampleWindows >= 8
        ? Math.min(entryLow - 0.65 * risk, entryMid * (1 - barrierProfile.shortTp1CapPct))
        : 0;
    const tp1Lower = Math.max(
      1e-12,
      barrierTp1Floor,
      Math.min(entryLow * 0.996, bearishTarget * 0.92)
    );
    const takeProfit1Raw = Math.max(
      1e-12,
      Math.min(entryLow - 0.35 * risk, Math.max(tp1Lower, Math.min(tp1Candidate, entryMid - 1.12 * risk)))
    );
    const boundedStructSup2 =
      supports[1] && supports[1] >= Math.min(takeProfit1Raw * 0.97, bearishTarget * 0.75)
        ? supports[1]
        : bearishTarget;
    const rawTp2 = Math.max(1e-12, Math.min(takeProfit1Raw - 0.55 * risk, bearishTarget, boundedStructSup2));
    const tp2Floor = horizonVol >= 0.06 ? Math.max(1e-12, Math.min(takeProfit1Raw * 0.98, entryMid - 2.95 * risk)) : rawTp2;
    const takeProfit2Raw = Math.max(1e-12, Math.max(tp2Floor, rawTp2));

    let rEntryLow = roundPrice(entryLow);
    let rEntryHigh = roundPrice(entryHigh);
    let rStop = roundPrice(stopLossRaw);
    let rTp1 = roundPrice(Math.max(1e-12, takeProfit1Raw));
    let rTp2 = roundPrice(Math.max(1e-12, takeProfit2Raw));
    if (rEntryLow > rEntryHigh) {
      const tmp = rEntryLow;
      rEntryLow = rEntryHigh;
      rEntryHigh = tmp;
    }
    const tick = Math.max(1e-12, rEntryLow * 0.002);
    if (rStop <= rEntryHigh) {
      rStop = roundPrice(rEntryHigh + tick);
    }
    if (rTp1 >= rEntryLow) {
      rTp1 = roundPrice(Math.max(1e-12, rEntryLow - tick));
    }
    if (rTp2 >= rTp1) {
      rTp2 = roundPrice(Math.max(1e-12, rTp1 - tick));
    }
    const rMid = Math.max(1e-12, (rEntryLow + rEntryHigh) / 2);
    const roundedRisk = Math.max(1e-12, rStop - rMid);
    const rr = Number(((rMid - rTp1) / roundedRisk).toFixed(2));

    const barrierProbs = simulatePathBarrierProbabilities({
      bias,
      entryPrice: rMid,
      stopLoss: rStop,
      takeProfit1: rTp1,
      ensembleReturn,
      recentReturns,
      barsInHorizon,
      seedPrice: currentPrice,
    });

    const rationale = `${anchorLabel} on ${horizon}. Path TP1 odds ${barrierProbs.tp1HitProbPct}% vs SL ${barrierProbs.slHitProbPct}%. Target ${fmtUsd(rTp1)}–${fmtUsd(rTp2)}; invalidation > ${fmtUsd(rStop)}.`;

    return {
      bias,
      entryZoneLow: rEntryLow,
      entryZoneHigh: rEntryHigh,
      stopLoss: rStop,
      takeProfit1: rTp1,
      takeProfit2: rTp2,
      riskRewardRatio: rr,
      invalidationPrice: rStop,
      setupType: anchorLabel,
      rationale,
      tp1HitProbPct: barrierProbs.tp1HitProbPct,
      slHitProbPct: barrierProbs.slHitProbPct,
      liquiditySnapped,
      barrierModelLabel: barrierProfile?.barrierModelLabel,
    };
  }

  // Neutral / Mean-Reversion Range Setup
  const supAnchor = supports[0] && currentPrice - supports[0] <= maxPullbackDist ? supports[0] : currentPrice - 0.45 * hSigma;
  const resAnchor = resistances[0] && resistances[0] - currentPrice <= maxPullbackDist ? resistances[0] : currentPrice + 0.55 * hSigma;
  const entryLow = supAnchor;
  const entryHigh = Math.min(currentPrice, supAnchor + 0.3 * hSigma);
  const entryMid = (entryLow + entryHigh) / 2;
  const stopLossRaw = entryLow - Math.max(0.55 * hSigma, 0.35 * atr);
  const risk = Math.max(entryMid * 0.001, entryMid - stopLossRaw);
  const eq = context?.dealingRange?.equilibrium && context.dealingRange.equilibrium > entryMid ? context.dealingRange.equilibrium : currentPrice + 0.25 * hSigma;
  const neutralTp1Cap = Math.max(entryHigh * 1.004, bullishTarget * 1.08);
  const takeProfit1Raw = Math.max(entryHigh + 0.35 * risk, Math.min(neutralTp1Cap, Math.max(entryHigh + 0.8 * risk, eq)));
  const neutralTp2Cap = Math.max(takeProfit1Raw * 1.01, bullishTarget * 1.25);
  const takeProfit2Raw = Math.max(takeProfit1Raw + 0.35 * risk, Math.min(neutralTp2Cap, Math.max(takeProfit1Raw + 0.5 * risk, resAnchor)));

  let rEntryLow = roundPrice(entryLow);
  let rEntryHigh = roundPrice(entryHigh);
  let rStop = roundPrice(stopLossRaw);
  let rTp1 = roundPrice(takeProfit1Raw);
  let rTp2 = roundPrice(takeProfit2Raw);
  if (rEntryLow > rEntryHigh) {
    const tmp = rEntryLow;
    rEntryLow = rEntryHigh;
    rEntryHigh = tmp;
  }
  const tick = Math.max(1e-12, rEntryHigh * 0.002);
  if (rStop >= rEntryLow) {
    rStop = roundPrice(Math.max(1e-12, rEntryLow - tick));
  }
  if (rTp1 <= rEntryHigh) {
    rTp1 = roundPrice(rEntryHigh + tick);
  }
  if (rTp2 <= rTp1) {
    rTp2 = roundPrice(rTp1 + tick);
  }
  const rMid = Math.max(1e-12, (rEntryLow + rEntryHigh) / 2);
  const roundedRisk = Math.max(1e-12, rMid - rStop);
  const rr = Number(((rTp1 - rMid) / roundedRisk).toFixed(2));

  const barrierProbs = simulatePathBarrierProbabilities({
    bias: 'Neutral',
    entryPrice: rMid,
    stopLoss: rStop,
    takeProfit1: rTp1,
    ensembleReturn,
    recentReturns,
    barsInHorizon,
    seedPrice: currentPrice,
  });

  return {
    bias: 'Neutral',
    entryZoneLow: rEntryLow,
    entryZoneHigh: rEntryHigh,
    stopLoss: rStop,
    takeProfit1: rTp1,
    takeProfit2: rTp2,
    riskRewardRatio: rr,
    invalidationPrice: rStop,
    setupType: 'Range Mean-Reversion Bid',
    rationale: `Balanced probability on ${horizon}; path TP1 odds ${barrierProbs.tp1HitProbPct}% vs SL ${barrierProbs.slHitProbPct}%. Bid ${fmtUsd(rEntryLow)}–${fmtUsd(rEntryHigh)} toward ${fmtUsd(rTp1)}.`,
    tp1HitProbPct: barrierProbs.tp1HitProbPct,
    slHitProbPct: barrierProbs.slHitProbPct,
    liquiditySnapped,
  };
}

function computeCalibratedForecast(
  rawCandles: Candle[],
  horizon: ForecastHorizon,
  neutralThresholdFactor = 0.35,
  runFullOob = true,
  context?: ForecastCalibrationContext,
  sourceIntervalLabel?: string
): { forecast: HorizonForecast; oobBacktest: Record<ModelName, ModelBacktestMetrics> } {
  const candles = rawCandles.length > 340 ? rawCandles.slice(-340) : rawCandles;
  const n = candles.length;
  const currentPrice = candles[n - 1].close;
  const cfg = HORIZON_CONFIG[horizon];
  const isStock = context?.marketType === 'stock';

  const effectiveHours = isStock ? STOCK_HORIZON_TRADING_HOURS[horizon] : cfg.hours;
  let dtHours =
    n >= 2
      ? Math.max(0.25, (candles[n - 1].timestamp - candles[n - 2].timestamp) / 3_600_000)
      : 1;
  if (isStock) {
    // Stock charts have overnight/weekend timestamp gaps; anchor dtHours to canonical session bar span
    if (sourceIntervalLabel === '15m') dtHours = 0.25;
    else if (sourceIntervalLabel === '30m') dtHours = 0.5;
    else if (sourceIntervalLabel === '1d') dtHours = 6.5;
    else dtHours = 1;
  }

  const rawSteps = Math.max(1, Math.round(effectiveHours / dtHours));
  const trainForwardSteps = Math.min(rawSteps, Math.max(1, Math.floor(n * 0.18)));
  const scaleFactor = Math.sqrt(Math.max(0.25, effectiveHours / (trainForwardSteps * dtHours)));

  const rets: number[] = [];
  for (let i = Math.max(1, n - 64); i < n; i++) {
    if (candles[i - 1].close > 0) rets.push(Math.log(candles[i].close / candles[i - 1].close));
  }
  const meanRet = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const equalVar =
    rets.length > 2
      ? rets.reduce((a, b) => a + (b - meanRet) ** 2, 0) / (rets.length - 1)
      : 0.012 ** 2;

  // Yang-Zhang OHLC Variance (captures overnight gap + intrabar wick variance) blended with EWMA
  let ewmaVar = equalVar;
  const lambda = 0.94;
  for (const r of rets) {
    ewmaVar = lambda * ewmaVar + (1 - lambda) * (r - meanRet) ** 2;
  }

  const yzWindow = candles.slice(-32);
  let yangZhangVar = equalVar;
  if (yzWindow.length >= 6) {
    const yzCount = yzWindow.length - 1;
    const oRets: number[] = [];
    const cRets: number[] = [];
    let rsSum = 0;
    for (let i = 1; i < yzWindow.length; i++) {
      const prev = yzWindow[i - 1];
      const cur = yzWindow[i];
      if (prev.close > 0 && cur.open > 0 && cur.high > 0 && cur.low > 0 && cur.close > 0) {
        const oR = Math.log(cur.open / prev.close);
        const cR = Math.log(cur.close / cur.open);
        const u = Math.log(cur.high / cur.open);
        const d = Math.log(cur.low / cur.open);
        oRets.push(oR);
        cRets.push(cR);
        rsSum += u * (u - cR) + d * (d - cR);
      }
    }
    if (oRets.length >= 4) {
      const oMean = oRets.reduce((a, b) => a + b, 0) / oRets.length;
      const cMean = cRets.reduce((a, b) => a + b, 0) / cRets.length;
      const varO = oRets.reduce((a, b) => a + (b - oMean) ** 2, 0) / Math.max(1, oRets.length - 1);
      const varC = cRets.reduce((a, b) => a + (b - cMean) ** 2, 0) / Math.max(1, cRets.length - 1);
      const varRS = Math.max(0, rsSum / yzCount);
      const k = 0.34 / (1.34 + (yzCount + 1) / Math.max(1, yzCount - 1));
      yangZhangVar = Math.max(1e-7, varO + k * varC + (1 - k) * varRS);
    }
  }

  const sigmaPerBar = Math.sqrt(Math.max(1e-7, 0.55 * yangZhangVar + 0.45 * ewmaVar));

  const barsInHorizon = Math.max(0.25, effectiveHours / dtHours);
  const harRvGarch = forecastHarRvGarchVolatility({
    candles,
    barsInHorizon,
    baselineSigmaPerBar: sigmaPerBar,
  });
  let horizonVol = Math.max(
    isStock ? 0.0022 : 0.003,
    0.55 * harRvGarch.horizonVol + 0.45 * sigmaPerBar * Math.sqrt(barsInHorizon)
  );
  if (isStock && context?.optionsAtmIvPct != null && context.optionsAtmIvPct > 0) {
    const tradingDaysInHorizon = effectiveHours / 6.5;
    const ivHorizonVol = (context.optionsAtmIvPct / 100) * Math.sqrt(tradingDaysInHorizon / 252);
    if (Number.isFinite(ivHorizonVol) && ivHorizonVol > 0) {
      horizonVol = Math.max(0.0022, 0.65 * horizonVol + 0.35 * ivHorizonVol);
    }
  }
  const yangZhangVolPct = Number((Math.sqrt(yangZhangVar * barsInHorizon) * 100).toFixed(2));

  // Local 14-bar ATR from the horizon-matched candle series
  let trSum14 = 0;
  const atrStart = Math.max(1, n - 14);
  for (let i = atrStart; i < n; i++) {
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close)
    );
    trSum14 += tr;
  }
  const localAtr14 = trSum14 / Math.max(1, n - atrStart);

  const btcLookup = buildBtcReturnLookup(isStock ? context?.spyCandles : context?.btcCandles);
  const ethLookup = buildBtcReturnLookup(isStock ? context?.sectorCandles : context?.ethCandles);
  const fundingLookup = buildFundingLookup(isStock ? undefined : context?.fundingHistory);
  const oiDeltaLookup = buildOiDeltaLookup(isStock ? undefined : context?.openInterestHistory);
  const takerRatioLookup = buildTakerRatioLookup(isStock ? undefined : context?.takerRatioHistory);
  const basisLookup = buildBasisLookup(isStock ? undefined : context?.basisHistory);
  const whaleRatioLookup = buildWhaleRatioLookup(isStock ? undefined : context?.whaleRatioHistory);

  const xNow = buildFeatureVector(
    candles,
    n - 1,
    btcLookup,
    ethLookup,
    context,
    fundingLookup,
    oiDeltaLookup,
    takerRatioLookup,
    basisLookup,
    whaleRatioLookup
  );
  const currentChopNorm = xNow[14] ?? 0;

  let latestOiChangePct: number | null = context?.oiChange1hPct ?? null;
  if (
    latestOiChangePct == null &&
    context?.openInterestHistory &&
    context.openInterestHistory.length >= 2
  ) {
    const oiArr = context.openInterestHistory;
    const prevOi = oiArr[oiArr.length - 2].openInterestUsd;
    const curOi = oiArr[oiArr.length - 1].openInterestUsd;
    if (prevOi > 0 && curOi > 0) {
      latestOiChangePct = Number((((curOi - prevOi) / prevOi) * 100).toFixed(2));
    }
  }
  const hmmRegime = detectHmmMarketRegime({
    candles,
    fundingRatePct: isStock
      ? null
      : (context?.crossExchangeFundingMeanPct ?? context?.fundingRatePct ?? null),
    oiDeltaPct: isStock ? null : latestOiChangePct,
  });

  const startIdx = Math.min(25, Math.floor(n * 0.25));
  const rows: FeatureRow[] = [];
  const totalSpan = Math.max(1, n - trainForwardSteps - startIdx);

  const currentStepVol = Math.max(0.003, sigmaPerBar * Math.sqrt(trainForwardSteps));

  for (let t = startIdx; t < n - trainForwardSteps; t++) {
    const x = buildFeatureVector(
      candles,
      t,
      btcLookup,
      ethLookup,
      context,
      fundingLookup,
      oiDeltaLookup,
      takerRatioLookup,
      basisLookup,
      whaleRatioLookup
    );
    const yRaw = Math.log(candles[t + trainForwardSteps].close / candles[t].close);
    if (!Number.isFinite(yRaw)) continue;

    // Local bar volatility at time t for Sharpe-normalized target invariance across vol regimes
    const barStd = Math.max(0.0025, x[8] || sigmaPerBar);
    const localStepVol = Math.max(0.003, barStd * Math.sqrt(trainForwardSteps));
    const yNorm = Math.max(-4.0, Math.min(4.0, yRaw / localStepVol));

    // Exponential time-decay (half-life ~45% of window) * regime-similarity weight (CHOP proximity)
    const ageNorm = (n - trainForwardSteps - t) / totalSpan; // 0 = newest, 1 = oldest
    const timeWeight = Math.exp(-1.15 * ageNorm);
    const chopDiff = Math.abs((x[14] ?? 0) - currentChopNorm);
    const regimeWeight = 1 / (1 + 1.2 * chopDiff);
    const weight = Math.max(0.15, timeWeight * regimeWeight);

    // Direct Triple-Barrier path label: did +0.85 * localStepVol hit before -0.7 * localStepVol?
    const entryP = candles[t].close;
    const tpLevel =
      yRaw >= 0 ? entryP * Math.exp(0.85 * localStepVol) : entryP * Math.exp(-0.85 * localStepVol);
    const slLevel =
      yRaw >= 0 ? entryP * Math.exp(-0.7 * localStepVol) : entryP * Math.exp(0.7 * localStepVol);
    let metaHit = Math.abs(yRaw) >= 0.5 * localStepVol ? 1 : 0;
    for (let s = t + 1; s <= t + trainForwardSteps; s++) {
      if (yRaw >= 0) {
        if (candles[s].low <= slLevel) {
          metaHit = 0;
          break;
        }
        if (candles[s].high >= tpLevel) {
          metaHit = 1;
          break;
        }
      } else {
        if (candles[s].high >= slLevel) {
          metaHit = 0;
          break;
        }
        if (candles[s].low <= tpLevel) {
          metaHit = 1;
          break;
        }
      }
    }

    rows.push({ x, y: yNorm, yRaw, localStepVol, t, weight, metaHit });
  }

  const models: Array<{
    name: Exclude<ModelName, 'Ensemble'>;
    fn: (tr: FeatureRow[], xt: number[]) => number;
  }> = [
    { name: 'LightGBM-GBDT', fn: trainLightGBM },
    { name: 'XGBoost-Reg', fn: trainXGBoost },
    { name: 'CatBoost-Sym', fn: trainCatBoost },
    { name: 'RandomForest', fn: trainRandomForest },
    { name: 'ARIMA', fn: trainARIMA },
    { name: 'TCN-Seq', fn: trainTemporalSequenceEncoder },
  ];

  const evalCount = Math.min(runFullOob ? 12 : 4, Math.max(4, Math.floor(rows.length * 0.22)));
  const trainBaseEnd = Math.max(12, rows.length - evalCount);

  const modelPredictionsOOB: Record<string, Array<{ predR: number; actualR: number; ts: number; price: number }>> = {
    'LightGBM-GBDT': [],
    'XGBoost-Reg': [],
    'CatBoost-Sym': [],
    RandomForest: [],
    ARIMA: [],
    'TCN-Seq': [],
    Ensemble: [],
  };

  // Purged & embargoed walk-forward evaluation prevents overlapping return windows from leaking
  const purgeGap = Math.max(1, trainForwardSteps + 1);
  for (let k = trainBaseEnd; k < rows.length; k++) {
    const safeTrainEnd = Math.max(10, k - purgeGap);
    const trainSlice = rows.slice(0, safeTrainEnd);
    const testRow = rows[k];
    const ts = candles[testRow.t].timestamp;
    const basePrice = candles[testRow.t].close;
    const maxRet = Math.max(0.05, horizonVol * 2.5);

    const stepPreds: number[] = [];
    for (const m of models) {
      const pNorm = m.fn(trainSlice, testRow.x);
      const p = clampReturn(pNorm * testRow.localStepVol, maxRet);
      modelPredictionsOOB[m.name].push({ predR: p, actualR: testRow.yRaw, ts, price: basePrice });
      stepPreds.push(p);
    }
    const ensR = stepPreds.reduce((a, b) => a + b, 0) / stepPreds.length;
    modelPredictionsOOB.Ensemble.push({ predR: ensR, actualR: testRow.yRaw, ts, price: basePrice });
  }

  const oobBacktest = {} as Record<ModelName, ModelBacktestMetrics>;
  const modelRmseMap: Record<string, number> = {};

  for (const name of [...models.map((m) => m.name), 'Ensemble'] as ModelName[]) {
    const pts = modelPredictionsOOB[name];
    const mCount = Math.max(1, pts.length);
    let absErr = 0;
    let sqErr = 0;
    let pctErr = 0;
    let dirCorrect = 0;
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let brierSum = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let wins = 0;
    let equity = 1;
    let peak = 1;
    let maxDd = 0;
    let bhEquity = 1;
    const stratReturns: number[] = [];
    const equityCurve: ModelBacktestMetrics['equityCurve'] = [];

    const bins = [
      { bucket: 25, sumObs: 0, count: 0 },
      { bucket: 50, sumObs: 0, count: 0 },
      { bucket: 75, sumObs: 0, count: 0 },
    ];

    pts.forEach((pt, idx) => {
      const predPrice = pt.price * Math.exp(pt.predR);
      const actualPrice = pt.price * Math.exp(pt.actualR);
      const err = predPrice - actualPrice;
      absErr += Math.abs(err);
      sqErr += (pt.predR - pt.actualR) ** 2;
      pctErr += actualPrice > 0 ? Math.abs(err) / actualPrice : 0;

      const predSign = pt.predR >= 0 ? 1 : -1;
      const actSign = pt.actualR >= 0 ? 1 : -1;
      if (predSign === actSign) dirCorrect++;
      if (predSign === 1 && actSign === 1) tp++;
      if (predSign === 1 && actSign === -1) fp++;
      if (predSign === -1 && actSign === 1) fn++;

      const pUp = normalCdf(pt.predR / Math.max(horizonVol, 0.004));
      const yUp = pt.actualR > 0 ? 1 : 0;
      brierSum += (pUp - yUp) ** 2;

      const binIdx = pUp < 0.38 ? 0 : pUp < 0.62 ? 1 : 2;
      bins[binIdx].sumObs += yUp;
      bins[binIdx].count++;

      const stratR = predSign * pt.actualR;
      stratReturns.push(stratR);
      if (stratR > 0) {
        wins++;
        grossProfit += stratR;
      } else {
        grossLoss += Math.abs(stratR);
      }
      equity *= Math.exp(stratR);
      bhEquity *= Math.exp(pt.actualR);
      if (equity > peak) peak = equity;
      const dd = ((peak - equity) / peak) * 100;
      if (dd > maxDd) maxDd = dd;

      equityCurve.push({
        step: idx + 1,
        timestamp: pt.ts,
        strategyReturnPct: Number(((equity - 1) * 100).toFixed(2)),
        buyHoldReturnPct: Number(((bhEquity - 1) * 100).toFixed(2)),
      });
    });

    const rmseLog = Math.sqrt(sqErr / mCount);
    modelRmseMap[name] = Math.max(0.002, rmseLog);

    const meanStrat = stratReturns.reduce((a, b) => a + b, 0) / mCount;
    const stdStrat =
      mCount > 1
        ? Math.sqrt(stratReturns.reduce((a, b) => a + (b - meanStrat) ** 2, 0) / (mCount - 1))
        : 0.01;
    const sharpe = stdStrat > 0 ? (meanStrat / stdStrat) * Math.sqrt(252) : 0;

    oobBacktest[name] = {
      model: name,
      horizon,
      sampleCount: pts.length,
      mae: Number((absErr / mCount).toFixed(currentPrice > 10 ? 2 : 5)),
      rmse: Number((rmseLog * currentPrice).toFixed(currentPrice > 10 ? 2 : 5)),
      mapePct: Number(((pctErr / mCount) * 100).toFixed(2)),
      directionalAccuracyPct: Number(((dirCorrect / mCount) * 100).toFixed(1)),
      precisionPct: Number((((tp + fp > 0 ? tp / (tp + fp) : 0.5)) * 100).toFixed(1)),
      recallPct: Number((((tp + fn > 0 ? tp / (tp + fn) : 0.5)) * 100).toFixed(1)),
      brierScore: Number((brierSum / mCount).toFixed(3)),
      strategyWinRatePct: Number(((wins / mCount) * 100).toFixed(1)),
      maxDrawdownPct: Number(maxDd.toFixed(2)),
      profitFactor: Number((grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 3.0 : 1.0).toFixed(2)),
      sharpeRatio: Number(Math.max(-5, Math.min(8, sharpe)).toFixed(2)),
      calibrationBins: bins.map((b) => ({
        predictedBucketPct: b.bucket,
        observedFreqPct: b.count > 0 ? Number(((b.sumObs / b.count) * 100).toFixed(1)) : b.bucket,
        count: b.count,
      })),
      equityCurve,
    };
  }

  const maxStepReturn = Math.max(0.03, horizonVol * 2.2);

  // Regime-Gated + HMM + Per-Horizon Pruned Ensemble Stacking
  const horizonPruningMap = context?.horizonModelWeights?.[horizon];
  const regimeMultiplier = (name: Exclude<ModelName, 'Ensemble'>): number => {
    let mult = 1.0;
    if (currentChopNorm > 0.28 || hmmRegime.state === 'chop') {
      if (name === 'ARIMA') mult = 1.42;
      else if (name === 'RandomForest') mult = 1.24;
      else if (name === 'TCN-Seq') mult = 0.92;
      else mult = 0.85;
    } else if (hmmRegime.state === 'flush') {
      if (name === 'CatBoost-Sym' || name === 'RandomForest') mult = 1.18;
      else if (name === 'TCN-Seq') mult = 1.06;
      else if (name === 'ARIMA') mult = 0.86;
      else mult = 1.04;
    } else if (currentChopNorm < -0.15 || hmmRegime.state === 'breakout') {
      if (name === 'LightGBM-GBDT' || name === 'XGBoost-Reg') mult = 1.25;
      else if (name === 'TCN-Seq') mult = 1.22;
      else if (name === 'CatBoost-Sym') mult = 1.2;
      else if (name === 'ARIMA') mult = 0.75;
      else mult = 0.9;
    }
    const horizonMult = horizonPruningMap?.[name];
    return typeof horizonMult === 'number' && Number.isFinite(horizonMult)
      ? mult * Math.max(0.55, Math.min(1.45, horizonMult))
      : mult;
  };

  const rawWeights = models.map(
    (m) => (1 / (modelRmseMap[m.name] ** 2 + 1e-6)) * regimeMultiplier(m.name)
  );
  const weightSum = rawWeights.reduce((a, b) => a + b, 0);

  const modelBreakdown: HorizonForecast['modelBreakdown'] = models.map((m, idx) => {
    const rawNorm = rows.length >= 12 ? m.fn(rows, xNow) : 0;
    const rawR = rawNorm * currentStepVol;
    const scaledR = clampReturn(rawR * scaleFactor, maxStepReturn);
    const predP = currentPrice * Math.exp(scaledR);
    return {
      model: m.name,
      predictedPrice: predP,
      expectedChangePct: Number(((Math.exp(scaledR) - 1) * 100).toFixed(2)),
      weight: Number((rawWeights[idx] / weightSum).toFixed(3)),
      oobRmsePct: Number((modelRmseMap[m.name] * 100).toFixed(2)),
    };
  });

  const rawEnsembleReturn = modelBreakdown.reduce(
    (acc, mb) => acc + Math.log(mb.predictedPrice / currentPrice) * mb.weight,
    0
  );

  // Train Pinball Check-Loss Quantile GBM (Q10/Q50/Q90) once on causal feature matrix
  const quantileGbm = trainQuantileGbmBounds(rows, xNow, currentStepVol);
  const hQuantileScale = Math.max(0.35, horizonVol / Math.max(1e-5, currentStepVol));
  const q10HorizRet = clampReturn(quantileGbm.q10Return * hQuantileScale, maxStepReturn * 1.45);
  const q50HorizRet = clampReturn(quantileGbm.q50Return * hQuantileScale, maxStepReturn * 1.15);
  const q90HorizRet = clampReturn(quantileGbm.q90Return * hQuantileScale, maxStepReturn * 1.45);
  const orderedQ10Ret = Math.min(q10HorizRet, q50HorizRet - 0.3 * horizonVol);
  const orderedQ90Ret = Math.max(q90HorizRet, q50HorizRet + 0.3 * horizonVol);

  const vpinMicro = scoreMicrostructureBreakout({
    candles,
    cvdDivergence: context?.cvdDivergence ?? 'none',
    liveCvdImbalancePct: context?.liveCvdImbalancePct ?? null,
    venueLeadBps: context?.venueLeadBps ?? null,
    fundingRatePct: isStock
      ? null
      : (context?.crossExchangeFundingMeanPct ?? context?.fundingRatePct ?? null),
    oiChange1hPct: isStock ? null : latestOiChangePct,
  });

  let stockIdio: ReturnType<typeof computeStockIdiosyncraticFactor> | null = null;
  let stockKalman: ReturnType<typeof estimateKalmanOuMeanReversion> | null = null;
  let stockOptionsGex: StockOptionsSkewGexResult | null = null;
  let stockGapPead: ReturnType<typeof computeStockGapPeadModel> | null = null;
  let cryptoLeadLag: CryptoLeadLagSpilloverResult | null = null;
  let cryptoLiqTerm: CryptoLiquidationTermResult | null = null;

  const patchTst = computePatchTstCrossHorizonForecast({
    candles,
    btcCandles: isStock ? context?.spyCandles : context?.btcCandles,
    horizonVol,
    barsInHorizon,
  });
  const gnnContagion = computeTemporalGnnContagion({
    targetCandles: candles,
    leaderCandles: isStock ? context?.spyCandles : context?.btcCandles,
    clusterCandles: isStock ? context?.sectorCandles : context?.ethCandles,
    breadthScore: context?.marketBreadthScore ?? 0,
  });
  const hawkesObi = computeHawkesOrderBookImbalance({
    candles,
    orderBook: context?.orderBook ?? null,
  });
  const bstsMacro = computeBstsMacroForecast({
    candles,
    barsInHorizon,
    horizonVol,
    btcDominancePct: context?.btcDominancePct ?? null,
    marketBreadthScore: context?.marketBreadthScore ?? 0,
    vixLevel: context?.vixLevel ?? null,
  });
  const catEvents =
    context?.catalystEvents ?? getUpcomingMacroAndCryptoCatalysts(Date.now()).events;
  const catalystNlp = scoreCatalystNewsSentiment({
    symbol: context?.symbol ?? 'ASSET',
    assetClass: isStock ? 'stock' : context?.alphaContext ? 'alpha' : 'crypto',
    events: catEvents,
    extraHeadlines: context?.extraHeadlines,
    analystUpsidePct: context?.analystUpsidePct ?? null,
    lastEpsSurprisePct: context?.lastEpsSurprisePct ?? null,
  });

  // Bounded Bayesian confluence tilt: uses Crypto spillover + term-structure + microstructure OR Equity Macro/Options/Earnings drivers
  let confluenceTilt = 0;
  if (context && isStock) {
    stockIdio = computeStockIdiosyncraticFactor({
      stockCandles: candles,
      spyCandles: context.spyCandles,
      sectorCandles: context.sectorCandles,
    });
    stockKalman = estimateKalmanOuMeanReversion({
      stockCandles: candles,
      sectorCandles: context.sectorCandles,
      barHours: dtHours,
    });
    stockOptionsGex = computeStockOptionsSkewGex({
      optionsAtmIvPct: context.optionsAtmIvPct ?? null,
      optionsPutCallRatio: context.optionsPutCallRatio ?? null,
      vixLevel: context.vixLevel ?? null,
      horizonHours: effectiveHours,
    });
    stockGapPead = computeStockGapPeadModel({
      overnightGapPct: context.overnightGapPct ?? null,
      relativeVolume: context.relativeVolume ?? null,
      lastEpsSurprisePct: context.lastEpsSurprisePct ?? null,
      daysToEarnings: context.daysToEarnings ?? null,
      vixLevel: context.vixLevel ?? null,
    });

    const mtf = context.mtfBiasScore ?? 0;
    const zoneBias =
      context.dealingRange?.currentZone === 'discount'
        ? 0.25
        : context.dealingRange?.currentZone === 'premium'
          ? -0.25
          : 0;
    const shortSqueezeTilt =
      context.shortFloatPct != null && context.shortFloatPct >= 10 && mtf > 0.15
        ? 0.22
        : 0;
    const analystTilt =
      context.analystUpsidePct != null
        ? Math.max(-0.2, Math.min(0.2, context.analystUpsidePct / 50))
        : 0;
    const vixDampen =
      context.vixLevel != null && context.vixLevel >= 26
        ? 0.78
        : context.vixLevel != null && context.vixLevel >= 20
          ? 0.9
          : 1;
    const breadthTilt = context.marketBreadthScore != null ? context.marketBreadthScore * 0.18 : 0;

    const compositeTilt = Math.max(
      -1,
      Math.min(
        1,
        (0.24 * mtf +
          0.09 * zoneBias +
          0.13 * stockGapPead.combinedTilt +
          0.11 * stockOptionsGex.tilt +
          0.11 * stockIdio.tilt +
          0.09 * stockKalman.meanReversionTilt +
          0.06 * gnnContagion.contagionTilt +
          0.05 * hawkesObi.microDriftTilt +
          0.04 * catalystNlp.sentimentScore +
          0.05 * shortSqueezeTilt +
          0.03 * analystTilt +
          0.03 * breadthTilt) *
          vixDampen *
          hmmRegime.trendBiasMult
      )
    );
    confluenceTilt = compositeTilt * 0.24 * horizonVol;
  } else if (context) {
    cryptoLeadLag = computeCryptoLeadLagSpillover({
      candles,
      btcCandles: context.btcCandles,
      ethCandles: context.ethCandles,
      btcDominancePct: context.btcDominancePct ?? null,
      marketBreadthScore: context.marketBreadthScore ?? null,
    });
    cryptoLiqTerm = computeCryptoLiquidationTermModel({
      currentPrice,
      candles,
      fundingRatePct: context.fundingRatePct ?? null,
      crossExchangeFundingMeanPct: context.crossExchangeFundingMeanPct ?? null,
      fundingHistory: context.fundingHistory,
      openInterestHistory: context.openInterestHistory,
      basisHistory: context.basisHistory,
      basisVelocityPct: context.basisVelocityPct ?? null,
      longShortRatio: context.longShortRatio ?? null,
      whaleRatioHistory: context.whaleRatioHistory,
      liveLiquidationImbalancePct: context.liveLiquidationImbalancePct ?? null,
      liquidationSweep: context.liquidationSweep ?? null,
      optionsDvolPct: context.optionsDvolPct ?? null,
      optionsSkewBias: context.optionsSkewBias ?? 'balanced',
    });

    const mtf = context.mtfBiasScore ?? 0;
    const obImb = context.smoothedOrderBookImbalance ?? context.bidAskImbalance ?? 0;
    const obSlope = context.orderBookSlope ?? 0;
    const cvdBias =
      context.cvdDivergence === 'bullish'
        ? 0.45
        : context.cvdDivergence === 'bearish'
          ? -0.45
          : context.liveCvdImbalancePct != null
            ? Math.max(-0.4, Math.min(0.4, context.liveCvdImbalancePct / 100))
            : 0;
    const zoneBias =
      context.dealingRange?.currentZone === 'discount'
        ? 0.25
        : context.dealingRange?.currentZone === 'premium'
          ? -0.25
          : 0;
    const effectiveFunding = context.crossExchangeFundingMeanPct ?? context.fundingRatePct;
    const fundingTilt =
      effectiveFunding != null
        ? effectiveFunding <= -0.02
          ? 0.22
          : effectiveFunding >= 0.04
            ? -0.22
            : 0
        : 0;
    const liqSweepTilt =
      context.liquidationSweep?.status === 'sell_side_reclaim'
        ? 0.42
        : context.liquidationSweep?.status === 'buy_side_rejection'
          ? -0.42
          : context.liquidationSweep?.status === 'magnet_above'
            ? 0.14
            : context.liquidationSweep?.status === 'magnet_below'
              ? -0.14
              : 0;
    const basisVelTilt =
      context.basisVelocityPct != null
        ? context.basisVelocityPct >= 0.03 && (effectiveFunding ?? 0) >= 0.025
          ? -0.2
          : context.basisVelocityPct <= 0.005 && cvdBias > 0.1
            ? 0.18
            : 0
        : 0;
    const venueLeadTilt =
      context.venueLeadBps != null && Math.abs(context.venueLeadBps) >= 3
        ? Math.max(-0.18, Math.min(0.18, context.venueLeadBps / 25))
        : 0;
    const liqTapeTilt =
      context.liveLiquidationImbalancePct != null
        ? Math.max(-0.2, Math.min(0.2, context.liveLiquidationImbalancePct / 250))
        : 0;
    const breadthTilt = context.marketBreadthScore != null ? context.marketBreadthScore * 0.15 : 0;
    const crossRankTilt =
      context.crossSectionalRankPct != null
        ? Math.max(-0.2, Math.min(0.2, (context.crossSectionalRankPct - 50) / 220))
        : 0;
    const alphaDexShare = context.alphaContext?.dexNetBuyShare1hPct;
    const alphaDexAccel = context.alphaContext?.dexFlowAcceleration;
    const dexFlowTilt =
      alphaDexShare != null && Number.isFinite(alphaDexShare)
        ? Math.max(
            -0.38,
            Math.min(
              0.38,
              ((alphaDexShare - 50) / 36) *
                (alphaDexAccel != null && Number.isFinite(alphaDexAccel)
                  ? Math.max(0.75, Math.min(1.35, alphaDexAccel))
                  : 1.0)
            )
          )
        : 0;
    const postTgeDecay = context.alphaContext?.momentumDecayFactor;
    const alphaChg24h = context.alphaContext?.change24hPct ?? 0;
    const postTgeTilt =
      postTgeDecay != null && postTgeDecay < 0.9 && alphaChg24h >= 16
        ? -Math.min(0.24, (1 - postTgeDecay) * 0.7)
        : 0;
    const thompsonTilt =
      context.alphaContext?.thompsonPriorTilt != null
        ? Math.max(-0.24, Math.min(0.24, context.alphaContext.thompsonPriorTilt))
        : 0;

    const compositeTilt = Math.max(
      -1,
      Math.min(
        1,
        (0.22 * mtf +
          0.08 * obImb +
          0.04 * obSlope +
          0.09 * cvdBias +
          0.09 * vpinMicro.tiltAdjustment +
          0.07 * cryptoLeadLag.spilloverTilt +
          0.07 * cryptoLiqTerm.squeezeBiasTilt +
          0.06 * gnnContagion.contagionTilt +
          0.06 * hawkesObi.microDriftTilt +
          0.04 * catalystNlp.sentimentScore +
          0.04 * zoneBias +
          0.03 * fundingTilt +
          0.05 * liqSweepTilt +
          0.02 * basisVelTilt +
          0.02 * venueLeadTilt +
          0.02 * (liqTapeTilt + breadthTilt) +
          0.02 * crossRankTilt +
          0.04 * dexFlowTilt +
          0.02 * postTgeTilt +
          0.02 * thompsonTilt) *
          hmmRegime.trendBiasMult
      )
    );
    confluenceTilt = compositeTilt * 0.24 * horizonVol;
  } else {
    cryptoLeadLag = computeCryptoLeadLagSpillover({ candles });
    cryptoLiqTerm = computeCryptoLiquidationTermModel({ currentPrice, candles });
  }

  let dampedRawReturn = rawEnsembleReturn;
  if (
    !isStock &&
    context?.alphaContext?.momentumDecayFactor != null &&
    context.alphaContext.momentumDecayFactor < 0.95 &&
    dampedRawReturn > 0 &&
    (context.alphaContext.change24hPct ?? 0) >= 15
  ) {
    dampedRawReturn *= 0.4 + 0.6 * context.alphaContext.momentumDecayFactor;
  }

  // Blend parametric ensemble return with Q50 Quantile Median + PatchTST Sequence Attention + BSTS Macro State-Space
  const patchLogRet = Math.log(Math.max(0.5, 1 + patchTst.patchForecastPct / 100));
  const bstsLogRet = Math.log(Math.max(0.5, 1 + bstsMacro.bstsReturnPct / 100));
  const blendedReturn = 0.77 * dampedRawReturn + 0.13 * q50HorizRet + 0.05 * patchLogRet + 0.05 * bstsLogRet;
  const ensembleReturn = clampReturn(blendedReturn + confluenceTilt, maxStepReturn);
  const predictedPrice = currentPrice * Math.exp(ensembleReturn);
  const expectedChangePct = Number(((predictedPrice / currentPrice - 1) * 100).toFixed(2));

  // Conformal Quantile Error Calibration + Adaptive Conformal ACI + Quantile GBM Asymmetric Wings + Alpha Liquidity Widening
  const empiricalP90Pct = context?.empirical90ErrorPctByHorizon?.[horizon];
  const adaptiveConformal = computeAdaptiveConformalBounds({
    predictedPrice,
    currentPrice,
    horizonVol,
    empiricalP90ErrorPct: empiricalP90Pct ?? null,
    recentReturns: rets,
    barsInHorizon,
  });
  const conformalLogBand =
    empiricalP90Pct && empiricalP90Pct > 0 ? Math.log(1 + empiricalP90Pct / 100) : 0;

  const alphaCtx = context?.alphaContext;
  const spreadPenaltyBand =
    alphaCtx?.crossSourceSpreadPct != null && alphaCtx.crossSourceSpreadPct > 1.2
      ? Math.min(0.08, (alphaCtx.crossSourceSpreadPct / 100) * 0.6)
      : 0;
  const thinLiquidityMult =
    alphaCtx?.liquidityUsd != null && alphaCtx.liquidityUsd > 0 && alphaCtx.liquidityUsd < 250_000
      ? 1.12
      : 1.0;

  const z90 = 1.645;
  const effective90Band = Math.max(
    z90 * horizonVol * thinLiquidityMult + spreadPenaltyBand,
    conformalLogBand,
    Math.log(Math.max(1, adaptiveConformal.conformalUpperPrice / Math.max(1e-12, predictedPrice)))
  );
  const conformalAdjusted = conformalLogBand > z90 * horizonVol * 1.02 || adaptiveConformal.adaptationApplied;

  const qDownWing = Math.max(0.002, q50HorizRet - orderedQ10Ret);
  const qUpWing = Math.max(0.002, orderedQ90Ret - q50HorizRet);
  const downBand90 = Math.max(conformalLogBand, 0.72 * effective90Band + 0.28 * qDownWing);
  const upBand90 = Math.max(conformalLogBand, 0.72 * effective90Band + 0.28 * qUpWing);

  const zTarget = 1.15 * Math.max(0.76, Math.min(1.24, hmmRegime.tpMultiplier * (stockOptionsGex?.tpCapMultiplier ?? 1)));
  const lowerBound = currentPrice * Math.exp(ensembleReturn - downBand90);
  const upperBound = currentPrice * Math.exp(ensembleReturn + upBand90);
  const bullishTarget = currentPrice * Math.exp(ensembleReturn + zTarget * horizonVol);
  const bearishTarget = currentPrice * Math.exp(ensembleReturn - zTarget * horizonVol);

  const neutralThresholdLog = Math.max(0.0015, neutralThresholdFactor * horizonVol);
  const zUpper = (neutralThresholdLog - ensembleReturn) / horizonVol;
  const zLower = (-neutralThresholdLog - ensembleReturn) / horizonVol;

  let pBullRaw = Math.max(0.02, 1 - normalCdf(zUpper));
  let pBearRaw = Math.max(0.02, normalCdf(zLower));
  const pNeutRaw = Math.max(0.04, normalCdf(zUpper) - normalCdf(zLower));

  // Apply Per-Horizon Closed-Loop Platt Calibration first, falling back to Global Platt Calibration
  let plattCalibrated = false;
  let plattScope: 'horizon' | 'global' | undefined = undefined;
  let isotonicApplied = false;
  const horizonPlatt = context?.plattCalibrationByHorizon?.[horizon];
  const activePlatt = horizonPlatt ?? context?.plattCalibration;
  if (activePlatt && Number.isFinite(activePlatt.slope)) {
    const { slope, intercept } = activePlatt;
    const dirLogOdds = Math.log(pBullRaw / Math.max(0.01, pBearRaw));
    const calLogOdds = slope * dirLogOdds + intercept;
    const calBullShare = 1 / (1 + Math.exp(-Math.max(-5, Math.min(5, calLogOdds))));
    const dirMass = pBullRaw + pBearRaw;
    pBullRaw = Math.max(0.02, dirMass * calBullShare);
    pBearRaw = Math.max(0.02, dirMass * (1 - calBullShare));
    plattCalibrated = true;
    plattScope = horizonPlatt ? 'horizon' : 'global';
  }

  // Non-parametric PAVA Isotonic Probability Calibration refinement when closed-loop bins exist
  if (context?.isotonicBins && context.isotonicBins.length >= 2) {
    const dirMass = pBullRaw + pBearRaw;
    const bullDom = pBullRaw >= pBearRaw;
    const rawDomProb = (bullDom ? pBullRaw : pBearRaw) / Math.max(0.05, dirMass + pNeutRaw);
    const isoDomProb = applyIsotonicProbability(rawDomProb, context.isotonicBins);
    const blendedDomShare = Math.max(0.08, Math.min(0.92, 0.55 * (bullDom ? pBullRaw / dirMass : pBearRaw / dirMass) + 0.45 * isoDomProb));
    pBullRaw = Math.max(0.02, dirMass * (bullDom ? blendedDomShare : 1 - blendedDomShare));
    pBearRaw = Math.max(0.02, dirMass * (bullDom ? 1 - blendedDomShare : blendedDomShare));
    isotonicApplied = true;
  }

  const pTot = pBullRaw + pBearRaw + pNeutRaw;

  const bullishProb = Math.round((pBullRaw / pTot) * 1000) / 10;
  const bearishProb = Math.round((pBearRaw / pTot) * 1000) / 10;
  const neutralProb = Number(Math.max(0, 100 - bullishProb - bearishProb).toFixed(1));

  // Direct Triple-Barrier + Boosted GBDT Meta-Labeling Primary Trade Filter
  const linearMetaProbPct = trainTripleBarrierMetaModel(rows, xNow);
  const boostedMeta = scoreBoostedMetaLabeler({
    rows: rows.filter(
      (r): r is typeof r & { metaHit: number } => typeof r.metaHit === 'number'
    ),
    xNow,
    hmmBreakoutProb: hmmRegime.probabilities.breakout,
    vpinToxicityPct: vpinMicro.vpinToxicityPct,
    catalystShockRiskPct: catalystNlp.eventShockRiskPct,
  });
  const metaWinProbPct = Number((0.55 * linearMetaProbPct + 0.45 * boostedMeta.metaWinProbPct).toFixed(1));
  const metaLabelPass = metaWinProbPct >= 48;

  const modelSpread =
    Math.sqrt(
      modelBreakdown.reduce(
        (acc, mb) => acc + (mb.expectedChangePct - expectedChangePct) ** 2,
        0
      ) / modelBreakdown.length
    ) || 0;
  const oobDirAcc = oobBacktest.Ensemble?.directionalAccuracyPct ?? 52;
  const agreementScore = Math.max(0, 1 - modelSpread / Math.max(1, horizonVol * 100));
  const mtfAgreementBonus = context?.mtfBiasScore ? Math.abs(context.mtfBiasScore) * 6 : 0;
  const metaAdjust = (metaWinProbPct - 50) * 0.14;

  // Regime-Specific Feedback adjustment from Cloud SQL graded history
  const currentRegimeBucket = currentChopNorm > 0.25 ? 'ranging' : currentChopNorm < -0.15 ? 'trending' : 'neutral';
  const regimeStat = context?.regimeAccuracy?.[currentRegimeBucket];
  const regimeBonus =
    regimeStat && regimeStat.gradedCount >= 10 && regimeStat.accuracyPct != null
      ? Math.max(-6, Math.min(6, (regimeStat.accuracyPct - 55) * 0.25))
      : 0;

  const vpinPenalty = vpinMicro.verdict === 'fakeout_risk' ? 4.2 : 0;
  const vpinCleanBonus = vpinMicro.verdict === 'clean_breakout' || vpinMicro.verdict === 'squeeze_setup' ? 2.4 : 0;

  const alphaSpreadPenalty =
    alphaCtx?.crossSourceSpreadPct != null && alphaCtx.crossSourceSpreadPct > 1.5
      ? Math.min(9, alphaCtx.crossSourceSpreadPct * 0.9)
      : 0;
  const alphaThinLiqPenalty =
    alphaCtx?.liquidityUsd != null && alphaCtx.liquidityUsd > 0 && alphaCtx.liquidityUsd < 250_000
      ? 3.5
      : 0;
  const alphaFdvPenalty =
    alphaCtx?.fdvToMcapRatio != null && alphaCtx.fdvToMcapRatio > 6 && bullishProb > bearishProb
      ? 2.5
      : 0;
  const dexFlowConfBonus =
    alphaCtx?.dexNetBuyShare1hPct != null &&
    ((alphaCtx.dexNetBuyShare1hPct >= 58 && bullishProb > bearishProb) ||
      (alphaCtx.dexNetBuyShare1hPct <= 42 && bearishProb > bullishProb))
      ? 2.2
      : 0;
  const postTgeConfPenalty =
    alphaCtx?.momentumDecayFactor != null &&
    alphaCtx.momentumDecayFactor < 0.82 &&
    (alphaCtx.change24hPct ?? 0) >= 20
      ? 2.5
      : 0;
  const thompsonMult =
    alphaCtx?.thompsonConfidenceMult != null && Number.isFinite(alphaCtx.thompsonConfidenceMult)
      ? Math.max(0.88, Math.min(1.12, alphaCtx.thompsonConfidenceMult))
      : 1.0;

  const execFilter: CryptoExecutionFilterResult | null =
    !isStock && !alphaCtx
      ? evaluateCryptoExecutionFilter({
          expectedMovePct: expectedChangePct,
          horizonHours: cfg.hours,
          orderBook: context?.orderBook ?? null,
        })
      : null;
  const execTightPenalty = execFilter?.verdict === 'tight_margin' ? 2.5 : 0;

  const rawConfidence =
    (0.52 * oobDirAcc +
      30 * agreementScore +
      mtfAgreementBonus +
      metaAdjust +
      regimeBonus +
      dexFlowConfBonus +
      vpinCleanBonus -
      vpinPenalty -
      execTightPenalty -
      alphaSpreadPenalty -
      alphaThinLiqPenalty -
      alphaFdvPenalty -
      postTgeConfPenalty) *
    thompsonMult;

  const confidence = Number(Math.max(25, Math.min(93, rawConfidence)).toFixed(1));

  // Confidence / Chop / Earnings / Alpha Dispersion / Crypto Execution-Cost Edge Gate ("No-Trade Zone" filter)
  const chopRawEst = currentChopNorm * 25 + 50;
  const maxDirProb = Math.max(bullishProb, bearishProb);
  const dirProbSpread = Math.abs(bullishProb - bearishProb);
  const imminentEarnings =
    isStock && context?.daysToEarnings != null && context.daysToEarnings >= 0 && context.daysToEarnings <= 2;
  const alphaWideDispersion =
    alphaCtx?.crossSourceSpreadPct != null && alphaCtx.crossSourceSpreadPct >= 6.0;

  let edgeGate: EdgeGateResult;
  if (imminentEarnings) {
    edgeGate = {
      allowed: false,
      tier: 'low_edge',
      reason: `Earnings in ${context?.daysToEarnings}d — binary overnight gap risk`,
      scorePct: Math.min(45, confidence),
    };
  } else if (alphaWideDispersion) {
    edgeGate = {
      allowed: false,
      tier: 'low_edge',
      reason: `Cross-source price dispersion (${alphaCtx!.crossSourceSpreadPct!.toFixed(2)}%) exceeds safe 6% execution threshold`,
      scorePct: Math.min(42, confidence),
    };
  } else if (execFilter && execFilter.verdict === 'cost_blocked' && cfg.hours <= 4) {
    edgeGate = {
      allowed: false,
      tier: 'low_edge',
      reason: execFilter.reason ?? `Round-trip cost (${execFilter.roundTripCostBps} bps) exceeds short-horizon move`,
      scorePct: Math.min(44, confidence),
    };
  } else if (!metaLabelPass) {
    edgeGate = {
      allowed: false,
      tier: 'low_edge',
      reason: `Triple-Barrier P(TP1 before SL) ${metaWinProbPct}% below 48% edge floor`,
      scorePct: metaWinProbPct,
    };
  } else if (chopRawEst >= 56 && agreementScore < 0.58 && dirProbSpread < 18) {
    edgeGate = {
      allowed: false,
      tier: 'chop_suppressed',
      reason: `CHOP ${chopRawEst.toFixed(0)} sideways chop with weak model consensus`,
      scorePct: confidence,
    };
  } else if (maxDirProb < 41) {
    edgeGate = {
      allowed: false,
      tier: 'low_edge',
      reason: `Directional probability (${maxDirProb.toFixed(1)}%) too close to neutral`,
      scorePct: maxDirProb,
    };
  } else if (metaWinProbPct >= 56 && agreementScore >= 0.62 && maxDirProb >= 52) {
    edgeGate = {
      allowed: true,
      tier: 'high_conviction',
      reason: 'High-conviction regime, VPVR & multi-model consensus',
      scorePct: confidence,
    };
  } else {
    edgeGate = {
      allowed: true,
      tier: 'tradable',
      reason: 'Positive net expectancy above edge gate',
      scorePct: confidence,
    };
  }

  const barrierProfile = alphaCtx
    ? computeLiquidityAdjustedBarrierProfile({
        candles,
        barsInHorizon,
        liquidityUsd: alphaCtx.liquidityUsd ?? null,
        chainName: alphaCtx.chainName ?? null,
      })
    : null;

  const priceIdea = buildHorizonPriceIdea({
    horizon,
    currentPrice,
    predictedPrice,
    bullishTarget,
    bearishTarget,
    expectedChangePct,
    ensembleReturn,
    bullishProb,
    bearishProb,
    horizonVol,
    localAtr14,
    barsInHorizon,
    recentReturns: rets,
    context,
    barrierProfile,
    slMagnetMultiplier: cryptoLiqTerm?.slMagnetMultiplier ?? 1.0,
  });

  const vpvrSnapped = Boolean(
    context?.vpvr &&
      priceIdea.bias !== 'Neutral' &&
      (priceIdea.setupType.includes('VPVR') ||
        Math.abs(priceIdea.takeProfit1 - context.vpvr.pocPrice * (priceIdea.bias === 'Long' ? 0.9985 : 1.0015)) /
          Math.max(1e-9, priceIdea.takeProfit1) <
          0.0025 ||
        Math.abs(priceIdea.takeProfit1 - (priceIdea.bias === 'Long' ? context.vpvr.vahPrice * 0.9985 : context.vpvr.valPrice * 1.0015)) /
          Math.max(1e-9, priceIdea.takeProfit1) <
          0.0025)
  );
  const tcnEntry = modelBreakdown.find((mb) => mb.model === 'TCN-Seq');
  const ppoExitPolicy = evaluatePpoDynamicExitPolicy({
    side: priceIdea.bias === 'Short' ? 'short' : 'long',
    entryPrice: currentPrice,
    currentPrice,
    stopLoss: priceIdea.stopLoss,
    takeProfit1: priceIdea.takeProfit1,
    vpinToxicityPct: vpinMicro.vpinToxicityPct,
    hmmBreakoutProb: hmmRegime.probabilities.breakout,
    crowdingIndexPct: cryptoLiqTerm?.crowdingIndexPct ?? 0,
  });
  const kellyPolicy = computeSafeRlFractionalKelly({
    winProbPct: priceIdea.tp1HitProbPct ?? metaWinProbPct,
    riskRewardRatio: priceIdea.riskRewardRatio,
    hmmState: hmmRegime.state,
    executionCostBps: execFilter?.roundTripCostBps ?? null,
  });

  return {
    forecast: {
      horizon,
      horizonHours: cfg.hours,
      currentPrice,
      predictedPrice,
      bullishTarget,
      bearishTarget,
      lowerBound,
      upperBound,
      expectedChangePct,
      bullishProb,
      bearishProb,
      neutralProb,
      confidence,
      volatilityPct: Number((horizonVol * 100).toFixed(2)),
      neutralThresholdPct: Number(((Math.exp(neutralThresholdLog) - 1) * 100).toFixed(2)),
      sourceInterval: sourceIntervalLabel ?? (dtHours <= 0.35 ? '15m' : dtHours >= 20 ? '1d' : '1h'),
      conformalAdjusted,
      plattCalibrated,
      plattScope,
      regimeStacked: true,
      yangZhangVolPct,
      metaWinProbPct,
      metaLabelPass,
      edgeGate,
      vpvrSnapped,
      advancedMl: {
        hmmRegime: hmmRegime.state,
        hmmRegimeLabel: hmmRegime.label,
        hmmPersistencePct: hmmRegime.persistencePct,
        harRvGarchVolPct: harRvGarch.harRvGarchVolPct,
        quantileQ10Price: Number(currentPrice * Math.exp(orderedQ10Ret)),
        quantileQ50Price: Number(currentPrice * Math.exp(q50HorizRet)),
        quantileQ90Price: Number(currentPrice * Math.exp(orderedQ90Ret)),
        quantileSkewRatio: quantileGbm.skewRatio,
        vpinBreakoutVerdict: vpinMicro.verdict,
        vpinToxicityPct: vpinMicro.vpinToxicityPct,
        crossSectionalRankPct: context?.crossSectionalRankPct ?? null,
        leadLagRegime: cryptoLeadLag ? cryptoLeadLag.regime : null,
        leadLagLagBars: cryptoLeadLag ? cryptoLeadLag.leadLagLagBars : null,
        leadLagSpilloverPct: cryptoLeadLag ? cryptoLeadLag.spilloverReturnPct : null,
        ethBtcRotationPct: cryptoLeadLag ? cryptoLeadLag.ethBtcRotationPct : null,
        termStructureState: cryptoLiqTerm ? cryptoLiqTerm.termStructureState : null,
        crowdingIndexPct: cryptoLiqTerm ? cryptoLiqTerm.crowdingIndexPct : null,
        tcnSeqExpectedPct: tcnEntry ? tcnEntry.expectedChangePct : null,
        executionVerdict: execFilter ? execFilter.verdict : null,
        executionCostBps: execFilter ? execFilter.roundTripCostBps : null,
        netExpectedEdgePct: execFilter ? execFilter.netExpectedEdgePct : null,
        stockKalmanZScore: stockKalman ? stockKalman.zScore : null,
        stockOuHalfLifeHours: stockKalman ? stockKalman.halfLifeHours : null,
        stockAlphaIdioPct: stockIdio ? stockIdio.alphaIdioPct : null,
        optionsExpectedMovePct: stockOptionsGex ? stockOptionsGex.expectedMovePct : null,
        isotonicApplied,
        patchTstExpectedPct: patchTst.patchForecastPct,
        gnnContagionPct: gnnContagion.contagionDriftPct,
        gnnSyncPct: gnnContagion.ecosystemSyncPct,
        hawkesImbalancePct: hawkesObi.hawkesImbalancePct,
        bstsReturnPct: bstsMacro.bstsReturnPct,
        metaFilterTopDriver: boostedMeta.topDriver,
        ppoExitAction: ppoExitPolicy.action,
        kellySizingMult: kellyPolicy.kellyMultiplier,
        recommendedRiskPct: kellyPolicy.recommendedRiskPct,
        catalystSentimentScore: catalystNlp.sentimentScore,
        catalystEventRiskPct: catalystNlp.eventShockRiskPct,
        conformalRadiusPct: adaptiveConformal.conformalRadiusPct,
      },
      priceIdea,
      modelBreakdown,
    },
    oobBacktest,
  };
}

export function generateMultiHorizonForecasts(
  candles: Candle[],
  neutralThresholdFactor = 0.35,
  horizons: ForecastHorizon[] = ALL_HORIZONS,
  context?: ForecastCalibrationContext
): {
  forecasts: HorizonForecast[];
  backtestsByHorizon: Partial<Record<ForecastHorizon, Record<ModelName, ModelBacktestMetrics>>>;
} {
  if (candles.length < 30) {
    return { forecasts: [], backtestsByHorizon: {} };
  }

  const forecasts: HorizonForecast[] = [];
  const backtestsByHorizon: Partial<Record<ForecastHorizon, Record<ModelName, ModelBacktestMetrics>>> = {};

  const c15m = context?.horizonCandles?.candles15m;
  const c1h = context?.horizonCandles?.candles1h;
  const c4h = context?.horizonCandles?.candles4h;
  const c1d = context?.horizonCandles?.candles1d;
  const primaryInt = context?.horizonCandles?.primaryInterval ?? '1h';

  for (const h of horizons) {
    let seriesForHorizon = candles;
    let intervalLabel = primaryInt;

    if ((h === '15m' || h === '30m') && c15m && c15m.length >= 60) {
      seriesForHorizon = c15m;
      intervalLabel = '15m';
    } else if ((h === '1h' || h === '2h' || h === '24h') && c1h && c1h.length >= 45) {
      seriesForHorizon = c1h;
      intervalLabel = '1h';
    } else if ((h === '4h' || h === '6h' || h === '12h') && ((c4h && c4h.length >= 40) || (c1h && c1h.length >= 45))) {
      if (c4h && c4h.length >= 40) {
        seriesForHorizon = c4h;
        intervalLabel = '4h';
      } else if (c1h && c1h.length >= 45) {
        seriesForHorizon = c1h;
        intervalLabel = '1h';
      }
    } else if ((h === '3d' || h === '7d' || h === '14d' || h === '30d') && c1d && c1d.length >= 60) {
      seriesForHorizon = c1d;
      intervalLabel = '1d';
    }

    const isBacktestHorizon =
      !context?.fastOob && (h === '1h' || h === '4h' || h === '24h' || h === '7d');
    const res = computeCalibratedForecast(
      seriesForHorizon,
      h,
      neutralThresholdFactor,
      isBacktestHorizon,
      context,
      intervalLabel
    );
    forecasts.push(res.forecast);
    if (isBacktestHorizon) {
      backtestsByHorizon[h] = res.oobBacktest;
    }
  }

  return { forecasts, backtestsByHorizon };
}
