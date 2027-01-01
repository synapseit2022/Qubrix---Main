import {
  Candle,
  ConsensusTradePlan,
  DEFAULT_SIGNAL_WEIGHTS,
  HorizonForecast,
  SignalBreakdown,
  SignalWeights,
  SmartMoneyAnalysis,
  StockAssetSummary,
  StockFundamentals,
  StockMarketOverview,
  StockOptionsFlowMetrics,
  StockSessionInfo,
  TechnicalIndicatorsResult,
  TimeframeBiasSnapshot,
  CoinSummaryQuant,
} from '../../src/types/quant.ts';
import {
  STOCK_UNIVERSE,
  buildStockSessionInfo,
  fetchStockCandles,
  fetchStockFundamentals,
  fetchStockMacroAndSectors,
  fetchStockOptionsFlow,
  getUsMarketSessionInfo,
  sanitizeStockTicker,
} from '../providers/stockData.ts';
import {
  buildMtfConfluenceFromSeries,
  computeConsensusTradePlan,
  resampleHourlyCandles,
} from './consensus.ts';
import { calculateTechnicalIndicators } from './indicators.ts';
import { analyzeSmartMoneyConcepts } from './smc.ts';
import { computeVolumeProfile } from './vpvr.ts';
import { generateMultiHorizonForecasts } from './forecasting.ts';
import { computeStockSignal } from './signals.ts';
import {
  getCachedStockMlCalibration,
  getConformalErrorsForSymbol,
  getMergedCandlesWithDbHistory,
  persistBullBearRadarCalls,
  persistMultiHorizonSnapshots,
  upsertCandleHistory,
} from '../services/calibrationService.ts';

export interface FullStockAnalysis {
  symbol: string;
  name: string;
  exchange: string;
  instrumentType: 'EQUITY' | 'ETF';
  sector: string;
  sectorEtf: string;
  timeframe: string;
  candleSource: string;
  currentPrice: number;
  previousClose: number;
  change1dPct: number;
  change5dPct: number | null;
  volume: number;
  avgVolume: number | null;
  relativeVolume: number | null;
  overnightGapPct: number | null;
  session: StockSessionInfo;
  fundamentals: StockFundamentals | null;
  optionsFlow: StockOptionsFlowMetrics;
  vixLevel: number | null;
  spyPrice: number | null;
  spyChange1dPct: number | null;
  candles: Candle[];
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  multiTimeframeConfluence: TimeframeBiasSnapshot[];
  consensusPlan: ConsensusTradePlan;
  forecasts: HorizonForecast[];
  backtestsByHorizon: ReturnType<typeof generateMultiHorizonForecasts>['backtestsByHorizon'];
  signal: SignalBreakdown;
  scannerFlags: string[];
  eventRiskWarning: string | null;
  lastUpdated: number;
}

const fullStockCache = new Map<string, { data: FullStockAnalysis; expiresAt: number }>();
const fastStockChartCache = new Map<
  string,
  {
    data: {
      symbol: string;
      timeframe: string;
      candleSource: string;
      candles: Candle[];
      indicators: TechnicalIndicatorsResult;
      smc: SmartMoneyAnalysis;
      lastUpdated: number;
    };
    expiresAt: number;
  }
>();

let cachedStockSummary: {
  summaries: StockAssetSummary[];
  overview: StockMarketOverview;
  expiresAt: number;
} | null = null;
let stockRefreshInProgress: Promise<{
  summaries: StockAssetSummary[];
  overview: StockMarketOverview;
}> | null = null;

function classifyVixRegime(
  vix: number | null
): StockMarketOverview['vixRegime'] {
  if (vix == null) return 'Normal Regime';
  if (vix < 14) return 'Low Vol (Complacent)';
  if (vix < 21) return 'Normal Regime';
  if (vix < 30) return 'Elevated Stress';
  return 'High Volatility Panic';
}

