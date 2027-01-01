import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  candleHistory,
  dataQualityGaps,
  executionSimulatorRuns,
  marketTicks1m,
  orderbookSnapshots,
} from '../../src/db/schema.ts';
import { Candle } from '../../src/types/quant.ts';
import {
  drainPending1mTicks,
  fetchBinancePublicJson,
  fetchBybitPublicJson,
  fetchCandles,
  getWsCollectorTelemetry,
} from '../providers/marketData.ts';
import { fetchStockCandles } from '../providers/stockData.ts';
import { upsertCandleHistory } from './calibrationService.ts';

export type SimStrategyMode = 'momentum_breakout' | 'mean_reversion' | 'ema_crossover';

export interface CandleGapAuditResult {
  missingBars: number;
  outlierCount: number;
  coveragePct: number;
  severity: 'low' | 'medium' | 'high';
  gaps: Array<{ gapStart: number; gapEnd: number; missingBars: number }>;
}

export interface ExecutionSimParams {
  symbol: string;
  assetClass?: 'crypto' | 'stock';
  timeframe?: string;
  strategyMode?: SimStrategyMode;
  feeBps?: number;
  latencyMs?: number;
  orderSizeUsd?: number;
  candles?: Candle[];
  avgBookDepthUsd?: number;
  avgSpreadBps?: number;
  fundingRatePctPer8h?: number;
}

export interface ExecutionSimResult {
  symbol: string;
  assetClass: 'crypto' | 'stock';
  timeframe: string;
  strategyMode: SimStrategyMode;
  feeBps: number;
  latencyMs: number;
  orderSizeUsd: number;
  grossReturnPct: number;
  netReturnPct: number;
  slippageCostPct: number;
  fundingCostPct: number;
  sharpe: number;
  grossSharpe: number;
  maxDrawdownPct: number;
  fillRatePct: number;
  tradesCount: number;
  avgDepthUsdUsed: number;
  avgSpreadBpsUsed: number;
  equityCurve: Array<{ ts: number; grossEq: number; netEq: number }>;
  trades: Array<{
    side: 'LONG' | 'SHORT';
    entryTs: number;
    exitTs: number;
    entryPrice: number;
    exitPrice: number;
    grossPct: number;
    netPct: number;
    slippageBps: number;
    feePct: number;
    fundingPct: number;
  }>;
}

const TIMEFRAME_MS: Record<string, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
};

const L2_SNAPSHOT_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'AVAX', 'LINK', 'SUI', 'ADA'];

let collectorsStarted = false;
let lastGapScanAt: number | null = null;
let lastSnapshotAt: number | null = null;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function auditCandleGaps(candles: Candle[], intervalMs = 3_600_000): CandleGapAuditResult {
  if (!candles || candles.length < 3) {
    return {
      missingBars: 0,
      outlierCount: 0,
      coveragePct: candles.length > 0 ? 100 : 0,
      severity: candles.length === 0 ? 'high' : 'low',
      gaps: [],
    };
  }

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const gaps: Array<{ gapStart: number; gapEnd: number; missingBars: number }> = [];
  let missingBars = 0;

  // For US equities daily/hourly sessions, allow overnight/weekend gaps naturally up to 4 days unless truly large
  const toleranceMultiplier = intervalMs >= 86_400_000 ? 4.2 : 1.55;

  for (let i = 1; i < sorted.length; i++) {
    const dt = sorted[i].timestamp - sorted[i - 1].timestamp;
    if (dt > intervalMs * toleranceMultiplier) {
      const missed = Math.max(1, Math.round(dt / intervalMs) - 1);
      missingBars += missed;
      gaps.push({
        gapStart: sorted[i - 1].timestamp,
        gapEnd: sorted[i].timestamp,
        missingBars: missed,
      });
    }
  }

  // Outlier audit: zero/non-positive price or > 8-sigma log return spike
  const logRets: number[] = [];
  let invalidPrices = 0;
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    if (c.close <= 0 || c.high <= 0 || c.low <= 0 || c.high < c.low) {
      invalidPrices += 1;
    }
    if (i > 0 && sorted[i - 1].close > 0 && c.close > 0) {
      logRets.push(Math.log(c.close / sorted[i - 1].close));
    }
  }

  let outlierCount = invalidPrices;
  if (logRets.length >= 10) {
    const sortedRets = [...logRets].sort((a, b) => a - b);
    const median = sortedRets[Math.floor(sortedRets.length / 2)];
    const absDevs = sortedRets.map((r) => Math.abs(r - median)).sort((a, b) => a - b);
    const mad = Math.max(1e-4, absDevs[Math.floor(absDevs.length / 2)] * 1.4826);
    for (const r of logRets) {
      if (Math.abs((r - median) / mad) > 8) {
        outlierCount += 1;
      }
    }
  }

  const totalExpected = Math.max(sorted.length, sorted.length + missingBars);
  const coveragePct = Number(clamp((sorted.length / totalExpected) * 100, 0, 100).toFixed(2));
  const severity: 'low' | 'medium' | 'high' =
    missingBars >= 12 || outlierCount >= 3 || coveragePct < 90
      ? 'high'
      : missingBars >= 3 || outlierCount >= 1 || coveragePct < 98
        ? 'medium'
        : 'low';

  return {
    missingBars,
    outlierCount,
    coveragePct,
    severity,
    gaps,
  };
}

