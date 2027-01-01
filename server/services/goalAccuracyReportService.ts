import {
  BullBearAccuracyReport,
  BullBearLookbackWindow,
  CoinPredictionDigest,
  CoinSummaryQuant,
  ForecastHorizon,
  GoalAccuracyCoinDetailBundle,
  GoalAccuracyDetailedReportPayload,
  HorizonForecast,
} from '../../src/types/quant.ts';
import { FullCoinAnalysis, analyzeCoinDeep, getMarketQuantSummary } from '../quant/scanner.ts';
import { getBullBearAccuracyReport } from './calibrationService.ts';

const KEY_EXPORT_HORIZONS: ForecastHorizon[] = ['15m', '1h', '4h', '12h', '24h', '3d', '7d'];

export interface DetailedReportQueryOptions {
  symbol?: string;
  direction?: 'all' | 'bullish' | 'bearish';
  window?: BullBearLookbackWindow;
  date?: string;
  horizon?: string;
  tzOffsetMin?: number;
  liveSpotMap?: Map<string, number>;
  maxDeepCoins?: number;
  maxTotalCoins?: number;
}

function mapForecastToDigest(
  f: HorizonForecast,
  consensusFallback?: CoinSummaryQuant['consensusPlan']
): CoinPredictionDigest {
  const pi = f.priceIdea;
  const usePlan = f.horizon === '24h' ? consensusFallback : undefined;
  return {
    horizon: f.horizon,
    horizonHours: f.horizonHours,
    currentPrice: f.currentPrice,
    predictedPrice: f.predictedPrice,
    expectedChangePct: f.expectedChangePct,
    bullishProb: f.bullishProb,
    neutralProb: f.neutralProb,
    bearishProb: f.bearishProb,
    confidence: f.confidence,
    lowerBound: f.lowerBound,
    upperBound: f.upperBound,
    bias:
      pi?.bias ??
      (usePlan?.action === 'SHORT'
        ? 'Short'
        : usePlan?.action === 'LONG'
          ? 'Long'
          : 'Neutral'),
    entryZoneLow: pi?.entryZoneLow ?? usePlan?.entryZoneLow ?? null,
    entryZoneHigh: pi?.entryZoneHigh ?? usePlan?.entryZoneHigh ?? null,
    stopLoss: pi?.stopLoss ?? usePlan?.stopLoss ?? null,
    takeProfit1: pi?.takeProfit1 ?? usePlan?.takeProfit1 ?? null,
    takeProfit2: pi?.takeProfit2 ?? usePlan?.takeProfit2 ?? null,
    riskRewardRatio: pi?.riskRewardRatio ?? usePlan?.riskReward1 ?? null,
    tp1HitProbPct: pi?.tp1HitProbPct ?? usePlan?.tp1HitProbPct ?? null,
    setupType: pi?.setupType ?? usePlan?.headline ?? 'Quantitative Ensemble',
  };
}

function buildPlanOnlyDigest(summary: CoinSummaryQuant, liveSpot?: number): CoinPredictionDigest | null {
  const cp = summary.consensusPlan;
  if (!cp) return null;
  const spot = liveSpot && liveSpot > 0 ? liveSpot : summary.asset.currentPrice;
  const isShort = cp.action === 'SHORT';
  const expectedMove = isShort ? -Math.abs(cp.tp1Pct) : Math.abs(cp.tp1Pct);
  return {
    horizon: '24h',
    horizonHours: 24,
    currentPrice: spot,
    predictedPrice: cp.takeProfit1,
    expectedChangePct: Number(expectedMove.toFixed(2)),
    bullishProb: isShort ? Math.max(10, 100 - cp.tp1HitProbPct) : cp.tp1HitProbPct,
    neutralProb: 20,
    bearishProb: isShort ? cp.tp1HitProbPct : Math.max(10, 80 - cp.tp1HitProbPct),
    confidence: Math.max(40, Math.min(92, cp.tp1HitProbPct + 12)),
    lowerBound: Math.min(cp.stopLoss, cp.takeProfit2),
    upperBound: Math.max(cp.stopLoss, cp.takeProfit2),
    bias: cp.action === 'SHORT' ? 'Short' : cp.action === 'LONG' ? 'Long' : 'Neutral',
    entryZoneLow: cp.entryZoneLow,
    entryZoneHigh: cp.entryZoneHigh,
    stopLoss: cp.stopLoss,
    takeProfit1: cp.takeProfit1,
    takeProfit2: cp.takeProfit2,
    riskRewardRatio: cp.riskReward1,
    tp1HitProbPct: cp.tp1HitProbPct,
    setupType: cp.headline || 'MTF Consensus Trade Plan',
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), ms);
    }),
  ]);
}

