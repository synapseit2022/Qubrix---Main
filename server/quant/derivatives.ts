import {
  Candle,
  DerivativesAnalysis,
  LiquidationSweepSignal,
  SmartMoneyAnalysis,
  TechnicalIndicatorsResult,
} from '../../src/types/quant.ts';
import {
  getLiveCvdFlow,
  getLiveLiquidationFlow,
  smoothOrderBookMetrics,
} from '../providers/marketData.ts';

function computeLiquidationSweepSignal(params: {
  spotPrice: number;
  candles: Candle[];
  smc: SmartMoneyAnalysis;
  clusters: DerivativesAnalysis['estimatedLiquidationClusters'];
  openInterestChange1hPct: number | null;
  liveLiqImbalancePct: number | null;
}): LiquidationSweepSignal {
  const { spotPrice, candles, smc, clusters, openInterestChange1hPct, liveLiqImbalancePct } = params;
  const recent = candles.slice(-8);
  const latestClose = recent[recent.length - 1]?.close ?? spotPrice;

  // 1. Check recent sell-side stop sweep & reclaim (bullish reversal magnet)
  for (const ssl of smc.sellSideLiquidity.slice(0, 3)) {
    const swept = recent.some((c) => c.low <= ssl * 0.999 && c.close > ssl);
    if (swept && latestClose >= ssl) {
      const bonus = (openInterestChange1hPct ?? 0) < -0.5 || (liveLiqImbalancePct ?? 0) <= -20 ? 15 : 0;
      return {
        status: 'sell_side_reclaim',
        magnetPrice: ssl,
        distancePct: Number((((latestClose - ssl) / Math.max(1e-9, latestClose)) * 100).toFixed(2)),
        strengthScore: Math.min(95, 72 + bonus),
        note: `Swept sell-side stops below ${ssl.toFixed(latestClose > 10 ? 2 : 5)} & reclaimed level (exhaustion reversal bullish).`,
      };
    }
  }

  // 2. Check recent buy-side stop sweep & rejection (bearish bull-trap)
  for (const bsl of smc.buySideLiquidity.slice(0, 3)) {
    const swept = recent.some((c) => c.high >= bsl * 1.001 && c.close < bsl);
    if (swept && latestClose <= bsl) {
      const bonus = (openInterestChange1hPct ?? 0) < -0.5 || (liveLiqImbalancePct ?? 0) >= 20 ? 15 : 0;
      return {
        status: 'buy_side_rejection',
        magnetPrice: bsl,
        distancePct: Number((((bsl - latestClose) / Math.max(1e-9, latestClose)) * 100).toFixed(2)),
        strengthScore: Math.min(95, 72 + bonus),
        note: `Swept buy-side stops above ${bsl.toFixed(latestClose > 10 ? 2 : 5)} & rejected back inside range (bearish trap).`,
      };
    }
  }

  // 3. Nearest dense overhead/below liquidation cluster magnet within 0.6%-4.5%
  const nearbyAbove = clusters
    .filter((c) => c.side === 'short_liq' && c.price > spotPrice * 1.006 && c.price <= spotPrice * 1.045)
    .sort((a, b) => b.estimatedDensityScore - a.estimatedDensityScore)[0];
  const nearbyBelow = clusters
    .filter((c) => c.side === 'long_liq' && c.price < spotPrice * 0.994 && c.price >= spotPrice * 0.955)
    .sort((a, b) => b.estimatedDensityScore - a.estimatedDensityScore)[0];

  if (nearbyAbove && (!nearbyBelow || nearbyAbove.estimatedDensityScore >= nearbyBelow.estimatedDensityScore)) {
    const dist = Number((((nearbyAbove.price - spotPrice) / spotPrice) * 100).toFixed(2));
    return {
      status: 'magnet_above',
      magnetPrice: nearbyAbove.price,
      distancePct: dist,
      strengthScore: nearbyAbove.estimatedDensityScore,
      note: `High-density ${nearbyAbove.leverageTier} short-liq cluster +${dist}% overhead acting as upside liquidity magnet.`,
    };
  }
  if (nearbyBelow) {
    const dist = Number((((spotPrice - nearbyBelow.price) / spotPrice) * 100).toFixed(2));
    return {
      status: 'magnet_below',
      magnetPrice: nearbyBelow.price,
      distancePct: -dist,
      strengthScore: nearbyBelow.estimatedDensityScore,
      note: `High-density ${nearbyBelow.leverageTier} long-liq cluster -${dist}% below acting as downside sweep magnet.`,
    };
  }

  return {
    status: 'neutral',
    magnetPrice: null,
    distancePct: null,
    strengthScore: 30,
    note: 'No imminent liquidation sweep or clustered leverage magnet within 4.5%.',
  };
}