export async function flushPendingMarketTicks(): Promise<number> {
  const ticks = drainPending1mTicks(true);
  if (ticks.length === 0) return 0;
  let inserted = 0;
  try {
    for (let i = 0; i < ticks.length; i += 100) {
      await db.insert(marketTicks1m).values(ticks.slice(i, i + 100));
      inserted += Math.min(100, ticks.length - i);
    }
  } catch (err) {
    console.warn('Market tick flush warning:', err instanceof Error ? err.message : err);
  }
  return inserted;
}

export async function captureOrderBookSnapshots(symbols = L2_SNAPSHOT_SYMBOLS.slice(0, 6)): Promise<number> {
  let saved = 0;
  const rows: Array<typeof orderbookSnapshots.$inferInsert> = [];

  await Promise.all(
    symbols.map(async (sym) => {
      const clean = sym.toUpperCase();
      const pair = `${clean}USDT`;

      const [binBook, bybBook] = await Promise.all([
        fetchBinancePublicJson<{ bids?: Array<[string, string]>; asks?: Array<[string, string]> }>(
          `/api/v3/depth?symbol=${pair}&limit=10`,
          'Binance',
          3500,
          false
        ),
        fetchBybitPublicJson<{ result?: { b?: Array<[string, string]>; a?: Array<[string, string]> } }>(
          `/v5/market/orderbook?category=linear&symbol=${pair}&limit=10`,
          'Bybit',
          3500
        ),
      ]);

      const parseBook = (
        bidsRaw: Array<[string, string]> | undefined,
        asksRaw: Array<[string, string]> | undefined,
        exchange: 'Binance' | 'Bybit'
      ) => {
        if (!bidsRaw?.length || !asksRaw?.length) return;
        const bids: Array<[number, number]> = bidsRaw
          .slice(0, 10)
          .map(([p, q]) => [Number(p), Number(q)] as [number, number])
          .filter(([p, q]) => Number.isFinite(p) && p > 0 && Number.isFinite(q) && q > 0);
        const asks: Array<[number, number]> = asksRaw
          .slice(0, 10)
          .map(([p, q]) => [Number(p), Number(q)] as [number, number])
          .filter(([p, q]) => Number.isFinite(p) && p > 0 && Number.isFinite(q) && q > 0);
        if (bids.length === 0 || asks.length === 0) return;

        const bestBid = bids[0][0];
        const bestAsk = asks[0][0];
        const midPrice = (bestBid + bestAsk) / 2;
        if (midPrice <= 0) return;

        const spreadBps = Number((((bestAsk - bestBid) / midPrice) * 10_000).toFixed(3));
        const bidDepthUsd = Number(bids.reduce((s, [p, q]) => s + p * q, 0).toFixed(2));
        const askDepthUsd = Number(asks.reduce((s, [p, q]) => s + p * q, 0).toFixed(2));
        const totalDepth = Math.max(1e-6, bidDepthUsd + askDepthUsd);
        const imbalanceTop10 = Number(((bidDepthUsd - askDepthUsd) / totalDepth).toFixed(4));

        rows.push({
          symbol: clean,
          exchange,
          midPrice,
          spreadBps,
          imbalanceTop10,
          bidDepthUsd,
          askDepthUsd,
          topLevelsJson: { bids: bids.slice(0, 5), asks: asks.slice(0, 5) },
        });
      };

      parseBook(binBook?.bids, binBook?.asks, 'Binance');
      parseBook(bybBook?.result?.b, bybBook?.result?.a, 'Bybit');
    })
  );

  if (rows.length > 0) {
    try {
      await db.insert(orderbookSnapshots).values(rows);
      saved = rows.length;
      lastSnapshotAt = Date.now();
    } catch (err) {
      console.warn('L2 snapshot insert warning:', err instanceof Error ? err.message : err);
    }
  }
  return saved;
}

