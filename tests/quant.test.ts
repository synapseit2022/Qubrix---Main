import assert from 'node:assert/strict';
import test from 'node:test';
import { Candle } from '../src/types/quant.ts';
import { calculateTechnicalIndicators } from '../server/quant/indicators.ts';
import { analyzeSmartMoneyConcepts } from '../server/quant/smc.ts';
import { generateMultiHorizonForecasts } from '../server/quant/forecasting.ts';
import { computeDeterministicSignal } from '../server/quant/signals.ts';
import { computeVolumeProfile } from '../server/quant/vpvr.ts';
import { classifyBullBearCandidates, hasFullMtfSetup } from '../src/utils/bullBearClassifier.ts';
import { formatBullBearAsCsv, formatBullBearAsMarkdown } from '../src/utils/exportReport.ts';

function buildSyntheticTestCandles(count = 220): Candle[] {
  const candles: Candle[] = [];
  let price = 50000;
  const startTs = Date.now() - count * 3600_000;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.18) * 450 + 35;
    const open = price;
    const close = Math.max(100, price + wave);
    const high = Math.max(open, close) + 180;
    const low = Math.min(open, close) - 160;
    candles.push({
      timestamp: startTs + i * 3600_000,
      open,
      high,
      low,
      close,
      volume: 1000 + (i % 15) * 140,
    });
    price = close;
  }
  return candles;
}

test('Technical Indicators calculate valid Trend, Momentum, Volatility, and Volume metrics', () => {
  const candles = buildSyntheticTestCandles(220);
  const ind = calculateTechnicalIndicators(candles, '1h');

  assert.ok(ind.trend.sma20 !== null && ind.trend.sma20 > 0);
  assert.ok(ind.trend.sma200 !== null && ind.trend.sma200 > 0);
  assert.ok(ind.trend.ema9 !== null && ind.trend.ema50 !== null);
  assert.ok(ind.momentum.rsi14 !== null && ind.momentum.rsi14 >= 0 && ind.momentum.rsi14 <= 100);
  assert.ok(ind.volatility.atr14 !== null && ind.volatility.atr14 > 0);
  assert.ok(ind.volatility.bollinger.upper! > ind.volatility.bollinger.lower!);
  assert.ok(ind.volume.vwap !== null && ind.volume.vwap > 0);
  assert.ok(ind.volume.mfi14 !== null && ind.volume.mfi14 >= 0 && ind.volume.mfi14 <= 100);
  assert.ok(ind.trend.hma20 !== null && ind.trend.hma20 > 0);
  assert.ok(ind.trend.chop14 !== null && ind.trend.chop14 >= 0 && ind.trend.chop14 <= 100);
  assert.ok(ind.momentum.fisherTransform !== null && Number.isFinite(ind.momentum.fisherTransform));
  assert.ok(ind.momentum.trix15 !== null && Number.isFinite(ind.momentum.trix15));
  assert.ok(ind.volatility.zScore20 !== null && Number.isFinite(ind.volatility.zScore20));
  assert.ok(ind.volume.buyingPressurePct !== null && ind.volume.buyingPressurePct >= 0 && ind.volume.buyingPressurePct <= 100);
  assert.ok(['Trending Bullish', 'Trending Bearish', 'Ranging / Chop', 'Volatility Squeeze'].includes(ind.regime));
});

test('Smart Money Concepts identifies dealing range, Fibonacci levels, and structure', () => {
  const candles = buildSyntheticTestCandles(160);
  const smc = analyzeSmartMoneyConcepts(candles);

  assert.ok(smc.dealingRange.high >= smc.dealingRange.low);
  assert.ok(
    smc.dealingRange.equilibrium === (smc.dealingRange.high + smc.dealingRange.low) / 2
  );
  assert.ok(smc.fibonacci.retracements['0.618'] < smc.dealingRange.high);
  assert.ok(smc.fibonacci.extensions['1.618'] > smc.dealingRange.high);
});

test('Walk-Forward ML Forecasting produces 12 horizons with horizon-matched candles, BTC anchor, and Triple-Barrier odds', () => {
  const candles = buildSyntheticTestCandles(240);
  const btcCandles = buildSyntheticTestCandles(240);
  const { forecasts, backtestsByHorizon } = generateMultiHorizonForecasts(candles, 0.35, undefined, {
    btcCandles,
    horizonCandles: {
      candles15m: candles.slice(-120),
      candles1d: candles.slice(-120),
      primaryInterval: '1h',
    },
  });

  assert.equal(forecasts.length, 12);
  const horizons = forecasts.map((f) => f.horizon);
  assert.ok(horizons.includes('1h'));
  assert.ok(horizons.includes('2h'));
  assert.ok(horizons.includes('6h'));
  assert.ok(horizons.includes('24h'));

  const f15m = forecasts.find((f) => f.horizon === '15m');
  const f7d = forecasts.find((f) => f.horizon === '7d');
  assert.equal(f15m?.sourceInterval, '15m');
  assert.equal(f7d?.sourceInterval, '1d');

  for (const f of forecasts) {
    const probSum = Number((f.bullishProb + f.bearishProb + f.neutralProb).toFixed(1));
    assert.ok(Math.abs(probSum - 100) <= 0.2, `Expected prob sum ~100, got ${probSum}`);
    assert.ok(f.lowerBound <= f.predictedPrice && f.predictedPrice <= f.upperBound);
    assert.ok(f.bearishTarget <= f.bullishTarget);
    assert.equal(f.modelBreakdown.length, 6);
    assert.ok(f.priceIdea);
    assert.ok(f.priceIdea.entryZoneLow <= f.priceIdea.entryZoneHigh);
    assert.ok(f.priceIdea.riskRewardRatio > 0);
    assert.ok(
      f.priceIdea.tp1HitProbPct !== undefined &&
        f.priceIdea.tp1HitProbPct >= 0 &&
        f.priceIdea.tp1HitProbPct <= 100
    );
  }

  assert.ok(backtestsByHorizon['24h']?.Ensemble);
  assert.ok(backtestsByHorizon['24h']!.Ensemble.directionalAccuracyPct >= 0);
});

test('Deterministic Signal Engine scores between -100 and +100 with reasoning', () => {
  const candles = buildSyntheticTestCandles(220);
  const ind = calculateTechnicalIndicators(candles, '1h');
  const smc = analyzeSmartMoneyConcepts(candles);
  const { forecasts } = generateMultiHorizonForecasts(candles, 0.35);
  const sig = computeDeterministicSignal({
    indicators: ind,
    smc,
    forecast24h: forecasts.find((f) => f.horizon === '24h') ?? null,
    derivatives: null,
    fearGreedValue: 55,
  });

  assert.ok(sig.score >= -100 && sig.score <= 100);
  assert.ok(['Strong Buy', 'Buy', 'Neutral', 'Sell', 'Strong Sell'].includes(sig.label));
  assert.ok(sig.conviction && ['High', 'Moderate', 'Low'].includes(sig.conviction));
  assert.ok(sig.regime);
  assert.ok(sig.reasoning.length > 0);
});

test('Volume Profile (VPVR) computes ordered VAL/POC/VAH and forecasts emit Edge Gate metadata', () => {
  const candles = buildSyntheticTestCandles(200);
  const vpvr = computeVolumeProfile(candles, 180, 28);
  assert.ok(vpvr !== null);
  assert.ok(vpvr.valPrice <= vpvr.pocPrice && vpvr.pocPrice <= vpvr.vahPrice);
  assert.ok(vpvr.bins.length > 0);

  const { forecasts } = generateMultiHorizonForecasts(candles, 0.35, ['24h'], {
    vpvr,
    ethCandles: buildSyntheticTestCandles(200),
    takerRatioHistory: candles.slice(-24).map((c, idx) => ({
      timestamp: c.timestamp,
      buySellRatio: 1.05 + (idx % 3) * 0.04,
    })),
    basisHistory: candles.slice(-24).map((c) => ({
      timestamp: c.timestamp,
      basisPct: 0.015,
    })),
    whaleRatioHistory: candles.slice(-24).map((c) => ({
      timestamp: c.timestamp,
      longShortRatio: 1.12,
    })),
  });

  assert.equal(forecasts.length, 1);
  assert.ok(forecasts[0].edgeGate);
  assert.equal(typeof forecasts[0].edgeGate?.allowed, 'boolean');
  assert.ok(['high_conviction', 'tradable', 'chop_suppressed', 'low_edge'].includes(forecasts[0].edgeGate!.tier));
});

test('Longs-Only mode suppresses Short/Sell signals and bearish scanner flags while keeping Long signals', async () => {
  const { getDisplaySignal, isBearishScannerFlag, isShortSignalLabel } = await import(
    '../src/utils/signalMode.ts'
  );

  assert.equal(isShortSignalLabel('Sell'), true);
  assert.equal(isShortSignalLabel('Strong Sell'), true);
  assert.equal(isShortSignalLabel('Buy'), false);
  assert.equal(isShortSignalLabel('Strong Buy'), false);

  const sellOff = getDisplaySignal({ score: -62, label: 'Strong Sell' }, true);
  assert.equal(sellOff.suppressedShort, true);
  assert.equal(sellOff.label, 'Neutral');
  assert.equal(sellOff.displayLabel, 'Short Off');

  const buyKept = getDisplaySignal({ score: 58, label: 'Strong Buy' }, true);
  assert.equal(buyKept.suppressedShort, false);
  assert.equal(buyKept.label, 'Strong Buy');
  assert.equal(buyKept.score, 58);

  const sellNormal = getDisplaySignal({ score: -62, label: 'Strong Sell' }, false);
  assert.equal(sellNormal.suppressedShort, false);
  assert.equal(sellNormal.label, 'Strong Sell');

  assert.equal(isBearishScannerFlag('Strong Bearish Setup'), true);
  assert.equal(isBearishScannerFlag('MACD Bearish Cross'), true);
  assert.equal(isBearishScannerFlag('Strong Bullish Setup'), false);
});

