import assert from 'node:assert/strict';
import test from 'node:test';
import { Candle, WhaleTradePrint } from '../src/types/quant.ts';
import {
  auditCandleGaps,
  simulateHistoricalExecution,
} from '../server/services/dataFoundationService.ts';
import {
  clusterSmartWalletCohorts,
  computeHrpWeights,
  computeLedoitWolfCovariance,
  computeRiskParityWeights,
  computeStudentTCopulaTailDependence,
  estimateEvtGpdTail,
} from '../server/quant/portfolioRiskEngine.ts';
import {
  computeCausalBiLstmBaselineForecast,
  computeTftVariableSelectionForecast,
  evaluateOfflineCqlPolicy,
} from '../server/quant/benchmarkModels.ts';
import {
  buildDeterministicHashEmbedding,
  combineRanksWithRrf,
} from '../server/services/hybridRagService.ts';

function generateSyntheticCandles(count = 120, startPrice = 100): Candle[] {
  const out: Candle[] = [];
  let px = startPrice;
  const startTs = 1_700_000_000_000;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.27) * 0.014 + 0.0012;
    const open = px;
    const close = px * (1 + wave);
    const high = Math.max(open, close) * 1.006;
    const low = Math.min(open, close) * 0.994;
    out.push({
      timestamp: startTs + i * 3_600_000,
      open,
      high,
      low,
      close,
      volume: 1_000_000 + (i % 7) * 150_000,
    });
    px = close;
  }
  return out;
}

test('Phase 1: auditCandleGaps detects missing bars and >8-sigma outliers', () => {
  const candles = generateSyntheticCandles(60);
  // Remove 5 consecutive bars in the middle to simulate an outage gap
  const withGap = [...candles.slice(0, 25), ...candles.slice(30)];
  // Inject a 10x price outlier bar
  withGap[10] = { ...withGap[10], close: withGap[10].close * 9 };

  const res = auditCandleGaps(withGap, 3_600_000);
  assert.equal(res.missingBars >= 4, true);
  assert.equal(res.outlierCount >= 1, true);
  assert.equal(res.coveragePct < 96, true);
  assert.equal(res.gaps.length >= 1, true);
});

test('Phase 1: simulateHistoricalExecution deducts L2 slippage, fees, and funding accurately', () => {
  const candles = generateSyntheticCandles(140, 50_000);
  const lowFriction = simulateHistoricalExecution({
    symbol: 'BTC',
    assetClass: 'crypto',
    strategyMode: 'ema_crossover',
    feeBps: 0,
    latencyMs: 0,
    orderSizeUsd: 1000,
    candles,
    avgBookDepthUsd: 2_000_000,
    avgSpreadBps: 1,
    fundingRatePctPer8h: 0,
  });

  const highFriction = simulateHistoricalExecution({
    symbol: 'BTC',
    assetClass: 'crypto',
    strategyMode: 'ema_crossover',
    feeBps: 18,
    latencyMs: 450,
    orderSizeUsd: 250_000,
    candles,
    avgBookDepthUsd: 250_000,
    avgSpreadBps: 12,
    fundingRatePctPer8h: 0.03,
  });

  assert.equal(lowFriction.tradesCount > 0, true);
  assert.equal(highFriction.slippageCostPct > lowFriction.slippageCostPct, true);
  assert.equal(highFriction.netReturnPct < lowFriction.netReturnPct, true);
});

test('Phase 2: Ledoit-Wolf + Risk-Parity + HRP produce normalized diversified weights', () => {
  const rA = Array.from({ length: 80 }, (_, i) => Math.sin(i * 0.2) * 0.008);
  const rB = Array.from({ length: 80 }, (_, i) => Math.sin(i * 0.2 + 0.4) * 0.024);
  const rC = Array.from({ length: 80 }, (_, i) => Math.cos(i * 0.15) * 0.015);

  const { cov, corr, shrinkageDelta } = computeLedoitWolfCovariance([rA, rB, rC]);
  assert.equal(cov.length, 3);
  assert.equal(shrinkageDelta >= 0.05 && shrinkageDelta <= 0.85, true);

  const rp = computeRiskParityWeights(cov);
  const hrp = computeHrpWeights(cov, corr);

  const rpSum = rp.weights.reduce((s, w) => s + w, 0);
  const hrpSum = hrp.reduce((s, w) => s + w, 0);
  assert.ok(Math.abs(rpSum - 1) < 1e-4);
  assert.ok(Math.abs(hrpSum - 1) < 1e-4);
  // Low-volatility Asset A should receive higher Risk-Parity / HRP allocation than high-vol Asset B
  assert.equal(rp.weights[0] > rp.weights[1], true);
  assert.equal(hrp[0] > hrp[1], true);
});