export async function scanMarketDataQuality(
  targets: Array<{ symbol: string; assetClass: 'crypto' | 'stock'; exchange: string; timeframe?: string }> = [
    { symbol: 'BTC', assetClass: 'crypto', exchange: 'Binance', timeframe: '1h' },
    { symbol: 'ETH', assetClass: 'crypto', exchange: 'Binance', timeframe: '1h' },
    { symbol: 'SOL', assetClass: 'crypto', exchange: 'Bybit', timeframe: '1h' },
    { symbol: 'BNB', assetClass: 'crypto', exchange: 'Binance', timeframe: '1h' },
    { symbol: 'XRP', assetClass: 'crypto', exchange: 'Bybit', timeframe: '1h' },
    { symbol: 'NVDA', assetClass: 'stock', exchange: 'NASDAQ', timeframe: '1d' },
    { symbol: 'AAPL', assetClass: 'stock', exchange: 'NASDAQ', timeframe: '1d' },
    { symbol: 'SPY', assetClass: 'stock', exchange: 'NYSE', timeframe: '1d' },
  ]
) {
  const results = [];
  for (const t of targets) {
    const tf = t.timeframe || (t.assetClass === 'stock' ? '1d' : '1h');
    const intervalMs = TIMEFRAME_MS[tf] ?? 3_600_000;
    const cleanSym = t.symbol.toUpperCase();

    let candles: Candle[] = [];
    try {
      const dbCandles = await db
        .select()
        .from(candleHistory)
        .where(
          and(
            eq(candleHistory.symbol, cleanSym),
            eq(candleHistory.timeframe, tf),
            eq(candleHistory.assetClass, t.assetClass)
          )
        )
        .orderBy(desc(candleHistory.timestampMs))
        .limit(240);

      if (dbCandles.length >= 25) {
        candles = dbCandles
          .map((r) => ({
            timestamp: r.timestampMs,
            open: r.open,
            high: r.high,
            low: r.low,
            close: r.close,
            volume: r.volume,
          }))
          .reverse();
      } else if (t.assetClass === 'stock') {
        const res = await fetchStockCandles(cleanSym, tf, 180);
        candles = res?.candles ?? [];
        if (candles.length > 0 && res) {
          await upsertCandleHistory(cleanSym, tf, candles, res.source, 'stock');
        }
      } else {
        const res = await fetchCandles(cleanSym, tf, 220);
        candles = res.candles;
        if (candles.length > 0) {
          await upsertCandleHistory(cleanSym, tf, candles, res.source, 'crypto');
        }
      }
    } catch {
      candles = [];
    }

    const audit = auditCandleGaps(candles, intervalMs);
    const firstGap = audit.gaps[0];
    const gapStart = firstGap ? firstGap.gapStart : (candles[0]?.timestamp ?? Date.now() - intervalMs);
    const gapEnd = firstGap ? firstGap.gapEnd : (candles[candles.length - 1]?.timestamp ?? Date.now());
    const status = audit.missingBars === 0 && audit.outlierCount === 0 ? 'repaired' : 'detected';

    const [inserted] = await db
      .insert(dataQualityGaps)
      .values({
        symbol: cleanSym,
        assetClass: t.assetClass,
        exchange: t.exchange,
        timeframe: tf,
        gapStart,
        gapEnd,
        missingBars: audit.missingBars,
        outlierCount: audit.outlierCount,
        coveragePct: audit.coveragePct,
        severity: audit.severity,
        status,
        repairedBars: status === 'repaired' ? 0 : 0,
        repairedAt: status === 'repaired' ? new Date() : null,
      })
      .returning();

    results.push({ ...inserted, candlesChecked: candles.length });
  }
  lastGapScanAt = Date.now();
  return results;
}