test('Detailed Goal Accuracy export includes all coins details, market predictions, and respects Longs-Only mode', async () => {
  const {
    buildFallbackGoalAccuracyDetailedPayload,
    formatBullBearAccuracyAsMarkdown,
    formatDetailedGoalAccuracyCsv,
    formatDetailedGoalAccuracyMarkdown,
    prepareDetailedGoalAccuracyExport,
  } = await import('../src/utils/exportReport.ts');

  const sampleReport = {
    generatedAt: Date.now(),
    appliedWindow: 'all' as const,
    appliedHorizon: 'all',
    summary: {
      totalCalls: 2,
      gradedCalls: 2,
      pendingCalls: 0,
      goalHitCount: 1,
      stretchGoalHitCount: 0,
      dirCorrectCount: 1,
      stopHitCount: 0,
      missedCount: 0,
      goalHitRatePct: 50,
      overallAccuracyPct: 100,
      stopHitRatePct: 0,
      avgDirectionalReturnPct: 3.1,
      avgAbsErrorPct: 1.4,
      bullishTotal: 1,
      bullishGraded: 1,
      bullishGoalHits: 1,
      bullishAccurateCount: 1,
      bullishGoalHitRatePct: 100,
      bullishAccuracyPct: 100,
      bearishTotal: 1,
      bearishGraded: 1,
      bearishGoalHits: 0,
      bearishAccurateCount: 1,
      bearishGoalHitRatePct: 0,
      bearishAccuracyPct: 100,
    },
    bySymbol: [
      {
        symbol: 'BTC',
        totalCalls: 1,
        gradedCalls: 1,
        goalHits: 1,
        accurateCount: 1,
        goalHitRatePct: 100,
        accuracyPct: 100,
        avgReturnPct: 4.2,
      },
      {
        symbol: 'SOL',
        totalCalls: 1,
        gradedCalls: 1,
        goalHits: 0,
        accurateCount: 1,
        goalHitRatePct: 0,
        accuracyPct: 100,
        avgReturnPct: 2.0,
      },
    ],
    byHorizon: [],
    calls: [
      {
        id: 'c1',
        source: 'radar' as const,
        symbol: 'BTC',
        pair: 'BTC/USDT',
        direction: 'bullish' as const,
        horizon: '24h',
        probabilityScore: 78,
        signalLabel: 'Strong Buy',
        signalScore: 68,
        reasons: ['EMA Alignment', 'VWAP Support'],
        entryPrice: 90000,
        goalPrice: 93600,
        stretchGoalPrice: 96000,
        stopLossPrice: 88200,
        expectedChangePct: 4.0,
        status: 'GOAL_HIT' as const,
        goalHit: true,
        stretchGoalHit: false,
        stopHit: false,
        directionCorrect: true,
        settledPrice: 93800,
        livePrice: 93800,
        peakPrice: 94000,
        returnPct: 4.2,
        absErrorPct: 0.2,
        progressToGoalPct: 100,
        targetTimestamp: new Date().toISOString(),
        gradedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
      {
        id: 'c2',
        source: 'radar' as const,
        symbol: 'SOL',
        pair: 'SOL/USDT',
        direction: 'bearish' as const,
        horizon: '24h',
        probabilityScore: 71,
        signalLabel: 'Sell',
        signalScore: -44,
        reasons: ['Bearish Divergence'],
        entryPrice: 180,
        goalPrice: 171,
        stretchGoalPrice: 165,
        stopLossPrice: 185,
        expectedChangePct: -5.0,
        status: 'DIR_CORRECT' as const,
        goalHit: false,
        stretchGoalHit: false,
        stopHit: false,
        directionCorrect: true,
        settledPrice: 176.4,
        livePrice: 176.4,
        peakPrice: 176,
        returnPct: 2.0,
        absErrorPct: 3.1,
        progressToGoalPct: 40,
        targetTimestamp: new Date().toISOString(),
        gradedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
    ],
  };

  const payload = buildFallbackGoalAccuracyDetailedPayload(sampleReport, [
    {
      asset: {
        id: 'bitcoin',
        symbol: 'BTC',
        name: 'Bitcoin',
        currentPrice: 93800,
        marketCap: 1.8e12,
        volume24h: 4.5e10,
        circulatingSupply: null,
        totalSupply: null,
        maxSupply: null,
        fdv: null,
        change24hPct: 4.2,
        change7dPct: null,
        change30dPct: null,
        ath: null,
        atl: null,
        exchanges: ['Binance', 'Bybit'],
        primaryPair: 'BTC/USDT',
        pairs: [],
        lastUpdated: Date.now(),
        dataSource: 'Binance + Bybit',
      },
      rsi14: 61.5,
      trend: 'Bullish',
      macdCrossover: 'bullish',
      forecast24h: {
        horizon: '24h',
        horizonHours: 24,
        currentPrice: 93800,
        predictedPrice: 96200,
        bullishTarget: 98000,
        bearishTarget: 91000,
        lowerBound: 92000,
        upperBound: 99000,
        expectedChangePct: 2.56,
        bullishProb: 68,
        bearishProb: 18,
        neutralProb: 14,
        confidence: 74,
        volatilityPct: 2.1,
        neutralThresholdPct: 0.7,
        priceIdea: {
          bias: 'Long',
          entryZoneLow: 93200,
          entryZoneHigh: 94000,
          stopLoss: 91500,
          takeProfit1: 96200,
          takeProfit2: 98000,
          riskRewardRatio: 2.1,
          invalidationPrice: 91500,
          setupType: 'Momentum Breakout',
          rationale: 'Bullish alignment',
        },
        modelBreakdown: [],
      },
      signal: {
        score: 68,
        label: 'Strong Buy',
        conviction: 'High',
        regime: 'Trending Bullish',
        components: {
          technical: { raw: 70, weight: 25, weighted: 17.5 },
          structure: { raw: 60, weight: 20, weighted: 12 },
          forecast: { raw: 75, weight: 25, weighted: 18.75 },
          derivatives: { raw: 50, weight: 15, weighted: 7.5 },
          volume: { raw: 65, weight: 10, weighted: 6.5 },
          sentiment: { raw: 55, weight: 5, weighted: 2.75 },
        },
        reasoning: ['Strong Bullish EMA stack'],
      },
      scannerFlags: ['MACD Bullish Cross'],
    },
  ]);

  assert.equal(payload.coinDetails.length, 2);
  const btc = payload.coinDetails.find((c) => c.symbol === 'BTC');
  assert.ok(btc);
  assert.equal(btc.predictions.length, 1);
  assert.equal(btc.predictions[0].predictedPrice, 96200);

  const csvFull = formatDetailedGoalAccuracyCsv(payload, { longOnlyMode: false });
  assert.ok(csvFull.includes('01 ALL COINS GOAL ACCURACY & LIVE MARKET SCORECARD'));
  assert.ok(csvFull.includes('02 ALL COINS MARKET PREDICTIONS & TRADE PLANS'));
  assert.ok(csvFull.includes('03 VERIFIED BULL & BEAR CALL OUTCOMES LEDGER'));
  assert.ok(csvFull.includes('BTC'));
  assert.ok(csvFull.includes('96200'));

  const longOnlyPrepared = prepareDetailedGoalAccuracyExport(payload, { longOnlyMode: true });
  assert.equal(longOnlyPrepared.calls.length, 1);
  assert.equal(longOnlyPrepared.calls[0].direction, 'bullish');

  const md = formatDetailedGoalAccuracyMarkdown(payload, { longOnlyMode: true });
  assert.ok(md.includes('## 01 All Coins Goal Accuracy & Live Market Scorecard'));
  assert.ok(md.includes('## 02 All Coins Market Predictions & Trade Plans'));
  assert.ok(md.includes('## 03 Verified Bull & Bear Call Outcomes Ledger'));
  assert.ok(md.includes('## 04 Individual Coin Details & Multi-Horizon Market Predictions'));
  assert.ok(md.includes('Bitcoin (BTC/USDT)'));
  assert.ok(md.includes('Short Signals OFF'));
  assert.ok(md.includes('96,200') || md.includes('96200'));

  const shortMd = formatBullBearAccuracyAsMarkdown(sampleReport, sampleReport.calls, { longOnlyMode: true });
  assert.ok(shortMd.includes('Goal Accuracy Short Report'));
  assert.ok(shortMd.includes('Top Coins Accuracy Snapshot'));
  assert.ok(shortMd.includes('Short Signals'));
  assert.ok(shortMd.includes('BTC/USDT'));
  assert.ok(!shortMd.includes('SOL/USDT | BEARISH'));
});

test('Time-Travel Replay is strictly zero-hindsight and Historical Analog Matcher + Squeeze series execute causally', async () => {
  const { computeBarSqueezeSeries, computeReplaySnapshot, findHistoricalAnalogs } = await import(
    '../src/utils/quantReplayEngine.ts'
  );

  const baseCandles = buildSyntheticTestCandles(220);
  const cutoff = 140;

  // Mutate candles strictly AFTER cutoff to ensure zero hindsight leakage
  const alteredFutureCandles = baseCandles.map((c, idx) =>
    idx > cutoff
      ? { ...c, open: c.open * 3, high: c.high * 3, low: c.low * 3, close: c.close * 3, volume: c.volume * 5 }
      : c
  );

  const snapBase = computeReplaySnapshot({
    candles: baseCandles,
    replayIndex: cutoff,
    timeframe: '1h',
    symbol: 'BTC',
  });
  const snapAltered = computeReplaySnapshot({
    candles: alteredFutureCandles,
    replayIndex: cutoff,
    timeframe: '1h',
    symbol: 'BTC',
  });

  assert.ok(snapBase && snapAltered);
  assert.equal(snapBase.signal.score, snapAltered.signal.score);
  assert.equal(snapBase.forecast24h?.predictedPrice, snapAltered.forecast24h?.predictedPrice);
  assert.equal(snapBase.smc.currentBias, snapAltered.smc.currentBias);
  assert.ok(snapBase.realizedOutcome !== null);

  const squeeze = computeBarSqueezeSeries(baseCandles);
  assert.equal(squeeze.length, baseCandles.length);
  assert.equal(typeof squeeze[cutoff].squeezed, 'boolean');

  const analogs = findHistoricalAnalogs(baseCandles, cutoff, 5);
  assert.ok(analogs !== null && analogs.matches.length > 0);
  for (const m of analogs.matches) {
    assert.ok(m.barIndex <= cutoff - 12);
    assert.ok(m.similarityPct > 0 && m.similarityPct <= 100);
  }
});

test('Swipe-to-navigate resolves adjacent menu tabs and respects distance, velocity, and axis thresholds', async () => {
  const { resolveAdjacentNavItem, evaluateSwipeCommit } = await import(
    '../src/hooks/useSwipeNavigation.ts'
  );

  const items = [
    { id: 'overview', label: 'Overview' },
    { id: 'explorer', label: 'Live Explorer' },
    { id: 'bullbear', label: 'Bull / Bear Radar' },
  ];

  assert.equal(resolveAdjacentNavItem(items, 'overview', 'prev'), null);
  assert.deepEqual(resolveAdjacentNavItem(items, 'overview', 'next'), {
    id: 'explorer',
    label: 'Live Explorer',
  });
  assert.deepEqual(resolveAdjacentNavItem(items, 'explorer', 'prev'), {
    id: 'overview',
    label: 'Overview',
  });
  assert.deepEqual(resolveAdjacentNavItem(items, 'explorer', 'next'), {
    id: 'bullbear',
    label: 'Bull / Bear Radar',
  });
  assert.equal(resolveAdjacentNavItem(items, 'bullbear', 'next'), null);

  // Swipe left (dx < 0) advances to next tab when horizontal & past threshold
  assert.equal(evaluateSwipeCommit({ dx: -95, dy: 12, elapsedMs: 280 }), 'next');
  // Swipe right (dx > 0) returns to previous tab when horizontal & fast flick
  assert.equal(evaluateSwipeCommit({ dx: 48, dy: 8, elapsedMs: 80 }), 'prev');
  // Diagonal / mostly vertical scroll must NOT trigger tab switch
  assert.equal(evaluateSwipeCommit({ dx: -80, dy: 70, elapsedMs: 200 }), null);
  // Short slow nudge must NOT trigger tab switch
  assert.equal(evaluateSwipeCommit({ dx: -30, dy: 4, elapsedMs: 300 }), null);
});

test('US Equities forecasting scales horizons by 6.5 trading hrs, triggers earnings Edge Gate, and scores equity signals', async () => {
  const { computeStockSignal } = await import('../server/quant/signals.ts');
  const { sanitizeStockTicker, getUsMarketSessionInfo } = await import(
    '../server/providers/stockData.ts'
  );

  assert.equal(sanitizeStockTicker('nvda'), 'NVDA');
  assert.equal(sanitizeStockTicker('^vix'), '^VIX');
  assert.equal(sanitizeStockTicker('vod.l'), 'VOD.L');
  assert.equal(sanitizeStockTicker('brk-b'), 'BRK-B');
  assert.equal(sanitizeStockTicker('BAD;DROP TABLE'), null);

  const session = getUsMarketSessionInfo();
  assert.ok(['PRE_MARKET', 'REGULAR_OPEN', 'AFTER_HOURS', 'CLOSED'].includes(session.state));

  const stockCandles = buildSyntheticTestCandles(240).map((c) => ({
    ...c,
    open: c.open / 400,
    high: c.high / 400,
    low: c.low / 400,
    close: c.close / 400,
  }));
  const spyCandles = buildSyntheticTestCandles(240).map((c) => ({
    ...c,
    open: c.open / 90,
    high: c.high / 90,
    low: c.low / 90,
    close: c.close / 90,
  }));

  // 1) Normal equity run without imminent earnings
  const normalRes = generateMultiHorizonForecasts(stockCandles, 0.3, ['24h', '7d'], {
    marketType: 'stock',
    spyCandles,
    sectorCandles: spyCandles,
    optionsAtmIvPct: 42,
    overnightGapPct: 1.6,
    relativeVolume: 2.1,
    shortFloatPct: 14.5,
    lastEpsSurprisePct: 8.2,
    vixLevel: 16.5,
    analystUpsidePct: 18,
    daysToEarnings: 25,
  });

  assert.equal(normalRes.forecasts.length, 2);
  const fc24 = normalRes.forecasts.find((f) => f.horizon === '24h')!;
  const fc7d = normalRes.forecasts.find((f) => f.horizon === '7d')!;
  assert.ok(fc24.lowerBound <= fc24.predictedPrice && fc24.predictedPrice <= fc24.upperBound);
  assert.ok(fc7d.confidence <= 95 && fc24.confidence >= 25);

  // 2) Binary earnings event risk gate triggers suppression when daysToEarnings <= 2
  const earningsRes = generateMultiHorizonForecasts(stockCandles, 0.3, ['24h'], {
    marketType: 'stock',
    spyCandles,
    optionsAtmIvPct: 68,
    daysToEarnings: 1,
  });
  const earn24 = earningsRes.forecasts[0];
  assert.equal(earn24.edgeGate?.allowed, false);
  assert.ok(earn24.edgeGate?.reason.toLowerCase().includes('earnings'));

  // 3) Stock deterministic signal scorer emits bounded score and equity drivers
  const ind = calculateTechnicalIndicators(stockCandles, '1h');
  const smc = analyzeSmartMoneyConcepts(stockCandles);
  const stockSig = computeStockSignal({
    symbol: 'NVDA',
    indicators: ind,
    smc,
    forecast24h: fc24,
    optionsFlow: {
      available: true,
      nearestExpiration: '2026-12-18',
      putCallVolumeRatio: 0.62,
      putCallOiRatio: 0.71,
      totalCallVolume: 48000,
      totalPutVolume: 29760,
      totalCallOi: 120000,
      totalPutOi: 85200,
      atmImpliedVolPct: 42,
      expectedMove1dPct: 2.1,
      expectedMove7dPct: 5.5,
      maxPainStrike: 130,
      callWallStrike: 145,
      putWallStrike: 120,
      optionsBias: 'Call-Heavy / Bullish',
    },
    fundamentals: {
      sector: 'Semiconductors',
      industry: 'Semiconductors',
      marketCap: 3.1e12,
      peRatio: 45,
      forwardPe: 32,
      pegRatio: 1.4,
      priceToBook: 28,
      evToEbitda: 34,
      epsTrailing: 2.9,
      epsForward: 4.1,
      revenueGrowthPct: 62,
      earningsGrowthPct: 55,
      profitMarginPct: 54,
      freeCashFlow: 6.2e10,
      dividendYieldPct: 0.03,
      exDividendDate: null,
      shortPercentOfFloat: 12.5,
      shortRatioDays: 2.1,
      beta: 1.65,
      fiftyTwoWeekHigh: 150,
      fiftyTwoWeekLow: 90,
      analystTargetMean: 160,
      analystTargetHigh: 190,
      analystTargetLow: 120,
      analystUpsidePct: 18,
      analystRecommendation: 'strong_buy',
      analystCount: 44,
      nextEarningsDate: '2026-12-20',
      daysToEarnings: 25,
      lastEpsSurprisePct: 8.2,
    },
    sessionInfo: {
      state: 'REGULAR_OPEN',
      label: 'Market Open (NY)',
      exchangeTimezone: 'America/New_York',
      isRegularHours: true,
      preMarketPrice: null,
      preMarketChangePct: null,
      postMarketPrice: null,
      postMarketChangePct: null,
      overnightGapPct: 1.6,
      relativeVolume: 2.1,
      previousClose: 128.5,
    },
    vixLevel: 16.5,
  });

  assert.ok(stockSig.score >= -100 && stockSig.score <= 100);
  assert.ok(stockSig.reasoning.length > 0);
});

test('Canonical horizonCandles keep forecasts identical regardless of selected chart timeframe', () => {
  const c15 = buildSyntheticTestCandles(240).map((c, idx) => ({
    ...c,
    timestamp: 1_700_000_000_000 + idx * 900_000,
  }));
  const c1h = buildSyntheticTestCandles(240);
  const c4h = buildSyntheticTestCandles(200).map((c, idx) => ({
    ...c,
    timestamp: 1_700_000_000_000 + idx * 14_400_000,
  }));
  const c1d = buildSyntheticTestCandles(160).map((c, idx) => ({
    ...c,
    timestamp: 1_700_000_000_000 + idx * 86_400_000,
  }));

  const canonical = {
    horizonCandles: {
      candles15m: c15,
      candles1h: c1h,
      candles4h: c4h,
      candles1d: c1d,
    },
  };

  const resFrom1h = generateMultiHorizonForecasts(c1h, 0.2, ['15m', '1h', '4h', '24h', '7d'], canonical);
  const resFrom4h = generateMultiHorizonForecasts(c4h, 0.2, ['15m', '1h', '4h', '24h', '7d'], canonical);
  const resFrom15m = generateMultiHorizonForecasts(c15, 0.2, ['15m', '1h', '4h', '24h', '7d'], canonical);

  for (const h of ['15m', '1h', '4h', '24h', '7d'] as const) {
    const f1 = resFrom1h.forecasts.find((f) => f.horizon === h)!;
    const f4 = resFrom4h.forecasts.find((f) => f.horizon === h)!;
    const f15 = resFrom15m.forecasts.find((f) => f.horizon === h)!;
    assert.equal(f1.predictedPrice, f4.predictedPrice);
    assert.equal(f1.predictedPrice, f15.predictedPrice);
    assert.equal(f1.bullishProb, f4.bullishProb);
    assert.equal(f1.bearishProb, f15.bearishProb);
  }
});

test('Consensus Trade Plan produces aligned LONG/SHORT setups, gates HTF/LTF conflicts as WAIT, and formats Entry/TP1/TP2/SL', async () => {
  const { computeConsensusTradePlan } = await import('../server/quant/consensus.ts');
  const candles = buildSyntheticTestCandles(220);
  const currentPrice = candles[candles.length - 1].close;
  const ind = calculateTechnicalIndicators(candles, '1h');
  const smc = analyzeSmartMoneyConcepts(candles);
  const fc = generateMultiHorizonForecasts(candles, 0.2, ['24h']).forecasts[0];

  const sigBull = computeDeterministicSignal({
    indicators: ind,
    smc,
    forecast24h: fc,
    derivatives: null,
    fearGreedValue: 62,
  });

  const alignedBull = computeConsensusTradePlan({
    symbol: 'BTC',
    currentPrice,
    signal: { ...sigBull, score: 42, label: 'Buy' },
    multiTimeframeConfluence: [
      { timeframe: '15m', trend: 'Bullish', rsi14: 58, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.97, nearestResistance: currentPrice * 1.03 },
      { timeframe: '1h', trend: 'Bullish', rsi14: 60, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.96, nearestResistance: currentPrice * 1.04 },
      { timeframe: '2h', trend: 'Bullish', rsi14: 61, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.95, nearestResistance: currentPrice * 1.05 },
      { timeframe: '4h', trend: 'Bullish', rsi14: 62, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.94, nearestResistance: currentPrice * 1.06 },
      { timeframe: '6h', trend: 'Bullish', rsi14: 60, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.94, nearestResistance: currentPrice * 1.06 },
      { timeframe: '1d', trend: 'Bullish', rsi14: 59, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.92, nearestResistance: currentPrice * 1.08 },
    ],
    indicators: ind,
    smc,
    forecast24h: fc,
  });

  assert.equal(alignedBull.action, 'LONG');
  assert.ok(alignedBull.stopLoss < alignedBull.entryPrice);
  assert.ok(alignedBull.entryPrice < alignedBull.takeProfit1);
  assert.ok(alignedBull.takeProfit1 < alignedBull.takeProfit2);
  assert.ok(alignedBull.formattedSummary.includes('Entry :'));
  assert.ok(alignedBull.formattedSummary.includes('Tp 1  :'));
  assert.ok(alignedBull.formattedSummary.includes('Tp 2  :'));
  assert.ok(alignedBull.formattedSummary.includes('SL    :'));

  const alignedBear = computeConsensusTradePlan({
    symbol: 'BTC',
    currentPrice,
    signal: { ...sigBull, score: -45, label: 'Sell' },
    multiTimeframeConfluence: [
      { timeframe: '15m', trend: 'Bearish', rsi14: 40, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.96, nearestResistance: currentPrice * 1.02 },
      { timeframe: '1h', trend: 'Bearish', rsi14: 38, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.95, nearestResistance: currentPrice * 1.03 },
      { timeframe: '2h', trend: 'Bearish', rsi14: 39, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.94, nearestResistance: currentPrice * 1.04 },
      { timeframe: '4h', trend: 'Bearish', rsi14: 41, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.92, nearestResistance: currentPrice * 1.05 },
      { timeframe: '6h', trend: 'Bearish', rsi14: 42, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.91, nearestResistance: currentPrice * 1.05 },
      { timeframe: '1d', trend: 'Bearish', rsi14: 43, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.90, nearestResistance: currentPrice * 1.07 },
    ],
    indicators: ind,
    smc,
    forecast24h: fc,
  });

  assert.equal(alignedBear.action, 'SHORT');
  assert.ok(alignedBear.stopLoss > alignedBear.entryPrice);
  assert.ok(alignedBear.entryPrice > alignedBear.takeProfit1);
  assert.ok(alignedBear.takeProfit1 > alignedBear.takeProfit2);

  const conflictUptrend = computeConsensusTradePlan({
    symbol: 'BTC',
    currentPrice,
    signal: { ...sigBull, score: 15, label: 'Neutral' },
    multiTimeframeConfluence: [
      { timeframe: '15m', trend: 'Bearish', rsi14: 41, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.97, nearestResistance: currentPrice * 1.02 },
      { timeframe: '1h', trend: 'Bearish', rsi14: 44, emaAlignment: 'bearish', supertrend: 'bearish', smcBias: 'bearish', nearestSupport: currentPrice * 0.96, nearestResistance: currentPrice * 1.03 },
      { timeframe: '2h', trend: 'Neutral', rsi14: 49, emaAlignment: 'mixed', supertrend: 'bearish', smcBias: 'ranging', nearestSupport: currentPrice * 0.95, nearestResistance: currentPrice * 1.04 },
      { timeframe: '4h', trend: 'Bullish', rsi14: 58, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.94, nearestResistance: currentPrice * 1.06 },
      { timeframe: '6h', trend: 'Bullish', rsi14: 60, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.93, nearestResistance: currentPrice * 1.07 },
      { timeframe: '1d', trend: 'Bullish', rsi14: 61, emaAlignment: 'bullish', supertrend: 'bullish', smcBias: 'bullish', nearestSupport: currentPrice * 0.91, nearestResistance: currentPrice * 1.09 },
    ],
    indicators: ind,
    smc,
    forecast24h: fc,
  });

  assert.equal(conflictUptrend.action, 'WAIT');
  assert.equal(conflictUptrend.alignmentStatus, 'pullback_uptrend');
});

test('AppTester role unlocks all trading/quant modules while remaining non-admin, and respects global Crypto/Stock kill-switches & member profile overrides', async () => {
  const { CANONICAL_FEATURES, FEATURE_KEYS } = await import('../src/types/access.ts');
  const { evaluateUserFeaturePermissions } = await import('../src/utils/accessEvaluator.ts');

  const buildPackages = () =>
    (['free', 'pro', 'vip'] as const).map((slug, idx) => {
      const featureMap = {} as Record<(typeof FEATURE_KEYS)[number], boolean>;
      for (const feat of CANONICAL_FEATURES) {
        featureMap[feat.key] = feat.defaultPackages[slug];
      }
      return {
        id: idx + 1,
        slug,
        name: slug.toUpperCase(),
        tagline: '',
        targetAudience: '',
        priceLabel: '',
        dailyAiLimit: slug === 'vip' ? 250 : slug === 'pro' ? 25 : 2,
        sortOrder: idx + 1,
        isActive: true,
        features: featureMap,
      };
    });

  const buildControls = (overrides: Partial<Record<(typeof FEATURE_KEYS)[number], 'everyone_on' | 'package_controlled' | 'global_off'>> = {}) =>
    CANONICAL_FEATURES.map((f) => ({
      id: f.sortOrder,
      key: f.key,
      label: f.label,
      description: f.description,
      category: f.category,
      globalMode: overrides[f.key] || 'package_controlled',
      sortOrder: f.sortOrder,
    }));

  const packages = buildPackages();

  // 1) AppTester on Free package gets ALL modules/suites except Admin privileges
  const testerRes = evaluateUserFeaturePermissions({
    rawRole: 'apptester',
    isSuspended: false,
    packageSlug: 'free',
    packages,
    controls: buildControls(),
    overrides: [],
  });
  assert.equal(testerRes.role, 'apptester');
  assert.equal(testerRes.isAdmin, false);
  assert.equal(testerRes.isAppTester, true);
  assert.ok(testerRes.dailyAiLimit >= 999);
  for (const k of FEATURE_KEYS) {
    assert.equal(testerRes.features[k].enabled, true, `AppTester should unlock ${k}`);
    assert.equal(testerRes.features[k].source, 'apptester');
  }

  // 2) Turning Stock Market Features OFF globally locks Stocks for members & AppTesters, while Admin stays unaffected
  const stockOffControls = buildControls({ stock_market_suite: 'global_off' });
  const testerStockOff = evaluateUserFeaturePermissions({
    rawRole: 'apptester',
    isSuspended: false,
    packageSlug: 'vip',
    packages,
    controls: stockOffControls,
    overrides: [],
  });
  assert.equal(testerStockOff.features.stock_market_suite.enabled, false);
  assert.equal(testerStockOff.features.stock_market_suite.source, 'global_off');
  assert.equal(testerStockOff.features.crypto_market_suite.enabled, true);

  const adminStockOff = evaluateUserFeaturePermissions({
    rawRole: 'admin',
    isSuspended: false,
    packageSlug: 'vip',
    packages,
    controls: stockOffControls,
    overrides: [],
  });
  assert.equal(adminStockOff.isAdmin, true);
  assert.equal(adminStockOff.features.stock_market_suite.enabled, true);
  assert.equal(adminStockOff.features.stock_market_suite.source, 'admin');

  // 3) Per-member profile switch can turn Crypto, Stocks, or Short Mode OFF for a specific AppTester or Member
  const memberRes = evaluateUserFeaturePermissions({
    rawRole: 'apptester',
    isSuspended: false,
    packageSlug: 'free',
    packages,
    controls: buildControls(),
    overrides: [
      { featureKey: 'crypto_market_suite', mode: 'deny' },
      { featureKey: 'short_signals_access', mode: 'deny' },
    ],
  });
  assert.equal(memberRes.features.crypto_market_suite.enabled, false);
  assert.equal(memberRes.features.crypto_market_suite.source, 'user_override_deny');
  assert.equal(memberRes.features.short_signals_access.enabled, false);
  assert.equal(memberRes.features.stock_market_suite.enabled, true);
});

test('Call Return % locks to Hit_Price & Entry_Price for LONG/SHORT, keeps PENDING calls null with % done, and preserves highest target rank', async () => {
  const {
    buildAnnouncementRef,
    calculateLockedCallReturnPct,
    getGoalStatusRank,
    isTargetAchievementStatus,
    resolveProgressToGoalPct,
  } = await import('../src/utils/callReturnMath.ts');

  // LONG / BUY: ((Hit_Price - Entry_Price) / Entry_Price) * 100
  assert.equal(calculateLockedCallReturnPct(100, 112.5, 'bullish'), 12.5);
  assert.equal(calculateLockedCallReturnPct(100, 95, 'LONG'), -5);

  // SHORT / SELL: ((Entry_Price - Hit_Price) / Entry_Price) * 100
  assert.equal(calculateLockedCallReturnPct(100, 88, 'bearish'), 12);
  assert.equal(calculateLockedCallReturnPct(100, 104.25, 'SHORT'), -4.25);
  assert.equal(calculateLockedCallReturnPct(0, 100, 'bullish'), null);

  // PENDING progress calculation toward TP1 without premature return calculation
  assert.equal(resolveProgressToGoalPct(100, 120, 110, 'bullish', 'PENDING'), 50);
  assert.equal(resolveProgressToGoalPct(100, 80, 90, 'bearish', 'PENDING'), 50);
  assert.equal(resolveProgressToGoalPct(100, 120, 105, 'bullish', 'GOAL_HIT'), 100);
  assert.equal(resolveProgressToGoalPct(100, 120, 105, 'bullish', 'STOP_HIT'), null);

  // Highest achieved target precedence
  assert.ok(getGoalStatusRank('STRETCH_GOAL_HIT') > getGoalStatusRank('GOAL_HIT'));
  assert.ok(getGoalStatusRank('GOAL_HIT') > getGoalStatusRank('DIR_CORRECT'));
  assert.ok(getGoalStatusRank('DIR_CORRECT') > getGoalStatusRank('STOP_HIT'));
  assert.ok(getGoalStatusRank('STOP_HIT') > getGoalStatusRank('PENDING'));
  assert.equal(isTargetAchievementStatus('GOAL_HIT'), true);
  assert.equal(isTargetAchievementStatus('STRETCH_GOAL_HIT'), true);
  assert.equal(isTargetAchievementStatus('PENDING'), false);

  const ref = buildAnnouncementRef('btc', '2026-12-14T10:15:00Z', 'radar-42');
  assert.equal(ref, 'QBX-BTC-20261214-R42');
});

test('7-Day Date-Based Tabulation Matrix formats 1-line Pending/Locked rows cleanly in CSV & Markdown without premature live returns', async () => {
  const {
    formatBullBearAccuracyAsCsv,
    formatDailyMatrixCellOneLine,
    formatDailyPredictionsCsv,
    formatDailyPredictionsMarkdown,
  } = await import('../src/utils/exportReport.ts');

  const matrix = {
    generatedAt: Date.now(),
    assetClass: 'crypto' as const,
    days: 2,
    dates: [
      {
        date: '2026-12-14',
        label: 'Today (Dec 14)',
        totalPredictions: 2,
        bullishCount: 1,
        bearishCount: 1,
        tp1Hits: 1,
        tp2Hits: 0,
        stopHits: 0,
        pendingCount: 1,
        accuracyPct: 100,
        avgLockedReturnPct: 4.5,
      },
      {
        date: '2026-12-13',
        label: 'Yesterday (Dec 13)',
        totalPredictions: 1,
        bullishCount: 1,
        bearishCount: 0,
        tp1Hits: 1,
        tp2Hits: 1,
        stopHits: 0,
        pendingCount: 0,
        accuracyPct: 100,
        avgLockedReturnPct: 8.2,
      },
    ],
    rows: [
      {
        symbol: 'BTC',
        pair: 'BTC/USDT',
        assetClass: 'crypto' as const,
        totalCalls: 2,
        gradedCalls: 1,
        goalHits: 1,
        avgReturnPct: 8.2,
        cellsByDate: {
          '2026-12-14': {
            date: '2026-12-14',
            direction: 'bullish' as const,
            horizon: '24h',
            entryPrice: 90000,
            predictedPrice: 94000,
            goalPrice: 94000,
            stretchGoalPrice: 97000,
            stopLossPrice: 88000,
            expectedChangePct: 4.44,
            probabilityScore: 76,
            status: 'PENDING' as const,
            settledPrice: null,
            returnPct: null,
            progressToGoalPct: 42.5,
            source: 'radar' as const,
            callCountForDay: 1,
            createdAt: '2026-12-14T02:00:00.000Z',
          },
          '2026-12-13': {
            date: '2026-12-13',
            direction: 'bullish' as const,
            horizon: '24h',
            entryPrice: 85000,
            predictedPrice: 88500,
            goalPrice: 88500,
            stretchGoalPrice: 91970,
            stopLossPrice: 83000,
            expectedChangePct: 4.12,
            probabilityScore: 81,
            status: 'STRETCH_GOAL_HIT' as const,
            settledPrice: 91970,
            returnPct: 8.2,
            progressToGoalPct: 100,
            source: 'radar' as const,
            callCountForDay: 1,
            createdAt: '2026-12-13T02:00:00.000Z',
          },
        },
      },
    ],
    ledger: [
      {
        id: 'radar-101',
        source: 'radar' as const,
        symbol: 'BTC',
        pair: 'BTC/USDT',
        direction: 'bullish' as const,
        horizon: '24h',
        probabilityScore: 76,
        signalLabel: 'Buy',
        signalScore: 55,
        reasons: ['Breakout'],
        entryPrice: 90000,
        goalPrice: 94000,
        stretchGoalPrice: 97000,
        stopLossPrice: 88000,
        expectedChangePct: 4.44,
        status: 'PENDING' as const,
        goalHit: null,
        stretchGoalHit: null,
        stopHit: null,
        directionCorrect: null,
        settledPrice: null,
        livePrice: 91700,
        peakPrice: null,
        returnPct: null,
        absErrorPct: null,
        progressToGoalPct: 42.5,
        announcementRef: 'QBX-BTC-20261214-R101',
        targetTimestamp: '2026-12-15T02:00:00.000Z',
        gradedAt: null,
        createdAt: '2026-12-14T02:00:00.000Z',
      },
    ],
  };

  const pendingCellStr = formatDailyMatrixCellOneLine(matrix.rows[0].cellsByDate['2026-12-14']);
  assert.ok(pendingCellStr.includes('Pending'));
  assert.ok(pendingCellStr.includes('42.5% done'));

  const tp2CellStr = formatDailyMatrixCellOneLine(matrix.rows[0].cellsByDate['2026-12-13']);
  assert.ok(tp2CellStr.includes('TP2'));
  assert.ok(tp2CellStr.includes('+8.20%'));

  const matrixCsv = formatDailyPredictionsCsv(matrix);
  assert.ok(matrixCsv.startsWith('\uFEFFAsset,Pair'));
  assert.ok(matrixCsv.includes('Pending'));
  assert.ok(matrixCsv.includes('TP2 +8.20%'));

  const matrixMd = formatDailyPredictionsMarkdown(matrix);
  assert.ok(matrixMd.includes('Today (Dec 14)'));
  assert.ok(matrixMd.includes('Yesterday (Dec 13)'));

  const callCsv = formatBullBearAccuracyAsCsv(matrix.ledger);
  assert.ok(callCsv.includes('Pending'));
});

test('Advanced ML Suite: HMM Regime, HAR-RV+GARCH, Quantile GBM, VPIN Breakout/Fakeout, Cross-Sectional Ranker, Equity Models, and Isotonic PAVA execute deterministically', async () => {
  const {
    applyIsotonicProbability,
    computeCrossSectionalRanker,
    computeHorizonModelPrunedWeights,
    computeStockGapPeadModel,
    computeStockIdiosyncraticFactor,
    computeStockOptionsSkewGex,
    detectHmmMarketRegime,
    estimateKalmanOuMeanReversion,
    fitIsotonicCalibrationPava,
    forecastHarRvGarchVolatility,
    scoreMicrostructureBreakout,
    trainQuantileGbmBounds,
  } = await import('../server/quant/advancedMlModels.ts');

  const trendCandles = buildSyntheticTestCandles(120);
  const breakoutCandles = trendCandles.map((c, idx) =>
    idx > 95
      ? {
          ...c,
          open: c.open * (1 + (idx - 95) * 0.012),
          high: c.high * (1 + (idx - 95) * 0.015),
          low: c.low * (1 + (idx - 95) * 0.01),
          close:
            idx === trendCandles.length - 1
              ? c.high * (1 + (idx - 95) * 0.0165)
              : c.close * (1 + (idx - 95) * 0.014),
        }
      : c
  );
  const hmmBreak = detectHmmMarketRegime({ candles: breakoutCandles, fundingRatePct: 0.01, oiDeltaPct: 1.5 });
  assert.ok(['breakout', 'accumulation', 'chop', 'flush'].includes(hmmBreak.state));
  assert.ok(hmmBreak.persistencePct >= 25 && hmmBreak.persistencePct <= 100);
  const probSum =
    hmmBreak.probabilities.accumulation +
    hmmBreak.probabilities.breakout +
    hmmBreak.probabilities.chop +
    hmmBreak.probabilities.flush;
  assert.ok(Math.abs(probSum - 1) < 0.01);

  const flushCandles = trendCandles.map((c, idx) =>
    idx > 100
      ? {
          ...c,
          open: c.open * (1 - (idx - 100) * 0.025),
          high: c.high * (1 - (idx - 100) * 0.02),
          low: c.low * (1 - (idx - 100) * 0.03),
          close: c.close * (1 - (idx - 100) * 0.028),
        }
      : c
  );
  const hmmFlush = detectHmmMarketRegime({ candles: flushCandles, fundingRatePct: 0.06, oiDeltaPct: -4.2 });
  assert.equal(hmmFlush.state, 'flush');

  // HAR-RV + GARCH
  const har = forecastHarRvGarchVolatility({
    candles: breakoutCandles,
    barsInHorizon: 24,
    baselineSigmaPerBar: 0.01,
  });
  assert.ok(har.horizonVol > 0.0022);
  assert.ok(har.harRvGarchVolPct > 0);
  assert.ok(har.garchPersistence > 0.9 && har.garchPersistence < 1.0);

  // Quantile GBM (Q10 < Q50 < Q90 monotonicity)
  const qSamples = Array.from({ length: 30 }, (_, i) => ({
    x: [Math.sin(i * 0.3), Math.cos(i * 0.2), i % 3 === 0 ? 1 : -1, (i - 15) / 15],
    y: Math.sin(i * 0.3) * 0.9 + ((i % 5) - 2) * 0.35,
    weight: 1,
  }));
  const qBounds = trainQuantileGbmBounds(qSamples, [0.5, 0.2, 1, 0.4], 0.02);
  assert.ok(qBounds.q10Return < qBounds.q50Return);
  assert.ok(qBounds.q50Return < qBounds.q90Return);
  assert.ok(qBounds.skewRatio >= 0.45 && qBounds.skewRatio <= 2.2);

  // VPIN Fakeout vs Clean Breakout
  const vpinFake = scoreMicrostructureBreakout({
    candles: breakoutCandles,
    cvdDivergence: 'bearish',
    liveCvdImbalancePct: -32,
  });
  assert.equal(vpinFake.verdict, 'fakeout_risk');
  assert.ok(vpinFake.tiltAdjustment < 0);

  const vpinClean = scoreMicrostructureBreakout({
    candles: breakoutCandles,
    cvdDivergence: 'bullish',
    liveCvdImbalancePct: 34,
    oiChange1hPct: 2.5,
    venueLeadBps: 6,
  });
  assert.equal(vpinClean.verdict, 'clean_breakout');
  assert.ok(vpinClean.tiltAdjustment > 0);

  // Cross-Sectional Ranker vs Benchmark
  const strongAlt = trendCandles.map((c, idx) => ({
    ...c,
    close: c.close * (1 + idx * 0.005),
  }));
  const weakAlt = trendCandles.map((c, idx) => ({
    ...c,
    close: c.close * Math.max(0.2, 1 - idx * 0.004),
  }));
  const ranks = computeCrossSectionalRanker(
    [
      { symbol: 'SOL', candles: strongAlt },
      { symbol: 'DOGE', candles: weakAlt },
    ],
    trendCandles,
    24
  );
  assert.ok((ranks.get('SOL')?.rankScorePct ?? 0) > (ranks.get('DOGE')?.rankScorePct ?? 100));

  // Equity Models: Idiosyncratic 2-Factor, Kalman-OU, Options GEX, Gap-PEAD
  const idio = computeStockIdiosyncraticFactor({
    stockCandles: strongAlt,
    spyCandles: trendCandles,
    sectorCandles: trendCandles,
  });
  assert.ok(idio.alphaIdioPct > 0);
  assert.ok(idio.betaSpy >= 0.2 && idio.betaSpy <= 2.4);

  const kalman = estimateKalmanOuMeanReversion({
    stockCandles: trendCandles,
    sectorCandles: trendCandles,
    barHours: 1,
  });
  assert.ok(Number.isFinite(kalman.zScore));

  const optGex = computeStockOptionsSkewGex({
    optionsAtmIvPct: 38,
    optionsPutCallRatio: 0.48,
    vixLevel: 16,
    horizonHours: 6.5,
  });
  assert.equal(optGex.regime, 'gamma_expansion');
  assert.ok(optGex.expectedMovePct != null && optGex.expectedMovePct > 0);

  const gapPead = computeStockGapPeadModel({
    overnightGapPct: 2.4,
    relativeVolume: 1.9,
    lastEpsSurprisePct: 9.5,
    daysToEarnings: 35,
    vixLevel: 17,
  });
  assert.equal(gapPead.gapVerdict, 'continuation');
  assert.ok(gapPead.combinedTilt > 0);

  // Isotonic PAVA calibration monotonicity & Per-Horizon model pruning weights
  const isoSamples = [
    { predProb: 0.2, outcome: 0 },
    { predProb: 0.25, outcome: 1 },
    { predProb: 0.3, outcome: 0 },
    { predProb: 0.4, outcome: 0 },
    { predProb: 0.45, outcome: 0 },
    { predProb: 0.55, outcome: 1 },
    { predProb: 0.6, outcome: 0 },
    { predProb: 0.7, outcome: 1 },
    { predProb: 0.75, outcome: 1 },
    { predProb: 0.85, outcome: 1 },
    { predProb: 0.9, outcome: 1 },
    { predProb: 0.95, outcome: 1 },
  ];
  const bins = fitIsotonicCalibrationPava(isoSamples);
  assert.ok(bins.length >= 2);
  for (let i = 1; i < bins.length; i++) {
    assert.ok(bins[i].calibratedProb >= bins[i - 1].calibratedProb);
  }
  assert.ok(applyIsotonicProbability(0.88, bins) >= applyIsotonicProbability(0.22, bins));

  const pruned = computeHorizonModelPrunedWeights({
    '24h': { accPct: 65, samples: 16, stopRatePct: 18 },
    '15m': { accPct: 43, samples: 14, stopRatePct: 38 },
  });
  assert.ok(pruned['24h']['LightGBM-GBDT'] > pruned['15m']['LightGBM-GBDT']);
  assert.ok(pruned['15m']['ARIMA'] > pruned['24h']['ARIMA']);

  // End-to-end integration check on generateMultiHorizonForecasts emitting advancedMl
  const fcRes = generateMultiHorizonForecasts(breakoutCandles, 0.35, ['24h'], {
    btcCandles: trendCandles,
    crossSectionalRankPct: 82,
    isotonicBins: bins,
    horizonModelWeights: pruned,
  });
  const f24 = fcRes.forecasts[0];
  assert.ok(f24.advancedMl);
  assert.equal(f24.advancedMl.crossSectionalRankPct, 82);
  assert.equal(f24.advancedMl.isotonicApplied, true);
  assert.ok(f24.advancedMl.quantileQ10Price < f24.advancedMl.quantileQ90Price);
});

test('Crypto Next-Tier ML Suite: Lead-Lag VAR-X Spillover, Liquidation Term-Structure, TCN-Seq, and Spread/Depth Execution Filter run cleanly', async () => {
  const {
    computeCryptoLeadLagSpillover,
    computeCryptoLiquidationTermModel,
    evaluateCryptoExecutionFilter,
    extractTemporalSequenceSignals,
    trainTemporalSequenceEncoder,
  } = await import('../server/quant/advancedMlModels.ts');

  const btcCandles = buildSyntheticTestCandles(100).map((c, idx) =>
    idx >= 85
      ? {
          ...c,
          open: c.open * (1 + (idx - 84) * 0.008),
          high: c.high * (1 + (idx - 84) * 0.01),
          low: c.low * (1 + (idx - 84) * 0.007),
          close: c.close * (1 + (idx - 84) * 0.009),
        }
      : c
  );
  // ETH surging slightly ahead of BTC at the tail -> ETH/Alt rotation
  const ethCandles = btcCandles.map((c, idx) =>
    idx >= 88
      ? {
          ...c,
          close: c.close * (1 + (idx - 87) * 0.004),
        }
      : c
  );
  // Alt lagging BTC impulse by 1 bar
  const altCandles = btcCandles.map((c, idx) => ({
    ...c,
    close: idx >= 2 ? btcCandles[idx - 1].close * 0.02 : c.close * 0.02,
    high: idx >= 2 ? btcCandles[idx - 1].high * 0.02 : c.high * 0.02,
    low: idx >= 2 ? btcCandles[idx - 1].low * 0.02 : c.low * 0.02,
    open: idx >= 2 ? btcCandles[idx - 1].open * 0.02 : c.open * 0.02,
  }));

  const spillover = computeCryptoLeadLagSpillover({
    candles: altCandles,
    btcCandles,
    ethCandles,
    btcDominancePct: 54.2,
    marketBreadthScore: 0.45,
  });
  assert.ok(['btc_lead_up', 'eth_alt_rotation', 'decoupled_alpha', 'neutral'].includes(spillover.regime));
  assert.ok(spillover.leadLagLagBars >= 1 && spillover.leadLagLagBars <= 6);
  assert.ok(spillover.spilloverTilt > 0);
  assert.ok(spillover.ethBtcRotationPct > 0);

  // Backwardation Short Squeeze vs Steep Contango Flush
  const squeezeTerm = computeCryptoLiquidationTermModel({
    currentPrice: altCandles[altCandles.length - 1].close,
    candles: altCandles,
    fundingRatePct: -0.032,
    crossExchangeFundingMeanPct: -0.028,
    basisVelocityPct: -0.02,
    basisHistory: [{ timestamp: Date.now() - 3600_000, basisPct: -0.04 }],
    longShortRatio: 0.72,
    liquidationSweep: { status: 'magnet_above', magnetPrice: altCandles[altCandles.length - 1].close * 1.022 },
    optionsSkewBias: 'call_heavy',
  });
  assert.equal(squeezeTerm.termStructureState, 'backwardation_squeeze');
  assert.ok(squeezeTerm.squeezeBiasTilt > 0);
  assert.ok(squeezeTerm.slMagnetMultiplier > 1.0);

  const flushTerm = computeCryptoLiquidationTermModel({
    currentPrice: altCandles[altCandles.length - 1].close,
    candles: altCandles,
    fundingRatePct: 0.055,
    crossExchangeFundingMeanPct: 0.052,
    basisVelocityPct: 0.035,
    basisHistory: [{ timestamp: Date.now() - 3600_000, basisPct: 0.12 }],
    openInterestHistory: [
      { timestamp: Date.now() - 8 * 3600_000, openInterestUsd: 100_000_000 },
      { timestamp: Date.now() - 3600_000, openInterestUsd: 109_000_000 },
    ],
    longShortRatio: 1.55,
    optionsSkewBias: 'put_heavy',
  });
  assert.equal(flushTerm.termStructureState, 'steep_contango_flush');
  assert.ok(flushTerm.crowdingIndexPct > 25);
  assert.ok(flushTerm.squeezeBiasTilt < 0);

  // TCN-Seq temporal convolution features + online learner
  const seq = extractTemporalSequenceSignals(btcCandles, btcCandles.length - 1, 0.55);
  assert.ok(Number.isFinite(seq.tcnMicroImpulse));
  assert.ok(Number.isFinite(seq.tcnSwingWave));
  assert.ok(Number.isFinite(seq.tcnMacroRegime));
  const tcnTrain = Array.from({ length: 24 }, (_, i) => ({
    x: [Math.sin(i * 0.2), Math.cos(i * 0.2), 0.1, 0.05, 0.3, 0.2, 0.5, 0.4, 0.3, 0.2],
    y: Math.sin(i * 0.2) * 0.6 + 0.15,
    weight: 1,
  }));
  const tcnPred = trainTemporalSequenceEncoder(tcnTrain, [0.4, 0.2, 0.1, 0.05, 0.5, 0.3, 0.6, 0.5, 0.4, 0.3]);
  assert.ok(Number.isFinite(tcnPred) && Math.abs(tcnPred) <= 3.2);

  // Execution Filter: thin margin blocked on 1h vs deep book optimal on 24h
  const blockedExec = evaluateCryptoExecutionFilter({
    expectedMovePct: 0.28,
    horizonHours: 1,
    orderBook: { spreadBps: 18, bidDepthUsd: 12_000, askDepthUsd: 10_000 },
  });
  assert.equal(blockedExec.verdict, 'cost_blocked');
  assert.ok(blockedExec.roundTripCostBps > 25);

  const optimalExec = evaluateCryptoExecutionFilter({
    expectedMovePct: 3.4,
    horizonHours: 24,
    orderBook: { spreadBps: 1.8, bidDepthUsd: 450_000, askDepthUsd: 420_000 },
  });
  assert.equal(optimalExec.verdict, 'optimal');
  assert.ok(optimalExec.netExpectedEdgePct > 2.5);

  // End-to-end check inside generateMultiHorizonForecasts
  const fcCrypto = generateMultiHorizonForecasts(altCandles, 0.35, ['1h', '24h'], {
    btcCandles,
    ethCandles,
    btcDominancePct: 54.2,
    marketBreadthScore: 0.45,
    fundingRatePct: -0.025,
    basisHistory: [{ timestamp: Date.now() - 3600_000, basisPct: -0.03 }],
    orderBook: {
      spreadBps: 2.2,
      bidDepthUsd: 350_000,
      askDepthUsd: 340_000,
      topBids: [{ price: altCandles[altCandles.length - 1].close * 0.995, quantity: 1000, totalUsd: 80_000 }],
      topAsks: [{ price: altCandles[altCandles.length - 1].close * 1.005, quantity: 1000, totalUsd: 80_000 }],
    },
  });
  const f24Crypto = fcCrypto.forecasts.find((f) => f.horizon === '24h');
  assert.ok(f24Crypto);
  assert.ok(f24Crypto.modelBreakdown.some((m) => m.model === 'TCN-Seq'));
  assert.ok(f24Crypto.advancedMl?.leadLagRegime);
  assert.equal(f24Crypto.advancedMl?.termStructureState, 'backwardation_squeeze');
  assert.ok(f24Crypto.advancedMl?.tcnSeqExpectedPct != null);
  assert.ok(f24Crypto.advancedMl?.executionVerdict);
});

test('Crypto Next-Tier ML Suite: Lead-Lag VAR-X Spillover, Liquidation Term-Structure, TCN-Seq, and Spread/Depth Execution Filter run cleanly', async () => {
  const {
    computeCryptoLeadLagSpillover,
    computeCryptoLiquidationTermModel,
    evaluateCryptoExecutionFilter,
    extractTemporalSequenceSignals,
    trainTemporalSequenceEncoder,
  } = await import('../server/quant/advancedMlModels.ts');

  const btcCandles = buildSyntheticTestCandles(100).map((c, idx) =>
    idx >= 85
      ? {
          ...c,
          open: c.open * (1 + (idx - 84) * 0.008),
          high: c.high * (1 + (idx - 84) * 0.01),
          low: c.low * (1 + (idx - 84) * 0.007),
          close: c.close * (1 + (idx - 84) * 0.009),
        }
      : c
  );
  // ETH surging slightly ahead of BTC at the tail -> ETH/Alt rotation
  const ethCandles = btcCandles.map((c, idx) =>
    idx >= 88
      ? {
          ...c,
          close: c.close * (1 + (idx - 87) * 0.004),
        }
      : c
  );
  // Alt lagging BTC impulse by 1 bar
  const altCandles = btcCandles.map((c, idx) => ({
    ...c,
    close: idx >= 2 ? btcCandles[idx - 1].close * 0.02 : c.close * 0.02,
    high: idx >= 2 ? btcCandles[idx - 1].high * 0.02 : c.high * 0.02,
    low: idx >= 2 ? btcCandles[idx - 1].low * 0.02 : c.low * 0.02,
    open: idx >= 2 ? btcCandles[idx - 1].open * 0.02 : c.open * 0.02,
  }));

  const spillover = computeCryptoLeadLagSpillover({
    candles: altCandles,
    btcCandles,
    ethCandles,
    btcDominancePct: 54.2,
    marketBreadthScore: 0.45,
  });
  assert.ok(['btc_lead_up', 'eth_alt_rotation', 'decoupled_alpha', 'neutral'].includes(spillover.regime));
  assert.ok(spillover.leadLagLagBars >= 1 && spillover.leadLagLagBars <= 6);
  assert.ok(spillover.spilloverTilt > 0);
  assert.ok(spillover.ethBtcRotationPct > 0);

  // Backwardation Short Squeeze vs Steep Contango Flush
  const squeezeTerm = computeCryptoLiquidationTermModel({
    currentPrice: altCandles[altCandles.length - 1].close,
    candles: altCandles,
    fundingRatePct: -0.032,
    crossExchangeFundingMeanPct: -0.028,
    basisVelocityPct: -0.02,
    basisHistory: [{ timestamp: Date.now() - 3600_000, basisPct: -0.04 }],
    longShortRatio: 0.72,
    liquidationSweep: { status: 'magnet_above', magnetPrice: altCandles[altCandles.length - 1].close * 1.022 },
    optionsSkewBias: 'call_heavy',
  });
  assert.equal(squeezeTerm.termStructureState, 'backwardation_squeeze');
  assert.ok(squeezeTerm.squeezeBiasTilt > 0);
  assert.ok(squeezeTerm.slMagnetMultiplier > 1.0);

  const flushTerm = computeCryptoLiquidationTermModel({
    currentPrice: altCandles[altCandles.length - 1].close,
    candles: altCandles,
    fundingRatePct: 0.055,
    crossExchangeFundingMeanPct: 0.052,
    basisVelocityPct: 0.035,
    basisHistory: [{ timestamp: Date.now() - 3600_000, basisPct: 0.12 }],
    openInterestHistory: [
      { timestamp: Date.now() - 8 * 3600_000, openInterestUsd: 100_000_000 },
      { timestamp: Date.now() - 3600_000, openInterestUsd: 109_000_000 },
    ],
    longShortRatio: 1.55,
    optionsSkewBias: 'put_heavy',
  });
  assert.equal(flushTerm.termStructureState, 'steep_contango_flush');
  assert.ok(flushTerm.crowdingIndexPct > 25);
  assert.ok(flushTerm.squeezeBiasTilt < 0);

  // TCN-Seq temporal convolution features + online learner
  const seq = extractTemporalSequenceSignals(btcCandles, btcCandles.length - 1, 0.55);
  assert.ok(Number.isFinite(seq.tcnMicroImpulse));
  assert.ok(Number.isFinite(seq.tcnSwingWave));
  assert.ok(Number.isFinite(seq.tcnMacroRegime));
  const tcnTrain = Array.from({ length: 24 }, (_, i) => ({
    x: [Math.sin(i * 0.2), Math.cos(i * 0.2), 0.1, 0.05, 0.3, 0.2, 0.5, 0.4, 0.3, 0.2],
    y: Math.sin(i * 0.2) * 0.6 + 0.15,
    weight: 1,
  }));
  const tcnPred = trainTemporalSequenceEncoder(tcnTrain, [0.4, 0.2, 0.1, 0.05, 0.5, 0.3, 0.6, 0.5, 0.4, 0.3]);
  assert.ok(Number.isFinite(tcnPred) && Math.abs(tcnPred) <= 3.2);

  // Execution Filter: thin margin blocked on 1h vs deep book optimal on 24h
  const blockedExec = evaluateCryptoExecutionFilter({
    expectedMovePct: 0.28,
    horizonHours: 1,
    orderBook: { spreadBps: 18, bidDepthUsd: 12_000, askDepthUsd: 10_000 },
  });
  assert.equal(blockedExec.verdict, 'cost_blocked');
  assert.ok(blockedExec.roundTripCostBps > 25);

  const optimalExec = evaluateCryptoExecutionFilter({
    expectedMovePct: 3.4,
    horizonHours: 24,
    orderBook: { spreadBps: 1.8, bidDepthUsd: 450_000, askDepthUsd: 420_000 },
  });
  assert.equal(optimalExec.verdict, 'optimal');
  assert.ok(optimalExec.netExpectedEdgePct > 2.5);

  // End-to-end check inside generateMultiHorizonForecasts
  const fcCrypto = generateMultiHorizonForecasts(altCandles, 0.35, ['1h', '24h'], {
    btcCandles,
    ethCandles,
    btcDominancePct: 54.2,
    marketBreadthScore: 0.45,
    fundingRatePct: -0.025,
    basisHistory: [{ timestamp: Date.now() - 3600_000, basisPct: -0.03 }],
    orderBook: {
      spreadBps: 2.2,
      bidDepthUsd: 350_000,
      askDepthUsd: 340_000,
      topBids: [{ price: altCandles[altCandles.length - 1].close * 0.995, quantity: 1000, totalUsd: 80_000 }],
      topAsks: [{ price: altCandles[altCandles.length - 1].close * 1.005, quantity: 1000, totalUsd: 80_000 }],
    },
  });
  const f24Crypto = fcCrypto.forecasts.find((f) => f.horizon === '24h');
  assert.ok(f24Crypto);
  assert.ok(f24Crypto.modelBreakdown.some((m) => m.model === 'TCN-Seq'));
  assert.ok(f24Crypto.advancedMl?.leadLagRegime);
  assert.equal(f24Crypto.advancedMl?.termStructureState, 'backwardation_squeeze');
  assert.ok(f24Crypto.advancedMl?.tcnSeqExpectedPct != null);
  assert.ok(f24Crypto.advancedMl?.executionVerdict);
});

test('Next-Gen 12-Model Suite: PatchTST, Temporal GNN, PPO Exit, Safe-RL Kelly, Hawkes OBI, Conformal, NLP/RAG, BSTS, Meta-Labeler, Isolation Forest, and On-Chain Anomaly run deterministically', async () => {
  const {
    computeAdaptiveConformalBounds,
    computeBstsMacroForecast,
    computeHawkesOrderBookImbalance,
    computePatchTstCrossHorizonForecast,
    computeSafeRlFractionalKelly,
    computeTemporalGnnContagion,
    detectIsolationForestWashAndSmartWallet,
    detectStablecoinAndCexDepositAnomaly,
    evaluatePpoDynamicExitPolicy,
    queryQuantRagContext,
    scoreBoostedMetaLabeler,
    scoreCatalystNewsSentiment,
  } = await import('../server/quant/nextGenMlSuite.ts');
  const { evaluatePpoTrailingAdjustment } = await import(
    '../server/services/paperTradingService.ts'
  );

  const baseCandles = buildSyntheticTestCandles(120);
  const rallyCandles = baseCandles.map((c, idx) =>
    idx >= 90
      ? {
          ...c,
          open: c.open * (1 + (idx - 89) * 0.008),
          high: c.high * (1 + (idx - 89) * 0.011),
          low: c.low * (1 + (idx - 89) * 0.006),
          close: c.close * (1 + (idx - 89) * 0.01),
          volume: c.volume * 1.45,
        }
      : c
  );

  // 1. PatchTST / iTransformer
  const patchRes = computePatchTstCrossHorizonForecast({
    candles: rallyCandles,
    btcCandles: rallyCandles,
    horizonVol: 0.035,
    barsInHorizon: 24,
  });
  assert.ok(Number.isFinite(patchRes.patchForecastPct));
  assert.ok(patchRes.attentionDispersion >= 0 && patchRes.attentionDispersion <= 1);
  assert.ok(patchRes.channelSyncScore >= -1 && patchRes.channelSyncScore <= 1);

  // 2. Temporal GNN Asset Contagion
  const gnnRes = computeTemporalGnnContagion({
    targetCandles: rallyCandles,
    leaderCandles: rallyCandles,
    clusterCandles: rallyCandles,
    breadthScore: 0.65,
  });
  assert.equal(gnnRes.regimeLabel, 'synchronized_rally');
  assert.ok(gnnRes.ecosystemSyncPct >= 52);
  assert.ok(gnnRes.contagionTilt > 0);

  // 3. Offline PPO Dynamic Exit Policy + Paper wrapper
  const ppoTrail = evaluatePpoDynamicExitPolicy({
    side: 'long',
    entryPrice: 100,
    currentPrice: 103.5,
    stopLoss: 96,
    takeProfit1: 106,
    vpinToxicityPct: 30,
    hmmBreakoutProb: 0.4,
  });
  assert.ok(['trail_breakeven', 'partial_scale_out', 'hold'].includes(ppoTrail.action));
  assert.ok(ppoTrail.recommendedStopLoss != null && ppoTrail.recommendedStopLoss >= 96);

  const ppoPaper = evaluatePpoTrailingAdjustment({
    side: 'long',
    entryPrice: 100,
    spotPrice: 105.7,
    stopLoss: 96,
    takeProfit: 106,
    vpinToxicityPct: 76,
    hmmBreakoutProb: 0.1,
  });
  assert.equal(ppoPaper.action, 'partial_scale_out');
  assert.ok(ppoPaper.scaleOutFractionPct >= 33);

  // 4. Safe-RL Fractional Kelly Sizing
  const kellyBreakout = computeSafeRlFractionalKelly({
    winProbPct: 68,
    riskRewardRatio: 2.4,
    hmmState: 'breakout',
    portfolioHeatPct: 1,
    executionCostBps: 12,
  });
  const kellyChop = computeSafeRlFractionalKelly({
    winProbPct: 52,
    riskRewardRatio: 1.5,
    hmmState: 'chop',
    portfolioHeatPct: 4.5,
    executionCostBps: 45,
  });
  assert.ok(kellyBreakout.kellyMultiplier > kellyChop.kellyMultiplier);
  assert.ok(kellyBreakout.recommendedRiskPct >= kellyChop.recommendedRiskPct);

  // 5. Hawkes Process & Multi-Level L2 Order Book Imbalance
  const hawkes = computeHawkesOrderBookImbalance({
    candles: rallyCandles,
    orderBook: {
      topBids: [
        { price: 100, quantity: 500, totalUsd: 90_000 },
        { price: 99.5, quantity: 400, totalUsd: 60_000 },
      ],
      topAsks: [
        { price: 100.2, quantity: 100, totalUsd: 18_000 },
        { price: 100.7, quantity: 120, totalUsd: 20_000 },
      ],
    },
  });
  assert.ok(hawkes.hawkesImbalancePct > 20);
  assert.equal(hawkes.queueDepletionBias, 'ask_exhaustion');

  // 6. Adaptive Conformal Prediction Intervals
  const conformal = computeAdaptiveConformalBounds({
    predictedPrice: 105,
    currentPrice: 100,
    horizonVol: 0.03,
    empiricalP90ErrorPct: 5.5,
    recentReturns: Array.from({ length: 40 }, (_, i) => ((i % 2 === 0 ? 1 : -1) * 0.008)),
    barsInHorizon: 6,
  });
  assert.ok(conformal.conformalLowerPrice < 105 && 105 < conformal.conformalUpperPrice);
  assert.ok(conformal.conformalRadiusPct > 0);
  assert.equal(conformal.adaptationApplied, true);

  // 7. Real-Time Catalyst NLP Sentiment
  const bullCat = scoreCatalystNewsSentiment({
    symbol: 'NVDA',
    assetClass: 'stock',
    extraHeadlines: ['NVDA earnings beat guidance with AI server expansion and buyback approval'],
    analystUpsidePct: 22,
    lastEpsSurprisePct: 12,
  });
  assert.equal(bullCat.sentimentLabel, 'Bullish Catalyst');
  assert.ok(bullCat.sentimentScore > 0.18);

  const riskCat = scoreCatalystNewsSentiment({
    symbol: 'BTC',
    assetClass: 'crypto',
    events: [
      {
        id: 'fomc-test',
        title: 'FOMC Rate Decision & CPI Inflation Shock',
        category: 'central_bank',
        impact: 'high',
        assetScope: 'ALL',
        hoursUntil: 2,
        isWithin24h: true,
        timestampIso: new Date(Date.now() + 7200_000).toISOString(),
        summary: 'Macro CPI inflation volatility watch',
      },
    ],
  });
  assert.equal(riskCat.sentimentLabel, 'Event Risk / Caution');
  assert.ok(riskCat.eventShockRiskPct >= 52);

  // 8. TF-IDF Vector Quant RAG Analyst
  const ragHits = queryQuantRagContext({
    query: 'SOL breakout liquidity sweep funding rate squeeze',
    documents: [
      {
        id: 'pm-1',
        symbol: 'SOL',
        category: 'post_mortem',
        text: 'SOL 24h bullish breakout hit TP1 after short squeeze funding rate flipped negative above liquidity sweep.',
      },
      {
        id: 'pm-2',
        symbol: 'AAPL',
        category: 'tokenomics_filing',
        text: 'AAPL quarterly hardware margin report and iPhone supply chain backlog commentary.',
      },
    ],
    topK: 2,
  });
  assert.ok(ragHits.length >= 1);
  assert.equal(ragHits[0].id, 'pm-1');

  // 9. Boosted Decision-Stump Meta-Labeler
  const metaRows = Array.from({ length: 30 }, (_, i) => {
    const pos = i % 2 === 0;
    return {
      x: [pos ? 1.4 : -1.2, 0.2, pos ? 1.1 : -0.9, 0, 0.5, pos ? 0.8 : -0.7, 0, 0, 0.4, 0, 0, 0, pos ? 1.0 : -0.8, 0, 0.3],
      metaHit: pos ? 1 : 0,
      weight: 1,
    };
  });
  const metaWin = scoreBoostedMetaLabeler({
    rows: metaRows,
    xNow: [1.5, 0.2, 1.2, 0, 0.5, 0.9, 0, 0, 0.4, 0, 0, 0, 1.1, 0, 0.3],
    hmmBreakoutProb: 0.55,
    vpinToxicityPct: 28,
    catalystShockRiskPct: 10,
  });
  assert.ok(metaWin.metaWinProbPct >= 50);
  assert.equal(metaWin.metaFilterPass, true);

  // 10. Bayesian Structural Time Series (BSTS) Kalman Filter
  const bsts = computeBstsMacroForecast({
    candles: rallyCandles,
    barsInHorizon: 24,
    horizonVol: 0.04,
    btcDominancePct: 52,
    marketBreadthScore: 0.6,
    vixLevel: 15,
  });
  assert.ok(bsts.bstsReturnPct > 0);
  assert.ok(bsts.posteriorStdPct > 0);

  // 11. Isolation Forest + Autoencoder Wash-Trade vs Smart-Wallet Classifier
  const washRes = detectIsolationForestWashAndSmartWallet({
    volume24hUsd: 12_000_000,
    liquidityUsd: 120_000,
    txCount24h: 85_000,
    dexBuySellRatio1h: 1.02,
    crossSourceSpreadPct: 4.5,
  });
  assert.equal(washRes.classification, 'wash_trade_anomaly');
  assert.ok(washRes.anomalyScorePct >= 55);

  const smartRes = detectIsolationForestWashAndSmartWallet({
    volume24hUsd: 4_500_000,
    liquidityUsd: 1_800_000,
    txCount24h: 1_500,
    dexBuySellRatio1h: 1.68,
    dexFlowAcceleration: 1.55,
    crossSourceSpreadPct: 0.35,
  });
  assert.equal(smartRes.classification, 'smart_wallet_accumulation');
  assert.ok(smartRes.anomalyScorePct >= 52);

  // 12. Stablecoin Mint Velocity + Large CEX Deposit Spike Early Warning
  const cexSpike = detectStablecoinAndCexDepositAnomaly({
    stablecoinTotalCapUsd: 180_000_000_000,
    stablecoinMint24hUsd: 40_000_000,
    stablecoinMint7dUsd: 120_000_000,
    assetFlows: [
      {
        symbol: 'ETH',
        name: 'Ethereum',
        asOfDate: '2026-12-16',
        inflowExUsd24h: 950_000_000,
        outflowExUsd24h: 410_000_000,
        netflowExUsd24h: 540_000_000,
        netflow7dUsd: 495_000_000,
        exchangeReserveNative: null,
        exchangeReserveChange7dPct: 2.1,
        activeAddresses24h: 500_000,
        activeAddressesChange7dPct: 4.2,
        txCount24h: 1_200_000,
        flowBias: 'Distribution (Inflow)',
        history: [
          { date: '2026-12-10', inflowUsd: 300_000_000, outflowUsd: 320_000_000, netflowUsd: -20_000_000, activeAddresses: 480_000, txCount: 1_100_000, exchangeReserveNative: null },
          { date: '2026-12-11', inflowUsd: 310_000_000, outflowUsd: 315_000_000, netflowUsd: -5_000_000, activeAddresses: 485_000, txCount: 1_120_000, exchangeReserveNative: null },
          { date: '2026-12-12', inflowUsd: 290_000_000, outflowUsd: 305_000_000, netflowUsd: -15_000_000, activeAddresses: 490_000, txCount: 1_150_000, exchangeReserveNative: null },
          { date: '2026-12-13', inflowUsd: 305_000_000, outflowUsd: 310_000_000, netflowUsd: -5_000_000, activeAddresses: 492_000, txCount: 1_160_000, exchangeReserveNative: null },
        ],
      },
    ],
    whaleTape: {
      symbol: 'ETH',
      thresholdUsd: 25_000,
      whalePrintCount: 12,
      buyVolumeUsd: 1_200_000,
      sellVolumeUsd: 3_400_000,
      netWhaleDeltaUsd: -2_200_000,
      topTraderLongRatio: 0.85,
      prints: [],
      lastUpdated: Date.now(),
    },
  });
  assert.equal(cexSpike.alertLevel, 'cex_deposit_flush_warning');
  assert.ok(cexSpike.flaggedSymbols.includes('ETH'));

  // End-to-end verification: generateMultiHorizonForecasts emits all 12 advancedMl telemetry fields while keeping 6 modelBreakdown items
  const e2e = generateMultiHorizonForecasts(rallyCandles, 0.35, ['24h'], {
    symbol: 'SOL',
    btcCandles: rallyCandles,
    ethCandles: rallyCandles,
    btcDominancePct: 53,
    marketBreadthScore: 0.55,
    extraHeadlines: ['SOL institutional ETF inflow surge'],
  });
  const f24 = e2e.forecasts[0];
  assert.equal(f24.modelBreakdown.length, 6);
  assert.ok(f24.advancedMl);
  assert.ok(f24.advancedMl.patchTstExpectedPct != null);
  assert.ok(f24.advancedMl.gnnContagionPct != null);
  assert.ok(f24.advancedMl.hawkesImbalancePct != null);
  assert.ok(f24.advancedMl.bstsReturnPct != null);
  assert.ok(f24.advancedMl.metaFilterTopDriver);
  assert.ok(f24.advancedMl.ppoExitAction);
  assert.ok(f24.advancedMl.kellySizingMult != null);
  assert.ok(f24.advancedMl.recommendedRiskPct != null);
  assert.ok(f24.advancedMl.catalystSentimentScore != null);
  assert.ok(f24.advancedMl.conformalRadiusPct != null);
});

test('Bull/Bear & Long Radar Full MTF classifier and exports guard direction & include MTF Setup metrics', () => {
  const mkSummary = (opts: {
    symbol: string;
    price: number;
    change24hPct: number;
    action: 'LONG' | 'SHORT';
    mtfCount: number;
  }) => {
    const isLong = opts.action === 'LONG';
    return {
      asset: {
        id: opts.symbol.toLowerCase(),
        symbol: opts.symbol,
        name: opts.symbol,
        currentPrice: opts.price,
        marketCap: 1_000_000_000,
        volume24h: 25_000_000,
        circulatingSupply: null,
        totalSupply: null,
        maxSupply: null,
        fdv: null,
        change24hPct: opts.change24hPct,
        change7dPct: null,
        change30dPct: null,
        ath: null,
        atl: null,
        exchanges: ['Binance'],
        primaryPair: `${opts.symbol}/USDT`,
        pairs: [],
        lastUpdated: Date.now(),
        dataSource: 'Binance',
      },
      rsi14: isLong ? 58 : 42,
      trend: isLong ? ('Bullish' as const) : ('Bearish' as const),
      macdCrossover: isLong ? ('bullish' as const) : ('bearish' as const),
      forecast24h: {
        horizon: '24h' as const,
        horizonLabel: '24 Hours',
        horizonHours: 24,
        currentPrice: opts.price,
        predictedPrice: isLong ? opts.price * 1.05 : opts.price * 0.95,
        expectedChangePct: isLong ? 5.0 : -5.0,
        bullishTarget: opts.price * 1.09,
        bearishTarget: opts.price * 0.91,
        lowerBound: opts.price * 0.96,
        upperBound: opts.price * 1.06,
        bullishProb: isLong ? 68 : 30,
        bearishProb: isLong ? 30 : 68,
        neutralProb: 2,
        confidence: 74,
        volatilityPct: 6,
        neutralThresholdPct: 0.35,
        priceIdea: {
          bias: isLong ? ('Long' as const) : ('Short' as const),
          entryZoneLow: opts.price * 0.995,
          entryZoneHigh: opts.price * 1.005,
          stopLoss: isLong ? opts.price * 0.965 : opts.price * 1.035,
          takeProfit1: isLong ? opts.price * 1.045 : opts.price * 0.955,
          takeProfit2: isLong ? opts.price * 1.085 : opts.price * 0.915,
          riskRewardRatio: 1.4,
          invalidationPrice: isLong ? opts.price * 0.965 : opts.price * 1.035,
          setupType: 'MTF Trend Alignment',
          rationale: 'Test MTF rationale',
          tp1HitProbPct: 64,
          slHitProbPct: 28,
        },
        modelBreakdown: [],
      },
      signal: {
        score: isLong ? 38 : -38,
        label: isLong ? ('Buy' as const) : ('Sell' as const),
        components: {
          technical: { raw: 0, weight: 0.25, weighted: 0 },
          structure: { raw: 0, weight: 0.2, weighted: 0 },
          forecast: { raw: 0, weight: 0.2, weighted: 0 },
          derivatives: { raw: 0, weight: 0.15, weighted: 0 },
          volume: { raw: 0, weight: 0.1, weighted: 0 },
          sentiment: { raw: 0, weight: 0.1, weighted: 0 },
        },
        reasoning: ['MTF test signal'],
      },
      scannerFlags: [],
      mtfConfluence: Array.from({ length: opts.mtfCount }, (_, idx) => ({
        timeframe: (['15m', '1h', '2h', '4h', '6h', '1d'] as const)[idx] ?? '1h',
        trend: isLong ? ('Bullish' as const) : ('Bearish' as const),
        rsi14: 55,
        emaAlignment: isLong ? ('bullish' as const) : ('bearish' as const),
        supertrend: isLong ? ('bullish' as const) : ('bearish' as const),
        smcBias: isLong ? ('bullish' as const) : ('bearish' as const),
        nearestSupport: opts.price * 0.96,
        nearestResistance: opts.price * 1.06,
      })),
      consensusPlan: {
        action: opts.action,
        bias: isLong ? ('Long' as const) : ('Short' as const),
        alignmentStatus: isLong ? ('aligned_bullish' as const) : ('aligned_bearish' as const),
        headline: `${opts.action} Full MTF`,
        alignedTimeframes: opts.mtfCount,
        totalTimeframes: opts.mtfCount,
        bullishTimeframes: isLong ? ['15m', '1h', '2h', '4h', '6h', '1d'].slice(0, opts.mtfCount) : [],
        bearishTimeframes: isLong ? [] : ['15m', '1h', '2h', '4h', '6h', '1d'].slice(0, opts.mtfCount),
        neutralTimeframes: [],
        htfBias: isLong ? ('Bullish' as const) : ('Bearish' as const),
        ltfBias: isLong ? ('Bullish' as const) : ('Bearish' as const),
        entryPrice: opts.price,
        entryZoneLow: opts.price * 0.995,
        entryZoneHigh: opts.price * 1.005,
        takeProfit1: isLong ? opts.price * 1.045 : opts.price * 0.955,
        takeProfit2: isLong ? opts.price * 1.085 : opts.price * 0.915,
        stopLoss: isLong ? opts.price * 0.965 : opts.price * 1.035,
        riskReward1: 1.4,
        riskReward2: 2.4,
        tp1Pct: 4.5,
        tp2Pct: 8.5,
        slPct: 3.5,
        confidencePct: 76,
        tp1HitProbPct: 64,
        slHitProbPct: 28,
        validUntilCondition: 'Test validity',
        setupMode: 'MTF Trend Alignment' as const,
        rationale: 'Test rationale',
        formattedSummary: 'Test formatted',
      },
    };
  };

  const fullLong = mkSummary({ symbol: 'LINK', price: 20, change24hPct: 5.5, action: 'LONG', mtfCount: 6 });
  const opposingShortBounce = mkSummary({ symbol: 'DOGE', price: 0.3, change24hPct: 9.0, action: 'SHORT', mtfCount: 6 });

  assert.equal(hasFullMtfSetup(fullLong), true);
  assert.equal(hasFullMtfSetup({ ...fullLong, mtfConfluence: fullLong.mtfConfluence.slice(0, 4) }), false);

  const classified = classifyBullBearCandidates([fullLong, opposingShortBounce]);
  assert.equal(classified.bullish.length, 1);
  assert.equal(classified.bullish[0].summary.asset.symbol, 'LINK');
  assert.ok(classified.bullish[0].reasons.some((r) => r.includes('MTF LONG (6/6 TFs)')));
  // Opposing SHORT consensusPlan must not leak into Bullish even on a +9% 24H spike
  assert.equal(classified.bullish.some((c) => c.summary.asset.symbol === 'DOGE'), false);

  const csv = formatBullBearAsCsv({
    bullish: classified.bullish,
    bearish: [],
    totalTracked: 2,
    minProbability: 55,
    focusView: 'bullish',
    scanMode: 'WS Live',
    lastScanAt: Date.now(),
  });
  assert.ok(csv.includes('MtfAction,MtfAlignedTimeframes,MtfTotalTimeframes'));
  assert.ok(csv.includes(',LONG,6,6,'));

  const md = formatBullBearAsMarkdown({
    bullish: classified.bullish,
    bearish: [],
    totalTracked: 2,
    minProbability: 55,
    focusView: 'bullish',
    scanMode: 'WS Live',
    lastScanAt: Date.now(),
  });
  assert.ok(md.includes('6/6 LONG'));
});