function buildBundleFromDeep(
  deep: FullCoinAnalysis,
  accuracyStats: GoalAccuracyCoinDetailBundle['accuracyStats'],
  liveSpot?: number
): GoalAccuracyCoinDetailBundle {
  const digestList = KEY_EXPORT_HORIZONS.map((hz) => deep.forecasts.find((f) => f.horizon === hz))
    .filter((f): f is HorizonForecast => Boolean(f))
    .map((f) => mapForecastToDigest(f, deep.consensusPlan));

  const finalPredictions =
    digestList.length > 0
      ? digestList
      : deep.forecasts.slice(0, 7).map((f) => mapForecastToDigest(f, deep.consensusPlan));

  return {
    symbol: deep.asset.symbol,
    name: deep.asset.name,
    pair: deep.asset.primaryPair,
    exchanges: deep.asset.exchanges,
    spotPrice: liveSpot && liveSpot > 0 ? liveSpot : deep.asset.currentPrice,
    change24hPct: deep.asset.change24hPct,
    marketCap: deep.asset.marketCap,
    volume24h: deep.asset.volume24h,
    signalLabel: deep.signal.label,
    signalScore: deep.signal.score,
    conviction: deep.signal.conviction ?? 'Moderate',
    regime: deep.indicators.regime,
    trend:
      deep.signal.score > 10
        ? 'Bullish'
        : deep.signal.score < -10
          ? 'Bearish'
          : 'Neutral',
    rsi14:
      deep.indicators.momentum.rsi14 !== null
        ? Number(deep.indicators.momentum.rsi14.toFixed(1))
        : null,
    macdCrossover: deep.indicators.trend.macd.crossover,
    atrPct:
      deep.indicators.volatility.atrPct !== null
        ? Number(deep.indicators.volatility.atrPct.toFixed(2))
        : null,
    vwap: deep.indicators.volume.vwap,
    smcBias: deep.smc.currentBias,
    smcZone: `${deep.smc.dealingRange.currentZone} (${deep.smc.dealingRange.positionPct.toFixed(0)}%)`,
    supportLevels: deep.smc.supportLevels.slice(0, 3),
    resistanceLevels: deep.smc.resistanceLevels.slice(0, 3),
    openInterestUsd: deep.derivatives.available ? deep.derivatives.openInterestUsd : null,
    fundingRatePct: deep.derivatives.available ? deep.derivatives.fundingRatePct : null,
    longShortRatio: deep.derivatives.available ? deep.derivatives.longShortRatio : null,
    scannerFlags: deep.scannerFlags.slice(0, 6),
    reasoning: deep.signal.reasoning.slice(0, 4),
    hasDeepAnalysis: true,
    accuracyStats,
    predictions: finalPredictions,
  };
}

