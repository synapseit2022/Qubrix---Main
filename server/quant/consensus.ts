import {
  Candle,
  ConsensusTradePlan,
  HorizonForecast,
  HorizonPriceIdea,
  SignalBreakdown,
  SmartMoneyAnalysis,
  TechnicalIndicatorsResult,
  TimeframeBiasSnapshot,
  VolumeProfileMetrics,
} from '../../src/types/quant.ts';
import { calculateTechnicalIndicators } from './indicators.ts';
import { analyzeSmartMoneyConcepts } from './smc.ts';
import { getActiveGlobalRiskConfig } from './riskConfig.ts';
import { MIN_TRADE_PROFIT_PCT } from '../../src/utils/bullBearClassifier.ts';

export type MtfKey = '15m' | '1h' | '2h' | '4h' | '6h' | '1d';

const TF_WEIGHTS: Record<MtfKey, number> = {
  '15m': 0.8,
  '1h': 1.0,
  '2h': 1.15,
  '4h': 1.35,
  '6h': 1.45,
  '1d': 1.65,
};

const HTF_KEYS = new Set<string>(['4h', '6h', '1d']);
const LTF_KEYS = new Set<string>(['15m', '1h', '2h']);

export function formatConsensusPrice(price: number): string {
  if (!Number.isFinite(price)) return '$0';
  const abs = Math.abs(price);
  if (abs === 0) return '$0.00';
  if (abs >= 1000) {
    return `$${price.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 0 })}`;
  }
  if (abs >= 1) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
  if (abs >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  if (abs >= 0.0001) {
    return `$${price.toFixed(6)}`;
  }
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
  const decimals = Math.min(10, Math.max(6, leadingZeros + 4));
  return `$${price.toFixed(decimals).replace(/0+$/, '')}`;
}

export function roundConsensusPrice(price: number, referencePrice: number): number {
  if (!Number.isFinite(price)) return referencePrice;
  const ref = Math.max(Math.abs(referencePrice || 0), Math.abs(price));
  if (ref === 0) return 0;
  if (ref >= 1000) return Number(price.toFixed(2));
  if (ref >= 10) return Number(price.toFixed(3));
  if (ref >= 1) return Number(price.toFixed(4));
  if (ref >= 0.01) return Number(price.toFixed(5));
  if (ref >= 0.0001) return Number(price.toFixed(7));
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(ref)));
  const decimals = Math.min(12, Math.max(7, leadingZeros + 5));
  return Number(price.toFixed(decimals));
}

function roundPrice(price: number, referencePrice: number): number {
  return roundConsensusPrice(price, referencePrice);
}

export function resampleHourlyCandles(candles1h: Candle[], factorHours: number): Candle[] {
  if (factorHours <= 1 || candles1h.length < factorHours * 2) return candles1h;
  const sorted = [...candles1h].sort((a, b) => a.timestamp - b.timestamp);
  const bucketMs = factorHours * 3600_000;
  const buckets = new Map<number, Candle[]>();

  for (const c of sorted) {
    const key = Math.floor(c.timestamp / bucketMs) * bucketMs;
    const arr = buckets.get(key);
    if (arr) arr.push(c);
    else buckets.set(key, [c]);
  }

  const out: Candle[] = [];
  for (const [ts, bars] of Array.from(buckets.entries()).sort((a, b) => a[0] - b[0])) {
    if (bars.length === 0) continue;
    let high = -Infinity;
    let low = Infinity;
    let vol = 0;
    for (const b of bars) {
      if (b.high > high) high = b.high;
      if (b.low < low) low = b.low;
      vol += b.volume;
    }
    out.push({
      timestamp: ts,
      open: bars[0].open,
      high,
      low,
      close: bars[bars.length - 1].close,
      volume: vol,
    });
  }
  return out;
}

export function buildMtfConfluenceFromSeries(
  entries: Array<{
    timeframe: MtfKey;
    candles: Candle[];
    indicators?: TechnicalIndicatorsResult;
    smc?: SmartMoneyAnalysis;
  }>
): {
  multiTimeframeConfluence: TimeframeBiasSnapshot[];
  mtfBiasScore: number;
  indicatorsByTf: Partial<Record<MtfKey, TechnicalIndicatorsResult>>;
  smcByTf: Partial<Record<MtfKey, SmartMoneyAnalysis>>;
} {
  const multiTimeframeConfluence: TimeframeBiasSnapshot[] = [];
  const indicatorsByTf: Partial<Record<MtfKey, TechnicalIndicatorsResult>> = {};
  const smcByTf: Partial<Record<MtfKey, SmartMoneyAnalysis>> = {};

  let mtfScoreSum = 0;
  let mtfWeightSum = 0;

  for (const item of entries) {
    if (!item.candles || item.candles.length < 20) continue;
    const tfInd = item.indicators ?? calculateTechnicalIndicators(item.candles, item.timeframe);
    const tfSmc = item.smc ?? analyzeSmartMoneyConcepts(item.candles);
    indicatorsByTf[item.timeframe] = tfInd;
    smcByTf[item.timeframe] = tfSmc;

    const cClose = item.candles[item.candles.length - 1].close;
    const e20 = tfInd.trend.ema20;
    const e50 = tfInd.trend.ema50;
    const emaAlignment: 'bullish' | 'bearish' | 'mixed' =
      e20 !== null && e50 !== null
        ? cClose > e20 && e20 > e50
          ? 'bullish'
          : cClose < e20 && e20 < e50
            ? 'bearish'
            : 'mixed'
        : 'mixed';

    const stDir = tfInd.trend.supertrend.direction;
    let tfScore = 0;
    if (emaAlignment === 'bullish') tfScore += 0.42;
    else if (emaAlignment === 'bearish') tfScore -= 0.42;

    if (stDir === 'bullish') tfScore += 0.32;
    else tfScore -= 0.32;

    if (tfSmc.currentBias === 'bullish') tfScore += 0.2;
    else if (tfSmc.currentBias === 'bearish') tfScore -= 0.2;

    const macdHist = tfInd.trend.macd.histogram;
    if (macdHist !== null) {
      tfScore += macdHist > 0 ? 0.08 : -0.08;
    }

    const trend: 'Bullish' | 'Bearish' | 'Neutral' =
      tfScore >= 0.22 ? 'Bullish' : tfScore <= -0.22 ? 'Bearish' : 'Neutral';

    const w = TF_WEIGHTS[item.timeframe] ?? 1.0;
    mtfScoreSum += Math.max(-1, Math.min(1, tfScore)) * w;
    mtfWeightSum += w;

    multiTimeframeConfluence.push({
      timeframe: item.timeframe,
      trend,
      rsi14: tfInd.momentum.rsi14 !== null ? Number(tfInd.momentum.rsi14.toFixed(1)) : null,
      emaAlignment,
      supertrend: stDir,
      smcBias: tfSmc.currentBias,
      nearestSupport: tfSmc.supportLevels[0] ?? null,
      nearestResistance: tfSmc.resistanceLevels[0] ?? null,
    });
  }

  const mtfBiasScore =
    mtfWeightSum > 0 ? Math.max(-1, Math.min(1, mtfScoreSum / mtfWeightSum)) : 0;

  return {
    multiTimeframeConfluence,
    mtfBiasScore,
    indicatorsByTf,
    smcByTf,
  };
}

