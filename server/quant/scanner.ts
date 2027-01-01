import {
  Candle,
  CoinAsset,
  CoinSummaryQuant,
  ConsensusTradePlan,
  DEFAULT_SIGNAL_WEIGHTS,
  DerivativesAnalysis,
  GlobalMarketOverview,
  SignalWeights,
  TimeframeBiasSnapshot,
} from '../../src/types/quant.ts';
import {
  discoverCoinsUniverse,
  fetchCandles,
  fetchGlobalMarketStats,
  fetchRawDerivativesAndOrderBook,
  getProviderHealthSnapshot,
} from '../providers/marketData.ts';
import {
  applyCustomTimeframesToAnalysisPlan,
  buildMtfConfluenceFromSeries,
  computeConsensusTradePlan,
  resampleHourlyCandles,
} from './consensus.ts';
import { buildDerivativesAnalysis } from './derivatives.ts';
import { computeCrossSectionalRanker } from './advancedMlModels.ts';
import { generateMultiHorizonForecasts } from './forecasting.ts';
import { calculateTechnicalIndicators } from './indicators.ts';
import { computeDeterministicSignal } from './signals.ts';
import { analyzeSmartMoneyConcepts } from './smc.ts';
import { computeVolumeProfile } from './vpvr.ts';
import {
  getCachedMlCalibration,
  getConformalErrorsForSymbol,
  getMergedCandlesWithDbHistory,
  persistBullBearRadarCalls,
  persistMultiHorizonSnapshots,
  upsertCandleHistory,
} from '../services/calibrationService.ts';

export interface FullCoinAnalysis {
  asset: CoinAsset;
  timeframe: string;
  candleSource: string;
  candles: Candle[];
  indicators: ReturnType<typeof calculateTechnicalIndicators>;
  smc: ReturnType<typeof analyzeSmartMoneyConcepts>;
  derivatives: DerivativesAnalysis;
  multiTimeframeConfluence: TimeframeBiasSnapshot[];
  consensusPlan: ConsensusTradePlan;
  forecasts: ReturnType<typeof generateMultiHorizonForecasts>['forecasts'];
  backtestsByHorizon: ReturnType<typeof generateMultiHorizonForecasts>['backtestsByHorizon'];
  signal: ReturnType<typeof computeDeterministicSignal>;
  scannerFlags: string[];
  lastUpdated: number;
}

const fullAnalysisCache = new Map<string, { data: FullCoinAnalysis; expiresAt: number }>();
const deepEnrichedSummaryCache = new Map<string, { summary: CoinSummaryQuant; expiresAt: number }>();

export function fullAnalysisToSummaryQuant(
  analysis: FullCoinAnalysis,
  customTimeframes?: string[] | null
): CoinSummaryQuant {
  const forecast24h = analysis.forecasts.find((f) => f.horizon === '24h') ?? analysis.forecasts[0] ?? null;
  let mtfConfluence = analysis.multiTimeframeConfluence;
  let consensusPlan = analysis.consensusPlan;

  if (customTimeframes && customTimeframes.length >= 2 && customTimeframes.length < 6) {
    const applied = applyCustomTimeframesToAnalysisPlan({
      symbol: analysis.asset.symbol,
      quoteUnit: 'USDT',
      currentPrice: analysis.asset.currentPrice,
      signal: analysis.signal,
      multiTimeframeConfluence: analysis.multiTimeframeConfluence,
      indicators: analysis.indicators,
      smc: analysis.smc,
      forecast24h,
      orderBook: analysis.derivatives.orderBook,
      isStock: false,
      customTimeframes,
    });
    mtfConfluence = applied.filteredConfluence;
    consensusPlan = applied.consensusPlan;
  }

  const trend: 'Bullish' | 'Bearish' | 'Neutral' =
    consensusPlan.action === 'LONG'
      ? 'Bullish'
      : consensusPlan.action === 'SHORT'
        ? 'Bearish'
        : analysis.signal.score >= 16
          ? 'Bullish'
          : analysis.signal.score <= -16
            ? 'Bearish'
            : 'Neutral';

  const rsiVal = analysis.indicators.momentum.rsi14;
  return {
    asset: {
      ...analysis.asset,
      sparkline24h:
        analysis.asset.sparkline24h && analysis.asset.sparkline24h.length > 0
          ? analysis.asset.sparkline24h
          : analysis.candles.slice(-24).map((c) => c.close),
    },
    rsi14: rsiVal !== null && Number.isFinite(rsiVal) ? Number(rsiVal.toFixed(1)) : null,
    trend,
    macdCrossover: analysis.indicators.trend.macd.crossover,
    forecast24h,
    signal: analysis.signal,
    scannerFlags: analysis.scannerFlags,
    consensusPlan,
    mtfConfluence,
  };
}
let cachedUniverseQuant: {
  summaries: CoinSummaryQuant[];
  overview: GlobalMarketOverview;
  expiresAt: number;
  staleUntil: number;
} | null = null;
let lastGoodUniverseQuant: {
  summaries: CoinSummaryQuant[];
  overview: GlobalMarketOverview;
} | null = null;
let refreshInProgress: Promise<{
  summaries: CoinSummaryQuant[];
  overview: GlobalMarketOverview;
}> | null = null;
let latestMarketBreadthScore: number | null = null;
const latestCrossSectionalRankMap = new Map<string, number>();