function buildBundleFromSummary(
  summary: CoinSummaryQuant,
  accuracyStats: GoalAccuracyCoinDetailBundle['accuracyStats'],
  liveSpot?: number
): GoalAccuracyCoinDetailBundle {
  const planOnly = buildPlanOnlyDigest(summary, liveSpot);
  const predictions: CoinPredictionDigest[] = summary.forecast24h
    ? [mapForecastToDigest(summary.forecast24h, summary.consensusPlan)]
    : planOnly
      ? [planOnly]
      : [];

  return {
    symbol: summary.asset.symbol,
    name: summary.asset.name,
    pair: summary.asset.primaryPair,
    exchanges: summary.asset.exchanges,
    spotPrice: liveSpot && liveSpot > 0 ? liveSpot : summary.asset.currentPrice,
    change24hPct: summary.asset.change24hPct,
    marketCap: summary.asset.marketCap,
    volume24h: summary.asset.volume24h,
    signalLabel: summary.signal.label,
    signalScore: summary.signal.score,
    conviction: summary.signal.conviction ?? (Math.abs(summary.signal.score) >= 40 ? 'High' : 'Moderate'),
    regime: summary.signal.regime ?? summary.trend,
    trend: summary.trend,
    rsi14: summary.rsi14,
    macdCrossover: summary.macdCrossover,
    atrPct: null,
    vwap: null,
    smcBias: summary.trend === 'Bullish' ? 'bullish' : summary.trend === 'Bearish' ? 'bearish' : 'ranging',
    smcZone: '—',
    supportLevels: [],
    resistanceLevels: [],
    openInterestUsd: null,
    fundingRatePct: null,
    longShortRatio: null,
    scannerFlags: summary.scannerFlags.slice(0, 5),
    reasoning: summary.signal.reasoning.slice(0, 4),
    hasDeepAnalysis: false,
    accuracyStats,
    predictions,
  };
}

function buildMinimalBundleFromAccuracyOnly(
  symbol: string,
  report: BullBearAccuracyReport,
  accuracyStats: NonNullable<GoalAccuracyCoinDetailBundle['accuracyStats']>,
  liveSpot?: number
): GoalAccuracyCoinDetailBundle {
  const latestCall = report.calls.find((c) => c.symbol === symbol);
  const price =
    liveSpot && liveSpot > 0
      ? liveSpot
      : latestCall?.settledPrice ?? latestCall?.livePrice ?? latestCall?.entryPrice ?? 0;
  const isBull = latestCall ? latestCall.direction === 'bullish' : true;

  return {
    symbol,
    name: symbol,
    pair: latestCall?.pair ?? `${symbol}/USDT`,
    exchanges: ['Binance', 'Bybit'],
    spotPrice: price,
    change24hPct: latestCall?.returnPct ?? 0,
    marketCap: null,
    volume24h: 0,
    signalLabel: isBull ? 'Buy' : 'Sell',
    signalScore: latestCall?.signalScore ?? 0,
    conviction: 'Moderate',
    regime: 'Historical Accuracy Cohort',
    trend: isBull ? 'Bullish' : 'Bearish',
    rsi14: null,
    macdCrossover: 'none',
    atrPct: null,
    vwap: null,
    smcBias: isBull ? 'bullish' : 'bearish',
    smcZone: '—',
    supportLevels: [],
    resistanceLevels: [],
    openInterestUsd: null,
    fundingRatePct: null,
    longShortRatio: null,
    scannerFlags: [],
    reasoning: latestCall?.reasons?.slice(0, 3) ?? ['Tracked in Bull/Bear Goal Accuracy ledger'],
    hasDeepAnalysis: false,
    accuracyStats,
    predictions: latestCall
      ? [
          {
            horizon: (latestCall.horizon as ForecastHorizon) || '24h',
            horizonHours: latestCall.horizon === '3d' ? 72 : 24,
            currentPrice: price || latestCall.entryPrice,
            predictedPrice: latestCall.goalPrice,
            expectedChangePct: latestCall.expectedChangePct,
            bullishProb: isBull ? latestCall.probabilityScore : 100 - latestCall.probabilityScore,
            neutralProb: 0,
            bearishProb: isBull ? 100 - latestCall.probabilityScore : latestCall.probabilityScore,
            confidence: latestCall.probabilityScore,
            lowerBound: Math.min(latestCall.stopLossPrice, latestCall.goalPrice),
            upperBound: Math.max(latestCall.stretchGoalPrice, latestCall.goalPrice),
            bias: isBull ? 'Long' : 'Short',
            entryZoneLow: latestCall.entryPrice,
            entryZoneHigh: latestCall.entryPrice,
            stopLoss: latestCall.stopLossPrice,
            takeProfit1: latestCall.goalPrice,
            takeProfit2: latestCall.stretchGoalPrice,
            riskRewardRatio: null,
            tp1HitProbPct: latestCall.probabilityScore,
            setupType: latestCall.source === 'radar' ? 'Bull/Bear Radar Goal' : 'ML Horizon Goal',
          },
        ]
      : [],
  };
}