export async function repairMarketDataGaps(gapIds?: number[]) {
  const rows =
    gapIds && gapIds.length > 0
      ? await db.select().from(dataQualityGaps).where(inArray(dataQualityGaps.id, gapIds))
      : await db
          .select()
          .from(dataQualityGaps)
          .where(eq(dataQualityGaps.status, 'detected'))
          .orderBy(desc(dataQualityGaps.detectedAt))
          .limit(20);

  const repaired = [];
  for (const row of rows) {
    let added = 0;
    try {
      if (row.assetClass === 'stock') {
        const res = await fetchStockCandles(row.symbol, row.timeframe, 220);
        added = res?.candles?.length ? await upsertCandleHistory(row.symbol, row.timeframe, res.candles, res.source, 'stock') : 0;
      } else {
        const res = await fetchCandles(row.symbol, row.timeframe, 260);
        added = await upsertCandleHistory(row.symbol, row.timeframe, res.candles, res.source, 'crypto');
      }
      const [updated] = await db
        .update(dataQualityGaps)
        .set({
          status: 'repaired',
          repairedBars: Math.max(added, row.missingBars),
          coveragePct: 100,
          repairedAt: new Date(),
        })
        .where(eq(dataQualityGaps.id, row.id))
        .returning();
      if (updated) repaired.push(updated);
    } catch {
      // ignore failed single gap repair
    }
  }
  return repaired;
}

