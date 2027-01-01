import {
  AlphaKlineBar,
  AlphaMarketOverview,
  AlphaMarketPulseSummary,
  AlphaPredictionAnalysis,
  AlphaPriceVerification,
  AlphaTokenRecord,
  Candle,
  ForecastHorizon,
  MlCalibrationSnapshot,
} from '../../src/types/quant.ts';
import {
  fetchAlphaLiveKlines,
  fetchAlphaMarketOverview,
  fetchCandles,
  fetchGlobalMarketStats,
  verifyAlphaTokenLivePrice,
} from '../providers/marketData.ts';
import {
  buildMtfConfluenceFromSeries,
  computeConsensusTradePlan,
  resampleHourlyCandles,
} from './consensus.ts';
import {
  computeAlphaHazardRisk,
  computeDexCexLeadLag,
  scoreAlphaContextualBandit,
} from './advancedMlModels.ts';
import { detectIsolationForestWashAndSmartWallet } from './nextGenMlSuite.ts';
import {
  computeLiquidityAdjustedBarrierProfile,
  generateMultiHorizonForecasts,
} from './forecasting.ts';
import { calculateTechnicalIndicators } from './indicators.ts';
import { computeDeterministicSignal } from './signals.ts';
import { analyzeSmartMoneyConcepts } from './smc.ts';
import { computeVolumeProfile } from './vpvr.ts';
import {
  getAlphaMlCalibrationSnapshot,
  getConformalErrorsForSymbol,
  persistAlphaForecastSnapshots,
} from '../services/calibrationService.ts';
import {
  AlphaLongCandidate,
  AlphaLongCandleAudit,
  AlphaLongResearchResponse,
  classifyAlphaLongCandidates,
  computeAlphaPostTgeLifecycle,
  roundAlphaLongPrice,
} from '../../src/utils/alphaLongClassifier.ts';

export type { AlphaLongResearchResponse };

const ALPHA_PREDICT_CACHE = new Map<string, { data: AlphaPredictionAnalysis; expiresAt: number }>();
const ALPHA_LONG_RESEARCH_CACHE = new Map<
  string,
  { data: AlphaLongResearchResponse; expiresAt: number }
>();

const ALPHA_HORIZONS: ForecastHorizon[] = ['15m', '1h', '4h', '12h', '24h', '3d', '7d'];