function detectScannerFlags(params: {
  indicators: ReturnType<typeof calculateTechnicalIndicators>;
  smc: ReturnType<typeof analyzeSmartMoneyConcepts>;
  derivatives: DerivativesAnalysis | null;
  signalScore: number;
  expected24hPct: number;
  advancedMl?: ReturnType<typeof generateMultiHorizonForecasts>['forecasts'][number]['advancedMl'] | null;
}): string[] {
  const { indicators, smc, derivatives, signalScore, expected24hPct, advancedMl = null } = params;
  const flags: string[] = [];

  if (signalScore >= 42) flags.push('Strong Bullish Setup');
  if (signalScore <= -42) flags.push('Strong Bearish Setup');

  const rsi14 = indicators.momentum.rsi14;
  if (rsi14 !== null && rsi14 <= 32) flags.push('RSI Oversold');
  if (rsi14 !== null && rsi14 >= 68) flags.push('RSI Overbought');

  if (indicators.trend.macd.crossover === 'bullish') flags.push('MACD Bullish Cross');
  if (indicators.trend.macd.crossover === 'bearish') flags.push('MACD Bearish Cross');

  if (indicators.volatility.ttmSqueeze) flags.push('TTM Volatility Squeeze');
  if (indicators.momentum.rsiDivergence === 'bullish') flags.push('RSI Bullish Divergence');
  if (indicators.momentum.rsiDivergence === 'bearish') flags.push('RSI Bearish Divergence');
  if (indicators.trend.adx.adx !== null && indicators.trend.adx.adx >= 28) {
    flags.push('Strong Trend (ADX > 28)');
  }
  if (indicators.volatility.zScore20 !== null) {
    if (indicators.volatility.zScore20 <= -2.0) flags.push('Statistically Oversold (Z < -2)');
    if (indicators.volatility.zScore20 >= 2.0) flags.push('Statistically Overbought (Z > +2)');
  }
  if (indicators.volume.buyingPressurePct !== null && indicators.volume.buyingPressurePct >= 65) {
    flags.push('High Institutional Buying Pressure');
  }

  if (indicators.volume.volumeSpikeRatio !== null && indicators.volume.volumeSpikeRatio >= 1.75) {
    flags.push('Volume Breakout');
  }

  if (smc.liquiditySweeps.length > 0) {
    const latestSweep = smc.liquiditySweeps[smc.liquiditySweeps.length - 1];
    flags.push(
      latestSweep.side === 'sell-side' ? 'Sell-Side Liquidity Sweep' : 'Buy-Side Liquidity Sweep'
    );
  }

  const lastStruct = smc.structureEvents[smc.structureEvents.length - 1];
  if (lastStruct) {
    flags.push(lastStruct.direction === 'bullish' ? 'Bullish Structure Breakout' : 'Bearish Structure Breakdown');
  }

  if (derivatives && derivatives.available) {
    if (
      derivatives.openInterestChange24hPct !== null &&
      Math.abs(derivatives.openInterestChange24hPct) >= 5
    ) {
      flags.push('Unusual Open Interest Change');
    }
    if (derivatives.fundingRatePct !== null) {
      if (derivatives.fundingRatePct <= -0.02) flags.push('Negative Funding / Short Squeeze Risk');
      else if (derivatives.fundingRatePct >= 0.04) flags.push('High Funding / Long Squeeze Risk');
    }
    if (derivatives.marketRegimes.includes('Bullish Divergence')) flags.push('Bullish Divergence');
    if (derivatives.marketRegimes.includes('Bearish Divergence')) flags.push('Bearish Divergence');
    if (derivatives.liveCvdFlow?.cvdDivergence === 'bullish') flags.push('Bullish @aggTrade CVD Absorption');
    if (derivatives.liveCvdFlow?.cvdDivergence === 'bearish') flags.push('Bearish @aggTrade CVD Distribution');
    if (derivatives.liquidationSweep?.status === 'sell_side_reclaim') flags.push('Sell-Side Sweep Reclaim');
    if (derivatives.liquidationSweep?.status === 'buy_side_rejection') flags.push('Buy-Side Bull-Trap Sweep');
  }

  if (Math.abs(expected24hPct) >= 2.2 && Math.abs(signalScore) >= 30) {
    flags.push('Strong Risk/Reward Setup');
  }

  if (advancedMl?.leadLagRegime === 'eth_alt_rotation') {
    flags.push('ETH/Alt Rotation Spillover');
  } else if (advancedMl?.leadLagRegime === 'decoupled_alpha') {
    flags.push('BTC-Decoupled Alpha');
  }
  if (advancedMl?.termStructureState === 'backwardation_squeeze') {
    flags.push('Backwardation Short Squeeze');
  } else if (advancedMl?.termStructureState === 'steep_contango_flush') {
    flags.push('Steep Contango Flush Risk');
  }

  return Array.from(new Set(flags));
}

export interface FastCoinChartPayload {
  symbol: string;
  timeframe: string;
  candleSource: string;
  candles: Candle[];
  indicators: ReturnType<typeof calculateTechnicalIndicators>;
  smc: ReturnType<typeof analyzeSmartMoneyConcepts>;
  lastUpdated: number;
}

const fastChartCache = new Map<string, { data: FastCoinChartPayload; expiresAt: number }>();