function detectStockScannerFlags(params: {
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  signalScore: number;
  expected24hPct: number;
  relativeVolume: number | null;
  overnightGapPct: number | null;
  fundamentals: StockFundamentals | null;
  optionsFlow: StockOptionsFlowMetrics;
}): string[] {
  const {
    indicators,
    smc,
    signalScore,
    expected24hPct,
    relativeVolume,
    overnightGapPct,
    fundamentals,
    optionsFlow,
  } = params;
  const flags: string[] = [];

  if (signalScore >= 42) flags.push('Strong Bullish Setup');
  if (signalScore <= -42) flags.push('Strong Bearish Setup');

  if (relativeVolume != null && relativeVolume >= 1.5) {
    flags.push(`High RVOL (${relativeVolume.toFixed(1)}x)`);
  }
  if (overnightGapPct != null && Math.abs(overnightGapPct) >= 1.5) {
    flags.push(
      overnightGapPct > 0
        ? `Gap Up (+${overnightGapPct.toFixed(1)}%)`
        : `Gap Down (${overnightGapPct.toFixed(1)}%)`
    );
  }
  if (fundamentals?.daysToEarnings != null && fundamentals.daysToEarnings >= 0 && fundamentals.daysToEarnings <= 7) {
    flags.push(
      fundamentals.daysToEarnings <= 2
        ? `Earnings Risk (${fundamentals.daysToEarnings}d)`
        : `Earnings Soon (${fundamentals.daysToEarnings}d)`
    );
  }
  if (fundamentals?.shortPercentOfFloat != null && fundamentals.shortPercentOfFloat >= 10) {
    flags.push(`High Short Float (${fundamentals.shortPercentOfFloat.toFixed(1)}%)`);
  }
  if (fundamentals?.lastEpsSurprisePct != null && fundamentals.lastEpsSurprisePct >= 8) {
    flags.push(`EPS Beat (+${fundamentals.lastEpsSurprisePct.toFixed(1)}%)`);
  }

  if (optionsFlow.available) {
    if (optionsFlow.optionsBias === 'Call-Heavy / Bullish') flags.push('Call-Heavy Flow');
    else if (optionsFlow.optionsBias === 'Put-Heavy / Hedged') flags.push('Put-Heavy Hedging');
  }

  const rsi14 = indicators.momentum.rsi14;
  if (rsi14 != null && rsi14 <= 32) flags.push('RSI Oversold');
  if (rsi14 != null && rsi14 >= 68) flags.push('RSI Overbought');
  if (indicators.volatility.ttmSqueeze) flags.push('TTM Volatility Squeeze');
  if (indicators.trend.macd.crossover === 'bullish') flags.push('MACD Bullish Cross');
  if (indicators.trend.macd.crossover === 'bearish') flags.push('MACD Bearish Cross');
  if (indicators.trend.adx.adx != null && indicators.trend.adx.adx >= 28) {
    flags.push('Strong Trend (ADX > 28)');
  }
  if (indicators.momentum.rsiDivergence === 'bullish') flags.push('RSI Bullish Divergence');
  if (indicators.momentum.rsiDivergence === 'bearish') flags.push('RSI Bearish Divergence');

  const lastStruct = smc.structureEvents[smc.structureEvents.length - 1];
  if (lastStruct) {
    flags.push(lastStruct.direction === 'bullish' ? 'Bullish Structure Break' : 'Bearish Structure Break');
  }

  if (Math.abs(expected24hPct) >= 1.4 && Math.abs(signalScore) >= 26) {
    flags.push('High-Edge Equity Setup');
  }

  return Array.from(new Set(flags));
}

function buildEventRiskWarning(fundamentals: StockFundamentals | null): string | null {
  if (!fundamentals || fundamentals.daysToEarnings == null) return null;
  if (fundamentals.daysToEarnings >= 0 && fundamentals.daysToEarnings <= 2) {
    return `Binary Earnings Event in ${fundamentals.daysToEarnings === 0 ? 'today' : `${fundamentals.daysToEarnings} trading day(s)`} (${fundamentals.nextEarningsDate || 'Upcoming'}). Overnight gap & IV crush risk elevated.`;
  }
  if (fundamentals.daysToEarnings > 2 && fundamentals.daysToEarnings <= 5) {
    return `Earnings scheduled in ${fundamentals.daysToEarnings} days (${fundamentals.nextEarningsDate}). Pre-earnings IV expansion may widen intraday swings.`;
  }
  return null;
}