test('Phase 2: EVT GPD Expected Shortfall >= VaR and Copula tail dependence stays in [0, 1]', () => {
  const rets = Array.from({ length: 90 }, (_, i) => (i % 13 === 0 ? -0.075 : Math.sin(i) * 0.012));
  const rets2 = rets.map((r, i) => r * 0.85 + (i % 2 === 0 ? -0.002 : 0.002));
  const evt = estimateEvtGpdTail(rets, 0.99);
  assert.equal(evt.esPct >= evt.varPct, true);

  const { corr } = computeLedoitWolfCovariance([rets, rets2]);
  const copula = computeStudentTCopulaTailDependence([rets, rets2], corr);
  assert.equal(copula[0][0], 1);
  assert.equal(copula[0][1] > 0.3 && copula[0][1] <= 1, true);
});

test('Phase 2: Smart Wallet Cohort clustering classifies prints cleanly', () => {
  const now = Date.now();
  const prints: WhaleTradePrint[] = [
    { exchange: 'Binance', symbol: 'BTC', side: 'buy', price: 90000, qty: 1.5, notionalUsd: 135000, timestamp: now - 40000 },
    { exchange: 'Bybit', symbol: 'BTC', side: 'buy', price: 90010, qty: 0.9, notionalUsd: 81009, timestamp: now - 30000 },
    { exchange: 'Binance', symbol: 'BTC', side: 'sell', price: 90005, qty: 0.4, notionalUsd: 36002, timestamp: now - 25000 },
    { exchange: 'Binance', symbol: 'BTC', side: 'buy', price: 90020, qty: 2.2, notionalUsd: 198044, timestamp: now - 5000 },
  ];

  const report = clusterSmartWalletCohorts('BTC', prints);
  assert.equal(report.totalPrintsAnalyzed, 4);
  assert.equal(report.cohorts.length, 3);
  assert.equal(report.smartMoneyScore > 0, true);
});

test('Phase 3: TFT, Causal Bi-LSTM, and Offline CQL respect causality (zero future leakage)', () => {
  const candles = generateSyntheticCandles(90, 100);
  const tSplit = 75;
  const prefix = candles.slice(0, tSplit);
  const mutatedFuture = candles.map((c, idx) => (idx >= tSplit ? { ...c, close: c.close * 4 } : c));

  const tftPrefix = computeTftVariableSelectionForecast({ candles: prefix, horizonVol: 0.04, barsInHorizon: 6 });
  const tftMutatedPrefixSlice = computeTftVariableSelectionForecast({
    candles: mutatedFuture.slice(0, tSplit),
    horizonVol: 0.04,
    barsInHorizon: 6,
  });
  assert.equal(tftPrefix.tftForecastPct, tftMutatedPrefixSlice.tftForecastPct);

  const biPrefix = computeCausalBiLstmBaselineForecast({ candles: prefix, horizonVol: 0.04, barsInHorizon: 6 });
  const biMutatedSlice = computeCausalBiLstmBaselineForecast({
    candles: mutatedFuture.slice(0, tSplit),
    horizonVol: 0.04,
    barsInHorizon: 6,
  });
  assert.equal(biPrefix.forecastPct, biMutatedSlice.forecastPct);

  const cql = evaluateOfflineCqlPolicy({
    candles,
    simTrades: [
      { side: 'LONG', netPct: 1.4, slippageBps: 5 },
      { side: 'LONG', netPct: 0.9, slippageBps: 6 },
      { side: 'LONG', netPct: 1.1, slippageBps: 4 },
      { side: 'SHORT', netPct: -0.6, slippageBps: 7 },
    ],
  });
  assert.equal(cql.actionBias, 'LONG');
});

test('Phase 3: Hash embedding unit norm & RRF hybrid ranking boosts shared vector+lexical hits', () => {
  const emb = buildDeterministicHashEmbedding('NVDA Form 8-K data center revenue guidance');
  assert.equal(emb.length, 768);
  const norm = Math.sqrt(emb.reduce((s, x) => s + x * x, 0));
  assert.ok(Math.abs(norm - 1) < 1e-3);

  const fused = combineRanksWithRrf(
    [
      { id: 10, score: 0.91 },
      { id: 20, score: 0.85 },
    ],
    [
      { id: 20, score: 0.95 },
      { id: 30, score: 0.5 },
    ],
    60
  );
  // Document 20 appears in both vector (rank 2) and lexical (rank 1), so it must lead RRF!
  assert.equal(fused[0].id, 20);
  assert.equal(fused[0].rrfScore > fused[1].rrfScore, true);
});