export function buildDerivativesAnalysis(params: {
  symbol: string;
  exchangeSource: string;
  spotPrice: number;
  perpPrice: number | null;
  openInterestUsd: number | null;
  openInterestHistory: Array<{ timestamp: number; openInterestUsd: number }>;
  fundingRatePct: number | null;
  crossExchangeFundingMeanPct?: number | null;
  fundingHistory: Array<{ timestamp: number; fundingRatePct: number }>;
  longShortRatio: number | null;
  takerBuySellRatio: number | null;
  perpVolume24hUsd: number | null;
  spotVolume24hUsd: number | null;
  optionsTelemetry?: DerivativesAnalysis['optionsTelemetry'];
  orderBook: DerivativesAnalysis['orderBook'];
  takerRatioHistory?: Array<{ timestamp: number; buySellRatio: number }>;
  basisHistory?: Array<{ timestamp: number; basisPct: number }>;
  whaleRatioHistory?: Array<{ timestamp: number; longShortRatio: number }>;
  venueLeadExchange?: 'Binance' | 'Bybit' | 'Parity';
  venueLeadBps?: number | null;
  candles: Candle[];
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
}): DerivativesAnalysis {
  const {
    symbol,
    exchangeSource,
    spotPrice,
    perpPrice,
    openInterestUsd,
    openInterestHistory,
    fundingRatePct,
    crossExchangeFundingMeanPct = null,
    fundingHistory,
    longShortRatio,
    takerBuySellRatio,
    perpVolume24hUsd,
    spotVolume24hUsd,
    optionsTelemetry = null,
    orderBook,
    takerRatioHistory = [],
    basisHistory = [],
    whaleRatioHistory = [],
    venueLeadExchange = 'Parity',
    venueLeadBps = null,
    candles,
    indicators,
    smc,
  } = params;

  const basisPct =
    perpPrice !== null && spotPrice > 0
      ? Number((((perpPrice - spotPrice) / spotPrice) * 100).toFixed(4))
      : null;

  let basisVelocityPct: number | null = null;
  if (basisHistory.length >= 4) {
    const recentBasis = basisHistory[basisHistory.length - 1].basisPct;
    const earlierBasis = basisHistory[Math.max(0, basisHistory.length - 4)].basisPct;
    basisVelocityPct = Number((recentBasis - earlierBasis).toFixed(4));
  }

  let openInterestChange1hPct: number | null = null;
  let openInterestChange24hPct: number | null = null;
  if (openInterestHistory.length >= 2) {
    const latest = openInterestHistory[openInterestHistory.length - 1].openInterestUsd;
    const prev1h = openInterestHistory[Math.max(0, openInterestHistory.length - 2)].openInterestUsd;
    const first = openInterestHistory[0].openInterestUsd;
    if (prev1h > 0) openInterestChange1hPct = Number((((latest - prev1h) / prev1h) * 100).toFixed(2));
    if (first > 0) openInterestChange24hPct = Number((((latest - first) / first) * 100).toFixed(2));
  }

  const fundingAnnualizedPct =
    fundingRatePct !== null ? Number((fundingRatePct * 3 * 365).toFixed(2)) : null;

  // Estimated liquidation clusters derived from swing highs/lows and leverage tiers (explicitly labeled as estimated)
  const estimatedLiquidationClusters: DerivativesAnalysis['estimatedLiquidationClusters'] = [];
  const tiers = [
    { label: '100x', pct: 0.009, weight: 35 },
    { label: '50x', pct: 0.019, weight: 65 },
    { label: '25x', pct: 0.038, weight: 90 },
    { label: '10x', pct: 0.095, weight: 70 },
  ];
  for (const t of tiers) {
    estimatedLiquidationClusters.push({
      price: Number((spotPrice * (1 - t.pct)).toFixed(spotPrice > 10 ? 2 : 5)),
      side: 'long_liq',
      leverageTier: t.label,
      estimatedDensityScore: t.weight,
      sourceLabel: 'Estimated (Model-Derived)',
    });
    estimatedLiquidationClusters.push({
      price: Number((spotPrice * (1 + t.pct)).toFixed(spotPrice > 10 ? 2 : 5)),
      side: 'short_liq',
      leverageTier: t.label,
      estimatedDensityScore: t.weight,
      sourceLabel: 'Estimated (Model-Derived)',
    });
  }
  for (const bsl of smc.buySideLiquidity.slice(0, 2)) {
    estimatedLiquidationClusters.push({
      price: bsl,
      side: 'short_liq',
      leverageTier: 'Swing Stop Pool',
      estimatedDensityScore: 95,
      sourceLabel: 'Estimated (Model-Derived)',
    });
  }
  for (const ssl of smc.sellSideLiquidity.slice(0, 2)) {
    estimatedLiquidationClusters.push({
      price: ssl,
      side: 'long_liq',
      leverageTier: 'Swing Stop Pool',
      estimatedDensityScore: 95,
      sourceLabel: 'Estimated (Model-Derived)',
    });
  }

  // Classify derivatives & order-flow market regimes
  const marketRegimes: string[] = [];
  const priceChangeRecent =
    candles.length >= 6
      ? ((candles[candles.length - 1].close - candles[candles.length - 6].close) /
          candles[candles.length - 6].close) *
        100
      : 0;

  if (openInterestChange24hPct !== null) {
    if (openInterestChange24hPct > 3.5) marketRegimes.push('Open Interest Expansion');
    else if (openInterestChange24hPct < -3.5) marketRegimes.push('Open Interest Contraction');
  }

  if (priceChangeRecent > 1.5 && fundingRatePct !== null && fundingRatePct < 0 && (openInterestChange1hPct ?? 0) < 0) {
    marketRegimes.push('Short Squeeze');
  } else if (priceChangeRecent < -1.5 && fundingRatePct !== null && fundingRatePct > 0.02 && (openInterestChange1hPct ?? 0) < 0) {
    marketRegimes.push('Long Squeeze');
  }

  if (priceChangeRecent > 0.5 && (openInterestChange24hPct ?? 0) > 2 && (takerBuySellRatio ?? 1) > 1.05) {
    marketRegimes.push('Long Accumulation');
  } else if (priceChangeRecent < -0.5 && (openInterestChange24hPct ?? 0) > 2 && (takerBuySellRatio ?? 1) < 0.95) {
    marketRegimes.push('Short Accumulation');
  }

  // Spot-vs-Perp Basis Divergence check
  if (priceChangeRecent > 0.8 && (basisVelocityPct ?? 0) <= 0.005 && (fundingRatePct ?? 0) <= 0.015) {
    marketRegimes.push('Organic Spot Accumulation');
  } else if (priceChangeRecent > 1.0 && (basisVelocityPct ?? 0) >= 0.03 && (fundingRatePct ?? 0) >= 0.03) {
    marketRegimes.push('Over-Leveraged Perp Chase');
  }

  // Bullish / Bearish RSI divergence check over last 15 candles
  if (candles.length >= 20 && indicators.momentum.rsi14 !== null) {
    const midIdx = candles.length - 10;
    const minRecent = Math.min(...candles.slice(-6).map((c) => c.low));
    const minPrior = Math.min(...candles.slice(-18, -6).map((c) => c.low));
    const maxRecent = Math.max(...candles.slice(-6).map((c) => c.high));
    const maxPrior = Math.max(...candles.slice(-18, -6).map((c) => c.high));
    const rsiNow = indicators.momentum.rsi14;
    const rsiEarlier = indicators.series[Math.max(0, indicators.series.length - 10)]?.rsi14 ?? rsiNow;
    if (minRecent < minPrior && rsiNow > rsiEarlier + 3 && candles[midIdx]) {
      marketRegimes.push('Bullish Divergence');
    } else if (maxRecent > maxPrior && rsiNow < rsiEarlier - 3) {
      marketRegimes.push('Bearish Divergence');
    }
  }

  // L2 Order-Book Micro-Price, Depth Slope & Anti-Spoofing Time-Weighted EMA
  let microPrice: number | null = null;
  let rawSlope: number | null = null;
  if (orderBook && orderBook.topBids.length > 0 && orderBook.topAsks.length > 0) {
    const topBid = orderBook.topBids[0];
    const topAsk = orderBook.topAsks[0];
    const topVolSum = topBid.quantity + topAsk.quantity;
    if (topVolSum > 0) {
      microPrice = Number(
        ((topBid.price * topAsk.quantity + topAsk.price * topBid.quantity) / topVolSum).toFixed(
          spotPrice > 10 ? 3 : 6
        )
      );
    }
    const nearBidUsd = orderBook.topBids.slice(0, 3).reduce((s, l) => s + l.totalUsd, 0);
    const nearAskUsd = orderBook.topAsks.slice(0, 3).reduce((s, l) => s + l.totalUsd, 0);
    if (nearBidUsd + nearAskUsd > 0) {
      rawSlope = Number(((nearBidUsd - nearAskUsd) / (nearBidUsd + nearAskUsd)).toFixed(4));
    }
  }

  const smoothedBook = orderBook
    ? smoothOrderBookMetrics(symbol, orderBook.bidAskImbalance, rawSlope)
    : null;
  const orderBookSlope = smoothedBook?.smoothedSlope ?? rawSlope;
  const smoothedOrderBookImbalance = smoothedBook?.smoothedImb ?? null;

  const liveLiq = getLiveLiquidationFlow(symbol);
  if (liveLiq.eventCount1h >= 2 && liveLiq.netImbalancePct !== null) {
    if (liveLiq.netImbalancePct >= 35) marketRegimes.push('Short Liquidation Cascade');
    else if (liveLiq.netImbalancePct <= -35) marketRegimes.push('Long Liquidation Flush');
  }

  const liquidationSweep = computeLiquidationSweepSignal({
    spotPrice,
    candles,
    smc,
    clusters: estimatedLiquidationClusters,
    openInterestChange1hPct,
    liveLiqImbalancePct: liveLiq.netImbalancePct,
  });
  if (liquidationSweep.status === 'sell_side_reclaim') marketRegimes.push('Sell-Side Sweep Reclaim');
  else if (liquidationSweep.status === 'buy_side_rejection') marketRegimes.push('Buy-Side Bull-Trap Sweep');

  const liveCvd = getLiveCvdFlow(symbol);
  if (liveCvd.cvdDivergence === 'bullish') marketRegimes.push('Bullish @aggTrade CVD Absorption');
  else if (liveCvd.cvdDivergence === 'bearish') marketRegimes.push('Bearish @aggTrade CVD Distribution');

  if (marketRegimes.length === 0) {
    marketRegimes.push('Balanced Derivatives Flow');
  }

  return {
    symbol,
    exchangeSource,
    available: Boolean(openInterestUsd || fundingRatePct !== null || orderBook),
    lastUpdated: Date.now(),
    spotPrice,
    perpPrice,
    basisPct,
    basisVelocityPct,
    venueLeadExchange,
    venueLeadBps,
    openInterestUsd,
    openInterestChange1hPct,
    openInterestChange24hPct,
    fundingRatePct,
    crossExchangeFundingMeanPct,
    fundingAnnualizedPct,
    fundingHistory,
    openInterestHistory,
    takerRatioHistory,
    basisHistory,
    whaleRatioHistory,
    longShortRatio,
    takerBuySellRatio,
    perpVolume24hUsd,
    spotVolume24hUsd,
    orderBook,
    microPrice,
    orderBookSlope,
    smoothedOrderBookImbalance,
    liveLiquidationFlow: liveLiq,
    liveCvdFlow: liveCvd,
    optionsTelemetry,
    liquidationSweep,
    exchangeLiquidationsNote:
      'Bybit Linear OI, Binance & Bybit cross-venue funding/basis, historical taker flow, time-weighted L2 slope, Binance @aggTrade CVD, and !forceOrder liquidation tape are streaming in real time; price-level leverage clusters below are model estimates.',
    estimatedLiquidationClusters: estimatedLiquidationClusters.sort((a, b) => a.price - b.price),
    marketRegimes,
  };
}