export function filterConfluenceByCustomTimeframes(
  confluence: TimeframeBiasSnapshot[],
  customTimeframes?: string[] | null
): TimeframeBiasSnapshot[] {
  if (!Array.isArray(customTimeframes) || customTimeframes.length < 2) {
    return confluence;
  }
  const allow = new Set(customTimeframes.map((tf) => String(tf)));
  const filtered = confluence.filter((snap) => allow.has(snap.timeframe));
  return filtered.length >= 2 ? filtered : confluence;
}

function summarizeGroupBias(snapshots: TimeframeBiasSnapshot[]): 'Bullish' | 'Bearish' | 'Neutral' {
  if (snapshots.length === 0) return 'Neutral';
  let score = 0;
  let weight = 0;
  for (const s of snapshots) {
    const w = TF_WEIGHTS[s.timeframe] ?? 1;
    const val = s.trend === 'Bullish' ? 1 : s.trend === 'Bearish' ? -1 : 0;
    score += val * w;
    weight += w;
  }
  const avg = weight > 0 ? score / weight : 0;
  if (avg >= 0.28) return 'Bullish';
  if (avg <= -0.28) return 'Bearish';
  return 'Neutral';
}

export function computeConsensusTradePlan(params: {
  symbol: string;
  quoteUnit?: 'USDT' | 'USDC' | 'USD';
  currentPrice: number;
  signal: SignalBreakdown;
  multiTimeframeConfluence: TimeframeBiasSnapshot[];
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  smc4h?: SmartMoneyAnalysis | null;
  smc1d?: SmartMoneyAnalysis | null;
  vpvr?: VolumeProfileMetrics | null;
  forecast24h?: HorizonForecast | null;
  orderBook?: {
    topBids: Array<{ price: number; quantity: number; totalUsd: number }>;
    topAsks: Array<{ price: number; quantity: number; totalUsd: number }>;
  } | null;
  isStock?: boolean;
  isAlpha?: boolean;
  alphaBarrierProfile?: {
    longSlFloorPct: number;
    longTp1CapPct: number;
    shortSlFloorPct: number;
    shortTp1CapPct: number;
  } | null;
}): ConsensusTradePlan {
  const {
    symbol,
    quoteUnit = params.isStock ? 'USD' : 'USDT',
    currentPrice,
    signal,
    multiTimeframeConfluence,
    indicators,
    smc,
    smc4h,
    smc1d,
    vpvr,
    forecast24h,
    orderBook,
    isStock = false,
    isAlpha = false,
    alphaBarrierProfile = null,
  } = params;

  const cleanPrice = currentPrice > 0 ? currentPrice : indicators.latestClose || 1;
  const rawAtr = indicators.volatility.atr14 ?? cleanPrice * (isStock ? 0.014 : 0.02);
  const atr = Math.max(cleanPrice * 0.004, Math.min(cleanPrice * 0.08, rawAtr));
  const alphaMode = isAlpha || (!isStock && rawAtr / cleanPrice >= 0.028);
  const riskCfg = getActiveGlobalRiskConfig();
  const maxStopPct =
    (alphaMode ? riskCfg.alphaMaxSlPct : isStock ? riskCfg.stockMaxSlPct : riskCfg.cryptoMaxSlPct) /
    100;

  const bullishTimeframes = multiTimeframeConfluence
    .filter((s) => s.trend === 'Bullish')
    .map((s) => s.timeframe);
  const bearishTimeframes = multiTimeframeConfluence
    .filter((s) => s.trend === 'Bearish')
    .map((s) => s.timeframe);
  const neutralTimeframes = multiTimeframeConfluence
    .filter((s) => s.trend === 'Neutral')
    .map((s) => s.timeframe);

  const totalTimeframes = multiTimeframeConfluence.length;
  const htfSnapshots = multiTimeframeConfluence.filter((s) => HTF_KEYS.has(s.timeframe));
  const ltfSnapshots = multiTimeframeConfluence.filter((s) => LTF_KEYS.has(s.timeframe));

  const htfBias: 'Bullish' | 'Bearish' | 'Neutral' =
    htfSnapshots.length > 0
      ? summarizeGroupBias(htfSnapshots)
      : signal.score >= 12
        ? 'Bullish'
        : signal.score <= -12
          ? 'Bearish'
          : 'Neutral';

  const ltfBias: 'Bullish' | 'Bearish' | 'Neutral' =
    ltfSnapshots.length > 0
      ? summarizeGroupBias(ltfSnapshots)
      : indicators.trend.supertrend.direction === 'bullish'
        ? 'Bullish'
        : 'Bearish';

  let action: ConsensusTradePlan['action'] = 'WAIT';
  let alignmentStatus: ConsensusTradePlan['alignmentStatus'] = 'conflicted';
  let setupMode: ConsensusTradePlan['setupMode'] = 'Conflict — Wait for Break';
  let directionalSide: 'Long' | 'Short' = signal.score >= 0 ? 'Long' : 'Short';
  let headline = 'Mixed Timeframe Structure — Wait for Alignment';

  const bullMajority =
    totalTimeframes > 0 &&
    bullishTimeframes.length >= Math.max(2, Math.ceil(totalTimeframes * 0.6)) &&
    bullishTimeframes.length > bearishTimeframes.length;
  const bearMajority =
    totalTimeframes > 0 &&
    bearishTimeframes.length >= Math.max(2, Math.ceil(totalTimeframes * 0.6)) &&
    bearishTimeframes.length > bullishTimeframes.length;

  if (
    (htfBias === 'Bullish' && (ltfBias === 'Bullish' || (bullMajority && signal.score >= 10))) ||
    (totalTimeframes === 0 && signal.score >= 16)
  ) {
    action = 'LONG';
    alignmentStatus = 'aligned_bullish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Long';
    headline =
      totalTimeframes > 0
        ? `All-Timeframe Bullish Alignment (${bullishTimeframes.length}/${totalTimeframes} TFs)`
        : 'Confirmed Bullish Structure';
  } else if (
    (htfBias === 'Bearish' && (ltfBias === 'Bearish' || (bearMajority && signal.score <= -10))) ||
    (totalTimeframes === 0 && signal.score <= -16)
  ) {
    action = 'SHORT';
    alignmentStatus = 'aligned_bearish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Short';
    headline =
      totalTimeframes > 0
        ? `All-Timeframe Bearish Alignment (${bearishTimeframes.length}/${totalTimeframes} TFs)`
        : 'Confirmed Bearish Structure';
  } else if (htfBias === 'Bullish' && ltfBias === 'Bearish') {
    action = 'WAIT';
    alignmentStatus = 'pullback_uptrend';
    setupMode = 'Pullback Limit Zone';
    directionalSide = 'Long';
    headline = 'HTF Bullish vs LTF Bearish Pullback — Bid Support Zone';
  } else if (htfBias === 'Bearish' && ltfBias === 'Bullish') {
    action = 'WAIT';
    alignmentStatus = 'bounce_downtrend';
    setupMode = 'Pullback Limit Zone';
    directionalSide = 'Short';
    headline = 'HTF Bearish vs LTF Relief Bounce — Wait for Rejection Zone';
  } else if (htfBias === 'Bullish' && signal.score >= 16) {
    action = 'LONG';
    alignmentStatus = 'aligned_bullish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Long';
    headline = `HTF Bullish Bias (${bullishTimeframes.length}/${Math.max(1, totalTimeframes)} TFs)`;
  } else if (htfBias === 'Bearish' && signal.score <= -16) {
    action = 'SHORT';
    alignmentStatus = 'aligned_bearish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Short';
    headline = `HTF Bearish Bias (${bearishTimeframes.length}/${Math.max(1, totalTimeframes)} TFs)`;
  } else {
    action = 'WAIT';
    alignmentStatus = 'conflicted';
    setupMode = 'Conflict — Wait for Break';
    directionalSide =
      bullishTimeframes.length > bearishTimeframes.length
        ? 'Long'
        : bearishTimeframes.length > bullishTimeframes.length
          ? 'Short'
          : signal.score >= 0
            ? 'Long'
            : 'Short';
    headline = 'Conflicting Multi-Timeframe Structure — Wait for Breakout';
  }

  const alignedTimeframes =
    directionalSide === 'Long' ? bullishTimeframes.length : bearishTimeframes.length;

  // Gather multi-timeframe structural supports & resistances
  const allSupports = [
    ...smc.supportLevels,
    ...(smc4h?.supportLevels ?? []),
    ...(smc1d?.supportLevels ?? []),
    ...(multiTimeframeConfluence.map((s) => s.nearestSupport).filter((v): v is number => v !== null)),
    ...(vpvr ? [vpvr.valPrice, vpvr.pocPrice] : []),
    ...(indicators.volume.vwap ? [indicators.volume.vwap] : []),
    ...(indicators.trend.ema50 ? [indicators.trend.ema50] : []),
  ].filter((p) => Number.isFinite(p) && p > 0);

  const allResistances = [
    ...smc.resistanceLevels,
    ...(smc4h?.resistanceLevels ?? []),
    ...(smc1d?.resistanceLevels ?? []),
    ...(multiTimeframeConfluence
      .map((s) => s.nearestResistance)
      .filter((v): v is number => v !== null)),
    ...(vpvr ? [vpvr.vahPrice, vpvr.pocPrice] : []),
    ...(indicators.volume.vwap ? [indicators.volume.vwap] : []),
  ].filter((p) => Number.isFinite(p) && p > 0);

  const demandPools = [
    ...smc.demandZones.map((z) => (z.top + z.bottom) / 2),
    ...(smc4h?.demandZones.map((z) => (z.top + z.bottom) / 2) ?? []),
    ...smc.orderBlocks.filter((ob) => ob.direction === 'bullish').map((ob) => (ob.high + ob.low) / 2),
    ...smc.fairValueGaps
      .filter((f) => f.direction === 'bullish' && !f.mitigated)
      .map((f) => (f.top + f.bottom) / 2),
  ].filter((p) => Number.isFinite(p) && p > 0 && p < cleanPrice * 1.005);

  const supplyPools = [
    ...smc.supplyZones.map((z) => (z.top + z.bottom) / 2),
    ...(smc4h?.supplyZones.map((z) => (z.top + z.bottom) / 2) ?? []),
    ...smc.orderBlocks.filter((ob) => ob.direction === 'bearish').map((ob) => (ob.high + ob.low) / 2),
    ...smc.fairValueGaps
      .filter((f) => f.direction === 'bearish' && !f.mitigated)
      .map((f) => (f.top + f.bottom) / 2),
  ].filter((p) => Number.isFinite(p) && p > 0 && p > cleanPrice * 0.995);

  let entryPrice = cleanPrice;
  let entryZoneLow = cleanPrice;
  let entryZoneHigh = cleanPrice;
  let stopLoss = cleanPrice;
  let takeProfit1 = cleanPrice;
  let takeProfit2 = cleanPrice;

  if (directionalSide === 'Long') {
    const pullbackCandidate = [...demandPools, ...allSupports]
      .filter((p) => p <= cleanPrice * 0.997 && p >= cleanPrice - atr * 2.4)
      .sort((a, b) => b - a)[0];

    if (alignmentStatus === 'pullback_uptrend' && pullbackCandidate) {
      entryPrice = pullbackCandidate;
      entryZoneLow = Math.min(entryPrice, entryPrice - atr * 0.35);
      entryZoneHigh = Math.min(cleanPrice * 0.999, entryPrice + atr * 0.3);
    } else if (alignmentStatus === 'conflicted') {
      const breakoutTrigger = allResistances
        .filter((r) => r > cleanPrice * 1.002 && r <= cleanPrice + atr * 2.0)
        .sort((a, b) => a - b)[0];
      entryPrice = pullbackCandidate ?? breakoutTrigger ?? cleanPrice;
      entryZoneLow = entryPrice - atr * 0.25;
      entryZoneHigh = entryPrice + atr * 0.25;
    } else {
      const mildDip = allSupports
        .filter((p) => p >= cleanPrice - atr * 0.9 && p <= cleanPrice * 0.998)
        .sort((a, b) => b - a)[0];
      entryPrice = mildDip ? (cleanPrice * 0.6 + mildDip * 0.4) : cleanPrice;
      entryZoneLow = Math.min(entryPrice - atr * 0.35, mildDip ?? entryPrice - atr * 0.35);
      entryZoneHigh = Math.max(cleanPrice, entryPrice + atr * 0.2);
    }

    // Structural Stop Loss below nearest demand / MTF support
    const slStruct = [...demandPools, ...allSupports]
      .filter((p) => p < entryPrice - atr * 0.85 && p >= entryPrice - atr * 3.8)
      .sort((a, b) => b - a)[0];
    const bidWall = orderBook?.topBids
      ?.filter((b) => b.price < entryPrice - atr * 0.7 && b.price >= entryPrice - atr * 3.5)
      .sort((a, b) => b.totalUsd - a.totalUsd)[0]?.price;
    const rawSl = slStruct
      ? slStruct - atr * 0.35
      : bidWall
        ? bidWall - atr * 0.25
        : entryPrice - atr * (alphaMode ? 1.35 : 1.65);
    const barrierSlFloor = alphaBarrierProfile
      ? entryPrice * (1 - alphaBarrierProfile.longSlFloorPct * 0.85)
      : entryPrice;
    const baseSl = alphaBarrierProfile ? Math.min(rawSl, barrierSlFloor) : rawSl;
    stopLoss = Math.min(entryPrice - atr * 0.9, Math.max(entryPrice * (1 - maxStopPct), baseSl));
    if (riskCfg.slMultiplier !== 1) {
      const scaledDist = Math.min(
        entryPrice * maxStopPct,
        Math.max(atr * 0.4, Math.abs(entryPrice - stopLoss) * riskCfg.slMultiplier)
      );
      stopLoss = entryPrice - scaledDist;
    }

    const risk = Math.max(entryPrice - stopLoss, atr * 0.8);

    // Structural TP1 & TP2 above entry (snapped to realistic reachable supply / VPVR walls)
    const sortedTargets = Array.from(
      new Set(
        [...supplyPools, ...allResistances]
          .filter((r) => r > entryPrice + risk * 1.08 && r <= entryPrice + risk * (alphaMode ? 2.85 : 4.2))
          .sort((a, b) => a - b)
      )
    );
    const askWall = orderBook?.topAsks
      ?.filter((a) => a.price > entryPrice + risk * 1.05 && a.price <= entryPrice + risk * (alphaMode ? 2.6 : 3.5))
      .sort((a, b) => b.totalUsd - a.totalUsd)[0]?.price;

    const minTp1 = entryPrice + risk * (alphaMode ? 1.18 : 1.45);
    const barrierTp1Ceil = alphaBarrierProfile
      ? Math.max(minTp1, entryPrice * (1 + alphaBarrierProfile.longTp1CapPct))
      : Infinity;
    const maxTp1Cap = alphaMode
      ? Math.max(minTp1, Math.min(barrierTp1Ceil, entryPrice + risk * 1.78, entryPrice * 1.16))
      : entryPrice + risk * 2.6;
    const candidateTp1 = sortedTargets.find((r) => r >= minTp1) ?? (askWall && askWall >= minTp1 ? askWall : null);
    takeProfit1 = candidateTp1
      ? Math.min(maxTp1Cap, Math.max(minTp1, candidateTp1 * 0.9985))
      : Math.min(maxTp1Cap, entryPrice + risk * (alphaMode ? 1.38 : 1.7));

    const minTp2 = Math.max(takeProfit1 + risk * (alphaMode ? 0.5 : 0.75), entryPrice + risk * (alphaMode ? 1.85 : 2.4));
    const maxTp2Cap = alphaMode
      ? Math.max(minTp2, Math.min(entryPrice + risk * 2.65, entryPrice * 1.26))
      : Infinity;
    const candidateTp2 = sortedTargets.find((r) => r >= minTp2);
    takeProfit2 = candidateTp2
      ? Math.min(maxTp2Cap, Math.max(minTp2, candidateTp2 * 0.9985))
      : Math.min(maxTp2Cap, entryPrice + risk * (alphaMode ? 2.15 : 2.75));
  } else {
    // SHORT plan
    const bounceCandidate = [...supplyPools, ...allResistances]
      .filter((p) => p >= cleanPrice * 1.003 && p <= cleanPrice + atr * 2.4)
      .sort((a, b) => a - b)[0];

    if (alignmentStatus === 'bounce_downtrend' && bounceCandidate) {
      entryPrice = bounceCandidate;
      entryZoneLow = Math.max(cleanPrice * 1.001, entryPrice - atr * 0.3);
      entryZoneHigh = Math.max(entryPrice, entryPrice + atr * 0.35);
    } else if (alignmentStatus === 'conflicted') {
      const breakdownTrigger = allSupports
        .filter((s) => s < cleanPrice * 0.998 && s >= cleanPrice - atr * 2.0)
        .sort((a, b) => b - a)[0];
      entryPrice = bounceCandidate ?? breakdownTrigger ?? cleanPrice;
      entryZoneLow = entryPrice - atr * 0.25;
      entryZoneHigh = entryPrice + atr * 0.25;
    } else {
      const mildPop = allResistances
        .filter((p) => p <= cleanPrice + atr * 0.9 && p >= cleanPrice * 1.002)
        .sort((a, b) => a - b)[0];
      entryPrice = mildPop ? cleanPrice * 0.6 + mildPop * 0.4 : cleanPrice;
      entryZoneLow = Math.min(cleanPrice, entryPrice - atr * 0.2);
      entryZoneHigh = Math.max(entryPrice + atr * 0.35, mildPop ?? entryPrice + atr * 0.35);
    }

    const slStruct = [...supplyPools, ...allResistances]
      .filter((p) => p > entryPrice + atr * 0.85 && p <= entryPrice + atr * 3.8)
      .sort((a, b) => a - b)[0];
    const askWall = orderBook?.topAsks
      ?.filter((a) => a.price > entryPrice + atr * 0.7 && a.price <= entryPrice + atr * 3.5)
      .sort((a, b) => b.totalUsd - a.totalUsd)[0]?.price;
    const rawSl = slStruct
      ? slStruct + atr * 0.35
      : askWall
        ? askWall + atr * 0.25
        : entryPrice + atr * (alphaMode ? 1.35 : 1.65);
    const barrierSlCeil = alphaBarrierProfile
      ? entryPrice * (1 + alphaBarrierProfile.shortSlFloorPct * 0.85)
      : entryPrice;
    const baseSl = alphaBarrierProfile ? Math.max(rawSl, barrierSlCeil) : rawSl;
    stopLoss = Math.max(entryPrice + atr * 0.9, Math.min(entryPrice * (1 + maxStopPct), baseSl));
    if (riskCfg.slMultiplier !== 1) {
      const scaledDist = Math.min(
        entryPrice * maxStopPct,
        Math.max(atr * 0.4, Math.abs(stopLoss - entryPrice) * riskCfg.slMultiplier)
      );
      stopLoss = entryPrice + scaledDist;
    }

    const risk = Math.max(stopLoss - entryPrice, atr * 0.8);

    const sortedTargets = Array.from(
      new Set(
        [...demandPools, ...allSupports]
          .filter((s) => s < entryPrice - risk * 1.08 && s >= entryPrice - risk * (alphaMode ? 2.85 : 4.2))
          .sort((a, b) => b - a)
      )
    );
    const bidWall = orderBook?.topBids
      ?.filter((b) => b.price < entryPrice - risk * 1.05 && b.price >= entryPrice - risk * (alphaMode ? 2.6 : 3.5))
      .sort((a, b) => b.totalUsd - a.totalUsd)[0]?.price;

    const maxTp1 = entryPrice - risk * (alphaMode ? 1.18 : 1.45);
    const barrierTp1Floor = alphaBarrierProfile
      ? Math.min(maxTp1, entryPrice * (1 - alphaBarrierProfile.shortTp1CapPct))
      : 0;
    const minTp1Floor = alphaMode
      ? Math.min(maxTp1, Math.max(barrierTp1Floor, entryPrice - risk * 1.78, entryPrice * 0.84))
      : entryPrice - risk * 2.6;
    const candidateTp1 = sortedTargets.find((s) => s <= maxTp1) ?? (bidWall && bidWall <= maxTp1 ? bidWall : null);
    takeProfit1 = Math.max(
      1e-12,
      candidateTp1
        ? Math.max(minTp1Floor, Math.min(maxTp1, candidateTp1 * 1.0015))
        : Math.max(minTp1Floor, entryPrice - risk * (alphaMode ? 1.38 : 1.7))
    );

    const maxTp2 = Math.min(takeProfit1 - risk * (alphaMode ? 0.5 : 0.75), entryPrice - risk * (alphaMode ? 1.85 : 2.4));
    const minTp2Floor = alphaMode
      ? Math.min(maxTp2, Math.max(entryPrice - risk * 2.65, entryPrice * 0.74))
      : 1e-12;
    const candidateTp2 = sortedTargets.find((s) => s <= maxTp2);
    takeProfit2 = Math.max(
      1e-12,
      candidateTp2
        ? Math.max(minTp2Floor, Math.min(maxTp2, candidateTp2 * 1.0015))
        : Math.max(minTp2Floor, entryPrice - risk * (alphaMode ? 2.15 : 2.75))
    );
  }

  entryPrice = roundPrice(entryPrice, cleanPrice);
  const zLo = roundPrice(Math.min(entryZoneLow, entryZoneHigh), cleanPrice);
  const zHi = roundPrice(Math.max(entryZoneLow, entryZoneHigh), cleanPrice);
  entryZoneLow = Math.min(zLo, zHi);
  entryZoneHigh = Math.max(zLo, zHi);
  stopLoss = roundPrice(stopLoss, cleanPrice);
  takeProfit1 = roundPrice(takeProfit1, cleanPrice);
  takeProfit2 = roundPrice(takeProfit2, cleanPrice);

  const postTick = Math.max(1e-12, Math.abs(entryPrice) * 0.002);
  if (directionalSide === 'Long') {
    if (stopLoss >= entryZoneLow) stopLoss = roundPrice(Math.max(1e-12, entryZoneLow - postTick), cleanPrice);
    if (stopLoss >= entryPrice) stopLoss = roundPrice(Math.max(1e-12, entryPrice - postTick), cleanPrice);
    if (takeProfit1 <= entryZoneHigh) takeProfit1 = roundPrice(entryZoneHigh + postTick, cleanPrice);
    if (takeProfit1 <= entryPrice) takeProfit1 = roundPrice(entryPrice + postTick, cleanPrice);
    if (takeProfit2 <= takeProfit1) takeProfit2 = roundPrice(takeProfit1 + postTick, cleanPrice);
  } else {
    if (stopLoss <= entryZoneHigh) stopLoss = roundPrice(entryZoneHigh + postTick, cleanPrice);
    if (stopLoss <= entryPrice) stopLoss = roundPrice(entryPrice + postTick, cleanPrice);
    if (takeProfit1 >= entryZoneLow) takeProfit1 = roundPrice(Math.max(1e-12, entryZoneLow - postTick), cleanPrice);
    if (takeProfit1 >= entryPrice) takeProfit1 = roundPrice(Math.max(1e-12, entryPrice - postTick), cleanPrice);
    if (takeProfit2 >= takeProfit1) takeProfit2 = roundPrice(Math.max(1e-12, takeProfit1 - postTick), cleanPrice);
  }

  const safeEntry = Math.max(1e-12, entryPrice);
  const absRisk = Math.max(1e-12, Math.abs(safeEntry - stopLoss));
  const riskReward1 = Number((Math.abs(takeProfit1 - safeEntry) / absRisk).toFixed(2));
  const riskReward2 = Number((Math.abs(takeProfit2 - safeEntry) / absRisk).toFixed(2));

  const sign = directionalSide === 'Long' ? 1 : -1;
  const tp1Pct = Number((((takeProfit1 - safeEntry) / safeEntry) * 100 * sign).toFixed(2));
  const tp2Pct = Number((((takeProfit2 - safeEntry) / safeEntry) * 100 * sign).toFixed(2));
  const slPct = Number(((Math.abs(safeEntry - stopLoss) / safeEntry) * 100).toFixed(2));
  const belowFeeFloor = !Number.isFinite(tp1Pct) || tp1Pct <= MIN_TRADE_PROFIT_PCT + 1e-9;

  if (belowFeeFloor && action !== 'WAIT') {
    action = 'WAIT';
    alignmentStatus = 'conflicted';
    setupMode = 'Conflict — Wait for Break';
    headline = `WAIT — Projected TP1 (${Math.max(0, tp1Pct).toFixed(2)}%) is <= ${MIN_TRADE_PROFIT_PCT.toFixed(2)}% exchange-fee floor`;
  }

  const alignRatio = totalTimeframes > 0 ? alignedTimeframes / totalTimeframes : 0.5;
  const baseConf = forecast24h?.confidence ?? 55;
  const confidencePct = Math.round(
    Math.max(25, Math.min(95, baseConf * 0.45 + alignRatio * 40 + Math.min(20, Math.abs(signal.score) * 0.35)))
  );

  const tp1HitProbPct = Math.round(
    Math.max(
      28,
      Math.min(
        82,
        (forecast24h?.priceIdea?.tp1HitProbPct ?? 48) * 0.55 +
          alignRatio * 34 +
          (action === 'WAIT' ? -6 : 6)
      )
    )
  );
  const slHitProbPct = Math.round(Math.max(12, Math.min(68, 92 - tp1HitProbPct)));

  const validUntilCondition =
    action === 'WAIT'
      ? belowFeeFloor
        ? `Skipped: expected TP1 profit (${Math.max(0, tp1Pct).toFixed(2)}%) does not clear the ${MIN_TRADE_PROFIT_PCT.toFixed(2)}% exchange-fee floor.`
        : `Wait setup active until price enters ${formatConsensusPrice(entryZoneLow)}–${formatConsensusPrice(entryZoneHigh)} with LTF confirmation or HTF bias flips.`
      : `Valid until TP2 (${formatConsensusPrice(takeProfit2)}) is reached, SL (${formatConsensusPrice(stopLoss)}) is breached, or ${htfSnapshots.length > 0 ? '4H/1D' : 'HTF'} structure reverses.`;

  const rationaleParts = belowFeeFloor
    ? [`Skipped trade: projected TP1 profit (${Math.max(0, tp1Pct).toFixed(2)}%) is <= ${MIN_TRADE_PROFIT_PCT.toFixed(2)}% exchange-fee floor`]
    : [
        `HTF (${htfBias}) vs LTF (${ltfBias}) · ${alignedTimeframes}/${Math.max(1, totalTimeframes)} TFs aligned`,
        `Structural R:R ${riskReward1}x (TP1) / ${riskReward2}x (TP2) anchored to MTF liquidity & VPVR`,
      ];
  if (!belowFeeFloor && signal.reasoning[0]) rationaleParts.push(signal.reasoning[0]);

  const headerBadge =
    action === 'WAIT'
      ? belowFeeFloor
        ? `${symbol}/${quoteUnit} · SKIPPED (≤ ${MIN_TRADE_PROFIT_PCT.toFixed(2)}% Fee Floor)`
        : `${symbol}/${quoteUnit} · WAIT (${directionalSide} Setup)`
      : `${symbol}/${quoteUnit} · ${action} (${alignedTimeframes}/${Math.max(1, totalTimeframes)} TFs Aligned)`;

  const formattedSummary = [
    headerBadge,
    `Entry : ${formatConsensusPrice(entryPrice)}`,
    `Tp 1  : ${formatConsensusPrice(takeProfit1)}`,
    `Tp 2  : ${formatConsensusPrice(takeProfit2)}`,
    `SL    : ${formatConsensusPrice(stopLoss)}`,
  ].join('\n');

  return {
    action,
    bias: action === 'LONG' ? 'Long' : action === 'SHORT' ? 'Short' : 'Wait',
    alignmentStatus,
    headline,
    alignedTimeframes,
    totalTimeframes,
    bullishTimeframes,
    bearishTimeframes,
    neutralTimeframes,
    htfBias,
    ltfBias,
    entryPrice,
    entryZoneLow,
    entryZoneHigh,
    takeProfit1,
    takeProfit2,
    stopLoss,
    riskReward1,
    riskReward2,
    tp1Pct,
    tp2Pct,
    slPct,
    confidencePct,
    tp1HitProbPct,
    slHitProbPct,
    validUntilCondition,
    setupMode,
    rationale: rationaleParts.join(' · '),
    formattedSummary,
  };
}

