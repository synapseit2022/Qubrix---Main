import assert from 'node:assert/strict';
import test from 'node:test';
import { Candle, AlphaTokenRecord } from '../src/types/quant.ts';
import { reconcileAlphaPriceReadings } from '../server/providers/marketData.ts';
import {
  evaluatePaperTradeTick,
  evaluatePaperTradeWithBars,
  parseAlphaTradeHints,
  resolvePaperTradeLiveSpot,
} from '../server/services/paperTradingService.ts';
import {
  analyzeAlphaCandlesForPrediction,
  auditAlphaLongWithCandles,
} from '../server/quant/alphaPredictor.ts';
import {
  classifyAlphaLongCandidates,
  computeAlphaPostTgeLifecycle,
} from '../src/utils/alphaLongClassifier.ts';
import { computeLiquidityAdjustedBarrierProfile } from '../server/quant/forecasting.ts';
import {
  computeAlphaThompsonPosteriors,
  sampleBetaPosterior,
} from '../server/services/calibrationService.ts';
import {
  computeAlphaContextualBanditWeights,
  computeAlphaHazardRisk,
  computeDexCexLeadLag,
  scoreAlphaContextualBandit,
} from '../server/quant/advancedMlModels.ts';

function buildAlphaCandles(count = 120, basePrice = 0.25): Candle[] {
  const out: Candle[] = [];
  let px = basePrice;
  const startTs = Date.now() - count * 3_600_000;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.22) * (basePrice * 0.015) + basePrice * 0.002;
    const open = px;
    const close = Math.max(basePrice * 0.4, px + wave);
    const high = Math.max(open, close) * 1.008;
    const low = Math.min(open, close) * 0.992;
    out.push({
      timestamp: startTs + i * 3_600_000,
      open,
      high,
      low,
      close,
      volume: 150_000 + (i % 12) * 20_000,
    });
    px = close;
  }
  return out;
}

function makeSampleAlphaToken(overrides: Partial<AlphaTokenRecord> = {}): AlphaTokenRecord {
  return {
    id: 'binance_alpha:ALPHATEST',
    venue: 'Binance Alpha',
    alphaId: 'ALPHA_999',
    symbol: 'ALPHATEST',
    name: 'Alpha Test Token',
    chainName: 'BSC',
    contractAddress: '0x1234567890abcdef1234567890abcdef12345678',
    iconUrl: null,
    price: 0.28,
    change24hPct: 6.4,
    volume24hUsd: 3_200_000,
    marketCapUsd: 24_000_000,
    fdvUsd: 48_000_000,
    liquidityUsd: 1_200_000,
    holders: 18_500,
    high24h: 0.295,
    low24h: 0.252,
    txCount24h: 14_000,
    score: 82,
    hotTag: true,
    listingCex: false,
    bnExclusive: true,
    onlineAirdrop: false,
    onlineTge: false,
    innovationTag: false,
    stTag: false,
    listingTime: Date.now() - 12 * 86_400_000,
    pairSymbol: 'ALPHA_999USDT',
    annUrl: null,
    verifiedPrice: 0.28,
    priceConfidenceGrade: 'High Precision',
    priceSourceTag: 'Binance Alpha Orderbook',
    ...overrides,
  };
}

test('reconcileAlphaPriceReadings avoids phantom midpoints on 2 conflicting feeds and rejects 3+ outlier quotes', () => {
  const twoConflict = reconcileAlphaPriceReadings({
    rawListPrice: 1.0,
    resolvedPairSymbol: 'ALPHA_1USDT',
    readings: [
      { source: 'Binance Alpha Ticker', price: 1.0, weight: 2.2 },
      { source: 'DEX Pool (Uniswap)', price: 2.0, weight: 1.6 },
    ],
  });
  assert.equal(twoConflict.verifiedPrice, 1.0);
  assert.equal(twoConflict.confidenceGrade, 'Divergence Alert');
  assert.ok(twoConflict.crossSourceSpreadPct >= 60);

  const threeOutlier = reconcileAlphaPriceReadings({
    rawListPrice: 0.25,
    resolvedPairSymbol: 'ALPHA_2USDT',
    readings: [
      { source: 'Binance Alpha Orderbook', price: 0.251, weight: 4.0 },
      { source: 'Jupiter V2 Solana Oracle', price: 0.250, weight: 3.1 },
      { source: 'DEX Pool (Stale)', price: 0.95, weight: 1.8 },
    ],
  });
  assert.ok(threeOutlier.verifiedPrice >= 0.249 && threeOutlier.verifiedPrice <= 0.252);
  assert.equal(threeOutlier.confidenceGrade, 'High Precision');
});