export async function getStockChartTimeframe(rawSymbol: string, timeframe = '1h') {
  const cleanSym = sanitizeStockTicker(rawSymbol);
  if (!cleanSym) return null;

  const cacheKey = `${cleanSym}:${timeframe}`;
  const hit = fastStockChartCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const res = await fetchStockCandles(cleanSym, timeframe, 260);
  if (!res || res.candles.length < 20) return null;

  const candles = await getMergedCandlesWithDbHistory(cleanSym, timeframe, res.candles, 500, 'stock');
  upsertCandleHistory(cleanSym, timeframe, res.candles, res.source, 'stock').catch(() => {});

  const indicators = calculateTechnicalIndicators(candles, timeframe);
  const smc = analyzeSmartMoneyConcepts(candles);

  const payload = {
    symbol: cleanSym,
    timeframe,
    candleSource: res.source,
    candles,
    indicators,
    smc,
    lastUpdated: Date.now(),
  };

  fastStockChartCache.set(cacheKey, {
    data: payload,
    expiresAt: Date.now() + (timeframe === '15m' ? 20_000 : 45_000),
  });
  return payload;
}

export async function getFullStockAnalysis(
  rawSymbol: string,
  timeframe = '1h',
  weights?: SignalWeights,
  neutralThresholdFactor = 0.25
): Promise<FullStockAnalysis | null> {
  const cleanSym = sanitizeStockTicker(rawSymbol);
  if (!cleanSym) return null;

  const cal = getCachedStockMlCalibration();
  const effectiveWeights = weights ?? cal.adaptiveWeights ?? DEFAULT_SIGNAL_WEIGHTS;
  const cacheKey = `${cleanSym}:${timeframe}:${JSON.stringify(effectiveWeights)}:${neutralThresholdFactor}:${cal.updatedAt}`;
  const hit = fullStockCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const seed = STOCK_UNIVERSE.find((s) => s.symbol === cleanSym);
  const sectorEtfSym = seed?.sectorEtf || 'SPY';
  const mtfTargets: Array<'15m' | '1h' | '4h' | '1d'> = ['15m', '1h', '4h', '1d'];

  const [
    primaryRes,
    spyRes,
    sectorRes,
    macroSectors,
    conformalErrors,
    ...mtfRes
  ] = await Promise.all([
    fetchStockCandles(cleanSym, timeframe, 400),
    cleanSym !== 'SPY' ? fetchStockCandles('SPY', '1h', 300).catch(() => null) : Promise.resolve(null),
    cleanSym !== sectorEtfSym && sectorEtfSym !== 'SPY'
      ? fetchStockCandles(sectorEtfSym, '1h', 260).catch(() => null)
      : Promise.resolve(null),
    fetchStockMacroAndSectors(),
    getConformalErrorsForSymbol(cleanSym, 'stock'),
    ...mtfTargets.map((tf) =>
      tf === timeframe
        ? Promise.resolve(null)
        : fetchStockCandles(cleanSym, tf, tf === '1d' ? 320 : tf === '1h' ? 300 : 200).catch(() => null)
    ),
  ]);

  if (!primaryRes || primaryRes.candles.length < 20) return null;

  const candles = await getMergedCandlesWithDbHistory(cleanSym, timeframe, primaryRes.candles, 900, 'stock');
  upsertCandleHistory(cleanSym, timeframe, primaryRes.candles, primaryRes.source, 'stock').catch(() => {});

  const [fundamentals, optionsFlow] = await Promise.all([
    fetchStockFundamentals(cleanSym, primaryRes.meta.currentPrice).catch(() => null),
    fetchStockOptionsFlow(cleanSym, primaryRes.meta.currentPrice),
  ]);

  const idx15m = mtfTargets.indexOf('15m');
  const idx1h = mtfTargets.indexOf('1h');
  const idx4h = mtfTargets.indexOf('4h');
  const idx1d = mtfTargets.indexOf('1d');

  const candles15m = timeframe === '15m' ? candles : mtfRes[idx15m]?.candles || [];
  const candles1hRaw = timeframe === '1h' ? candles : mtfRes[idx1h]?.candles || [];
  const candles1h =
    timeframe === '1h'
      ? candles
      : candles1hRaw.length >= 20
        ? await getMergedCandlesWithDbHistory(cleanSym, '1h', candles1hRaw, 600, 'stock')
        : candles;
  if (timeframe !== '1h' && candles1hRaw.length > 0) {
    upsertCandleHistory(cleanSym, '1h', candles1hRaw, primaryRes.source, 'stock').catch(() => {});
  }

  const candles4h =
    timeframe === '4h'
      ? candles
      : (mtfRes[idx4h]?.candles?.length ?? 0) >= 20
        ? mtfRes[idx4h]!.candles
        : resampleHourlyCandles(candles1h, 4);

  const candles1dRaw = timeframe === '1d' ? candles : mtfRes[idx1d]?.candles || [];
  const candles1d =
    candles1dRaw.length > 0
      ? timeframe === '1d'
        ? candles
        : await getMergedCandlesWithDbHistory(cleanSym, '1d', candles1dRaw, 900, 'stock')
      : [];
  if (timeframe !== '1d' && candles1dRaw.length > 0) {
    upsertCandleHistory(cleanSym, '1d', candles1dRaw, primaryRes.source, 'stock').catch(() => {});
  }

  const spyCandles = cleanSym === 'SPY' ? candles1h : spyRes?.candles || [];
  const sectorCandles =
    cleanSym === sectorEtfSym ? candles1h : sectorRes?.candles || spyCandles;

  // Chart-timeframe indicators & SMC (renders on chart panels)
  const indicators = calculateTechnicalIndicators(candles, timeframe);
  const smc = analyzeSmartMoneyConcepts(candles);
  const vpvr = computeVolumeProfile(candles, 180, 28);
  smc.vpvr = vpvr;

  // Canonical 1H indicators, SMC & VPVR (locks directional verdict & MTF setups across chart switches)
  const canonical1hInd = timeframe === '1h' ? indicators : calculateTechnicalIndicators(candles1h, '1h');
  const canonical1hSmc = timeframe === '1h' ? smc : analyzeSmartMoneyConcepts(candles1h);
  const canonical1hVpvr = timeframe === '1h' ? vpvr : computeVolumeProfile(candles1h, 180, 28);
  canonical1hSmc.vpvr = canonical1hVpvr;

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
      timeframe: '4h',
      candles: candles4h,
      indicators: timeframe === '4h' ? indicators : undefined,
      smc: timeframe === '4h' ? smc : undefined,
    },
    {
      timeframe: '1d',
      candles: candles1d,
      indicators: timeframe === '1d' ? indicators : undefined,
      smc: timeframe === '1d' ? smc : undefined,
    },
  ]);

  const { forecasts, backtestsByHorizon } = generateMultiHorizonForecasts(
    candles1h,
    neutralThresholdFactor,
    undefined,
    {
      marketType: 'stock',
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
      spyCandles,
      sectorCandles,
      vixLevel: macroSectors.vixLevel,
      daysToEarnings: fundamentals?.daysToEarnings ?? null,
      lastEpsSurprisePct: fundamentals?.lastEpsSurprisePct ?? null,
      optionsAtmIvPct: optionsFlow.atmImpliedVolPct,
      optionsPutCallRatio: optionsFlow.putCallVolumeRatio ?? optionsFlow.putCallOiRatio,
      shortFloatPct: fundamentals?.shortPercentOfFloat ?? null,
      overnightGapPct: primaryRes.meta.overnightGapPct,
      relativeVolume: primaryRes.meta.relativeVolume,
      beta: fundamentals?.beta ?? null,
      analystUpsidePct: fundamentals?.analystUpsidePct ?? null,
      empirical90ErrorPctByHorizon: conformalErrors,
      regimeAccuracy: cal.regimeAccuracy,
      isotonicBins: cal.sampleCount >= 12 ? cal.isotonicBins : undefined,
      horizonModelWeights: cal.sampleCount >= 12 ? cal.horizonModelWeights : undefined,
      plattCalibration:
        cal.sampleCount >= 12 ? { slope: cal.plattSlope, intercept: cal.plattIntercept } : null,
      plattCalibrationByHorizon: cal.sampleCount >= 12 ? cal.perHorizonPlatt : undefined,
      horizonCandles: {
        candles15m,
        candles1h,
        candles4h,
        candles1d,
        primaryInterval: '1h',
      },
    }
  );

  const forecast24h = forecasts.find((f) => f.horizon === '24h') ?? forecasts[0] ?? null;
  const sessionInfo = buildStockSessionInfo(primaryRes.meta);

  const signal = computeStockSignal({
    symbol: cleanSym,
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    forecast24h,
    fundamentals,
    optionsFlow,
    sessionInfo,
    vixLevel: macroSectors.vixLevel,
    mtfBiasScore,
    weights: effectiveWeights,
  });

  const consensusPlan = computeConsensusTradePlan({
    symbol: cleanSym,
    quoteUnit: 'USD',
    currentPrice: primaryRes.meta.currentPrice,
    signal,
    multiTimeframeConfluence,
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    smc4h: smcByTf['4h'] ?? null,
    smc1d: smcByTf['1d'] ?? null,
    vpvr: canonical1hVpvr,
    forecast24h,
    isStock: true,
  });

  const scannerFlags = detectStockScannerFlags({
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    signalScore: signal.score,
    expected24hPct: forecast24h?.expectedChangePct ?? 0,
    relativeVolume: primaryRes.meta.relativeVolume,
    overnightGapPct: primaryRes.meta.overnightGapPct,
    fundamentals,
    optionsFlow,
  });

  const spyMacro = macroSectors.macroTickers.find((m) => m.symbol === 'SPY');

  const analysis: FullStockAnalysis = {
    symbol: cleanSym,
    name: primaryRes.meta.name,
    exchange: primaryRes.meta.exchange,
    instrumentType: primaryRes.meta.instrumentType,
    sector: fundamentals?.sector || seed?.sector || 'Equities',
    sectorEtf: seed?.sectorEtf || 'SPY',
    timeframe,
    candleSource: primaryRes.source,
    currentPrice: primaryRes.meta.currentPrice,
    previousClose: primaryRes.meta.previousClose,
    change1dPct: primaryRes.meta.change1dPct,
    change5dPct: primaryRes.meta.change5dPct,
    volume: primaryRes.meta.volume,
    avgVolume: primaryRes.meta.avgVolume,
    relativeVolume: primaryRes.meta.relativeVolume,
    overnightGapPct: primaryRes.meta.overnightGapPct,
    session: sessionInfo,
    fundamentals,
    optionsFlow,
    vixLevel: macroSectors.vixLevel,
    spyPrice: spyMacro?.price ?? null,
    spyChange1dPct: spyMacro?.change1dPct ?? null,
    candles,
    indicators,
    smc,
    multiTimeframeConfluence,
    consensusPlan,
    forecasts,
    backtestsByHorizon,
    signal,
    scannerFlags,
    eventRiskWarning: buildEventRiskWarning(fundamentals),
    lastUpdated: Date.now(),
  };

  fullStockCache.set(cacheKey, { data: analysis, expiresAt: Date.now() + 60_000 });

  persistMultiHorizonSnapshots(
    {
      asset: { symbol: cleanSym, primaryPair: `${cleanSym}/USD` },
      timeframe,
      forecasts,
      signal,
    },
    false,
    'stock'
  ).catch(() => {});

  return analysis;
}