export async function getCoinChartTimeframe(
  symbol: string,
  timeframe = '1h'
): Promise<FastCoinChartPayload | null> {
  const cleanSym = symbol.toUpperCase().replace('/USDT', '');
  const cacheKey = `${cleanSym}:${timeframe}`;
  const hit = fastChartCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const { candles: rawCandles, source: candleSource } = await fetchCandles(cleanSym, timeframe, 220);
  if (rawCandles.length < 25) return null;

  const candles = await getMergedCandlesWithDbHistory(cleanSym, timeframe, rawCandles, 400);
  upsertCandleHistory(cleanSym, timeframe, rawCandles, candleSource).catch(() => {});

  const indicators = calculateTechnicalIndicators(candles, timeframe);
  const smc = analyzeSmartMoneyConcepts(candles);

  const ttlMs = timeframe === '15m' ? 12_000 : timeframe === '30m' ? 18_000 : 25_000;
  const payload: FastCoinChartPayload = {
    symbol: cleanSym,
    timeframe,
    candleSource,
    candles,
    indicators,
    smc,
    lastUpdated: Date.now(),
  };
  fastChartCache.set(cacheKey, { data: payload, expiresAt: Date.now() + ttlMs });
  return payload;
}

export async function analyzeCoinDeep(
  symbol: string,
  timeframe = '1h',
  weights?: SignalWeights,
  neutralThresholdFactor = 0.35,
  options?: {
    radarFastMode?: boolean;
    sharedUniverse?: CoinAsset[];
    sharedBtcCandles?: Candle[];
    sharedEthCandles?: Candle[];
    sharedGlobalStats?: Awaited<ReturnType<typeof fetchGlobalMarketStats>>;
  }
): Promise<FullCoinAnalysis | null> {
  const cleanSym = symbol.toUpperCase().replace('/USDT', '');
  const cal = getCachedMlCalibration();
  const effectiveWeights = weights ?? cal.adaptiveWeights ?? DEFAULT_SIGNAL_WEIGHTS;
  const radarFastMode = Boolean(options?.radarFastMode);
  const cacheKey = `${cleanSym}:${timeframe}:${JSON.stringify(effectiveWeights)}:${neutralThresholdFactor}:${cal.updatedAt}`;
  const hit = fullAnalysisCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const universe = options?.sharedUniverse ?? (await discoverCoinsUniverse(300));
  const asset =
    universe.find((c) => c.symbol === cleanSym) ?? {
      id: cleanSym.toLowerCase(),
      symbol: cleanSym,
      name: cleanSym,
      currentPrice: 0,
      marketCap: null,
      volume24h: 0,
      circulatingSupply: null,
      totalSupply: null,
      maxSupply: null,
      fdv: null,
      change24hPct: 0,
      change7dPct: null,
      change30dPct: null,
      ath: null,
      atl: null,
      exchanges: ['Binance'],
      primaryPair: `${cleanSym}/USDT`,
      pairs: [],
      lastUpdated: Date.now(),
      dataSource: 'Exchange',
    };

  // Only fetch independent exchange intervals (15m, 1h, 1d); derive 2h/4h/6h directly by resampling 1h bars (saving 3 network round-trips/coin)
  const needsPrimaryFetch = timeframe !== '1h' && timeframe !== '15m' && timeframe !== '1d';
  const [
    primaryCandlesRes,
    candles15mRes,
    candles1hRes,
    candles1dRes,
    btcCandlesRes,
    ethCandlesRes,
    conformalErrors,
    globalStats,
    rawDeriv,
  ] = await Promise.all([
    needsPrimaryFetch
      ? fetchCandles(cleanSym, timeframe, radarFastMode ? 240 : 500)
      : Promise.resolve({ candles: [] as Candle[], source: 'reuse' }),
    fetchCandles(cleanSym, '15m', radarFastMode ? 120 : 240).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
    fetchCandles(cleanSym, '1h', radarFastMode ? 260 : 500).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
    fetchCandles(cleanSym, '1d', radarFastMode ? 180 : 365).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
    cleanSym === 'BTC'
      ? Promise.resolve({ candles: [] as Candle[], source: 'self' })
      : options?.sharedBtcCandles
        ? Promise.resolve({ candles: options.sharedBtcCandles, source: 'shared' })
        : fetchCandles('BTC', '1h', 300).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
    cleanSym === 'ETH'
      ? Promise.resolve({ candles: [] as Candle[], source: 'self' })
      : options?.sharedEthCandles
        ? Promise.resolve({ candles: options.sharedEthCandles, source: 'shared' })
        : fetchCandles('ETH', '1h', 240).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
    radarFastMode ? Promise.resolve({}) : getConformalErrorsForSymbol(cleanSym),
    options?.sharedGlobalStats ? Promise.resolve(options.sharedGlobalStats) : fetchGlobalMarketStats(),
    fetchRawDerivativesAndOrderBook(cleanSym, asset.currentPrice || 1, { lightweight: radarFastMode }),
  ]);

  const rawPrimaryCandles =
    timeframe === '1h'
      ? candles1hRes.candles
      : timeframe === '15m'
        ? candles15mRes.candles
        : timeframe === '1d'
          ? candles1dRes.candles
          : primaryCandlesRes.candles;
  const candleSource =
    timeframe === '1h'
      ? candles1hRes.source
      : timeframe === '15m'
        ? candles15mRes.source
        : timeframe === '1d'
          ? candles1dRes.source
          : primaryCandlesRes.source;

  if (rawPrimaryCandles.length < 25) return null;

  // In full single-coin mode, merge with stored historical bars concurrently; in fast radar mode, skip blocking SQL waits
  const [candles, candles1hMerged, candles1d] = radarFastMode
    ? [rawPrimaryCandles, candles1hRes.candles.length >= 25 ? candles1hRes.candles : rawPrimaryCandles, candles1dRes.candles]
    : await Promise.all([
        getMergedCandlesWithDbHistory(cleanSym, timeframe, rawPrimaryCandles, 1000),
        timeframe !== '1h' && candles1hRes.candles.length >= 25
          ? getMergedCandlesWithDbHistory(cleanSym, '1h', candles1hRes.candles, 600)
          : Promise.resolve([] as Candle[]),
        candles1dRes.candles.length > 0 && timeframe !== '1d'
          ? getMergedCandlesWithDbHistory(cleanSym, '1d', candles1dRes.candles, 1000)
          : Promise.resolve(candles1dRes.candles),
      ]);

  if (!radarFastMode) {
    upsertCandleHistory(cleanSym, timeframe, rawPrimaryCandles, candleSource).catch(() => {});
    if (timeframe !== '1h' && candles1hRes.candles.length > 0) {
      upsertCandleHistory(cleanSym, '1h', candles1hRes.candles, candles1hRes.source || candleSource).catch(() => {});
    }
    if (timeframe !== '1d' && candles1dRes.candles.length > 0) {
      upsertCandleHistory(cleanSym, '1d', candles1dRes.candles, candles1dRes.source || candleSource).catch(() => {});
    }
  }

  const candles15m = timeframe === '15m' ? candles : candles15mRes.candles;
  const candles1h =
    timeframe === '1h'
      ? candles
      : candles1hMerged.length >= 25
        ? candles1hMerged
        : candles;
  const resolvedCandles1d = timeframe === '1d' ? candles : candles1d;

  const candles2h = timeframe === '2h' ? candles : resampleHourlyCandles(candles1h, 2);
  const candles4h = timeframe === '4h' ? candles : resampleHourlyCandles(candles1h, 4);
  const candles6h = timeframe === '6h' ? candles : resampleHourlyCandles(candles1h, 6);

  const btcCandles = cleanSym === 'BTC' ? candles1h : btcCandlesRes.candles;
  const ethCandles = cleanSym === 'ETH' ? candles1h : ethCandlesRes.candles;

  const latestClose =
    candles[candles.length - 1]?.close || candles1h[candles1h.length - 1]?.close || asset.currentPrice;
  if (asset.currentPrice === 0) asset.currentPrice = latestClose;

  // Chart-timeframe indicators & SMC (drives chart overlays & bar readout)
  const indicators = calculateTechnicalIndicators(candles, timeframe);
  const smc = analyzeSmartMoneyConcepts(candles);
  const vpvr = computeVolumeProfile(candles, 180, 28);
  smc.vpvr = vpvr;

  // Canonical 1H indicators, SMC & VPVR (ensures coin verdict & forecasts NEVER flip across chart switches)
  const canonical1hInd = timeframe === '1h' ? indicators : calculateTechnicalIndicators(candles1h, '1h');
  const canonical1hSmc = timeframe === '1h' ? smc : analyzeSmartMoneyConcepts(candles1h);
  const canonical1hVpvr = timeframe === '1h' ? vpvr : computeVolumeProfile(candles1h, 180, 28);
  canonical1hSmc.vpvr = canonical1hVpvr;

  const derivatives = buildDerivativesAnalysis({
    symbol: cleanSym,
    exchangeSource: rawDeriv.exchangeSource,
    spotPrice: latestClose,
    perpPrice: rawDeriv.perpPrice,
    openInterestUsd: rawDeriv.openInterestUsd,
    openInterestHistory: rawDeriv.openInterestHistory,
    fundingRatePct: rawDeriv.fundingRatePct,
    crossExchangeFundingMeanPct: rawDeriv.crossExchangeFundingMeanPct,
    fundingHistory: rawDeriv.fundingHistory,
    longShortRatio: rawDeriv.longShortRatio,
    takerBuySellRatio: rawDeriv.takerBuySellRatio,
    perpVolume24hUsd: rawDeriv.perpVolume24hUsd,
    spotVolume24hUsd: rawDeriv.spotVolume24hUsd,
    optionsTelemetry: rawDeriv.optionsTelemetry,
    orderBook: rawDeriv.orderBook,
    takerRatioHistory: rawDeriv.takerRatioHistory,
    basisHistory: rawDeriv.basisHistory,
    whaleRatioHistory: rawDeriv.whaleRatioHistory,
    venueLeadExchange: rawDeriv.venueLeadExchange,
    venueLeadBps: rawDeriv.venueLeadBps,
    candles: candles1h,
    indicators: canonical1hInd,
    smc: canonical1hSmc,
  });

  const { multiTimeframeConfluence, mtfBiasScore, smcByTf } = buildMtfConfluenceFromSeries([
    {
      timeframe: '15m',
      candles: candles15m,
      indicators: timeframe === '15m' ? indicators : undefined,
      smc: timeframe === '15m' ? smc : undefined,
    },
    {
      timeframe: '1h',
      candles: candles1h,
      indicators: canonical1hInd,
      smc: canonical1hSmc,
    },
    {
      timeframe: '2h',
      candles: candles2h,
      indicators: timeframe === '2h' ? indicators : undefined,
      smc: timeframe === '2h' ? smc : undefined,
    },
    {
      timeframe: '4h',
      candles: candles4h,
      indicators: timeframe === '4h' ? indicators : undefined,
      smc: timeframe === '4h' ? smc : undefined,
    },
    {
      timeframe: '6h',
      candles: candles6h,
      indicators: timeframe === '6h' ? indicators : undefined,
      smc: timeframe === '6h' ? smc : undefined,
    },
    {
      timeframe: '1d',
      candles: resolvedCandles1d,
      indicators: timeframe === '1d' ? indicators : undefined,
      smc: timeframe === '1d' ? smc : undefined,
    },
  ]);

  const { forecasts, backtestsByHorizon } = generateMultiHorizonForecasts(
    candles1h,
    neutralThresholdFactor,
    radarFastMode ? ['24h'] : undefined,
    {
      fastOob: radarFastMode,
      atr14: canonical1hInd.volatility.atr14,
      rsi14: canonical1hInd.momentum.rsi14,
      vwap: canonical1hInd.volume.vwap,
      supertrendDirection: canonical1hInd.trend.supertrend.direction,
      mtfBiasScore,
      supportLevels: canonical1hSmc.supportLevels,
      resistanceLevels: canonical1hSmc.resistanceLevels,
      orderBlocks: canonical1hSmc.orderBlocks,
      fairValueGaps: canonical1hSmc.fairValueGaps,
      dealingRange: canonical1hSmc.dealingRange,
      vpvr: canonical1hVpvr,
      fundingRatePct: derivatives.fundingRatePct,
      crossExchangeFundingMeanPct: derivatives.crossExchangeFundingMeanPct ?? null,
      basisVelocityPct: derivatives.basisVelocityPct ?? null,
      venueLeadBps: derivatives.venueLeadBps ?? null,
      liquidationSweep: derivatives.liquidationSweep ?? null,
      fundingHistory: derivatives.fundingHistory,
      openInterestHistory: derivatives.openInterestHistory,
      takerRatioHistory: derivatives.takerRatioHistory,
      basisHistory: derivatives.basisHistory,
      whaleRatioHistory: derivatives.whaleRatioHistory,
      bidAskImbalance: derivatives.orderBook?.bidAskImbalance ?? null,
      smoothedOrderBookImbalance: derivatives.smoothedOrderBookImbalance ?? null,
      orderBookSlope: derivatives.orderBookSlope ?? null,
      liveLiquidationImbalancePct: derivatives.liveLiquidationFlow?.netImbalancePct ?? null,
      liveCvdImbalancePct: derivatives.liveCvdFlow?.cvdImbalance15mPct ?? null,
      cvdDivergence: derivatives.liveCvdFlow?.cvdDivergence ?? 'none',
      optionsDvolPct: derivatives.optionsTelemetry?.dvolPct ?? null,
      optionsSkewBias: derivatives.optionsTelemetry?.ivSkewBias ?? 'balanced',
      btcDominancePct: globalStats.btcDominancePct ?? null,
      marketBreadthScore: latestMarketBreadthScore,
      longShortRatio: derivatives.longShortRatio,
      orderBook: derivatives.orderBook,
      btcCandles,
      ethCandles,
      empirical90ErrorPctByHorizon: conformalErrors,
      regimeAccuracy: cal.regimeAccuracy,
      isotonicBins: cal.sampleCount >= 12 ? cal.isotonicBins : undefined,
      horizonModelWeights: cal.sampleCount >= 12 ? cal.horizonModelWeights : undefined,
      crossSectionalRankPct:
        latestCrossSectionalRankMap.get(cleanSym) ??
        (btcCandles.length >= 26
          ? computeCrossSectionalRanker([{ symbol: cleanSym, candles: candles1h }], btcCandles, 24).get(cleanSym)
              ?.rankScorePct ?? null
          : null),
      plattCalibration:
        cal.sampleCount >= 12 ? { slope: cal.plattSlope, intercept: cal.plattIntercept } : null,
      plattCalibrationByHorizon: cal.sampleCount >= 12 ? cal.perHorizonPlatt : undefined,
      horizonCandles: {
        candles15m,
        candles1h,
        candles4h,
        candles1d: resolvedCandles1d,
        primaryInterval: '1h',
      },
    }
  );
  const forecast24h = forecasts.find((f) => f.horizon === '24h') ?? forecasts[0] ?? null;

  const signal = computeDeterministicSignal({
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    forecast24h,
    derivatives,
    fearGreedValue: globalStats.fearGreedIndex?.value ?? null,
    mtfBiasScore,
    btcDominancePct: globalStats.btcDominancePct ?? null,
    symbol: cleanSym,
    weights: effectiveWeights,
  });

  const consensusPlan = computeConsensusTradePlan({
    symbol: cleanSym,
    quoteUnit: 'USDT',
    currentPrice: latestClose,
    signal,
    multiTimeframeConfluence,
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    smc4h: smcByTf['4h'] ?? null,
    smc1d: smcByTf['1d'] ?? null,
    vpvr: canonical1hVpvr,
    forecast24h,
    orderBook: derivatives.orderBook,
    isStock: false,
  });

  const scannerFlags = detectScannerFlags({
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    derivatives,
    signalScore: signal.score,
    expected24hPct: forecast24h?.expectedChangePct ?? 0,
    advancedMl: forecast24h?.advancedMl ?? null,
  });

  const result: FullCoinAnalysis = {
    asset,
    timeframe,
    candleSource,
    candles,
    indicators,
    smc,
    derivatives,
    multiTimeframeConfluence,
    consensusPlan,
    forecasts,
    backtestsByHorizon,
    signal,
    scannerFlags,
    lastUpdated: Date.now(),
  };

  if (!radarFastMode) {
    fullAnalysisCache.set(cacheKey, { data: result, expiresAt: Date.now() + 45_000 });
    persistMultiHorizonSnapshots(result).catch(() => {});
  }
  deepEnrichedSummaryCache.set(cleanSym, {
    summary: fullAnalysisToSummaryQuant(result),
    expiresAt: Date.now() + 180_000,
  });
  return result;
}