test('evaluatePaperTradeTick & evaluatePaperTradeWithBars handle intrabar TP1 50% scale-out, breakeven trailing SL, and direct TP2 blending', () => {
  const directTp2 = evaluatePaperTradeTick({
    side: 'long',
    spotPrice: 1.12,
    entryPrice: 1.0,
    stopLoss: 0.94,
    takeProfit: 1.05,
    takeProfit2: 1.10,
    trailingBreakeven: true,
    partialClosedPct: 0,
  });
  assert.equal(directTp2.action, 'close_tp2');
  assert.equal(directTp2.blendTp1OnClose, true);

  const t0 = Date.now() - 3 * 900_000;
  const tp1ThenBreakevenSlBars: Candle[] = [
    { timestamp: t0, open: 1.0, high: 1.06, low: 0.99, close: 1.03, volume: 5000 },
    { timestamp: t0 + 900_000, open: 1.03, high: 1.04, low: 0.995, close: 1.00, volume: 4000 },
  ];
  const barRes = evaluatePaperTradeWithBars({
    side: 'long',
    entryPrice: 1.0,
    stopLoss: 0.94,
    takeProfit: 1.05,
    takeProfit2: 1.12,
    trailingBreakeven: true,
    partialClosedPct: 0,
    bars: tp1ThenBreakevenSlBars,
    liveSpot: 1.0,
  });
  assert.equal(barRes.action, 'close_sl');
  assert.equal(barRes.triggerPrice, 1.0);
  assert.equal(barRes.blendTp1OnClose, true);

  const slFirstBars: Candle[] = [
    { timestamp: t0, open: 1.0, high: 1.06, low: 0.93, close: 1.04, volume: 5000 },
  ];
  const conservativeSl = evaluatePaperTradeWithBars({
    side: 'long',
    entryPrice: 1.0,
    stopLoss: 0.94,
    takeProfit: 1.05,
    takeProfit2: 1.12,
    trailingBreakeven: true,
    partialClosedPct: 0,
    bars: slFirstBars,
  });
  assert.equal(conservativeSl.action, 'close_sl');
  assert.equal(conservativeSl.triggerPrice, 0.94);
  assert.equal(conservativeSl.blendTp1OnClose, false);
});

test('parseAlphaTradeHints & resolvePaperTradeLiveSpot disambiguate duplicate Alpha symbols by [pairSymbol] and venue', () => {
  const hints = parseAlphaTradeHints('ABC/USDC · Bybit Alpha [ABCUSDC]', 'Alpha Long Radar');
  assert.equal(hints.isAlpha, true);
  assert.equal(hints.venue, 'Bybit Alpha');
  assert.equal(hints.pairSymbol, 'ABCUSDC');

  const alphaMap = new Map<string, number>([
    ['ABC', 0.12],
    ['BINANCE ALPHA:ABC', 0.12],
    ['BYBIT ALPHA:ABC', 0.45],
    ['PAIR:ABCUSDC', 0.455],
  ]);
  const cryptoMap = new Map<string, number>([['ABC', 12.5]]);

  const resolved = resolvePaperTradeLiveSpot({
    symbol: 'ABC',
    assetClass: 'crypto',
    pair: 'ABC/USDC · Bybit Alpha [ABCUSDC]',
    notes: 'Alpha Long Radar',
    entryPrice: 0.44,
    cryptoSpotMap: cryptoMap,
    stockSpotMap: new Map(),
    alphaSpotMap: alphaMap,
  });
  assert.equal(resolved, 0.455);
});

test('analyzeAlphaCandlesForPrediction & auditAlphaLongWithCandles integrate alphaContext dispersion gating and TP1 cost clearance', () => {
  const candles1h = buildAlphaCandles(120, 0.25);
  const candles15m = buildAlphaCandles(120, candles1h[candles1h.length - 1].close);
  const token = makeSampleAlphaToken({ price: candles1h[candles1h.length - 1].close });
  const btcCandles = buildAlphaCandles(120, 95_000);

  const analysisWideSpread = analyzeAlphaCandlesForPrediction({
    token,
    timeframe: '1h',
    candleSource: 'Binance Alpha',
    candlesPrimary: candles1h,
    candles15m,
    candles1h,
    candles4h: candles1h.slice(-60),
    candles1d: candles1h.slice(-40),
    btcCandles,
    priceVerification: {
      verifiedPrice: token.price,
      rawListPrice: token.price,
      confidenceGrade: 'Divergence Alert',
      primarySource: 'Binance Alpha Orderbook',
      resolvedPairSymbol: token.pairSymbol,
      sources: [],
      crossSourceSpreadPct: 8.5,
      bidAskSpreadPct: 0.4,
      deviationVsListPct: 0,
      checkedAt: Date.now(),
    },
  });
  assert.ok(analysisWideSpread);
  const f24 = analysisWideSpread.forecasts.find((f) => f.horizon === '24h')!;
  assert.equal(f24.edgeGate?.allowed, false);

  const classified = classifyAlphaLongCandidates([token], {
    researchMode: 'balanced',
    includeGuarded: true,
    minScore: 40,
    maxCandidates: 1,
  });
  assert.equal(classified.candidates.length, 1);

  const rejectedDispersion = auditAlphaLongWithCandles({
    candidate: classified.candidates[0],
    candles1h,
    priceVerification: {
      verifiedPrice: token.price,
      rawListPrice: token.price,
      confidenceGrade: 'Divergence Alert',
      primarySource: 'Binance Alpha',
      resolvedPairSymbol: token.pairSymbol,
      sources: [],
      crossSourceSpreadPct: 6.2,
      bidAskSpreadPct: 0.4,
      deviationVsListPct: 0,
      checkedAt: Date.now(),
    },
  });
  assert.equal(rejectedDispersion.accepted, false);
  assert.equal(rejectedDispersion.rejectionReason, 'wideSpread');
});

