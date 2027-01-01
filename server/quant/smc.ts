import {
  Candle,
  FairValueGap,
  LiquiditySweep,
  OrderBlock,
  SmartMoneyAnalysis,
  StructureEvent,
} from '../../src/types/quant.ts';

interface SwingPoint {
  index: number;
  price: number;
  timestamp: number;
  type: 'high' | 'low';
}

function detectSwings(candles: Candle[], lookback = 3): SwingPoint[] {
  const swings: SwingPoint[] = [];
  for (let i = lookback; i < candles.length - lookback; i++) {
    let isHigh = true;
    let isLow = true;
    for (let k = i - lookback; k <= i + lookback; k++) {
      if (k === i) continue;
      if (candles[k].high >= candles[i].high) isHigh = false;
      if (candles[k].low <= candles[i].low) isLow = false;
    }
    if (isHigh) {
      swings.push({ index: i, price: candles[i].high, timestamp: candles[i].timestamp, type: 'high' });
    }
    if (isLow) {
      swings.push({ index: i, price: candles[i].low, timestamp: candles[i].timestamp, type: 'low' });
    }
  }
  return swings;
}

function clusterLevels(levels: number[], tolerancePct = 0.008): number[] {
  if (levels.length === 0) return [];
  const sorted = [...levels].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const lastCluster = clusters[clusters.length - 1];
    const clusterMean = lastCluster.reduce((a, b) => a + b, 0) / lastCluster.length;
    if (Math.abs(sorted[i] - clusterMean) / clusterMean <= tolerancePct) {
      lastCluster.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters
    .sort((a, b) => b.length - a.length)
    .slice(0, 5)
    .map((c) => c.reduce((a, b) => a + b, 0) / c.length)
    .sort((a, b) => a - b);
}

export function analyzeSmartMoneyConcepts(candles: Candle[]): SmartMoneyAnalysis {
  const n = candles.length;
  const recent = candles.slice(Math.max(0, n - 150));
  const m = recent.length;
  const latestClose = recent[m - 1]?.close ?? 0;

  const swings = detectSwings(recent, 3);
  const swingHighs = swings.filter((s) => s.type === 'high');
  const swingLows = swings.filter((s) => s.type === 'low');

  // BOS & CHoCH detection
  const structureEvents: StructureEvent[] = [];
  let trendBias: 'bullish' | 'bearish' | 'ranging' = 'ranging';
  let lastSwingHigh: SwingPoint | null = swingHighs[0] ?? null;
  let lastSwingLow: SwingPoint | null = swingLows[0] ?? null;

  for (let i = 4; i < m; i++) {
    const newHigh = swingHighs.find((s) => s.index === i - 3);
    if (newHigh) lastSwingHigh = newHigh;
    const newLow = swingLows.find((s) => s.index === i - 3);
    if (newLow) lastSwingLow = newLow;

    const c = recent[i];
    if (lastSwingHigh && c.close > lastSwingHigh.price && recent[i - 1].close <= lastSwingHigh.price) {
      const eventType: 'BOS' | 'CHoCH' = trendBias === 'bearish' ? 'CHoCH' : 'BOS';
      trendBias = 'bullish';
      structureEvents.push({
        type: eventType,
        direction: 'bullish',
        price: lastSwingHigh.price,
        timestamp: c.timestamp,
      });
      lastSwingHigh = null;
    } else if (lastSwingLow && c.close < lastSwingLow.price && recent[i - 1].close >= lastSwingLow.price) {
      const eventType: 'BOS' | 'CHoCH' = trendBias === 'bullish' ? 'CHoCH' : 'BOS';
      trendBias = 'bearish';
      structureEvents.push({
        type: eventType,
        direction: 'bearish',
        price: lastSwingLow.price,
        timestamp: c.timestamp,
      });
      lastSwingLow = null;
    }
  }

  // Fair Value Gaps (3-candle imbalance)
  const fairValueGaps: FairValueGap[] = [];
  for (let i = 2; i < m; i++) {
    const c0 = recent[i - 2];
    const c2 = recent[i];
    if (c2.low > c0.high) {
      const bottom = c0.high;
      const top = c2.low;
      const mitigated = recent.slice(i + 1).some((k) => k.low <= bottom);
      if (!mitigated && (top - bottom) / bottom > 0.001) {
        fairValueGaps.push({ direction: 'bullish', top, bottom, timestamp: recent[i - 1].timestamp, mitigated });
      }
    } else if (c2.high < c0.low) {
      const top = c0.low;
      const bottom = c2.high;
      const mitigated = recent.slice(i + 1).some((k) => k.high >= top);
      if (!mitigated && (top - bottom) / bottom > 0.001) {
        fairValueGaps.push({ direction: 'bearish', top, bottom, timestamp: recent[i - 1].timestamp, mitigated });
      }
    }
  }

  // Order Blocks (last opposing candle prior to strong displacement)
  const orderBlocks: OrderBlock[] = [];
  for (let i = 2; i < m - 2; i++) {
    const c = recent[i];
    const next1 = recent[i + 1];
    const next2 = recent[i + 2];
    const bodyC = Math.abs(c.close - c.open);
    const impulseUp = next1.close > next1.open && next2.close > next2.open && next2.close > c.high;
    const impulseDown = next1.close < next1.open && next2.close < next2.open && next2.close < c.low;

    if (c.close < c.open && impulseUp && next1.close - next1.open > bodyC * 1.1) {
      orderBlocks.push({
        direction: 'bullish',
        high: c.high,
        low: c.low,
        timestamp: c.timestamp,
        strength: Number(((next2.close - c.low) / Math.max(c.low, 1e-8) * 100).toFixed(2)),
      });
    } else if (c.close > c.open && impulseDown && next1.open - next1.close > bodyC * 1.1) {
      orderBlocks.push({
        direction: 'bearish',
        high: c.high,
        low: c.low,
        timestamp: c.timestamp,
        strength: Number(((c.high - next2.close) / Math.max(c.high, 1e-8) * 100).toFixed(2)),
      });
    }
  }

  // Liquidity Sweeps (wick beyond swing high/low with close back inside)
  const liquiditySweeps: LiquiditySweep[] = [];
  for (let i = Math.max(5, m - 40); i < m; i++) {
    const c = recent[i];
    for (const sh of swingHighs) {
      if (sh.index < i - 3 && sh.index > i - 45) {
        if (c.high > sh.price && c.close < sh.price) {
          liquiditySweeps.push({
            side: 'buy-side',
            sweptLevel: sh.price,
            wickExtreme: c.high,
            timestamp: c.timestamp,
          });
          break;
        }
      }
    }
    for (const sl of swingLows) {
      if (sl.index < i - 3 && sl.index > i - 45) {
        if (c.low < sl.price && c.close > sl.price) {
          liquiditySweeps.push({
            side: 'sell-side',
            sweptLevel: sl.price,
            wickExtreme: c.low,
            timestamp: c.timestamp,
          });
          break;
        }
      }
    }
  }

  const buySideLiquidity = swingHighs
    .filter((s) => s.price > latestClose)
    .map((s) => s.price)
    .sort((a, b) => a - b)
    .slice(0, 4);

  const sellSideLiquidity = swingLows
    .filter((s) => s.price < latestClose)
    .map((s) => s.price)
    .sort((a, b) => b - a)
    .slice(0, 4);

  const supportLevels = clusterLevels(
    swingLows.filter((s) => s.price <= latestClose * 1.01).map((s) => s.price)
  );
  const resistanceLevels = clusterLevels(
    swingHighs.filter((s) => s.price >= latestClose * 0.99).map((s) => s.price)
  );

  const supplyZones = orderBlocks
    .filter((ob) => ob.direction === 'bearish' && ob.low >= latestClose * 0.98)
    .slice(-3)
    .map((ob) => ({ top: ob.high, bottom: ob.low }));

  const demandZones = orderBlocks
    .filter((ob) => ob.direction === 'bullish' && ob.high <= latestClose * 1.02)
    .slice(-3)
    .map((ob) => ({ top: ob.high, bottom: ob.low }));

  // Dealing Range & Premium / Discount
  const rangeWindow = recent.slice(Math.max(0, m - 72));
  const rangeHigh = Math.max(...rangeWindow.map((c) => c.high));
  const rangeLow = Math.min(...rangeWindow.map((c) => c.low));
  const equilibrium = (rangeHigh + rangeLow) / 2;
  const span = Math.max(rangeHigh - rangeLow, 1e-9);
  const positionPct = ((latestClose - rangeLow) / span) * 100;
  const currentZone =
    positionPct > 55 ? 'premium' : positionPct < 45 ? 'discount' : 'equilibrium';

  // Fibonacci Retracements & Extensions from dealing range
  const retracements: Record<string, number> = {
    '0.236': rangeHigh - span * 0.236,
    '0.382': rangeHigh - span * 0.382,
    '0.500': equilibrium,
    '0.618': rangeHigh - span * 0.618,
    '0.786': rangeHigh - span * 0.786,
  };
  const extensions: Record<string, number> = {
    '1.272': rangeLow + span * 1.272,
    '1.618': rangeLow + span * 1.618,
    '2.000': rangeLow + span * 2.0,
  };

  return {
    currentBias: trendBias,
    structureEvents: structureEvents.slice(-8),
    fairValueGaps: fairValueGaps.slice(-6),
    orderBlocks: orderBlocks.slice(-6),
    liquiditySweeps: liquiditySweeps.slice(-6),
    buySideLiquidity,
    sellSideLiquidity,
    supportLevels,
    resistanceLevels,
    supplyZones,
    demandZones,
    dealingRange: {
      high: rangeHigh,
      low: rangeLow,
      equilibrium,
      currentZone,
      positionPct,
    },
    fibonacci: {
      swingHigh: rangeHigh,
      swingLow: rangeLow,
      retracements,
      extensions,
    },
  };
}