export async function getMarketQuantSummary(
  forceRefresh = false,
  weights?: SignalWeights
): Promise<{ summaries: CoinSummaryQuant[]; overview: GlobalMarketOverview }> {
  const cal = getCachedMlCalibration();
  const effectiveWeights = weights ?? cal.adaptiveWeights ?? DEFAULT_SIGNAL_WEIGHTS;
  const now = Date.now();

  if (!forceRefresh && cachedUniverseQuant && cachedUniverseQuant.summaries.length > 0) {
    if (cachedUniverseQuant.expiresAt > now) {
      return {
        summaries: cachedUniverseQuant.summaries,
        overview: cachedUniverseQuant.overview,
      };
    }
    if (cachedUniverseQuant.staleUntil > now) {
      if (!refreshInProgress) {
        void getMarketQuantSummary(true, weights).catch(() => {});
      }
      return {
        summaries: cachedUniverseQuant.summaries,
        overview: cachedUniverseQuant.overview,
      };
    }
  }

  if (refreshInProgress) return refreshInProgress;

  refreshInProgress = (async () => {
    try {
      const [universe, globalStats, btc1hRes, eth1hRes] = await Promise.all([
        discoverCoinsUniverse(300, forceRefresh),
        fetchGlobalMarketStats(),
        fetchCandles('BTC', '1h', 160).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
        fetchCandles('ETH', '1h', 160).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
      ]);

      // Deep quant analysis on top 24 liquid assets using a polite 8-worker pool (prevents NAT socket starvation while cutting refresh latency >5x)
      const topLimit = Math.min(24, universe.length);
      const summarySlots: Array<CoinSummaryQuant | null> = new Array(topLimit).fill(null);
      const collectedCoinCandles: Array<{ symbol: string; candles: Candle[] }> = [];

      let cursor = 0;
      const workerCount = Math.min(8, Math.max(1, topLimit));
      const runOverviewWorker = async () => {
        while (cursor < topLimit) {
          const idx = cursor++;
          const asset = universe[idx];
          try {
            const { candles } = await Promise.race([
              fetchCandles(asset.symbol, '1h', 160),
              new Promise<{ candles: Candle[]; source: string }>((resolve) =>
                setTimeout(() => resolve({ candles: [], source: 'Timeout' }), 3500)
              ),
            ]);
            if (candles.length < 30) {
              summarySlots[idx] = {
                asset,
                rsi14: null,
                trend: asset.change24hPct > 1.5 ? 'Bullish' : asset.change24hPct < -1.5 ? 'Bearish' : 'Neutral',
                macdCrossover: 'none' as const,
                forecast24h: null,
                signal: {
                  score: Math.max(-50, Math.min(50, Number((asset.change24hPct * 3).toFixed(1)))),
                  label:
                    asset.change24hPct > 3
                      ? 'Buy'
                      : asset.change24hPct < -3
                        ? 'Sell'
                        : 'Neutral',
                  components: {
                    technical: { raw: 0, weight: effectiveWeights.technical, weighted: 0 },
                    structure: { raw: 0, weight: effectiveWeights.structure, weighted: 0 },
                    forecast: { raw: 0, weight: effectiveWeights.forecast, weighted: 0 },
                    derivatives: { raw: 0, weight: effectiveWeights.derivatives, weighted: 0 },
                    volume: { raw: 0, weight: effectiveWeights.volume, weighted: 0 },
                    sentiment: { raw: 0, weight: effectiveWeights.sentiment, weighted: 0 },
                  },
                  reasoning: ['Insufficient exchange OHLCV history for multi-factor model'],
                },
                scannerFlags: [],
              } satisfies CoinSummaryQuant;
              continue;
            }
            collectedCoinCandles.push({ symbol: asset.symbol, candles });

            const indicators = calculateTechnicalIndicators(candles, '1h');
            const smc = analyzeSmartMoneyConcepts(candles);
            const vpvr = computeVolumeProfile(candles, 160, 24);
            smc.vpvr = vpvr;

            const candles2h = resampleHourlyCandles(candles, 2);
            const candles4h = resampleHourlyCandles(candles, 4);
            const candles6h = resampleHourlyCandles(candles, 6);
            const mtf = buildMtfConfluenceFromSeries([
              { timeframe: '1h', candles, indicators, smc },
              { timeframe: '2h', candles: candles2h },
              { timeframe: '4h', candles: candles4h },
              { timeframe: '6h', candles: candles6h },
            ]);

            const { forecasts } = generateMultiHorizonForecasts(candles, 0.35, ['24h'], {
              fastOob: true,
              vpvr,
              mtfBiasScore: mtf.mtfBiasScore,
              dealingRange: smc.dealingRange,
              supportLevels: smc.supportLevels,
              resistanceLevels: smc.resistanceLevels,
              btcCandles: asset.symbol === 'BTC' ? candles : btc1hRes.candles,
              ethCandles: asset.symbol === 'ETH' ? candles : eth1hRes.candles,
              marketBreadthScore: latestMarketBreadthScore,
              btcDominancePct: globalStats.btcDominancePct ?? null,
              regimeAccuracy: cal.regimeAccuracy,
              isotonicBins: cal.sampleCount >= 12 ? cal.isotonicBins : undefined,
              horizonModelWeights: cal.sampleCount >= 12 ? cal.horizonModelWeights : undefined,
              crossSectionalRankPct: latestCrossSectionalRankMap.get(asset.symbol.toUpperCase()) ?? null,
              plattCalibration:
                cal.sampleCount >= 12 ? { slope: cal.plattSlope, intercept: cal.plattIntercept } : null,
              plattCalibrationByHorizon: cal.sampleCount >= 12 ? cal.perHorizonPlatt : undefined,
              horizonCandles: {
                candles1h: candles,
                candles4h,
                primaryInterval: '1h',
              },
            });
              const forecast24h = forecasts[0] ?? null;

              const signal = computeDeterministicSignal({
                indicators,
                smc,
                forecast24h,
                derivatives: null,
                fearGreedValue: globalStats.fearGreedIndex?.value ?? null,
                mtfBiasScore: mtf.mtfBiasScore,
                btcDominancePct: globalStats.btcDominancePct ?? null,
                symbol: asset.symbol,
                weights: effectiveWeights,
              });

              const spotPrice = candles[candles.length - 1].close || asset.currentPrice;
              const consensusPlan = computeConsensusTradePlan({
                symbol: asset.symbol,
                quoteUnit: 'USDT',
                currentPrice: spotPrice,
                signal,
                multiTimeframeConfluence: mtf.multiTimeframeConfluence,
                indicators,
                smc,
                smc4h: mtf.smcByTf['4h'] ?? null,
                vpvr,
                forecast24h,
                isStock: false,
              });

              const scannerFlags = detectScannerFlags({
                indicators,
                smc,
                derivatives: null,
                signalScore: signal.score,
                expected24hPct: forecast24h?.expectedChangePct ?? 0,
                advancedMl: forecast24h?.advancedMl ?? null,
              });

              const trend: 'Bullish' | 'Bearish' | 'Neutral' =
                consensusPlan.action === 'LONG'
                  ? 'Bullish'
                  : consensusPlan.action === 'SHORT'
                    ? 'Bearish'
                    : indicators.trend.supertrend.direction === 'bullish' && signal.score > 12
                      ? 'Bullish'
                      : indicators.trend.supertrend.direction === 'bearish' && signal.score < -12
                        ? 'Bearish'
                        : 'Neutral';

            summarySlots[idx] = {
              asset: {
                ...asset,
                currentPrice: spotPrice,
                sparkline24h: candles.slice(-24).map((c) => c.close),
              },
              rsi14: indicators.momentum.rsi14 ? Number(indicators.momentum.rsi14.toFixed(1)) : null,
              trend,
              macdCrossover: indicators.trend.macd.crossover,
              forecast24h,
              signal,
              scannerFlags,
              consensusPlan,
              mtfConfluence: mtf.multiTimeframeConfluence,
            } satisfies CoinSummaryQuant;
          } catch {
            // skip individual asset error without stalling worker pool
          }
        }
      };

      await Promise.all(Array.from({ length: workerCount }, () => runOverviewWorker()));
      const summaries: CoinSummaryQuant[] = summarySlots.filter((s): s is CoinSummaryQuant => Boolean(s));

      // Include remaining discovered coins for wide Explorer coverage
      for (let i = topLimit; i < universe.length; i++) {
        const asset = universe[i];
        const score = Math.max(-45, Math.min(45, Number((asset.change24hPct * 2.5).toFixed(1))));
        summaries.push({
          asset,
          rsi14: null,
          trend: asset.change24hPct > 1.5 ? 'Bullish' : asset.change24hPct < -1.5 ? 'Bearish' : 'Neutral',
          macdCrossover: 'none',
          forecast24h: null,
          signal: {
            score,
            label: score >= 14 ? 'Buy' : score <= -14 ? 'Sell' : 'Neutral',
            components: {
              technical: { raw: 0, weight: effectiveWeights.technical, weighted: 0 },
              structure: { raw: 0, weight: effectiveWeights.structure, weighted: 0 },
              forecast: { raw: 0, weight: effectiveWeights.forecast, weighted: 0 },
              derivatives: { raw: 0, weight: effectiveWeights.derivatives, weighted: 0 },
              volume: { raw: 0, weight: effectiveWeights.volume, weighted: 0 },
              sentiment: { raw: 0, weight: effectiveWeights.sentiment, weighted: 0 },
            },
            reasoning: ['Live market discovery telemetry (click coin for deep OHLCV + ML forecast)'],
          },
          scannerFlags:
            Math.abs(asset.change24hPct) > 8
              ? [asset.change24hPct > 0 ? 'High Momentum Gainer' : 'Sharp Pullback']
              : [],
        });
      }

      // Hydrate any coin that already has fresh 6-TF Full MTF deep analysis cached
      const nowHydrate = Date.now();
      for (let i = 0; i < summaries.length; i++) {
        const symKey = summaries[i].asset.symbol.toUpperCase();
        const deepEntry = deepEnrichedSummaryCache.get(symKey);
        if (deepEntry && deepEntry.expiresAt > nowHydrate) {
          const liveAsset = summaries[i].asset;
          summaries[i] = {
            ...deepEntry.summary,
            asset: {
              ...deepEntry.summary.asset,
              currentPrice: liveAsset.currentPrice > 0 ? liveAsset.currentPrice : deepEntry.summary.asset.currentPrice,
              change24hPct: liveAsset.change24hPct,
              volume24h: liveAsset.volume24h > 0 ? liveAsset.volume24h : deepEntry.summary.asset.volume24h,
            },
          };
        }
      }

      if (collectedCoinCandles.length >= 4 && btc1hRes.candles.length >= 26) {
        const rankMap = computeCrossSectionalRanker(collectedCoinCandles, btc1hRes.candles, 24);
        for (const [symKey, entry] of rankMap.entries()) {
          latestCrossSectionalRankMap.set(symKey, entry.rankScorePct);
        }
      }

      const bullishCoinsCount = summaries.filter(
        (s) => s.signal.label === 'Buy' || s.signal.label === 'Strong Buy'
      ).length;
      const bearishCoinsCount = summaries.filter(
        (s) => s.signal.label === 'Sell' || s.signal.label === 'Strong Sell'
      ).length;
      const neutralCoinsCount = summaries.length - bullishCoinsCount - bearishCoinsCount;
      latestMarketBreadthScore = Number(
        ((bullishCoinsCount - bearishCoinsCount) / Math.max(1, bullishCoinsCount + bearishCoinsCount)).toFixed(3)
      );

      const overview: GlobalMarketOverview = {
        totalMarketCapUsd: globalStats.totalMarketCapUsd,
        totalVolume24hUsd: globalStats.totalVolume24hUsd,
        btcDominancePct: globalStats.btcDominancePct,
        ethDominancePct: globalStats.ethDominancePct,
        trackedCoinsCount: summaries.length,
        bullishCoinsCount,
        bearishCoinsCount,
        neutralCoinsCount,
        fearGreedIndex: globalStats.fearGreedIndex,
        overallSentiment:
          bullishCoinsCount > bearishCoinsCount * 1.15
            ? 'Bullish'
            : bearishCoinsCount > bullishCoinsCount * 1.15
              ? 'Bearish'
              : 'Neutral',
        lastUpdated: Date.now(),
        providers: getProviderHealthSnapshot(),
      };

      if (summaries.length === 0 && lastGoodUniverseQuant && lastGoodUniverseQuant.summaries.length > 0) {
        return lastGoodUniverseQuant;
      }

      const nowDone = Date.now();
      if (summaries.length > 0) {
        cachedUniverseQuant = {
          summaries,
          overview,
          expiresAt: nowDone + 90_000,
          staleUntil: nowDone + 20 * 60_000,
        };
        lastGoodUniverseQuant = { summaries, overview };
        persistBullBearRadarCalls(summaries).catch(() => {});
      }
      return { summaries, overview };
    } finally {
      refreshInProgress = null;
    }
  })();

  return refreshInProgress;
}