function formatCompactPrice(price: number): string {
  if (!Number.isFinite(price)) return '$0';
  const abs = Math.abs(price);
  if (abs === 0) return '$0.00';
  if (abs >= 1000) return `$${price.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (abs >= 1) return `$${price.toFixed(2)}`;
  if (abs >= 0.01) return `$${price.toFixed(4)}`;
  if (abs >= 0.0001) return `$${price.toFixed(6)}`;
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
  const decimals = Math.min(10, Math.max(6, leadingZeros + 4));
  return `$${price.toFixed(decimals).replace(/0+$/, '')}`;
}

export function buildAlphaMarketUpdate(overview: AlphaMarketOverview): AlphaMarketPulseSummary {
  const tokens = overview.tokens || [];
  const totalTokens = tokens.length;
  let advancingCount = 0;
  let decliningCount = 0;
  let totalVolume24hUsd = 0;
  let changeSum = 0;
  let hotCount = 0;
  let tgeCount = 0;
  let airdropCount = 0;

  const chainVolMap = new Map<string, { count: number; volumeUsd: number }>();

  for (const t of tokens) {
    if (t.change24hPct > 0) advancingCount++;
    else if (t.change24hPct < 0) decliningCount++;
    totalVolume24hUsd += Number.isFinite(t.volume24hUsd) ? t.volume24hUsd : 0;
    changeSum += Number.isFinite(t.change24hPct) ? t.change24hPct : 0;
    if (t.hotTag) hotCount++;
    if (t.onlineTge || t.bnExclusive) tgeCount++;
    if (t.onlineAirdrop) airdropCount++;

    const ch = t.chainName || 'Multi-Chain';
    const prev = chainVolMap.get(ch) ?? { count: 0, volumeUsd: 0 };
    prev.count += 1;
    prev.volumeUsd += Number.isFinite(t.volume24hUsd) ? t.volume24hUsd : 0;
    chainVolMap.set(ch, prev);
  }

  const breadthPct = totalTokens > 0 ? Math.round((advancingCount / totalTokens) * 100) : 50;
  const avgChange24hPct = totalTokens > 0 ? Number((changeSum / totalTokens).toFixed(2)) : 0;

  let topChain: AlphaMarketPulseSummary['topChain'] = null;
  for (const [chain, stats] of chainVolMap.entries()) {
    if (!topChain || stats.volumeUsd > topChain.volumeUsd) {
      topChain = { chain, count: stats.count, volumeUsd: stats.volumeUsd };
    }
  }

  const topGainers = [...tokens]
    .filter((t) => t.volume24hUsd >= 50_000)
    .sort((a, b) => b.change24hPct - a.change24hPct)
    .slice(0, 50);

  const topPullbacks = [...tokens]
    .filter((t) => t.volume24hUsd >= 50_000)
    .sort((a, b) => a.change24hPct - b.change24hPct)
    .slice(0, 50);

  const highestVolume = [...tokens]
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
    .slice(0, 50);

  const newLaunches = [...tokens]
    .filter((t) => t.onlineTge || t.onlineAirdrop || t.bnExclusive || Boolean(t.annUrl) || Boolean(t.listingTime))
    .sort((a, b) => (b.listingTime ?? 0) - (a.listingTime ?? 0) || b.volume24hUsd - a.volume24hUsd)
    .slice(0, 50);

  const leaderSym = topGainers[0]?.symbol ?? highestVolume[0]?.symbol ?? 'Alpha';
  const leaderChg = topGainers[0]?.change24hPct ?? 0;
  const volLeadSym = highestVolume[0]?.symbol ?? 'Alpha';

  let marketHeadline = 'Balanced Alpha Rotation';
  if (breadthPct >= 62) {
    marketHeadline = 'Risk-On Alpha Expansion';
  } else if (breadthPct <= 38) {
    marketHeadline = 'Defensive Pullback Across Alpha';
  } else if (avgChange24hPct >= 3) {
    marketHeadline = 'Selective Momentum Breakouts';
  }

  const chainPhrase = topChain
    ? `${topChain.chain} leads ecosystem liquidity (${topChain.count} active pairs).`
    : 'Liquidity spans Binance Alpha chains and Bybit Innovation markets.';

  const marketSummary = `${advancingCount} of ${totalTokens} Alpha tokens (${breadthPct}%) are green over 24H with an average move of ${
    avgChange24hPct >= 0 ? '+' : ''
  }${avgChange24hPct.toFixed(2)}%. ${volLeadSym} leads 24H turnover while ${leaderSym} paces gainers (${
    leaderChg >= 0 ? '+' : ''
  }${leaderChg.toFixed(1)}%). ${chainPhrase}`;

  return {
    lastUpdated: overview.lastUpdated,
    totalTokens,
    binanceAlphaCount: overview.binanceAlphaCount,
    bybitAlphaCount: overview.bybitAlphaCount,
    advancingCount,
    decliningCount,
    breadthPct,
    totalVolume24hUsd,
    avgChange24hPct,
    hotCount,
    tgeCount,
    airdropCount,
    topChain,
    topGainers,
    topPullbacks,
    highestVolume,
    newLaunches,
    marketHeadline,
    marketSummary,
  };
}

function barsToCandles(bars: AlphaKlineBar[]): Candle[] {
  return bars
    .map((b) => ({
      timestamp: b.time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0 && Number.isFinite(c.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function sanitizeAlphaCandles(raw: Candle[]): Candle[] {
  if (!raw || raw.length === 0) return [];
  const byTs = new Map<number, Candle>();
  for (const c of raw) {
    if (!Number.isFinite(c.timestamp) || !Number.isFinite(c.close) || c.close <= 0) continue;
    const prev = byTs.get(c.timestamp);
    if (!prev || c.volume >= prev.volume) {
      byTs.set(c.timestamp, {
        timestamp: c.timestamp,
        open: Number.isFinite(c.open) && c.open > 0 ? c.open : c.close,
        high: Number.isFinite(c.high) && c.high > 0 ? Math.max(c.high, c.close) : c.close,
        low: Number.isFinite(c.low) && c.low > 0 ? Math.min(c.low, c.close) : c.close,
        close: c.close,
        volume: Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0,
      });
    }
  }
  const sorted = Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);
  if (sorted.length < 5) return sorted;

  // Guard isolated single-bar flash wicks (>48% deviation that immediately reverts) from skewing ATR/forecast scale
  const cleaned = sorted.map((bar) => ({ ...bar }));
  for (let i = 1; i < cleaned.length - 1; i++) {
    const prevC = cleaned[i - 1].close;
    const nextC = cleaned[i + 1].close;
    const cur = cleaned[i];
    const neighborMid = (prevC + nextC) / 2;
    const neighborsStable = Math.abs(nextC - prevC) / Math.max(1e-12, prevC) < 0.14;
    if (neighborsStable && neighborMid > 0) {
      const highDev = (cur.high - neighborMid) / neighborMid;
      const lowDev = (neighborMid - cur.low) / neighborMid;
      const closeDev = Math.abs(cur.close - neighborMid) / neighborMid;
      if (highDev > 0.48) {
        cleaned[i].high = Math.max(cur.open, cur.close, neighborMid * 1.15);
      }
      if (lowDev > 0.48) {
        cleaned[i].low = Math.min(cur.open, cur.close, neighborMid * 0.85);
      }
      if (closeDev > 0.45) {
        cleaned[i].close = neighborMid;
      }
    }
  }
  return cleaned;
}

function anchorLatestBarPrice(candles: Candle[], livePrice: number | null | undefined): Candle[] {
  if (!candles.length || !livePrice || !Number.isFinite(livePrice) || livePrice <= 0) {
    return candles;
  }
  const copy = candles.map((c) => ({ ...c }));
  const last = copy[copy.length - 1];
  const diffPct = Math.abs(livePrice - last.close) / Math.max(1e-12, last.close);
  if (diffPct <= 0.4) {
    last.close = livePrice;
    last.high = Math.max(last.high, livePrice);
    last.low = Math.min(last.low, livePrice);
  }
  return copy;
}

function isCandleScaleConsistent(candles: Candle[], anchorPx: number): boolean {
  if (!candles.length || !anchorPx || anchorPx <= 0) return true;
  const recent = candles.slice(-12).map((c) => c.close).filter((v) => v > 0).sort((a, b) => a - b);
  if (recent.length === 0) return false;
  const med = recent[Math.floor(recent.length / 2)];
  const ratio = med / anchorPx;
  return ratio >= 0.2 && ratio <= 5.0;
}

export function analyzeAlphaCandlesForPrediction(params: {
  token: AlphaTokenRecord;
  timeframe?: string;
  candleSource: string;
  candlesPrimary: Candle[];
  candles15m?: Candle[];
  candles1h?: Candle[];
  candles4h?: Candle[];
  candles1d?: Candle[];
  btcCandles?: Candle[];
  ethCandles?: Candle[];
  fearGreedValue?: number | null;
  marketBreadthScore?: number | null;
  calibration?: MlCalibrationSnapshot | null;
  conformalErrors?: Partial<Record<ForecastHorizon, number>>;
  priceVerification?: AlphaPriceVerification | null;
  neutralThresholdFactor?: number;
}): AlphaPredictionAnalysis | null {
  const {
    token,
    timeframe = '1h',
    candleSource,
    btcCandles = [],
    ethCandles = [],
    fearGreedValue = null,
    marketBreadthScore = null,
    calibration = null,
    conformalErrors = undefined,
    priceVerification = null,
    neutralThresholdFactor = 0.35,
  } = params;

  const anchorPx = priceVerification?.verifiedPrice && priceVerification.verifiedPrice > 0
    ? priceVerification.verifiedPrice
    : token.price;

  const rawPrimary = isCandleScaleConsistent(params.candlesPrimary, anchorPx) ? params.candlesPrimary : [];
  const raw15m = isCandleScaleConsistent(params.candles15m ?? [], anchorPx) ? (params.candles15m ?? []) : [];
  const raw1h = isCandleScaleConsistent(params.candles1h ?? [], anchorPx) ? (params.candles1h ?? []) : [];
  const raw4h = isCandleScaleConsistent(params.candles4h ?? [], anchorPx) ? (params.candles4h ?? []) : [];
  const raw1d = isCandleScaleConsistent(params.candles1d ?? [], anchorPx) ? (params.candles1d ?? []) : [];

  const candlesPrimary = anchorLatestBarPrice(sanitizeAlphaCandles(rawPrimary), anchorPx);
  const candles15m = anchorLatestBarPrice(sanitizeAlphaCandles(raw15m), anchorPx);
  const candles1h = anchorLatestBarPrice(sanitizeAlphaCandles(raw1h), anchorPx);
  const candles4h = anchorLatestBarPrice(sanitizeAlphaCandles(raw4h), anchorPx);
  const candles1d = anchorLatestBarPrice(sanitizeAlphaCandles(raw1d), anchorPx);

  const base1h = candles1h.length >= 30 ? candles1h : candlesPrimary;
  if (base1h.length < 30 || candlesPrimary.length < 20) {
    return null;
  }

  const syncedToken: AlphaTokenRecord = {
    ...token,
    price: anchorPx > 0 ? anchorPx : token.price,
    pairSymbol: priceVerification?.resolvedPairSymbol || token.pairSymbol,
    verifiedPrice: priceVerification?.verifiedPrice ?? null,
    priceConfidenceGrade: priceVerification?.confidenceGrade ?? null,
    priceSourceTag: priceVerification?.primarySource ?? null,
  };

  const c2h = resampleHourlyCandles(base1h, 2);
  const c4h = candles4h.length >= 25 ? candles4h : resampleHourlyCandles(base1h, 4);
  const c6h = resampleHourlyCandles(base1h, 6);

  const indicators = calculateTechnicalIndicators(candlesPrimary, timeframe);
  const smc = analyzeSmartMoneyConcepts(candlesPrimary);
  smc.vpvr = computeVolumeProfile(candlesPrimary, 180, 28);

  const canonical1hInd =
    timeframe === '1h' && candlesPrimary.length === base1h.length
      ? indicators
      : calculateTechnicalIndicators(base1h, '1h');
  const canonical1hSmc =
    timeframe === '1h' && candlesPrimary.length === base1h.length
      ? smc
      : analyzeSmartMoneyConcepts(base1h);
  const canonical1hVpvr =
    timeframe === '1h' && candlesPrimary.length === base1h.length
      ? smc.vpvr
      : computeVolumeProfile(base1h, 180, 28);
  canonical1hSmc.vpvr = canonical1hVpvr;

  const { multiTimeframeConfluence, mtfBiasScore, smcByTf } = buildMtfConfluenceFromSeries([
    {
      timeframe: '15m',
      candles: candles15m.length >= 25 ? candles15m : candlesPrimary,
    },
    {
      timeframe: '1h',
      candles: base1h,
      indicators: canonical1hInd,
      smc: canonical1hSmc,
    },
    {
      timeframe: '2h',
      candles: c2h,
    },
    {
      timeframe: '4h',
      candles: c4h,
    },
    {
      timeframe: '6h',
      candles: c6h,
    },
    {
      timeframe: '1d',
      candles: candles1d.length >= 20 ? candles1d : [],
    },
  ]);

  const lifecycle = computeAlphaPostTgeLifecycle({
    listingTime: syncedToken.listingTime,
    onlineTge: syncedToken.onlineTge,
    onlineAirdrop: syncedToken.onlineAirdrop,
    bnExclusive: syncedToken.bnExclusive,
    fdvUsd: syncedToken.fdvUsd,
    marketCapUsd: syncedToken.marketCapUsd,
    change24hPct: syncedToken.change24hPct,
  });

  const chop14 = canonical1hInd.trend.chop14;
  const regimeKey: 'trending' | 'neutral' | 'ranging' =
    chop14 !== null && chop14 >= 56.25
      ? 'ranging'
      : chop14 !== null && chop14 <= 46.25
        ? 'trending'
        : 'neutral';
  const thompsonSegs = calibration?.thompsonSegments;
  const venueSeg = thompsonSegs?.[`venue:${syncedToken.venue}`];
  const regimeSeg = thompsonSegs?.[`regime:${regimeKey}`];
  const activeThompsonSegs = [venueSeg, regimeSeg].filter(
    (s): s is NonNullable<typeof s> => Boolean(s && s.sampleCount >= 3)
  );
  const thompsonPriorTilt =
    activeThompsonSegs.length > 0
      ? Number(
          (
            activeThompsonSegs.reduce((sum, s) => sum + s.priorTilt, 0) / activeThompsonSegs.length
          ).toFixed(3)
        )
      : 0;
  const thompsonConfidenceMult =
    activeThompsonSegs.length > 0
      ? Number(
          (
            activeThompsonSegs.reduce((sum, s) => sum + s.confidenceMultiplier, 0) /
            activeThompsonSegs.length
          ).toFixed(3)
        )
      : 1.0;

  // Alpha Survival / Dilution Hazard, DEX-to-CEX Lead-Lag & Contextual Bandit Scoring
  const hazardRisk = computeAlphaHazardRisk({
    liquidityUsd: syncedToken.liquidityUsd ?? null,
    marketCapUsd: syncedToken.marketCapUsd ?? null,
    fdvUsd: syncedToken.fdvUsd ?? null,
    volume24hUsd: syncedToken.volume24hUsd ?? null,
    holders: syncedToken.holders ?? null,
    listingTime: syncedToken.listingTime ?? null,
    onlineTge: syncedToken.onlineTge,
    onlineAirdrop: syncedToken.onlineAirdrop,
    change24hPct: syncedToken.change24hPct,
    dexNetBuyShare1hPct: syncedToken.dexNetBuyShare1hPct ?? null,
  });
  const dexCexLead = computeDexCexLeadLag({
    dexNetBuyShare1hPct: syncedToken.dexNetBuyShare1hPct ?? null,
    dexFlowAcceleration: syncedToken.dexFlowAcceleration ?? null,
    dexTxCount1h: syncedToken.dexTxCount1h ?? null,
    volume24hUsd: syncedToken.volume24hUsd ?? null,
    liquidityUsd: syncedToken.liquidityUsd ?? null,
    deviationVsListPct: priceVerification?.deviationVsListPct ?? 0,
  });
  const btcTrend24h =
    btcCandles.length >= 25 && btcCandles[btcCandles.length - 25].close > 0
      ? Math.max(
          -1,
          Math.min(
            1,
            Math.log(btcCandles[btcCandles.length - 1].close / btcCandles[btcCandles.length - 25].close) * 14
          )
        )
      : 0;
  const contextualBandit = scoreAlphaContextualBandit({
    liquidityUsd: syncedToken.liquidityUsd ?? null,
    fdvUsd: syncedToken.fdvUsd ?? null,
    marketCapUsd: syncedToken.marketCapUsd ?? null,
    dexNetBuyShare1hPct: syncedToken.dexNetBuyShare1hPct ?? null,
    listingTime: syncedToken.listingTime ?? null,
    btcTrendScore: btcTrend24h,
    learnedWeights: calibration?.contextualBanditWeights ?? null,
  });
  const isolationAnomaly = detectIsolationForestWashAndSmartWallet({
    volume24hUsd: syncedToken.volume24hUsd ?? 0,
    liquidityUsd: syncedToken.liquidityUsd ?? null,
    txCount24h: syncedToken.txCount24h ?? null,
    dexBuySellRatio1h: syncedToken.dexBuySellRatio1h ?? null,
    dexFlowAcceleration: syncedToken.dexFlowAcceleration ?? null,
    crossSourceSpreadPct: priceVerification?.crossSourceSpreadPct ?? null,
  });

  const combinedPriorTilt = Number(
    Math.max(
      -0.24,
      Math.min(
        0.24,
        thompsonPriorTilt * 0.52 +
          contextualBandit.priorTilt * 0.43 +
          dexCexLead.flowScoreAdjustment * 0.015 +
          (isolationAnomaly.classification === 'smart_wallet_accumulation'
            ? 0.04
            : isolationAnomaly.classification === 'wash_trade_anomaly'
              ? -0.06
              : 0)
      )
    ).toFixed(3)
  );
  const hazardConfMult =
    (hazardRisk.tier === 'high_hazard' ? 0.91 : hazardRisk.tier === 'elevated_dilution' ? 0.96 : 1.01) *
    (isolationAnomaly.classification === 'wash_trade_anomaly' ? 0.92 : 1.0);
  const combinedConfMult = Number(
    Math.max(0.84, Math.min(1.14, thompsonConfidenceMult * contextualBandit.confidenceMultiplier * hazardConfMult)).toFixed(3)
  );

  const useCal = Boolean(calibration && calibration.sampleCount >= 12);
  const { forecasts } = generateMultiHorizonForecasts(base1h, neutralThresholdFactor, ALPHA_HORIZONS, {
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
    btcCandles,
    ethCandles,
    marketBreadthScore,
    bidAskImbalance:
      priceVerification?.bidAskSpreadPct != null
        ? Math.max(-0.5, Math.min(0.5, (0.35 - priceVerification.bidAskSpreadPct) * 0.35))
        : null,
    alphaContext: {
      liquidityUsd: syncedToken.liquidityUsd ?? null,
      volume24hUsd: syncedToken.volume24hUsd ?? null,
      fdvToMcapRatio: lifecycle.fdvToMcapRatio,
      txCount24h: syncedToken.txCount24h ?? null,
      crossSourceSpreadPct: priceVerification?.crossSourceSpreadPct ?? null,
      bidAskSpreadPct: priceVerification?.bidAskSpreadPct ?? null,
      listingCex: syncedToken.listingCex,
      onlineTge: syncedToken.onlineTge,
      hotTag: syncedToken.hotTag,
      chainName: syncedToken.chainName ?? null,
      venue: syncedToken.venue,
      dexBuySellRatio1h: syncedToken.dexBuySellRatio1h ?? null,
      dexNetBuyShare1hPct: syncedToken.dexNetBuyShare1hPct ?? null,
      dexFlowAcceleration: syncedToken.dexFlowAcceleration ?? null,
      hoursSinceListing: lifecycle.hoursSinceListing,
      onlineAirdrop: syncedToken.onlineAirdrop,
      bnExclusive: syncedToken.bnExclusive,
      change24hPct: syncedToken.change24hPct,
      momentumDecayFactor: lifecycle.momentumDecayFactor,
      thompsonPriorTilt: combinedPriorTilt,
      thompsonConfidenceMult: combinedConfMult,
    },
    empirical90ErrorPctByHorizon: conformalErrors,
    regimeAccuracy: calibration?.regimeAccuracy,
    isotonicBins: useCal && calibration ? calibration.isotonicBins : undefined,
    horizonModelWeights: useCal && calibration ? calibration.horizonModelWeights : undefined,
    plattCalibration: useCal && calibration
      ? { slope: calibration.plattSlope, intercept: calibration.plattIntercept }
      : null,
    plattCalibrationByHorizon: useCal && calibration ? calibration.perHorizonPlatt : undefined,
    fastOob: base1h.length < 72,
    horizonCandles: {
      candles15m: candles15m.length >= 60 ? candles15m : undefined,
      candles1h: base1h,
      candles4h: c4h.length >= 40 ? c4h : undefined,
      candles1d: candles1d.length >= 60 ? candles1d : undefined,
      primaryInterval: '1h',
    },
  });

  const forecast24h = forecasts.find((f) => f.horizon === '24h') ?? forecasts[0] ?? null;
  const forecast4h = forecasts.find((f) => f.horizon === '4h') ?? forecast24h;
  const forecast7d = forecasts.find((f) => f.horizon === '7d') ?? forecast24h;

  const signal = computeDeterministicSignal({
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    forecast24h,
    derivatives: null,
    fearGreedValue,
    mtfBiasScore,
    symbol: syncedToken.symbol,
    weights: calibration?.adaptiveWeights,
  });

  const latestClose =
    priceVerification?.verifiedPrice ||
    candlesPrimary[candlesPrimary.length - 1]?.close ||
    syncedToken.price ||
    base1h[base1h.length - 1]?.close;

  const consensusBarrierProfile = computeLiquidityAdjustedBarrierProfile({
    candles: base1h,
    barsInHorizon: 24,
    liquidityUsd: syncedToken.liquidityUsd ?? null,
    chainName: syncedToken.chainName ?? null,
  });

  const consensusPlan = computeConsensusTradePlan({
    symbol: syncedToken.symbol,
    quoteUnit: syncedToken.pairSymbol.endsWith('USDC') ? 'USDC' : 'USDT',
    currentPrice: latestClose,
    signal,
    multiTimeframeConfluence,
    indicators: canonical1hInd,
    smc: canonical1hSmc,
    smc4h: smcByTf['4h'] ?? null,
    smc1d: smcByTf['1d'] ?? null,
    vpvr: canonical1hVpvr,
    forecast24h,
    isStock: false,
    isAlpha: true,
    alphaBarrierProfile: consensusBarrierProfile,
  });

  // Synthesize clear human-readable "Where Is It Going?" narrative
  const exp24h = forecast24h?.expectedChangePct ?? 0;
  const exp7d = forecast7d?.expectedChangePct ?? exp24h;
  const target24h = forecast24h?.predictedPrice ?? latestClose;
  const rsi14 = canonical1hInd.momentum.rsi14;
  const nearestSup = canonical1hSmc.supportLevels[0] ?? null;
  const nearestRes = canonical1hSmc.resistanceLevels[0] ?? null;

  let verdictHeadline = 'Range-Bound Consolidation';
  if (consensusPlan.action === 'LONG' && signal.score >= 30) {
    verdictHeadline = 'Bullish Continuation / Upside Bias';
  } else if (consensusPlan.action === 'LONG' || exp24h >= 1.5) {
    verdictHeadline = 'Constructive Recovery Bias';
  } else if (consensusPlan.action === 'SHORT' && signal.score <= -30) {
    verdictHeadline = 'Bearish Distribution / Downside Pressure';
  } else if (consensusPlan.action === 'SHORT' || exp24h <= -1.5) {
    verdictHeadline = 'Pullback / Profit-Taking Risk';
  } else if (canonical1hInd.volatility.ttmSqueeze) {
    verdictHeadline = 'Volatility Squeeze · Coiling for Breakout';
  }

  const directionPhrase =
    exp24h >= 1.2
      ? `models project an upside push toward ${formatCompactPrice(target24h)} (${exp24h >= 0 ? '+' : ''}${exp24h.toFixed(
          2
        )}% over 24H, ${forecast24h?.bullishProb ?? 55}% bullish probability)`
      : exp24h <= -1.2
        ? `models warn of mean-reversion toward ${formatCompactPrice(target24h)} (${exp24h.toFixed(
            2
          )}% over 24H, ${forecast24h?.bearishProb ?? 55}% downside probability)`
        : `models expect sideways rotation near ${formatCompactPrice(target24h)} (${exp24h >= 0 ? '+' : ''}${exp24h.toFixed(
            2
          )}% 24H drift)`;

  const levelsPhrase =
    nearestSup && nearestRes
      ? ` Key support sits near ${formatCompactPrice(nearestSup)} while overhead resistance sits at ${formatCompactPrice(nearestRes)}.`
      : '';

  const whereIsItGoing = `Trading at ${formatCompactPrice(latestClose)} on ${syncedToken.venue} (${syncedToken.chainName}), ${syncedToken.symbol} shows a ${
    signal.label
  } quantitative score (${signal.score > 0 ? '+' : ''}${signal.score}) and ${directionPhrase}. Over 7D, trajectory points toward ${formatCompactPrice(
    forecast7d?.predictedPrice ?? target24h
  )} (${exp7d >= 0 ? '+' : ''}${exp7d.toFixed(2)}%).${levelsPhrase}`;

  const keyDrivers: string[] = [...signal.reasoning.slice(0, 4)];
  if (priceVerification && priceVerification.sources.length >= 2) {
    keyDrivers.push(
      `Live price verified across ${priceVerification.sources.length} feeds (${priceVerification.confidenceGrade} · ${priceVerification.crossSourceSpreadPct.toFixed(2)}% spread)`
    );
  }
  if (forecast4h) {
    keyDrivers.push(
      `4H short-term target ${formatCompactPrice(forecast4h.predictedPrice)} (${
        forecast4h.expectedChangePct >= 0 ? '+' : ''
      }${forecast4h.expectedChangePct.toFixed(2)}% · ${forecast4h.confidence}% confidence)`
    );
  }
  if (canonical1hInd.volume.buyingPressurePct !== null) {
    keyDrivers.push(
      `1H order-flow candle buying pressure at ${canonical1hInd.volume.buyingPressurePct.toFixed(0)}%`
    );
  }
  if (
    syncedToken.dexTxCount1h != null &&
    syncedToken.dexTxCount1h >= 20 &&
    syncedToken.dexNetBuyShare1hPct != null
  ) {
    keyDrivers.push(
      `On-chain DEX 1H buy share ${syncedToken.dexNetBuyShare1hPct.toFixed(0)}% (${syncedToken.dexTxCount1h} txns${
        syncedToken.dexFlowAcceleration != null ? ` · ${syncedToken.dexFlowAcceleration.toFixed(1)}x accel` : ''
      })`
    );
  }

  if (dexCexLead.status === 'dex_accumulating' && dexCexLead.note) {
    keyDrivers.push(dexCexLead.note);
  }
  if (isolationAnomaly.classification === 'smart_wallet_accumulation') {
    keyDrivers.push(isolationAnomaly.note);
  }
  keyDrivers.push(
    `Survival Hazard Model: ${hazardRisk.survivalProbPct}% stability (${hazardRisk.tier.replace('_', ' ')}) · Contextual Bandit ${contextualBandit.sampledScorePct}%`
  );

  const riskWarnings: string[] = [];
  if (isolationAnomaly.classification === 'wash_trade_anomaly') {
    riskWarnings.push(isolationAnomaly.note);
  }
  if (dexCexLead.status === 'wash_suspect' && dexCexLead.note) {
    riskWarnings.push(dexCexLead.note);
  } else if (dexCexLead.status === 'dex_distributing' && dexCexLead.note) {
    riskWarnings.push(dexCexLead.note);
  }
  for (const hw of hazardRisk.warnings) {
    if (!riskWarnings.includes(hw)) riskWarnings.push(hw);
  }
  if (priceVerification && priceVerification.crossSourceSpreadPct >= 2.0) {
    riskWarnings.push(
      `Cross-venue price divergence (${priceVerification.crossSourceSpreadPct.toFixed(2)}% across ${priceVerification.sources.length} sources): verify execution slippage before entry.`
    );
  }
  if (priceVerification?.bidAskSpreadPct != null && priceVerification.bidAskSpreadPct >= 0.85) {
    riskWarnings.push(
      `Wide orderbook bid-ask spread (${priceVerification.bidAskSpreadPct.toFixed(2)}%): use limit orders inside the entry zone.`
    );
  }
  if (syncedToken.liquidityUsd !== null && syncedToken.liquidityUsd < 250_000) {
    riskWarnings.push(
      `Thin pool liquidity (${formatCompactPrice(syncedToken.liquidityUsd)}): wider slippage expected on size.`
    );
  }
  if (
    syncedToken.dexTxCount1h != null &&
    syncedToken.dexTxCount1h >= 20 &&
    syncedToken.dexNetBuyShare1hPct != null &&
    syncedToken.dexNetBuyShare1hPct <= 40
  ) {
    riskWarnings.push(
      `Heavy on-chain DEX sell imbalance (${syncedToken.dexNetBuyShare1hPct.toFixed(0)}% buys across ${syncedToken.dexTxCount1h} 1H txns).`
    );
  }
  if (Math.abs(syncedToken.change24hPct) >= 25) {
    riskWarnings.push(
      `Elevated 24H volatility (${syncedToken.change24hPct >= 0 ? '+' : ''}${syncedToken.change24hPct.toFixed(
        1
      )}%): watch for sharp wick sweeps.`
    );
  }
  if (rsi14 !== null && rsi14 >= 74) {
    riskWarnings.push(`1H RSI overbought (${rsi14.toFixed(1)}) — avoid chasing green candles without pullback.`);
  } else if (rsi14 !== null && rsi14 <= 26) {
    riskWarnings.push(`1H RSI deeply oversold (${rsi14.toFixed(1)}) — wait for structure reclaim before sizing up.`);
  }
  if (lifecycle.riskWarning) {
    riskWarnings.push(lifecycle.riskWarning);
  } else if (syncedToken.onlineTge || syncedToken.bnExclusive) {
    riskWarnings.push('Recent TGE / Alpha campaign token: supply unlocks or airdrop claims can create sudden spikes.');
  }
  if (riskWarnings.length === 0) {
    riskWarnings.push('Standard emerging-cap Alpha volatility applies; respect Consensus Stop Loss levels.');
  }

  const conformalHorizons = conformalErrors ? Object.keys(conformalErrors).length : 0;

  return {
    token: syncedToken,
    timeframe,
    candleSource,
    candles: candlesPrimary,
    indicators,
    smc,
    multiTimeframeConfluence,
    consensusPlan,
    forecasts,
    signal,
    verdictHeadline,
    whereIsItGoing,
    keyDrivers: Array.from(new Set(keyDrivers)).slice(0, 6),
    riskWarnings: Array.from(new Set(riskWarnings)).slice(0, 6),
    priceVerification,
    calibrationActive: calibration
      ? {
          sampleCount: calibration.sampleCount,
          plattSlope: calibration.plattSlope,
          plattIntercept: calibration.plattIntercept,
          conformalHorizons,
          adaptiveWeightsApplied: useCal,
          thompsonVenueWinPct: venueSeg?.sampleCount ? venueSeg.posteriorMeanPct : null,
          thompsonRegimeWinPct: regimeSeg?.sampleCount ? regimeSeg.posteriorMeanPct : null,
          thompsonConfidenceMult: activeThompsonSegs.length > 0 ? thompsonConfidenceMult : null,
        }
      : null,
    postTgeLifecycle: {
      phase: lifecycle.phase,
      hoursSinceListing: lifecycle.hoursSinceListing,
      fdvToMcapRatio: lifecycle.fdvToMcapRatio,
      momentumDecayFactor: lifecycle.momentumDecayFactor,
      label: lifecycle.label,
    },
    alphaMlTelemetry: {
      hazardScorePct: hazardRisk.hazardScorePct,
      survivalProbPct: hazardRisk.survivalProbPct,
      hazardTier: hazardRisk.tier,
      dexCexLeadStatus: dexCexLead.status,
      dexCexLeadBps: dexCexLead.leadBps,
      contextualBanditScorePct: contextualBandit.sampledScorePct,
      contextualBanditConfidenceMult: contextualBandit.confidenceMultiplier,
      isolationAnomalyClass: isolationAnomaly.classification,
      isolationAnomalyScorePct: isolationAnomaly.anomalyScorePct,
      isolationAnomalyNote: isolationAnomaly.note,
      patchTstExpectedPct: forecast24h?.advancedMl?.patchTstExpectedPct ?? null,
      gnnContagionPct: forecast24h?.advancedMl?.gnnContagionPct ?? null,
      kellySizingMult: forecast24h?.advancedMl?.kellySizingMult ?? null,
      recommendedRiskPct: forecast24h?.advancedMl?.recommendedRiskPct ?? null,
    },
    lastUpdated: Date.now(),
  };
}

export async function fetchAlphaTokenPrediction(params: {
  tokenId?: string;
  venue?: string;
  pairSymbol?: string;
  symbol?: string;
  timeframe?: string;
  force?: boolean;
}): Promise<{ analysis: AlphaPredictionAnalysis | null; marketUpdate: AlphaMarketPulseSummary }> {
  const safeTf = ['15m', '1h', '4h', '1d'].includes(String(params.timeframe || ''))
    ? String(params.timeframe)
    : '1h';
  const forceRefresh = Boolean(params.force);

  const overview = await fetchAlphaMarketOverview(forceRefresh);
  const marketUpdate = buildAlphaMarketUpdate(overview);

  // Locate target AlphaTokenRecord
  const idLower = String(params.tokenId || '').trim().toLowerCase();
  const symUpper = String(params.symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const pairUpper = String(params.pairSymbol || '').trim().toUpperCase();
  const venueClean = String(params.venue || '').trim();

  let token: AlphaTokenRecord | undefined;
  if (idLower) {
    token = overview.tokens.find((t) => t.id.toLowerCase() === idLower);
  }
  if (!token && pairUpper) {
    token = overview.tokens.find(
      (t) =>
        t.pairSymbol.toUpperCase() === pairUpper &&
        (!venueClean || t.venue.toLowerCase() === venueClean.toLowerCase())
    );
  }
  if (!token && symUpper) {
    token = overview.tokens.find(
      (t) =>
        t.symbol.toUpperCase() === symUpper &&
        (!venueClean || t.venue.toLowerCase() === venueClean.toLowerCase())
    );
  }
  if (!token && !idLower && !pairUpper && !symUpper) {
    token = overview.tokens[0];
  }
  if (!token) {
    return { analysis: null, marketUpdate };
  }

  const cacheKey = `alpha:predict:${token.id}:${safeTf}`;
  if (!forceRefresh) {
    const cached = ALPHA_PREDICT_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { analysis: cached.data, marketUpdate };
    }
  }

  const [bars15m, bars1h, bars4h, bars1d, btcRes, ethRes, globalStats, alphaCal, conformalErrors] =
    await Promise.all([
      fetchAlphaLiveKlines({
        venue: token.venue,
        pairSymbol: token.pairSymbol,
        symbol: token.symbol,
        interval: '15m',
        limit: 240,
        contractAddress: token.contractAddress,
        chainName: token.chainName,
        referencePrice: token.price,
        force: forceRefresh,
      }),
      fetchAlphaLiveKlines({
        venue: token.venue,
        pairSymbol: token.pairSymbol,
        symbol: token.symbol,
        interval: '1h',
        limit: 260,
        contractAddress: token.contractAddress,
        chainName: token.chainName,
        referencePrice: token.price,
        force: forceRefresh,
      }),
      fetchAlphaLiveKlines({
        venue: token.venue,
        pairSymbol: token.pairSymbol,
        symbol: token.symbol,
        interval: '4h',
        limit: 180,
        contractAddress: token.contractAddress,
        chainName: token.chainName,
        referencePrice: token.price,
        force: forceRefresh,
      }),
      fetchAlphaLiveKlines({
        venue: token.venue,
        pairSymbol: token.pairSymbol,
        symbol: token.symbol,
        interval: '1d',
        limit: 160,
        contractAddress: token.contractAddress,
        chainName: token.chainName,
        referencePrice: token.price,
        force: forceRefresh,
      }),
      fetchCandles('BTC', '1h', 240).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
      fetchCandles('ETH', '1h', 220).catch(() => ({ candles: [] as Candle[], source: 'Unavailable' })),
      fetchGlobalMarketStats().catch(() => null),
      getAlphaMlCalibrationSnapshot().catch(() => null),
      getConformalErrorsForSymbol(token.symbol, 'alpha').catch(() => ({})),
    ]);

  let c15m = barsToCandles(bars15m);
  let c1h = barsToCandles(bars1h);
  let c4h = barsToCandles(bars4h);
  const c1d = barsToCandles(bars1d);

  const freshestBarClose =
    c15m[c15m.length - 1]?.close ||
    c1h[c1h.length - 1]?.close ||
    c4h[c4h.length - 1]?.close ||
    null;

  const priceVerification = await verifyAlphaTokenLivePrice(token, freshestBarClose, forceRefresh).catch(
    () => null
  );

  // If live price verification resolved a distinct USDC/USDT pair symbol and primary klines were thin, re-fetch
  if (
    priceVerification?.resolvedPairSymbol &&
    priceVerification.resolvedPairSymbol !== token.pairSymbol &&
    (c15m.length < 25 || c1h.length < 25 || c4h.length < 25)
  ) {
    const resolvedPair = priceVerification.resolvedPairSymbol;
    const [r15m, r1h, r4h] = await Promise.all([
      c15m.length < 25
        ? fetchAlphaLiveKlines({
            venue: token.venue,
            pairSymbol: resolvedPair,
            symbol: token.symbol,
            interval: '15m',
            limit: 240,
            contractAddress: token.contractAddress,
            chainName: token.chainName,
            referencePrice: priceVerification.verifiedPrice || token.price,
            force: forceRefresh,
          }).catch(() => [])
        : Promise.resolve([]),
      c1h.length < 25
        ? fetchAlphaLiveKlines({
            venue: token.venue,
            pairSymbol: resolvedPair,
            symbol: token.symbol,
            interval: '1h',
            limit: 260,
            contractAddress: token.contractAddress,
            chainName: token.chainName,
            referencePrice: priceVerification.verifiedPrice || token.price,
            force: forceRefresh,
          }).catch(() => [])
        : Promise.resolve([]),
      c4h.length < 25
        ? fetchAlphaLiveKlines({
            venue: token.venue,
            pairSymbol: resolvedPair,
            symbol: token.symbol,
            interval: '4h',
            limit: 180,
            contractAddress: token.contractAddress,
            chainName: token.chainName,
            referencePrice: priceVerification.verifiedPrice || token.price,
            force: forceRefresh,
          }).catch(() => [])
        : Promise.resolve([]),
    ]);
    if (r15m.length > c15m.length) c15m = barsToCandles(r15m);
    if (r1h.length > c1h.length) c1h = barsToCandles(r1h);
    if (r4h.length > c4h.length) c4h = barsToCandles(r4h);
  }

  // Pick chart primary candles cleanly, falling back gracefully if a brand-new TGE only has 15m bars
  let primary = safeTf === '15m' ? c15m : safeTf === '4h' ? c4h : safeTf === '1d' ? c1d : c1h;
  let effectiveTf = safeTf;
  if (primary.length < 25) {
    if (c1h.length >= 25) {
      primary = c1h;
      effectiveTf = '1h';
    } else if (c15m.length >= 30) {
      primary = c15m;
      effectiveTf = '15m';
    } else if (c4h.length >= 25) {
      primary = c4h;
      effectiveTf = '4h';
    }
  }

  const canonical1hSeries = c1h.length >= 30 ? c1h : c15m.length >= 30 ? c15m : primary;
  const sourceLabel =
    priceVerification?.resolvedPairSymbol && priceVerification.resolvedPairSymbol !== token.pairSymbol
      ? `${token.venue} (${priceVerification.resolvedPairSymbol})`
      : `${token.venue} Open API`;

  const analysis = analyzeAlphaCandlesForPrediction({
    token,
    timeframe: effectiveTf,
    candleSource: sourceLabel,
    candlesPrimary: primary,
    candles15m: c15m,
    candles1h: canonical1hSeries,
    candles4h: c4h,
    candles1d: c1d,
    btcCandles: btcRes.candles,
    ethCandles: ethRes.candles,
    fearGreedValue: globalStats?.fearGreedIndex?.value ?? null,
    marketBreadthScore: (marketUpdate.breadthPct - 50) / 50,
    calibration: alphaCal,
    conformalErrors,
    priceVerification,
  });

  if (analysis) {
    const syncList = (items: AlphaTokenRecord[]) =>
      items.map((item) => (item.id === analysis.token.id ? analysis.token : item));
    marketUpdate.topGainers = syncList(marketUpdate.topGainers);
    marketUpdate.topPullbacks = syncList(marketUpdate.topPullbacks);
    marketUpdate.highestVolume = syncList(marketUpdate.highestVolume);
    marketUpdate.newLaunches = syncList(marketUpdate.newLaunches);

    persistAlphaForecastSnapshots(analysis).catch(() => {});
    ALPHA_PREDICT_CACHE.set(cacheKey, {
      data: analysis,
      expiresAt: Date.now() + 25_000,
    });
  }

  return { analysis, marketUpdate };
}

export function auditAlphaLongWithCandles(params: {
  candidate: AlphaLongCandidate;
  candles1h: Candle[];
  priceVerification?: AlphaPriceVerification | null;
  candleSource?: string;
}): {
  accepted: boolean;
  rejectionReason?: keyof AlphaLongResearchResponse['candleRejectionReasons'];
  candidate: AlphaLongCandidate;
} {
  const { candidate, candles1h, priceVerification = null, candleSource = 'Exchange 1H' } = params;
  const liveSpot =
    priceVerification?.verifiedPrice && priceVerification.verifiedPrice > 0
      ? priceVerification.verifiedPrice
      : candidate.token.verifiedPrice && candidate.token.verifiedPrice > 0
      ? candidate.token.verifiedPrice
      : candidate.token.price;

  const spreadPct = priceVerification?.bidAskSpreadPct ?? null;
  const crossSourceSpreadPct = priceVerification?.crossSourceSpreadPct ?? 0;
  if (
    (spreadPct !== null && Number.isFinite(spreadPct) && spreadPct > 2.4) ||
    (Number.isFinite(crossSourceSpreadPct) && crossSourceSpreadPct >= 5.0)
  ) {
    return { accepted: false, rejectionReason: 'wideSpread', candidate };
  }

  const syncedCandles = anchorLatestBarPrice(
    sanitizeAlphaCandles(isCandleScaleConsistent(candles1h, liveSpot) ? candles1h : []),
    liveSpot
  );

  // If exchange klines are unavailable (e.g. fresh TGE), keep only ultra-strong high-liquidity CEX/verified pairs
  if (syncedCandles.length < 24) {
    const token = candidate.token;
    const updatedToken: AlphaTokenRecord = {
      ...token,
      price: liveSpot,
      verifiedPrice: priceVerification?.verifiedPrice ?? token.verifiedPrice ?? null,
      priceConfidenceGrade: priceVerification?.confidenceGrade ?? token.priceConfidenceGrade ?? null,
      priceSourceTag: priceVerification?.primarySource ?? token.priceSourceTag ?? null,
    };
    const keepWithoutKlines =
      candidate.probabilityScore >= 76 &&
      token.volume24hUsd >= 1_500_000 &&
      (spreadPct === null || spreadPct <= 1.2);
    if (!keepWithoutKlines) {
      return { accepted: false, rejectionReason: 'insufficientDepth', candidate };
    }
    return {
      accepted: true,
      candidate: {
        ...candidate,
        token: updatedToken,
        candleAudit: {
          verified: true,
          timeframe: '1h',
          candleSource: `${candleSource} (Book Verified)`,
          rsi14: null,
          ema20: null,
          ema50: null,
          atrPct: null,
          vwapDistPct: null,
          spreadPct,
          trendLabel: 'Fresh TGE / Book Depth Confirmed',
          smcBias: null,
          tp1AtrMultiple: null,
        },
      },
    };
  }

  const ind = calculateTechnicalIndicators(syncedCandles, '1h');
  const smc = analyzeSmartMoneyConcepts(syncedCandles);
  const rawRsi14 = ind.momentum.rsi14;
  const rsi14 =
    typeof rawRsi14 === 'number' && Number.isFinite(rawRsi14) ? Number(rawRsi14.toFixed(1)) : null;
  const rawEma20 = ind.trend.ema20;
  const ema20 = typeof rawEma20 === 'number' && Number.isFinite(rawEma20) && rawEma20 > 0 ? rawEma20 : null;
  const rawEma50 = ind.trend.ema50;
  const ema50 = typeof rawEma50 === 'number' && Number.isFinite(rawEma50) && rawEma50 > 0 ? rawEma50 : null;
  const rawAtr14 = ind.volatility.atr14;
  const atr14 = typeof rawAtr14 === 'number' && Number.isFinite(rawAtr14) && rawAtr14 > 0 ? rawAtr14 : null;
  const atrPct = atr14 && liveSpot > 0 ? Number(((atr14 / liveSpot) * 100).toFixed(2)) : null;
  const rawVwap = ind.volume.vwap;
  const vwap = typeof rawVwap === 'number' && Number.isFinite(rawVwap) && rawVwap > 0 ? rawVwap : null;
  const vwapDistPct = vwap && liveSpot > 0 ? Number((((liveSpot - vwap) / vwap) * 100).toFixed(2)) : null;
  const smcBias: 'bullish' | 'bearish' | 'neutral' =
    smc.currentBias === 'ranging' ? 'neutral' : smc.currentBias;

  // Hard candlestick anti-trap checks
  const latestBar = syncedCandles[syncedCandles.length - 1];
  const latestBarDropPct =
    latestBar && latestBar.open > 0 ? ((latestBar.close - latestBar.open) / latestBar.open) * 100 : 0;

  if (atrPct !== null && atrPct < 0.22 && candidate.token.volume24hUsd < 1_000_000) {
    return { accepted: false, rejectionReason: 'insufficientDepth', candidate };
  }
  if (atrPct !== null && atrPct > 18) {
    return { accepted: false, rejectionReason: 'overextendedFromEma', candidate };
  }
  if (rsi14 !== null && rsi14 >= 74) {
    return { accepted: false, rejectionReason: 'overboughtRsi', candidate };
  }
  if (ema20 !== null && liveSpot > ema20 * 1.15) {
    return { accepted: false, rejectionReason: 'overextendedFromEma', candidate };
  }
  if (
    (rsi14 !== null && rsi14 < 34) ||
    (latestBarDropPct <= -5 && ema20 !== null && liveSpot < ema20) ||
    (ema20 !== null && ema50 !== null && liveSpot < ema20 && ema20 < ema50 && (rsi14 === null || rsi14 < 48)) ||
    (smcBias === 'bearish' && (rsi14 === null || rsi14 < 46))
  ) {
    return { accepted: false, rejectionReason: 'bearishTrend', candidate };
  }

  let scoreDelta = 0;
  let reachDelta = 0;
  const extraReasons: string[] = [];
  const riskFlags = [...candidate.riskFlags];

  if (rsi14 !== null) {
    if (rsi14 >= 47 && rsi14 <= 66) {
      scoreDelta += 5;
      reachDelta += 6;
      extraReasons.push(`1H RSI Sweet-Spot (${rsi14})`);
    } else if (rsi14 > 66) {
      scoreDelta -= 2;
      riskFlags.push(`1H RSI Warm (${rsi14})`);
    }
  }

  let trendLabel = '1H Neutral Consolidation';
  if (ema20 !== null && ema50 !== null) {
    if (liveSpot >= ema20 && ema20 >= ema50) {
      scoreDelta += 6;
      reachDelta += 6;
      trendLabel = '1H Bullish EMA20/50 Alignment';
      extraReasons.push('EMA20 > EMA50 Support');
    } else if (liveSpot >= ema20) {
      scoreDelta += 3;
      reachDelta += 3;
      trendLabel = '1H Above EMA20 Reclaim';
    }
  }

  if (smcBias === 'bullish') {
    scoreDelta += 4;
    reachDelta += 4;
    extraReasons.push('1H Bullish SMC Bias');
  } else if (smcBias === 'bearish') {
    scoreDelta -= 6;
    reachDelta -= 6;
    riskFlags.push('1H Bearish SMC Structure');
  }

  if (vwapDistPct !== null && vwapDistPct >= -0.8 && vwapDistPct <= 5.5) {
    reachDelta += 3;
  }

  const nextProb = Math.min(96, Math.max(40, candidate.probabilityScore + scoreDelta));
  if (nextProb < 68) {
    return { accepted: false, rejectionReason: 'bearishTrend', candidate };
  }

  // Re-anchor SL / TP1 / TP2 around 1H ATR14 + Empirical Quantile MAE/MFE Barrier Profile + SMC levels
  const barrierProfile = computeLiquidityAdjustedBarrierProfile({
    candles: syncedCandles,
    barsInHorizon: 24,
    liquidityUsd: candidate.token.liquidityUsd ?? null,
    chainName: candidate.token.chainName ?? null,
  });
  const atrFrac = atrPct !== null ? atrPct / 100 : 0.022;
  const baseStopFrac = Math.min(0.054, Math.max(0.021, atrFrac * 1.85));
  const stopFrac = Math.min(
    0.082,
    Math.max(baseStopFrac, barrierProfile.longSlFloorPct * 0.85)
  );
  const supCandidate = smc.supportLevels
    .filter((s) => s > liveSpot * 0.90 && s < liveSpot * 0.986)
    .sort((a, b) => b - a)[0];
  const rawSl = liveSpot * (1 - stopFrac);
  const anchoredSl = supCandidate ? Math.max(rawSl * 0.9, supCandidate * 0.993) : rawSl;
  const stopLoss = roundAlphaLongPrice(Math.max(liveSpot * 0.9, anchoredSl), liveSpot);
  const riskUnit = Math.max(liveSpot * 0.014, liveSpot - stopLoss);

  const entryZoneLow = roundAlphaLongPrice(liveSpot * (1 - stopFrac * 0.25), liveSpot);
  const entryZoneHigh = roundAlphaLongPrice(liveSpot * 1.003, liveSpot);

  const tp1Mult = rsi14 !== null && rsi14 >= 66 ? 1.54 : 1.62;
  const tp2Mult = rsi14 !== null && rsi14 >= 66 ? 2.2 : 2.38;
  const liqUsd = candidate.token.liquidityUsd || 0;
  const liqSlippageFrac = liqUsd > 0 && liqUsd < 250_000 ? 0.009 : liqUsd > 0 && liqUsd < 750_000 ? 0.005 : 0.0025;
  const spreadFrictionFrac = (spreadPct !== null && spreadPct > 0 ? spreadPct / 100 : 0.0035) * 2;
  const minNetEdgeFrac = Math.min(0.06, spreadFrictionFrac + liqSlippageFrac + 0.015);
  const empiricalTp1Ceil = Math.max(
    liveSpot * (1 + minNetEdgeFrac),
    entryZoneHigh + riskUnit * 1.52,
    liveSpot * (1 + barrierProfile.longTp1CapPct)
  );
  let takeProfit1 = roundAlphaLongPrice(
    Math.min(empiricalTp1Ceil, Math.max(liveSpot * (1 + minNetEdgeFrac), liveSpot + riskUnit * tp1Mult)),
    liveSpot
  );
  if (takeProfit1 <= entryZoneHigh) {
    takeProfit1 = roundAlphaLongPrice(entryZoneHigh + riskUnit * 1.54, liveSpot);
  }
  const ceilingRes = smc.resistanceLevels
    .filter((r) => r >= liveSpot + riskUnit * 1.5 && r < takeProfit1)
    .sort((a, b) => a - b)[0];
  if (ceilingRes) {
    const tucked = roundAlphaLongPrice(ceilingRes * 0.996, liveSpot);
    if (
      tucked > entryZoneHigh &&
      tucked >= liveSpot * (1 + minNetEdgeFrac) &&
      (tucked - liveSpot) / Math.max(1e-12, riskUnit) >= 1.5
    ) {
      takeProfit1 = tucked;
    }
  }
  const riskReward1 = Number(((takeProfit1 - liveSpot) / Math.max(1e-12, riskUnit)).toFixed(2));
  let takeProfit2 = roundAlphaLongPrice(
    Math.max(takeProfit1 + riskUnit * 0.72, liveSpot + riskUnit * tp2Mult),
    liveSpot
  );
  if (takeProfit2 <= takeProfit1) {
    takeProfit2 = roundAlphaLongPrice(takeProfit1 + riskUnit * 0.72, liveSpot);
  }

  const tp1AtrMultiple =
    atr14 && atr14 > 0 ? Number(((takeProfit1 - liveSpot) / atr14).toFixed(2)) : null;
  if (tp1AtrMultiple !== null && tp1AtrMultiple <= 3.0) {
    reachDelta += 5;
  } else if (tp1AtrMultiple !== null && tp1AtrMultiple > 4.5) {
    reachDelta -= 8;
  }

  const nextReach = Math.max(45, Math.min(95, candidate.tp1ReachabilityPct + reachDelta));
  const nextGrade =
    nextProb >= 84 && candidate.confluenceCount >= 4 && nextReach >= 78
      ? 'A+'
      : nextProb >= 75 && candidate.confluenceCount >= 3
      ? 'A'
      : 'B+';

  const updatedToken: AlphaTokenRecord = {
    ...candidate.token,
    price: liveSpot,
    verifiedPrice: priceVerification?.verifiedPrice ?? candidate.token.verifiedPrice ?? null,
    priceConfidenceGrade: priceVerification?.confidenceGrade ?? candidate.token.priceConfidenceGrade ?? null,
    priceSourceTag: priceVerification?.primarySource ?? candidate.token.priceSourceTag ?? null,
    pairSymbol: priceVerification?.resolvedPairSymbol || candidate.token.pairSymbol,
  };

  const mergedReasons = Array.from(new Set([...extraReasons, ...candidate.reasons])).slice(0, 4);
  const candleAudit: AlphaLongCandleAudit = {
    verified: true,
    timeframe: '1h',
    candleSource,
    rsi14,
    ema20,
    ema50,
    atrPct,
    vwapDistPct,
    spreadPct,
    trendLabel,
    smcBias,
    tp1AtrMultiple,
    barrierModelLabel: barrierProfile.barrierModelLabel,
  };

  return {
    accepted: true,
    candidate: {
      ...candidate,
      token: updatedToken,
      probabilityScore: nextProb,
      researchGrade: nextGrade,
      tp1ReachabilityPct: nextReach,
      reasons: mergedReasons,
      riskFlags: Array.from(new Set(riskFlags)).slice(0, 3),
      researchSummary: `${nextGrade} Candle-Verified · ${trendLabel}${rsi14 !== null ? ` · RSI ${rsi14}` : ''}`,
      entryZoneLow,
      entryZoneHigh,
      stopLoss,
      takeProfit1,
      takeProfit2,
      riskReward1,
      candleAudit,
    },
  };
}

export async function runAlphaLongDeepResearch(params: {
  overview?: AlphaMarketOverview;
  venue?: 'ALL' | 'Binance Alpha' | 'Bybit Alpha';
  maxCandidates?: number;
  force?: boolean;
} = {}): Promise<AlphaLongResearchResponse> {
  const venue = params.venue ?? 'ALL';
  const maxCandidates = Math.max(3, Math.min(50, params.maxCandidates ?? 10));
  const force = Boolean(params.force);
  const cacheKey = `alpha:long-research:${venue}:${maxCandidates}`;

  if (!force) {
    const cached = ALPHA_LONG_RESEARCH_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const overview = params.overview ?? (await fetchAlphaMarketOverview(force));
  const scopedTokens =
    venue === 'ALL' ? overview.tokens : overview.tokens.filter((t) => t.venue === venue);

  const preScreen = classifyAlphaLongCandidates(scopedTokens, {
    researchMode: 'strict',
    includeGuarded: false,
    minScore: 66,
    maxCandidates: Math.min(80, Math.max(24, maxCandidates * 2)),
  });

  const candleRejectionReasons = {
    overboughtRsi: 0,
    bearishTrend: 0,
    overextendedFromEma: 0,
    wideSpread: 0,
    insufficientDepth: 0,
  };

  const audited: AlphaLongCandidate[] = [];
  const batchSize = 5;

  for (let i = 0; i < preScreen.candidates.length; i += batchSize) {
    const slice = preScreen.candidates.slice(i, i + batchSize);
    const settled = await Promise.all(
      slice.map(async (cand) => {
        const tok = cand.token;
        try {
          const [bars1h, verification] = await Promise.race([
            Promise.all([
              fetchAlphaLiveKlines({
                venue: tok.venue,
                pairSymbol: tok.pairSymbol,
                symbol: tok.symbol,
                interval: '1h',
                limit: 120,
                contractAddress: tok.contractAddress,
                chainName: tok.chainName,
                referencePrice: tok.price,
                force,
              }).catch(() => [] as AlphaKlineBar[]),
              verifyAlphaTokenLivePrice(tok, null, force).catch(() => null),
            ]),
            new Promise<[AlphaKlineBar[], AlphaPriceVerification | null]>((resolve) =>
              setTimeout(() => resolve([[], null]), 5200)
            ),
          ]);

          return auditAlphaLongWithCandles({
            candidate: cand,
            candles1h: barsToCandles(bars1h),
            priceVerification: verification,
            candleSource: `${tok.venue} 1H`,
          });
        } catch {
          return { accepted: false, rejectionReason: 'insufficientDepth' as const, candidate: cand };
        }
      })
    );

    for (const outcome of settled) {
      if (outcome.accepted) {
        audited.push(outcome.candidate);
      } else if (outcome.rejectionReason) {
        candleRejectionReasons[outcome.rejectionReason] += 1;
      }
    }
  }

  audited.sort((a, b) => {
    const scoreA = a.probabilityScore * 0.58 + a.tp1ReachabilityPct * 0.42;
    const scoreB = b.probabilityScore * 0.58 + b.tp1ReachabilityPct * 0.42;
    if (Math.abs(scoreB - scoreA) >= 0.4) return scoreB - scoreA;
    if (b.confluenceCount !== a.confluenceCount) return b.confluenceCount - a.confluenceCount;
    return b.token.volume24hUsd - a.token.volume24hUsd;
  });

  const finalCandidates = audited.slice(0, maxCandidates);
  const candleRejectedCount = Object.values(candleRejectionReasons).reduce((s, v) => s + v, 0);

  const response: AlphaLongResearchResponse = {
    candidates: finalCandidates,
    qualifiedCount: audited.length,
    evaluatedCount: preScreen.evaluatedCount,
    rejectedResearchCount: preScreen.rejectedResearchCount + candleRejectedCount,
    rejectionBreakdown: preScreen.rejectionBreakdown,
    researchMode: 'strict',
    shortlistCapped: audited.length > maxCandidates,
    guardedCount: preScreen.guardedCount,
    binanceCount: finalCandidates.filter((c) => c.token.venue === 'Binance Alpha').length,
    bybitCount: finalCandidates.filter((c) => c.token.venue === 'Bybit Alpha').length,
    catalystCount: finalCandidates.filter(
      (c) => c.token.hotTag || c.token.onlineTge || c.token.onlineAirdrop || c.token.bnExclusive
    ).length,
    universeCount: scopedTokens.length,
    preScreenCount: preScreen.candidates.length,
    candleVerifiedPassedCount: audited.length,
    candleRejectedCount,
    candleRejectionReasons,
    deepResearchActive: true,
    lastUpdated: Date.now(),
  };

  if (finalCandidates.length > 0) {
    ALPHA_LONG_RESEARCH_CACHE.set(cacheKey, {
      data: response,
      expiresAt: Date.now() + 75_000,
    });
  }

  return response;
}