test('computeLiquidityAdjustedBarrierProfile scales MAE SL buffer & MFE TP1 caps by pool liquidity tier', () => {
  const candles = buildAlphaCandles(120, 0.5);
  const thin = computeLiquidityAdjustedBarrierProfile({
    candles,
    barsInHorizon: 12,
    liquidityUsd: 120_000,
    chainName: 'Solana',
  });
  const deep = computeLiquidityAdjustedBarrierProfile({
    candles,
    barsInHorizon: 12,
    liquidityUsd: 4_500_000,
    chainName: null,
  });

  assert.equal(thin.liquidityTier, 'thin_liq');
  assert.equal(thin.chainClass, 'dex_micro');
  assert.equal(deep.liquidityTier, 'deep_liq');
  assert.equal(deep.chainClass, 'cex_major');
  assert.ok(thin.longSlFloorPct > deep.longSlFloorPct);
  assert.ok(thin.longTp1CapPct <= deep.longTp1CapPct);
  assert.match(thin.barrierModelLabel, /Thin Liq/i);
});

test('computeAlphaPostTgeLifecycle penalizes fresh vertical post-TGE pumps and DEX sell-flow gating in strict radar', () => {
  const now = Date.now();
  const verticalTge = computeAlphaPostTgeLifecycle({
    listingTime: now - 10 * 3_600_000,
    onlineTge: true,
    fdvUsd: 200_000_000,
    marketCapUsd: 20_000_000,
    change24hPct: 34,
    nowMs: now,
  });
  assert.equal(verticalTge.phase, 'fresh_tge');
  assert.ok(verticalTge.momentumDecayFactor < 0.8);
  assert.ok(verticalTge.scoreDelta < 0);
  assert.ok(verticalTge.riskWarning);

  const seasoned = computeAlphaPostTgeLifecycle({
    listingTime: now - 45 * 86_400_000,
    onlineTge: false,
    fdvUsd: 30_000_000,
    marketCapUsd: 22_000_000,
    change24hPct: 5,
    nowMs: now,
  });
  assert.equal(seasoned.phase, 'seasoned');
  assert.equal(seasoned.momentumDecayFactor, 1.0);

  const heavySellToken = makeSampleAlphaToken({
    id: 'binance_alpha:SELLDUMP',
    symbol: 'SELLDUMP',
    dexTxCount1h: 64,
    dexNetBuyShare1hPct: 28,
    dexBuySellRatio1h: 0.39,
    dexFlowAcceleration: 0.6,
  });
  const strictRes = classifyAlphaLongCandidates([heavySellToken], {
    researchMode: 'strict',
    includeGuarded: false,
    minScore: 40,
    maxCandidates: 5,
  });
  assert.equal(strictRes.candidates.length, 0);

  const strongBuyToken = makeSampleAlphaToken({
    id: 'binance_alpha:BUYFLOW',
    symbol: 'BUYFLOW',
    dexTxCount1h: 95,
    dexNetBuyShare1hPct: 68,
    dexBuySellRatio1h: 2.1,
    dexFlowAcceleration: 1.85,
  });
  const balancedBuy = classifyAlphaLongCandidates([strongBuyToken], {
    researchMode: 'balanced',
    includeGuarded: true,
    minScore: 40,
    maxCandidates: 5,
  });
  assert.equal(balancedBuy.candidates.length, 1);
  assert.equal(balancedBuy.candidates[0].dexNetBuyShare1hPct, 68);
});