export function consensusPlanToHorizonPriceIdea(plan: ConsensusTradePlan): HorizonPriceIdea {
  const bias: 'Long' | 'Short' | 'Neutral' =
    plan.action === 'LONG'
      ? 'Long'
      : plan.action === 'SHORT'
        ? 'Short'
        : 'Neutral';

  return {
    bias,
    entryZoneLow: plan.entryZoneLow,
    entryZoneHigh: plan.entryZoneHigh,
    stopLoss: plan.stopLoss,
    takeProfit1: plan.takeProfit1,
    takeProfit2: plan.takeProfit2,
    riskRewardRatio: plan.riskReward1,
    invalidationPrice: plan.stopLoss,
    setupType: plan.setupMode,
    rationale: plan.rationale,
    tp1HitProbPct: plan.tp1HitProbPct,
    slHitProbPct: plan.slHitProbPct,
    liquiditySnapped: true,
  };
}

export function applyCustomTimeframesToAnalysisPlan(params: {
  symbol: string;
  quoteUnit: 'USDT' | 'USDC' | 'USD';
  currentPrice: number;
  signal: SignalBreakdown;
  multiTimeframeConfluence: TimeframeBiasSnapshot[];
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  forecast24h?: HorizonForecast | null;
  orderBook?: {
    topBids: Array<{ price: number; quantity: number; totalUsd: number }>;
    topAsks: Array<{ price: number; quantity: number; totalUsd: number }>;
  } | null;
  isStock: boolean;
  isAlpha?: boolean;
  customTimeframes?: string[] | null;
}): {
  filteredConfluence: TimeframeBiasSnapshot[];
  consensusPlan: ConsensusTradePlan;
} {
  const filteredConfluence = filterConfluenceByCustomTimeframes(
    params.multiTimeframeConfluence,
    params.customTimeframes
  );
  const consensusPlan = computeConsensusTradePlan({
    symbol: params.symbol,
    quoteUnit: params.quoteUnit,
    currentPrice: params.currentPrice,
    signal: params.signal,
    multiTimeframeConfluence: filteredConfluence,
    indicators: params.indicators,
    smc: params.smc,
    vpvr: params.smc.vpvr ?? null,
    forecast24h: params.forecast24h ?? null,
    orderBook: params.orderBook ?? null,
    isStock: params.isStock,
    isAlpha: params.isAlpha,
  });
  return { filteredConfluence, consensusPlan };
}