export async function buildDetailedGoalAccuracyPayload(
  opts: DetailedReportQueryOptions
): Promise<GoalAccuracyDetailedReportPayload> {
  const maxDeepCoins = opts.maxDeepCoins ?? 24;
  const maxTotalCoins = opts.maxTotalCoins ?? 150;

  const [report, marketQuant] = await Promise.all([
    getBullBearAccuracyReport(opts),
    getMarketQuantSummary(false),
  ]);

  const { summaries, overview } = marketQuant;
  const summaryMap = new Map<string, CoinSummaryQuant>();
  for (const s of summaries) {
    summaryMap.set(s.asset.symbol.toUpperCase(), s);
  }

  const accuracyBySym = new Map<string, NonNullable<GoalAccuracyCoinDetailBundle['accuracyStats']>>();
  for (const row of report.bySymbol) {
    accuracyBySym.set(row.symbol.toUpperCase(), {
      totalCalls: row.totalCalls,
      gradedCalls: row.gradedCalls,
      goalHits: row.goalHits,
      accurateCount: row.accurateCount,
      goalHitRatePct: row.goalHitRatePct,
      accuracyPct: row.accuracyPct,
      avgReturnPct: row.avgReturnPct,
    });
  }

  // Prioritize: 1) filtered symbol if specified, 2) coins in report.bySymbol, 3) top liquid coins in summaries
  const prioritizedSet = new Set<string>();
  if (opts.symbol) prioritizedSet.add(opts.symbol.toUpperCase());
  for (const row of report.bySymbol) {
    prioritizedSet.add(row.symbol.toUpperCase());
  }
  for (const call of report.calls) {
    prioritizedSet.add(call.symbol.toUpperCase());
  }
  for (const s of summaries.slice(0, 36)) {
    prioritizedSet.add(s.asset.symbol.toUpperCase());
  }

  const deepTargets = Array.from(prioritizedSet).slice(0, maxDeepCoins);
  const deepResults = new Map<string, FullCoinAnalysis>();

  const batchSize = 4;
  for (let i = 0; i < deepTargets.length; i += batchSize) {
    const batch = deepTargets.slice(i, i + batchSize);
    const settled = await Promise.all(
      batch.map(async (sym) => {
        try {
          const deep = await withTimeout(analyzeCoinDeep(sym, '1h'), 12_000);
          return { sym, deep };
        } catch {
          return { sym, deep: null };
        }
      })
    );
    for (const item of settled) {
      if (item.deep) {
        deepResults.set(item.sym, item.deep);
      }
    }
  }

  // Build final ordered list: accuracy coins first, then deep-analyzed coins, then remaining Binance/Bybit coins
  const allOrderedSymbols: string[] = [];
  const seen = new Set<string>();
  const pushSym = (sym: string) => {
    const clean = sym.toUpperCase();
    if (!seen.has(clean) && allOrderedSymbols.length < maxTotalCoins) {
      seen.add(clean);
      allOrderedSymbols.push(clean);
    }
  };

  for (const row of report.bySymbol) pushSym(row.symbol);
  for (const call of report.calls) pushSym(call.symbol);
  for (const s of summaries) pushSym(s.asset.symbol);

  const coinDetails: GoalAccuracyCoinDetailBundle[] = [];
  for (const sym of allOrderedSymbols) {
    const accStats = accuracyBySym.get(sym) ?? null;
    const liveSpot = opts.liveSpotMap?.get(sym);
    const deep = deepResults.get(sym);
    const summary = summaryMap.get(sym);

    if (deep) {
      coinDetails.push(buildBundleFromDeep(deep, accStats, liveSpot));
    } else if (summary) {
      coinDetails.push(buildBundleFromSummary(summary, accStats, liveSpot));
    } else if (accStats) {
      coinDetails.push(buildMinimalBundleFromAccuracyOnly(sym, report, accStats, liveSpot));
    }
  }

  return {
    generatedAt: Date.now(),
    report,
    overview,
    coinDetails,
  };
}