export function getCachedSpotPriceMap(): Map<string, number> {
  const map = new Map<string, number>();
  if (cachedUniverseQuant?.summaries) {
    for (const s of cachedUniverseQuant.summaries) {
      if (s.asset.currentPrice > 0) {
        map.set(s.asset.symbol, s.asset.currentPrice);
      }
    }
  }
  return map;
}

export async function enrichRadarCandidatesWithFullMtf(params: {
  symbols: string[];
  weights?: SignalWeights;
  neutralThresholdFactor?: number;
  customTimeframes?: string[] | null;
  force?: boolean;
}): Promise<{ enriched: CoinSummaryQuant[]; failedSymbols: string[] }> {
  const uniqueSymbols = Array.from(
    new Set(
      params.symbols
        .map((s) => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
        .filter((s) => s.length > 0 && s.length <= 20)
    )
  ).slice(0, 36);

  const enriched: CoinSummaryQuant[] = [];
  const failedSymbols: string[] = [];
  if (uniqueSymbols.length === 0) {
    return { enriched, failedSymbols };
  }

  // Check cache first so warm symbols finish in 0ms
  const now = Date.now();
  const symbolsToCompute: string[] = [];
  for (const sym of uniqueSymbols) {
    if (!params.force) {
      const cached = deepEnrichedSummaryCache.get(sym);
      if (
        cached &&
        cached.expiresAt > now &&
        (!params.customTimeframes || params.customTimeframes.length >= 6)
      ) {
        enriched.push(cached.summary);
        continue;
      }
    }
    symbolsToCompute.push(sym);
  }

  if (symbolsToCompute.length === 0) {
    return { enriched, failedSymbols };
  }

  // Pre-fetch shared batch context ONCE across all coins (eliminates ~140 redundant lookups per MTF batch)
  const [sharedUniverse, btc1hRes, eth1hRes, sharedGlobalStats] = await Promise.all([
    discoverCoinsUniverse(300),
    fetchCandles('BTC', '1h', 300).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
    fetchCandles('ETH', '1h', 240).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
    fetchGlobalMarketStats(),
  ]);

  let cursor = 0;
  const concurrency = Math.min(6, symbolsToCompute.length);
  const worker = async () => {
    while (cursor < symbolsToCompute.length) {
      const sym = symbolsToCompute[cursor++];
      try {
        const analysis = await Promise.race([
          analyzeCoinDeep(sym, '1h', params.weights, params.neutralThresholdFactor ?? 0.35, {
            radarFastMode: true,
            sharedUniverse,
            sharedBtcCandles: btc1hRes.candles,
            sharedEthCandles: eth1hRes.candles,
            sharedGlobalStats,
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 9500)),
        ]);
        if (!analysis) {
          failedSymbols.push(sym);
          continue;
        }
        const summary = fullAnalysisToSummaryQuant(analysis, params.customTimeframes);
        if (!params.customTimeframes || params.customTimeframes.length >= 6) {
          deepEnrichedSummaryCache.set(sym, {
            summary,
            expiresAt: Date.now() + 180_000,
          });
        }
        enriched.push(summary);
      } catch {
        failedSymbols.push(sym);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return { enriched, failedSymbols };
}