test('computeAlphaThompsonPosteriors & sampleBetaPosterior adapt confidence multipliers per venue and regime', () => {
  const highPosterior = sampleBetaPosterior(24, 4, 4242);
  const lowPosterior = sampleBetaPosterior(4, 24, 4242);
  assert.ok(highPosterior > lowPosterior);

  const observations = [
    ...Array.from({ length: 10 }, () => ({
      venue: 'Binance Alpha',
      regime: 'trending' as const,
      win: 1,
      goalHit: 1,
    })),
    ...Array.from({ length: 10 }, () => ({
      venue: 'Bybit Alpha',
      regime: 'ranging' as const,
      win: 0,
      goalHit: 0,
    })),
  ];

  const posteriors = computeAlphaThompsonPosteriors(observations, 1001);
  const binanceSeg = posteriors['venue:Binance Alpha'];
  const bybitSeg = posteriors['venue:Bybit Alpha'];
  const trendSeg = posteriors['regime:trending'];
  const rangeSeg = posteriors['regime:ranging'];

  assert.ok(binanceSeg && bybitSeg && trendSeg && rangeSeg);
  assert.ok(binanceSeg.posteriorMeanPct > bybitSeg.posteriorMeanPct);
  assert.ok(trendSeg.confidenceMultiplier > rangeSeg.confidenceMultiplier);
  assert.ok(binanceSeg.priorTilt > bybitSeg.priorTilt);
});

test('Alpha Advanced ML: Survival Hazard Classifier, DEX-to-CEX Lead-Lag Wash Filter & Contextual Bandit score cleanly', () => {
  const safeTokenHazard = computeAlphaHazardRisk({
    liquidityUsd: 2_400_000,
    marketCapUsd: 45_000_000,
    fdvUsd: 65_000_000,
    volume24hUsd: 6_000_000,
    holders: 18_000,
    listingTime: Date.now() - 40 * 86_400_000,
    dexNetBuyShare1hPct: 61,
  });
  const riskyTokenHazard = computeAlphaHazardRisk({
    liquidityUsd: 65_000,
    marketCapUsd: 4_000_000,
    fdvUsd: 55_000_000,
    volume24hUsd: 2_500_000,
    holders: 650,
    listingTime: Date.now() - 8 * 3_600_000,
    onlineTge: true,
    change24hPct: 48,
    dexNetBuyShare1hPct: 35,
  });
  assert.equal(safeTokenHazard.tier, 'low_risk');
  assert.equal(riskyTokenHazard.tier, 'high_hazard');
  assert.ok(safeTokenHazard.survivalProbPct > riskyTokenHazard.survivalProbPct);

  const washFlow = computeDexCexLeadLag({
    dexNetBuyShare1hPct: 52,
    dexFlowAcceleration: 1.0,
    dexTxCount1h: 6,
    volume24hUsd: 4_500_000,
    liquidityUsd: 120_000,
    deviationVsListPct: 0.4,
  });
  assert.equal(washFlow.status, 'wash_suspect');
  assert.ok(washFlow.flowScoreAdjustment < 0);

  const accumFlow = computeDexCexLeadLag({
    dexNetBuyShare1hPct: 65,
    dexFlowAcceleration: 1.5,
    dexTxCount1h: 110,
    volume24hUsd: 3_200_000,
    liquidityUsd: 800_000,
    deviationVsListPct: 0.35,
  });
  assert.equal(accumFlow.status, 'dex_accumulating');
  assert.ok(accumFlow.flowScoreAdjustment > 0);

  const learnedW = computeAlphaContextualBanditWeights(
    Array.from({ length: 16 }, (_, i) => ({
      liquidityUsd: i % 2 === 0 ? 1_800_000 : 80_000,
      fdvRatio: i % 2 === 0 ? 1.8 : 11,
      dexNetBuyShare1hPct: i % 2 === 0 ? 64 : 38,
      isFresh: i % 2 !== 0,
      btcTrend: i % 2 === 0 ? 0.5 : -0.4,
      win: i % 2 === 0 ? 1 : 0,
      goalHit: i % 2 === 0 ? 1 : 0,
    }))
  );
  assert.equal(learnedW.length, 6);
  const banditStrong = scoreAlphaContextualBandit({
    liquidityUsd: 1_800_000,
    fdvUsd: 30_000_000,
    marketCapUsd: 20_000_000,
    dexNetBuyShare1hPct: 66,
    btcTrendScore: 0.5,
    learnedWeights: learnedW,
  });
  assert.ok(banditStrong.sampledScorePct > 50);

  const token = makeSampleAlphaToken();
  const candles = buildAlphaCandles(120, token.price);
  const prediction = analyzeAlphaCandlesForPrediction({
    token,
    candleSource: 'Binance Alpha Open API',
    candlesPrimary: candles,
    candles1h: candles,
  });
  assert.ok(prediction?.alphaMlTelemetry);
  assert.ok(prediction!.alphaMlTelemetry!.survivalProbPct >= 0);
  assert.ok(prediction!.forecasts[0]?.advancedMl);
});