export async function getStockMarketSummary(
  forceRefresh = false,
  weights?: SignalWeights
): Promise<{ summaries: StockAssetSummary[]; overview: StockMarketOverview }> {
  const cal = getCachedStockMlCalibration();
  const effectiveWeights = weights ?? cal.adaptiveWeights ?? DEFAULT_SIGNAL_WEIGHTS;

  if (!forceRefresh && cachedStockSummary && cachedStockSummary.expiresAt > Date.now()) {
    return {
      summaries: cachedStockSummary.summaries,
      overview: cachedStockSummary.overview,
    };
  }

  if (stockRefreshInProgress) return stockRefreshInProgress;

  stockRefreshInProgress = (async () => {
    try {
      const [macroSectors, spy1hRes] = await Promise.all([
        fetchStockMacroAndSectors(),
        fetchStockCandles('SPY', '1h', 180).catch(() => null),
      ]);

      const spyCandles = spy1hRes?.candles || [];
      const sectorCandleMap = new Map<string, Candle[]>();
      const uniqueSectorEtfs = Array.from(new Set(STOCK_UNIVERSE.map((s) => s.sectorEtf))).filter(
        (etf) => etf !== 'SPY'
      );

      await Promise.all(
        uniqueSectorEtfs.map(async (etf) => {
          const res = await fetchStockCandles(etf, '1h', 160).catch(() => null);
          if (res?.candles) sectorCandleMap.set(etf, res.candles);
        })
      );

      const sess = getUsMarketSessionInfo();
      const summaries: StockAssetSummary[] = [];
      const batchSize = 4;

      for (let i = 0; i < STOCK_UNIVERSE.length; i += batchSize) {
        const batch = STOCK_UNIVERSE.slice(i, i + batchSize);
        const batchRes = await Promise.all(
          batch.map(async (seed): Promise<StockAssetSummary | null> => {
            try {
              const chartRes = await fetchStockCandles(seed.symbol, '1h', 180);
              if (!chartRes || chartRes.candles.length < 25) return null;

              const [fundamentals, optionsFlow] = await Promise.all([
                fetchStockFundamentals(seed.symbol, chartRes.meta.currentPrice).catch(() => null),
                fetchStockOptionsFlow(seed.symbol, chartRes.meta.currentPrice),
              ]);

              const candles = chartRes.candles;
              const indicators = calculateTechnicalIndicators(candles, '1h');
              const smc = analyzeSmartMoneyConcepts(candles);
              const vpvr = computeVolumeProfile(candles, 160, 24);
              smc.vpvr = vpvr;

              const candles4h = resampleHourlyCandles(candles, 4);
              const mtf = buildMtfConfluenceFromSeries([
                { timeframe: '1h', candles, indicators, smc },
                { timeframe: '4h', candles: candles4h },
              ]);

              const sectorCandles =
                seed.symbol === seed.sectorEtf
                  ? candles
                  : sectorCandleMap.get(seed.sectorEtf) || spyCandles;

              const { forecasts } = generateMultiHorizonForecasts(candles, 0.25, ['24h'], {
                marketType: 'stock',
                mtfBiasScore: mtf.mtfBiasScore,
                atr14: indicators.volatility.atr14,
                rsi14: indicators.momentum.rsi14,
                vwap: indicators.volume.vwap,
                supertrendDirection: indicators.trend.supertrend.direction,
                vpvr,
                dealingRange: smc.dealingRange,
                supportLevels: smc.supportLevels,
                resistanceLevels: smc.resistanceLevels,
                spyCandles: seed.symbol === 'SPY' ? candles : spyCandles,
                sectorCandles,
                vixLevel: macroSectors.vixLevel,
                daysToEarnings: fundamentals?.daysToEarnings ?? null,
                lastEpsSurprisePct: fundamentals?.lastEpsSurprisePct ?? null,
                optionsAtmIvPct: optionsFlow.atmImpliedVolPct,
                optionsPutCallRatio: optionsFlow.putCallVolumeRatio ?? optionsFlow.putCallOiRatio,
                shortFloatPct: fundamentals?.shortPercentOfFloat ?? null,
                overnightGapPct: chartRes.meta.overnightGapPct,
                relativeVolume: chartRes.meta.relativeVolume,
                beta: fundamentals?.beta ?? null,
                analystUpsidePct: fundamentals?.analystUpsidePct ?? null,
                regimeAccuracy: cal.regimeAccuracy,
                isotonicBins: cal.sampleCount >= 12 ? cal.isotonicBins : undefined,
                horizonModelWeights: cal.sampleCount >= 12 ? cal.horizonModelWeights : undefined,
                plattCalibration:
                  cal.sampleCount >= 12
                    ? { slope: cal.plattSlope, intercept: cal.plattIntercept }
                    : null,
                plattCalibrationByHorizon: cal.sampleCount >= 12 ? cal.perHorizonPlatt : undefined,
                horizonCandles: {
                  candles1h: candles,
                  candles4h,
                  primaryInterval: '1h',
                },
              });

              const forecast24h = forecasts[0] ?? null;
              const sessionInfo = buildStockSessionInfo(chartRes.meta);
              const signal = computeStockSignal({
                symbol: seed.symbol,
                indicators,
                smc,
                forecast24h,
                fundamentals,
                optionsFlow,
                sessionInfo,
                vixLevel: macroSectors.vixLevel,
                mtfBiasScore: mtf.mtfBiasScore,
                weights: effectiveWeights,
              });

              const consensusPlan = computeConsensusTradePlan({
                symbol: seed.symbol,
                quoteUnit: 'USD',
                currentPrice: chartRes.meta.currentPrice,
                signal,
                multiTimeframeConfluence: mtf.multiTimeframeConfluence,
                indicators,
                smc,
                smc4h: mtf.smcByTf['4h'] ?? null,
                vpvr,
                forecast24h,
                isStock: true,
              });

              const scannerFlags = detectStockScannerFlags({
                indicators,
                smc,
                signalScore: signal.score,
                expected24hPct: forecast24h?.expectedChangePct ?? 0,
                relativeVolume: chartRes.meta.relativeVolume,
                overnightGapPct: chartRes.meta.overnightGapPct,
                fundamentals,
                optionsFlow,
              });

              const trend: 'Bullish' | 'Bearish' | 'Neutral' =
                consensusPlan.action === 'LONG'
                  ? 'Bullish'
                  : consensusPlan.action === 'SHORT'
                    ? 'Bearish'
                    : indicators.trend.supertrend.direction === 'bullish' && signal.score > 8
                      ? 'Bullish'
                      : indicators.trend.supertrend.direction === 'bearish' && signal.score < -8
                        ? 'Bearish'
                        : 'Neutral';

              return {
                symbol: seed.symbol,
                name: chartRes.meta.name || seed.name,
                exchange: chartRes.meta.exchange,
                instrumentType: seed.instrumentType,
                sector: fundamentals?.sector || seed.sector,
                sectorEtf: seed.sectorEtf,
                currentPrice: chartRes.meta.currentPrice,
                previousClose: chartRes.meta.previousClose,
                change1dPct: chartRes.meta.change1dPct,
                change5dPct: chartRes.meta.change5dPct,
                volume: chartRes.meta.volume,
                avgVolume: chartRes.meta.avgVolume,
                relativeVolume: chartRes.meta.relativeVolume,
                overnightGapPct: chartRes.meta.overnightGapPct,
                marketCap: fundamentals?.marketCap ?? null,
                peRatio: fundamentals?.peRatio ?? null,
                forwardPe: fundamentals?.forwardPe ?? null,
                beta: fundamentals?.beta ?? null,
                shortFloatPct: fundamentals?.shortPercentOfFloat ?? null,
                daysToEarnings: fundamentals?.daysToEarnings ?? null,
                lastEpsSurprisePct: fundamentals?.lastEpsSurprisePct ?? null,
                analystTargetMean: fundamentals?.analystTargetMean ?? null,
                analystUpsidePct: fundamentals?.analystUpsidePct ?? null,
                optionsAtmIvPct: optionsFlow.atmImpliedVolPct,
                putCallRatio: optionsFlow.putCallVolumeRatio ?? optionsFlow.putCallOiRatio,
                sessionState: sess.state,
                sparkline: candles.slice(-24).map((c) => c.close),
                rsi14: indicators.momentum.rsi14 ? Number(indicators.momentum.rsi14.toFixed(1)) : null,
                trend,
                macdCrossover: indicators.trend.macd.crossover,
                forecast24h,
                signal,
                scannerFlags,
                consensusPlan,
                mtfConfluence: mtf.multiTimeframeConfluence,
                eventRiskWarning: buildEventRiskWarning(fundamentals),
                lastUpdated: Date.now(),
              };
            } catch {
              return null;
            }
          })
        );

        for (const item of batchRes) {
          if (item) summaries.push(item);
        }
      }

      const bullishCount = summaries.filter(
        (s) => s.signal.label === 'Buy' || s.signal.label === 'Strong Buy'
      ).length;
      const bearishCount = summaries.filter(
        (s) => s.signal.label === 'Sell' || s.signal.label === 'Strong Sell'
      ).length;
      const neutralCount = summaries.length - bullishCount - bearishCount;
      const breadthScore =
        summaries.length > 0
          ? Number((((bullishCount - bearishCount) / summaries.length) * 100).toFixed(1))
          : 0;

      const overview: StockMarketOverview = {
        sessionState: sess.state,
        sessionLabel: sess.label,
        trackedStocksCount: summaries.length,
        bullishCount,
        bearishCount,
        neutralCount,
        breadthScore,
        vixLevel: macroSectors.vixLevel,
        vixRegime: classifyVixRegime(macroSectors.vixLevel),
        macroTickers: macroSectors.macroTickers,
        sectors: macroSectors.sectors,
        lastUpdated: Date.now(),
      };

      cachedStockSummary = {
        summaries,
        overview,
        expiresAt: Date.now() + 120_000,
      };

      // Log qualified Stock Radar setups to Cloud SQL with assetClass = 'stock'
      const asCoinSummaries: CoinSummaryQuant[] = summaries.map((s) => ({
        asset: {
          id: s.symbol.toLowerCase(),
          symbol: s.symbol,
          name: s.name,
          currentPrice: s.currentPrice,
          marketCap: s.marketCap,
          volume24h: s.volume * s.currentPrice,
          circulatingSupply: null,
          totalSupply: null,
          maxSupply: null,
          fdv: null,
          change24hPct: s.change1dPct,
          change7dPct: s.change5dPct,
          change30dPct: null,
          ath: null,
          atl: null,
          exchanges: [s.exchange || 'NASDAQ/NYSE'],
          primaryPair: `${s.symbol}/USD`,
          pairs: [],
          lastUpdated: s.lastUpdated,
          dataSource: 'Yahoo Finance',
          sparkline24h: s.sparkline,
        },
        rsi14: s.rsi14,
        trend: s.trend,
        macdCrossover: s.macdCrossover,
        forecast24h: s.forecast24h,
        signal: s.signal,
        scannerFlags: s.scannerFlags,
      }));
      persistBullBearRadarCalls(asCoinSummaries, false, 'stock').catch(() => {});

      return { summaries, overview };
    } finally {
      stockRefreshInProgress = null;
    }
  })();

  return stockRefreshInProgress;
}