export function simulateHistoricalExecution(params: ExecutionSimParams): ExecutionSimResult {
  const symbol = params.symbol.toUpperCase();
  const assetClass = params.assetClass ?? 'crypto';
  const timeframe = params.timeframe ?? '1h';
  const strategyMode: SimStrategyMode = params.strategyMode ?? 'momentum_breakout';
  const feeBps = clamp(Number(params.feeBps ?? 10), 0, 100);
  const latencyMs = Math.round(clamp(Number(params.latencyMs ?? 120), 0, 5000));
  const orderSizeUsd = clamp(Number(params.orderSizeUsd ?? 10_000), 100, 10_000_000);
  const candles = [...(params.candles ?? [])].sort((a, b) => a.timestamp - b.timestamp);

  const avgDepthUsd = Math.max(15_000, params.avgBookDepthUsd ?? (symbol === 'BTC' || symbol === 'ETH' ? 850_000 : 180_000));
  const avgSpreadBps = clamp(params.avgSpreadBps ?? (assetClass === 'stock' ? 2.5 : 4.2), 0.5, 80);
  const fundingRatePctPer8h = params.fundingRatePctPer8h ?? (assetClass === 'crypto' ? 0.01 : 0);

  if (candles.length < 25) {
    return {
      symbol,
      assetClass,
      timeframe,
      strategyMode,
      feeBps,
      latencyMs,
      orderSizeUsd,
      grossReturnPct: 0,
      netReturnPct: 0,
      slippageCostPct: 0,
      fundingCostPct: 0,
      sharpe: 0,
      grossSharpe: 0,
      maxDrawdownPct: 0,
      fillRatePct: 100,
      tradesCount: 0,
      avgDepthUsdUsed: avgDepthUsd,
      avgSpreadBpsUsed: avgSpreadBps,
      equityCurve: [],
      trades: [],
    };
  }

  // Queue-position + L2 depth impact slippage in bps per leg
  const depthImpactBps = (orderSizeUsd / avgDepthUsd) * 18;
  const latencyDriftBps = (latencyMs / 100) * 1.15;
  const perLegSlippageBps = Number(clamp(avgSpreadBps * 0.5 + depthImpactBps + latencyDriftBps, 0.5, 85).toFixed(2));
  const roundTripFeePct = (feeBps * 2) / 100; // bps -> %

  const ema = (period: number, endIdx: number): number => {
    const start = Math.max(0, endIdx - period * 2);
    const k = 2 / (period + 1);
    let val = candles[start].close;
    for (let i = start + 1; i <= endIdx; i++) {
      val = candles[i].close * k + val * (1 - k);
    }
    return val;
  };

  let grossEq = 100;
  let netEq = 100;
  let peakNetEq = 100;
  let maxDrawdownPct = 0;
  let totalSlippagePct = 0;
  let totalFundingPct = 0;
  let attemptedTrades = 0;
  let filledTrades = 0;

  const equityCurve: Array<{ ts: number; grossEq: number; netEq: number }> = [];
  const trades: ExecutionSimResult['trades'] = [];
  const grossTradeRets: number[] = [];
  const netTradeRets: number[] = [];

  let i = 16;
  while (i + 6 < candles.length) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const fast = ema(6, i);
    const slow = ema(14, i);
    const lookbackHigh = Math.max(...candles.slice(i - 10, i).map((c) => c.high));
    const lookbackLow = Math.min(...candles.slice(i - 10, i).map((c) => c.low));

    let side: 'LONG' | 'SHORT' | null = null;
    if (strategyMode === 'momentum_breakout') {
      if (cur.close > lookbackHigh * 0.999 && cur.close > cur.open) side = 'LONG';
      else if (cur.close < lookbackLow * 1.001 && cur.close < cur.open) side = 'SHORT';
    } else if (strategyMode === 'mean_reversion') {
      const zMean = candles.slice(i - 12, i).reduce((s, c) => s + c.close, 0) / 12;
      const dev = (cur.close - zMean) / Math.max(1e-8, zMean);
      if (dev < -0.014) side = 'LONG';
      else if (dev > 0.014) side = 'SHORT';
    } else {
      const prevFast = ema(6, i - 1);
      const prevSlow = ema(14, i - 1);
      if (prevFast <= prevSlow && fast > slow) side = 'LONG';
      else if (prevFast >= prevSlow && fast < slow) side = 'SHORT';
    }

    if (!side) {
      i += 1;
      continue;
    }

    attemptedTrades += 1;
    // Simulate missed fill when latency + bar range causes queue miss on tight limit orders
    const barRangeBps = ((cur.high - cur.low) / Math.max(1e-8, cur.close)) * 10_000;
    const missProbFactor = latencyMs > 400 && barRangeBps < avgSpreadBps * 1.4 && prev.volume < cur.volume * 0.6;
    if (missProbFactor) {
      i += 2;
      continue;
    }

    filledTrades += 1;
    const holdBars = 6;
    const exitCandle = candles[i + holdBars];
    const entryPrice = cur.close;
    const exitPrice = exitCandle.close;

    const rawMovePct =
      side === 'LONG'
        ? ((exitPrice - entryPrice) / Math.max(1e-9, entryPrice)) * 100
        : ((entryPrice - exitPrice) / Math.max(1e-9, entryPrice)) * 100;

    // 2 legs (entry + exit) slippage in %
    const tradeSlippagePct = Number(((perLegSlippageBps * 2) / 100).toFixed(4));
    const hoursHeld = ((exitCandle.timestamp - cur.timestamp) / 3_600_000) || holdBars;
    const fundingPeriods = Math.max(0, hoursHeld / 8);
    const tradeFundingPct = Number(
      ((side === 'LONG' ? fundingRatePctPer8h : -fundingRatePctPer8h * 0.5) * fundingPeriods).toFixed(4)
    );

    const netPct = Number((rawMovePct - roundTripFeePct - tradeSlippagePct - Math.max(0, tradeFundingPct)).toFixed(4));
    const grossPct = Number(rawMovePct.toFixed(4));

    grossEq = Number((grossEq * (1 + grossPct / 100)).toFixed(4));
    netEq = Number((netEq * (1 + netPct / 100)).toFixed(4));
    peakNetEq = Math.max(peakNetEq, netEq);
    const dd = peakNetEq > 0 ? ((peakNetEq - netEq) / peakNetEq) * 100 : 0;
    maxDrawdownPct = Math.max(maxDrawdownPct, dd);

    totalSlippagePct += tradeSlippagePct;
    totalFundingPct += Math.max(0, tradeFundingPct);
    grossTradeRets.push(grossPct);
    netTradeRets.push(netPct);

    equityCurve.push({ ts: exitCandle.timestamp, grossEq, netEq });
    trades.push({
      side,
      entryTs: cur.timestamp,
      exitTs: exitCandle.timestamp,
      entryPrice: Number(entryPrice.toFixed(6)),
      exitPrice: Number(exitPrice.toFixed(6)),
      grossPct,
      netPct,
      slippageBps: perLegSlippageBps,
      feePct: Number(roundTripFeePct.toFixed(4)),
      fundingPct: tradeFundingPct,
    });

    i += holdBars;
  }

  const calcSharpe = (rets: number[]): number => {
    if (rets.length < 2) return 0;
    const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
    const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / rets.length);
    if (sd < 1e-6) return 0;
    return Number(((mean / sd) * Math.sqrt(Math.min(252, rets.length * 4))).toFixed(2));
  };

  return {
    symbol,
    assetClass,
    timeframe,
    strategyMode,
    feeBps,
    latencyMs,
    orderSizeUsd,
    grossReturnPct: Number((grossEq - 100).toFixed(2)),
    netReturnPct: Number((netEq - 100).toFixed(2)),
    slippageCostPct: Number(totalSlippagePct.toFixed(2)),
    fundingCostPct: Number(totalFundingPct.toFixed(2)),
    sharpe: calcSharpe(netTradeRets),
    grossSharpe: calcSharpe(grossTradeRets),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    fillRatePct: attemptedTrades > 0 ? Number(((filledTrades / attemptedTrades) * 100).toFixed(1)) : 100,
    tradesCount: filledTrades,
    avgDepthUsdUsed: Number(avgDepthUsd.toFixed(0)),
    avgSpreadBpsUsed: Number(avgSpreadBps.toFixed(2)),
    equityCurve: equityCurve.slice(-60),
    trades: trades.slice(-40),
  };
}