export function recomputeOverviewPlanForCustomTimeframes(params: {
  plan: ConsensusTradePlan;
  mtfConfluence: TimeframeBiasSnapshot[];
  customTimeframes?: string[] | null;
  symbol: string;
  quoteUnit: 'USDT' | 'USDC' | 'USD';
  signalScore: number;
}): ConsensusTradePlan {
  const filtered = filterConfluenceByCustomTimeframes(params.mtfConfluence, params.customTimeframes);
  if (filtered.length === params.mtfConfluence.length) {
    return params.plan;
  }

  const bullishTimeframes = filtered.filter((s) => s.trend === 'Bullish').map((s) => s.timeframe);
  const bearishTimeframes = filtered.filter((s) => s.trend === 'Bearish').map((s) => s.timeframe);
  const neutralTimeframes = filtered.filter((s) => s.trend === 'Neutral').map((s) => s.timeframe);
  const totalTimeframes = filtered.length;

  const htfSnapshots = filtered.filter((s) => HTF_KEYS.has(s.timeframe));
  const ltfSnapshots = filtered.filter((s) => LTF_KEYS.has(s.timeframe));
  const htfBias: 'Bullish' | 'Bearish' | 'Neutral' =
    htfSnapshots.length > 0
      ? summarizeGroupBias(htfSnapshots)
      : params.signalScore >= 12
        ? 'Bullish'
        : params.signalScore <= -12
          ? 'Bearish'
          : 'Neutral';
  const ltfBias: 'Bullish' | 'Bearish' | 'Neutral' =
    ltfSnapshots.length > 0
      ? summarizeGroupBias(ltfSnapshots)
      : params.plan.ltfBias;

  const bullMajority =
    totalTimeframes > 0 &&
    bullishTimeframes.length >= Math.max(2, Math.ceil(totalTimeframes * 0.6)) &&
    bullishTimeframes.length > bearishTimeframes.length;
  const bearMajority =
    totalTimeframes > 0 &&
    bearishTimeframes.length >= Math.max(2, Math.ceil(totalTimeframes * 0.6)) &&
    bearishTimeframes.length > bullishTimeframes.length;

  let action: ConsensusTradePlan['action'] = 'WAIT';
  let alignmentStatus: ConsensusTradePlan['alignmentStatus'] = 'conflicted';
  let setupMode: ConsensusTradePlan['setupMode'] = 'Conflict — Wait for Break';
  let directionalSide: 'Long' | 'Short' = params.signalScore >= 0 ? 'Long' : 'Short';
  let headline = `Custom MTF Mixed (${totalTimeframes} TFs) — Wait for Alignment`;

  if (htfBias === 'Bullish' && (ltfBias === 'Bullish' || (bullMajority && params.signalScore >= 10))) {
    action = 'LONG';
    alignmentStatus = 'aligned_bullish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Long';
    headline = `Custom MTF Bullish Alignment (${bullishTimeframes.length}/${totalTimeframes} TFs)`;
  } else if (htfBias === 'Bearish' && (ltfBias === 'Bearish' || (bearMajority && params.signalScore <= -10))) {
    action = 'SHORT';
    alignmentStatus = 'aligned_bearish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Short';
    headline = `Custom MTF Bearish Alignment (${bearishTimeframes.length}/${totalTimeframes} TFs)`;
  } else if (htfBias === 'Bullish' && ltfBias === 'Bearish') {
    action = 'WAIT';
    alignmentStatus = 'pullback_uptrend';
    setupMode = 'Pullback Limit Zone';
    directionalSide = 'Long';
    headline = 'Custom HTF Bullish vs LTF Pullback — Bid Support Zone';
  } else if (htfBias === 'Bearish' && ltfBias === 'Bullish') {
    action = 'WAIT';
    alignmentStatus = 'bounce_downtrend';
    setupMode = 'Pullback Limit Zone';
    directionalSide = 'Short';
    headline = 'Custom HTF Bearish vs LTF Bounce — Wait for Rejection';
  } else if (htfBias === 'Bullish' && params.signalScore >= 16) {
    action = 'LONG';
    alignmentStatus = 'aligned_bullish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Long';
    headline = `Custom HTF Bullish (${bullishTimeframes.length}/${totalTimeframes} TFs)`;
  } else if (htfBias === 'Bearish' && params.signalScore <= -16) {
    action = 'SHORT';
    alignmentStatus = 'aligned_bearish';
    setupMode = 'MTF Trend Alignment';
    directionalSide = 'Short';
    headline = `Custom HTF Bearish (${bearishTimeframes.length}/${totalTimeframes} TFs)`;
  }

  const alignedTimeframes =
    directionalSide === 'Long' ? bullishTimeframes.length : bearishTimeframes.length;

  const headerBadge =
    action === 'WAIT'
      ? `${params.symbol}/${params.quoteUnit} · WAIT (${directionalSide} Setup)`
      : `${params.symbol}/${params.quoteUnit} · ${action} (${alignedTimeframes}/${Math.max(1, totalTimeframes)} TFs Aligned)`;

  const formattedSummary = [
    headerBadge,
    `Entry : ${formatConsensusPrice(params.plan.entryPrice)}`,
    `Tp 1  : ${formatConsensusPrice(params.plan.takeProfit1)}`,
    `Tp 2  : ${formatConsensusPrice(params.plan.takeProfit2)}`,
    `SL    : ${formatConsensusPrice(params.plan.stopLoss)}`,
  ].join('\n');

  return {
    ...params.plan,
    action,
    bias: action === 'LONG' ? 'Long' : action === 'SHORT' ? 'Short' : 'Wait',
    alignmentStatus,
    headline,
    alignedTimeframes,
    totalTimeframes,
    bullishTimeframes,
    bearishTimeframes,
    neutralTimeframes,
    htfBias,
    ltfBias,
    setupMode,
    formattedSummary,
  };
}