export function getCachedStockSpotPriceMap(): Map<string, number> {
  const map = new Map<string, number>();
  if (cachedStockSummary?.summaries) {
    for (const s of cachedStockSummary.summaries) {
      if (s.currentPrice > 0) {
        map.set(s.symbol, s.currentPrice);
      }
    }
  }
  for (const [, entry] of fullStockCache.entries()) {
    if (entry.data.currentPrice > 0 && !map.has(entry.data.symbol)) {
      map.set(entry.data.symbol, entry.data.currentPrice);
    }
  }
  return map;
}

export function getCachedStockEarningsFeed(): Array<{
  symbol: string;
  nextEarningsDate: string;
  analystUpsidePct?: number | null;
}> {
  const bySymbol = new Map<string, { symbol: string; nextEarningsDate: string; analystUpsidePct?: number | null }>();
  for (const [, entry] of fullStockCache.entries()) {
    const dt = entry.data.fundamentals?.nextEarningsDate;
    if (dt) {
      bySymbol.set(entry.data.symbol, {
        symbol: entry.data.symbol,
        nextEarningsDate: dt,
        analystUpsidePct: entry.data.fundamentals?.analystUpsidePct ?? null,
      });
    }
  }
  if (cachedStockSummary?.summaries) {
    for (const s of cachedStockSummary.summaries) {
      if (!bySymbol.has(s.symbol) && typeof s.daysToEarnings === 'number' && s.daysToEarnings >= -1 && s.daysToEarnings <= 35) {
        const d = new Date(Date.now() + s.daysToEarnings * 86_400_000);
        bySymbol.set(s.symbol, {
          symbol: s.symbol,
          nextEarningsDate: d.toISOString().slice(0, 10),
          analystUpsidePct: s.analystUpsidePct ?? null,
        });
      }
    }
  }
  return Array.from(bySymbol.values());
}