export async function runAndPersistExecutionSimulation(
  params: ExecutionSimParams & { userId?: number | null }
) {
  const cleanSym = params.symbol.toUpperCase().replace('/USDT', '').trim() || 'BTC';
  const assetClass = params.assetClass ?? 'crypto';
  const timeframe = params.timeframe ?? (assetClass === 'stock' ? '1d' : '1h');

  let candles = params.candles ?? [];
  if (candles.length < 30) {
    if (assetClass === 'stock') {
      const res = await fetchStockCandles(cleanSym, timeframe, 200);
      candles = res?.candles ?? [];
    } else {
      const res = await fetchCandles(cleanSym, timeframe, 240);
      candles = res.candles;
    }
  }

  // Pull real sampled L2 depth & spread telemetry from orderbook_snapshots if available
  let avgBookDepthUsd = params.avgBookDepthUsd;
  let avgSpreadBps = params.avgSpreadBps;
  if (assetClass === 'crypto' && (avgBookDepthUsd == null || avgSpreadBps == null)) {
    try {
      const snaps = await db
        .select()
        .from(orderbookSnapshots)
        .where(eq(orderbookSnapshots.symbol, cleanSym))
        .orderBy(desc(orderbookSnapshots.capturedAt))
        .limit(12);
      if (snaps.length > 0) {
        avgBookDepthUsd =
          snaps.reduce((s, r) => s + (r.bidDepthUsd + r.askDepthUsd) / 2, 0) / snaps.length;
        avgSpreadBps = snaps.reduce((s, r) => s + r.spreadBps, 0) / snaps.length;
      }
    } catch {
      // non-fatal
    }
  }

  const sim = simulateHistoricalExecution({
    ...params,
    symbol: cleanSym,
    assetClass,
    timeframe,
    candles,
    avgBookDepthUsd,
    avgSpreadBps,
  });

  const [saved] = await db
    .insert(executionSimulatorRuns)
    .values({
      userId: params.userId ?? null,
      symbol: sim.symbol,
      assetClass: sim.assetClass,
      timeframe: sim.timeframe,
      strategyMode: sim.strategyMode,
      feeBps: sim.feeBps,
      latencyMs: sim.latencyMs,
      orderSizeUsd: sim.orderSizeUsd,
      grossReturnPct: sim.grossReturnPct,
      netReturnPct: sim.netReturnPct,
      slippageCostPct: sim.slippageCostPct,
      fundingCostPct: sim.fundingCostPct,
      sharpe: sim.sharpe,
      grossSharpe: sim.grossSharpe,
      maxDrawdownPct: sim.maxDrawdownPct,
      fillRatePct: sim.fillRatePct,
      tradesCount: sim.tradesCount,
      equityCurveJson: sim.equityCurve,
      tradesJson: sim.trades,
    })
    .returning();

  return { ...sim, id: saved.id, createdAt: saved.createdAt };
}

export async function getDataFoundationStatus() {
  const ws = getWsCollectorTelemetry();
  const [ticksAgg, booksAgg, recentBooks, recentGaps, recentRuns] = await Promise.all([
    db
      .select({
        totalTicks: sql<number>`count(*)::int`,
        binanceTicks: sql<number>`count(*) filter (where ${marketTicks1m.exchange} = 'Binance')::int`,
        bybitTicks: sql<number>`count(*) filter (where ${marketTicks1m.exchange} = 'Bybit')::int`,
      })
      .from(marketTicks1m)
      .catch(() => [{ totalTicks: 0, binanceTicks: 0, bybitTicks: 0 }]),
    db
      .select({
        totalSnapshots: sql<number>`count(*)::int`,
      })
      .from(orderbookSnapshots)
      .catch(() => [{ totalSnapshots: 0 }]),
    db
      .select()
      .from(orderbookSnapshots)
      .orderBy(desc(orderbookSnapshots.capturedAt))
      .limit(12)
      .catch(() => []),
    db
      .select()
      .from(dataQualityGaps)
      .orderBy(desc(dataQualityGaps.detectedAt))
      .limit(20)
      .catch(() => []),
    db
      .select()
      .from(executionSimulatorRuns)
      .orderBy(desc(executionSimulatorRuns.createdAt))
      .limit(15)
      .catch(() => []),
  ]);

  return {
    wsCollector: {
      ...ws,
      lastSnapshotAt,
      lastGapScanAt,
      persisted1mTicksTotal: ticksAgg[0]?.totalTicks ?? 0,
      persistedBinanceTicks: ticksAgg[0]?.binanceTicks ?? 0,
      persistedBybitTicks: ticksAgg[0]?.bybitTicks ?? 0,
    },
    orderbookStore: {
      totalSnapshots: booksAgg[0]?.totalSnapshots ?? 0,
      recentSnapshots: recentBooks,
    },
    qualityGaps: recentGaps,
    simulationRuns: recentRuns,
  };
}

export function startDataFoundationCollectors() {
  if (collectorsStarted) return;
  collectorsStarted = true;

  // Flush aggregated 1m WS ticks every 30s
  setInterval(() => {
    void flushPendingMarketTicks();
  }, 30_000);

  // Sample compressed top-10 L2 Order-Book snapshots every 45s
  setTimeout(() => {
    void captureOrderBookSnapshots(L2_SNAPSHOT_SYMBOLS.slice(0, 6));
    setInterval(() => {
      void captureOrderBookSnapshots(L2_SNAPSHOT_SYMBOLS.slice(0, 6));
    }, 45_000);
  }, 6_000);

  // Initial gap scan 20s after boot, then every 30 mins
  setTimeout(() => {
    void scanMarketDataQuality().catch(() => {});
    setInterval(() => {
      void scanMarketDataQuality().catch(() => {});
    }, 30 * 60_000);
  }, 20_000);
}
