import {
  DEFAULT_SIGNAL_WEIGHTS,
  DerivativesAnalysis,
  HorizonForecast,
  SignalBreakdown,
  SignalLabel,
  SignalWeights,
  SmartMoneyAnalysis,
  StockFundamentals,
  StockOptionsFlowMetrics,
  StockSessionInfo,
  TechnicalIndicatorsResult,
} from '../../src/types/quant.ts';

function clamp(val: number, min = -100, max = 100): number {
  return Math.max(min, Math.min(max, val));
}

export function computeDeterministicSignal(params: {
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  forecast24h: HorizonForecast | null;
  derivatives: DerivativesAnalysis | null;
  fearGreedValue: number | null;
  mtfBiasScore?: number | null;
  btcDominancePct?: number | null;
  symbol?: string;
  weights?: SignalWeights;
}): SignalBreakdown {
  const {
    indicators,
    smc,
    forecast24h,
    derivatives,
    fearGreedValue,
    mtfBiasScore,
    btcDominancePct,
    symbol,
  } = params;
  const w = params.weights ?? DEFAULT_SIGNAL_WEIGHTS;
  const weightTotal =
    w.technical + w.structure + w.forecast + w.derivatives + w.volume + w.sentiment || 100;

  const reasoning: string[] = [];
  const chop14 = indicators.trend.chop14;
  const isChoppy = chop14 !== null && chop14 > 61.8;
  const isCleanTrend = chop14 !== null && chop14 < 38.2;
  const adxVal = indicators.trend.adx.adx;

  // 1. Technical Analysis Score (-100 to +100) — regime-adaptive trend + momentum + mean-reversion
  let techScore = 0;
  const close = indicators.latestClose;
  const trendMultiplier = isChoppy ? 0.55 : isCleanTrend || (adxVal ?? 0) >= 28 ? 1.25 : 1.0;

  if (indicators.trend.ema20 && indicators.trend.ema50) {
    if (close > indicators.trend.ema20 && indicators.trend.ema20 > indicators.trend.ema50) {
      techScore += 28 * trendMultiplier;
      reasoning.push('Price trading above bullish EMA20/EMA50 alignment');
    } else if (close < indicators.trend.ema20 && indicators.trend.ema20 < indicators.trend.ema50) {
      techScore -= 28 * trendMultiplier;
      reasoning.push('Price below bearish EMA20/EMA50 stack');
    }
  }

  // Hull Moving Average low-lag directional bias
  if (indicators.trend.hma20 !== null && indicators.trend.hmaSlopePct !== null) {
    if (close > indicators.trend.hma20 && indicators.trend.hmaSlopePct > 0.05) {
      techScore += 12 * trendMultiplier;
    } else if (close < indicators.trend.hma20 && indicators.trend.hmaSlopePct < -0.05) {
      techScore -= 12 * trendMultiplier;
    }
  }

  // Ichimoku Cloud Bias
  if (indicators.trend.ichimoku.cloudBias === 'bullish') techScore += 10 * trendMultiplier;
  else if (indicators.trend.ichimoku.cloudBias === 'bearish') techScore -= 10 * trendMultiplier;

  if (indicators.trend.supertrend.direction === 'bullish') {
    techScore += 16 * trendMultiplier;
  } else {
    techScore -= 16 * trendMultiplier;
  }

  if (indicators.trend.macd.histogram !== null) {
    techScore += indicators.trend.macd.histogram > 0 ? 12 : -12;
    if (indicators.trend.macd.crossover === 'bullish') {
      techScore += 14;
      reasoning.push('Fresh bullish MACD signal-line crossover');
    } else if (indicators.trend.macd.crossover === 'bearish') {
      techScore -= 14;
      reasoning.push('Fresh bearish MACD signal-line crossover');
    }
  }

  const rsi14 = indicators.momentum.rsi14;
  if (rsi14 !== null) {
    if (rsi14 < 30) {
      techScore += isChoppy ? 26 : 18;
      reasoning.push(`RSI(14) oversold at ${rsi14.toFixed(1)} (mean-reversion upside)`);
    } else if (rsi14 > 70) {
      techScore -= isChoppy ? 24 : 14;
      reasoning.push(`RSI(14) overbought at ${rsi14.toFixed(1)} (exhaustion risk)`);
    } else if (rsi14 >= 52 && rsi14 <= 68) {
      techScore += 10;
    } else if (rsi14 <= 48 && rsi14 >= 32) {
      techScore -= 10;
    }
  }

  // RSI Divergence + Fisher Transform + Z-Score extremes
  if (indicators.momentum.rsiDivergence === 'bullish') {
    techScore += 22;
    reasoning.push('Bullish RSI(14) swing divergence detected');
  } else if (indicators.momentum.rsiDivergence === 'bearish') {
    techScore -= 22;
    reasoning.push('Bearish RSI(14) swing divergence detected');
  }

  if (indicators.momentum.fisherTransform !== null) {
    if (indicators.momentum.fisherTransform < -1.8) techScore += 10;
    else if (indicators.momentum.fisherTransform > 1.8) techScore -= 10;
  }

  if (indicators.volatility.zScore20 !== null) {
    if (indicators.volatility.zScore20 <= -2.0) {
      techScore += 12;
      reasoning.push(`Price statistically extended below mean (Z-Score ${indicators.volatility.zScore20.toFixed(2)})`);
    } else if (indicators.volatility.zScore20 >= 2.0) {
      techScore -= 12;
      reasoning.push(`Price statistically extended above mean (Z-Score +${indicators.volatility.zScore20.toFixed(2)})`);
    }
  }

  if (indicators.volatility.ttmSqueeze) {
    reasoning.push('TTM Volatility Squeeze active (BB inside Keltner — imminent expansion setup)');
  }

  if (mtfBiasScore != null && Number.isFinite(mtfBiasScore)) {
    techScore += mtfBiasScore * 18;
    if (Math.abs(mtfBiasScore) >= 0.5) {
      reasoning.push(
        `Multi-timeframe confluence ${mtfBiasScore > 0 ? 'bullish' : 'bearish'} (${(mtfBiasScore * 100).toFixed(0)}%)`
      );
    }
  }

  techScore = clamp(techScore);

  // 2. Market Structure (Smart Money Concepts) Score
  let structScore = 0;
  if (smc.currentBias === 'bullish') {
    structScore += 45;
    reasoning.push('Smart Money market structure bias is bullish (higher highs/lows)');
  } else if (smc.currentBias === 'bearish') {
    structScore -= 45;
    reasoning.push('Smart Money market structure bias is bearish (lower lows)');
  }
  const latestEvent = smc.structureEvents[smc.structureEvents.length - 1];
  if (latestEvent) {
    structScore += latestEvent.direction === 'bullish' ? 25 : -25;
    reasoning.push(`Latest structure event: ${latestEvent.direction.toUpperCase()} ${latestEvent.type}`);
  }
  if (smc.dealingRange.currentZone === 'discount') {
    structScore += 20;
    reasoning.push(`Price positioned in discount zone (${smc.dealingRange.positionPct.toFixed(0)}% of range)`);
  } else if (smc.dealingRange.currentZone === 'premium') {
    structScore -= 15;
  }
  structScore = clamp(structScore);

  // 3. Quantitative Forecast Score
  let forecastScore = 0;
  if (forecast24h) {
    const probEdge = forecast24h.bullishProb - forecast24h.bearishProb; // -100 to +100
    const retComponent = clamp(forecast24h.expectedChangePct * 12, -50, 50);
    forecastScore = clamp(0.6 * probEdge + 0.4 * retComponent);
    reasoning.push(
      `24H Ensemble forecasts ${forecast24h.expectedChangePct >= 0 ? '+' : ''}${forecast24h.expectedChangePct.toFixed(2)}% (${forecast24h.bullishProb}% bull / ${forecast24h.bearishProb}% bear)`
    );
  }

  // 4. Derivatives & Order Flow Score
  let derivScore = 0;
  if (derivatives && derivatives.available) {
    if (derivatives.orderBook) {
      const imb = derivatives.smoothedOrderBookImbalance ?? derivatives.orderBook.bidAskImbalance;
      const slope = derivatives.orderBookSlope ?? 0;
      derivScore += clamp(imb * 45 + slope * 30, -40, 40);
      if (Math.abs(imb) > 0.2) {
        reasoning.push(
          `Smoothed L2 book ${imb > 0 ? 'bid' : 'ask'} depth imbalance ${(imb * 100).toFixed(1)}%`
        );
      }
    }
    const effectiveFunding = derivatives.crossExchangeFundingMeanPct ?? derivatives.fundingRatePct;
    if (effectiveFunding !== null) {
      if (effectiveFunding > 0.04) {
        derivScore -= 25;
        reasoning.push(`Elevated cross-exchange funding (${effectiveFunding.toFixed(4)}%) flags long crowding`);
      } else if (effectiveFunding < -0.02) {
        derivScore += 30;
        reasoning.push(`Negative cross-exchange funding (${effectiveFunding.toFixed(4)}%) creates short-squeeze fuel`);
      }
    }
    if (derivatives.takerBuySellRatio !== null) {
      if (derivatives.takerBuySellRatio > 1.1) derivScore += 20;
      else if (derivatives.takerBuySellRatio < 0.9) derivScore -= 20;
    }
    if (
      derivatives.liveCvdFlow &&
      derivatives.liveCvdFlow.tradeCount15m >= 25 &&
      derivatives.liveCvdFlow.cvdImbalance15mPct !== null
    ) {
      const cvdImb = derivatives.liveCvdFlow.cvdImbalance15mPct;
      derivScore += clamp(cvdImb / 3.5, -18, 18);
      if (derivatives.liveCvdFlow.cvdDivergence === 'bullish') {
        derivScore += 18;
        reasoning.push(
          `Live @aggTrade 15m CVD (${cvdImb > 0 ? '+' : ''}${cvdImb.toFixed(1)}%) signals bullish limit absorption`
        );
      } else if (derivatives.liveCvdFlow.cvdDivergence === 'bearish') {
        derivScore -= 18;
        reasoning.push(
          `Live @aggTrade 15m CVD (${cvdImb.toFixed(1)}%) warns of aggressive ask distribution`
        );
      }
    }
    if (derivatives.optionsTelemetry) {
      if (derivatives.optionsTelemetry.ivSkewBias === 'put_heavy') {
        derivScore -= 10;
        reasoning.push(
          `${derivatives.optionsTelemetry.currency} options P/C OI (${derivatives.optionsTelemetry.putCallOiRatio}) shows defensive put hedging`
        );
      } else if (derivatives.optionsTelemetry.ivSkewBias === 'call_heavy') {
        derivScore += 10;
        reasoning.push(
          `${derivatives.optionsTelemetry.currency} options P/C OI (${derivatives.optionsTelemetry.putCallOiRatio}) reflects call-heavy upside positioning`
        );
      }
    }
    if (derivatives.liveLiquidationFlow && derivatives.liveLiquidationFlow.eventCount1h >= 2) {
      const liqImb = derivatives.liveLiquidationFlow.netImbalancePct ?? 0;
      if (liqImb >= 35) {
        derivScore += 18;
        reasoning.push(`Live short liquidations ($${Math.round(derivatives.liveLiquidationFlow.shortLiqUsd1h / 1000)}k/1h) fueling squeeze`);
      } else if (liqImb <= -35) {
        derivScore -= 18;
        reasoning.push(`Live long liquidations ($${Math.round(derivatives.liveLiquidationFlow.longLiqUsd1h / 1000)}k/1h) pressuring bids`);
      }
    }
    derivScore = clamp(derivScore);
  }

  // 5. Volume & Institutional Buying Pressure Score
  let volScore = 0;
  if (indicators.volume.cmf20 !== null) {
    volScore += clamp(indicators.volume.cmf20 * 140, -40, 40);
  }
  if (indicators.volume.mfi14 !== null) {
    if (indicators.volume.mfi14 < 25) volScore += 20;
    else if (indicators.volume.mfi14 > 75) volScore -= 18;
  }
  if (indicators.volume.obvSlope !== null) {
    volScore += indicators.volume.obvSlope > 0 ? 20 : -20;
  }
  if (indicators.volume.buyingPressurePct !== null) {
    if (indicators.volume.buyingPressurePct >= 62) {
      volScore += 20;
      reasoning.push(`Strong institutional buying pressure (${indicators.volume.buyingPressurePct.toFixed(0)}% of 10-bar volume)`);
    } else if (indicators.volume.buyingPressurePct <= 38) {
      volScore -= 20;
    }
  }
  if (indicators.volume.volumeSpikeRatio !== null && indicators.volume.volumeSpikeRatio > 1.8) {
    reasoning.push(`Volume surge ${indicators.volume.volumeSpikeRatio.toFixed(2)}x above 20-bar average`);
  }
  volScore = clamp(volScore);

  // 6. Market Sentiment & Macro BTC Dominance Score
  let sentScore = 0;
  if (fearGreedValue !== null) {
    if (fearGreedValue <= 20) sentScore = 30;
    else if (fearGreedValue >= 82) sentScore = -25;
    else sentScore = clamp((fearGreedValue - 50) * 1.2, -40, 40);
  }
  const isBtcAsset = symbol?.toUpperCase() === 'BTC';
  if (btcDominancePct != null && btcDominancePct > 0 && !isBtcAsset) {
    if (btcDominancePct >= 58) sentScore = clamp(sentScore - 8, -45, 45);
    else if (btcDominancePct <= 51) sentScore = clamp(sentScore + 8, -45, 45);
  }

  const nw = {
    technical: w.technical / weightTotal,
    structure: w.structure / weightTotal,
    forecast: w.forecast / weightTotal,
    derivatives: w.derivatives / weightTotal,
    volume: w.volume / weightTotal,
    sentiment: w.sentiment / weightTotal,
  };

  let composite = clamp(
    techScore * nw.technical +
      structScore * nw.structure +
      forecastScore * nw.forecast +
      derivScore * nw.derivatives +
      volScore * nw.volume +
      sentScore * nw.sentiment
  );

  // Dampen conviction slightly during high chop or when Triple-Barrier Meta-Labeler flags stop-out risk
  if (isChoppy && indicators.momentum.rsiDivergence === 'none') {
    composite *= 0.88;
  }
  if (forecast24h?.metaLabelPass === false) {
    composite *= 0.9;
    reasoning.push(`Triple-Barrier Meta-Labeler (${forecast24h.metaWinProbPct}%) cautions elevated chop/stop risk`);
  }

  let label: SignalLabel = 'Neutral';
  if (composite >= 42) label = 'Strong Buy';
  else if (composite >= 14) label = 'Buy';
  else if (composite <= -42) label = 'Strong Sell';
  else if (composite <= -14) label = 'Sell';

  // Conviction measures alignment across independent pillars
  const directionalPillars = [techScore, structScore, forecastScore, volScore];
  const sameSide = directionalPillars.filter((s) =>
    composite >= 0 ? s > 10 : s < -10
  ).length;
  const conviction: 'High' | 'Moderate' | 'Low' =
    Math.abs(composite) >= 35 && sameSide >= 3 && !isChoppy && forecast24h?.metaLabelPass !== false
      ? 'High'
      : Math.abs(composite) >= 18 && sameSide >= 2
        ? 'Moderate'
        : 'Low';

  return {
    score: Number(composite.toFixed(1)),
    label,
    conviction,
    regime: indicators.regime,
    components: {
      technical: { raw: Number(techScore.toFixed(1)), weight: w.technical, weighted: Number((techScore * nw.technical).toFixed(1)) },
      structure: { raw: Number(structScore.toFixed(1)), weight: w.structure, weighted: Number((structScore * nw.structure).toFixed(1)) },
      forecast: { raw: Number(forecastScore.toFixed(1)), weight: w.forecast, weighted: Number((forecastScore * nw.forecast).toFixed(1)) },
      derivatives: { raw: Number(derivScore.toFixed(1)), weight: w.derivatives, weighted: Number((derivScore * nw.derivatives).toFixed(1)) },
      volume: { raw: Number(volScore.toFixed(1)), weight: w.volume, weighted: Number((volScore * nw.volume).toFixed(1)) },
      sentiment: { raw: Number(sentScore.toFixed(1)), weight: w.sentiment, weighted: Number((sentScore * nw.sentiment).toFixed(1)) },
    },
    reasoning: reasoning.slice(0, 7),
  };
}

export function computeStockSignal(params: {
  symbol: string;
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  forecast24h: HorizonForecast | null;
  fundamentals: StockFundamentals | null;
  optionsFlow: StockOptionsFlowMetrics;
  sessionInfo: StockSessionInfo;
  vixLevel: number | null;
  mtfBiasScore?: number | null;
  weights?: SignalWeights;
}): SignalBreakdown {
  const {
    indicators,
    smc,
    forecast24h,
    fundamentals,
    optionsFlow,
    sessionInfo,
    vixLevel,
    mtfBiasScore,
  } = params;
  const w = params.weights ?? DEFAULT_SIGNAL_WEIGHTS;
  const weightTotal =
    w.technical + w.structure + w.forecast + w.derivatives + w.volume + w.sentiment || 100;

  const reasoning: string[] = [];
  const chop14 = indicators.trend.chop14;
  const isChoppy = chop14 !== null && chop14 > 61.8;
  const isCleanTrend = chop14 !== null && chop14 < 38.2;
  const adxVal = indicators.trend.adx.adx;

  // 1. Technical Score (-100..+100)
  let techScore = 0;
  const close = indicators.latestClose;
  const trendMultiplier = isChoppy ? 0.55 : isCleanTrend || (adxVal ?? 0) >= 28 ? 1.25 : 1.0;

  if (indicators.trend.ema20 && indicators.trend.ema50) {
    if (close > indicators.trend.ema20 && indicators.trend.ema20 > indicators.trend.ema50) {
      techScore += 28 * trendMultiplier;
      reasoning.push('Price trading above bullish EMA20/EMA50 stack');
    } else if (close < indicators.trend.ema20 && indicators.trend.ema20 < indicators.trend.ema50) {
      techScore -= 28 * trendMultiplier;
      reasoning.push('Price below bearish EMA20/EMA50 alignment');
    }
  }
  if (indicators.trend.hma20 !== null && indicators.trend.hmaSlopePct !== null) {
    if (close > indicators.trend.hma20 && indicators.trend.hmaSlopePct > 0.04) techScore += 12 * trendMultiplier;
    else if (close < indicators.trend.hma20 && indicators.trend.hmaSlopePct < -0.04) techScore -= 12 * trendMultiplier;
  }
  if (indicators.trend.supertrend.direction === 'bullish') techScore += 16 * trendMultiplier;
  else techScore -= 16 * trendMultiplier;

  if (indicators.trend.macd.histogram !== null) {
    techScore += indicators.trend.macd.histogram > 0 ? 12 : -12;
    if (indicators.trend.macd.crossover === 'bullish') {
      techScore += 14;
      reasoning.push('Fresh bullish MACD crossover');
    } else if (indicators.trend.macd.crossover === 'bearish') {
      techScore -= 14;
      reasoning.push('Fresh bearish MACD crossover');
    }
  }
  const rsi14 = indicators.momentum.rsi14;
  if (rsi14 !== null) {
    if (rsi14 < 30) {
      techScore += isChoppy ? 25 : 18;
      reasoning.push(`RSI(14) oversold at ${rsi14.toFixed(1)}`);
    } else if (rsi14 > 70) {
      techScore -= isChoppy ? 24 : 14;
      reasoning.push(`RSI(14) overbought at ${rsi14.toFixed(1)}`);
    } else if (rsi14 >= 52 && rsi14 <= 68) techScore += 10;
    else if (rsi14 <= 48 && rsi14 >= 32) techScore -= 10;
  }
  if (indicators.momentum.rsiDivergence === 'bullish') {
    techScore += 20;
    reasoning.push('Bullish RSI(14) swing divergence');
  } else if (indicators.momentum.rsiDivergence === 'bearish') {
    techScore -= 20;
    reasoning.push('Bearish RSI(14) swing divergence');
  }
  if (mtfBiasScore != null && Number.isFinite(mtfBiasScore)) {
    techScore += mtfBiasScore * 18;
    if (Math.abs(mtfBiasScore) >= 0.45) {
      reasoning.push(`MTF equity alignment ${mtfBiasScore > 0 ? 'bullish' : 'bearish'} (${(mtfBiasScore * 100).toFixed(0)}%)`);
    }
  }
  techScore = clamp(techScore);

  // 2. Smart Money Structure Score
  let structScore = 0;
  if (smc.currentBias === 'bullish') {
    structScore += 42;
    reasoning.push('Institutional market structure bullish');
  } else if (smc.currentBias === 'bearish') {
    structScore -= 42;
    reasoning.push('Institutional market structure bearish');
  }
  const latestEvent = smc.structureEvents[smc.structureEvents.length - 1];
  if (latestEvent) {
    structScore += latestEvent.direction === 'bullish' ? 24 : -24;
  }
  if (smc.dealingRange.currentZone === 'discount') structScore += 18;
  else if (smc.dealingRange.currentZone === 'premium') structScore -= 14;
  structScore = clamp(structScore);

  // 3. Session-Aware ML Forecast Score
  let forecastScore = 0;
  if (forecast24h) {
    const probEdge = forecast24h.bullishProb - forecast24h.bearishProb;
    const retComponent = clamp(forecast24h.expectedChangePct * 18, -55, 55);
    forecastScore = clamp(0.6 * probEdge + 0.4 * retComponent);
    reasoning.push(
      `Next-Session ML target ${forecast24h.expectedChangePct >= 0 ? '+' : ''}${forecast24h.expectedChangePct.toFixed(2)}% (${forecast24h.bullishProb}% bull)`
    );
  }

  // 4. Options Flow & Institutional Positioning (maps into derivatives pillar)
  let derivScore = 0;
  if (optionsFlow.available) {
    const pcr = optionsFlow.putCallVolumeRatio ?? optionsFlow.putCallOiRatio;
    if (pcr !== null) {
      if (pcr <= 0.68) {
        derivScore += 28;
        reasoning.push(`Call-heavy options volume P/C (${pcr.toFixed(2)}) confirms upside positioning`);
      } else if (pcr >= 1.25) {
        derivScore -= 24;
        reasoning.push(`Put-heavy options flow P/C (${pcr.toFixed(2)}) signals defensive hedging`);
      }
    }
    if (optionsFlow.callWallStrike && close > 0) {
      const distToCallWallPct = ((optionsFlow.callWallStrike - close) / close) * 100;
      if (distToCallWallPct > 0.5 && distToCallWallPct <= 6) derivScore += 10;
    }
    if (optionsFlow.putWallStrike && close > 0 && close < optionsFlow.putWallStrike * 0.99) {
      derivScore -= 14;
    }
  }
  if (fundamentals?.shortPercentOfFloat != null && fundamentals.shortPercentOfFloat >= 12) {
    if (techScore > 15) {
      derivScore += 18;
      reasoning.push(`High short float (${fundamentals.shortPercentOfFloat.toFixed(1)}%) adds squeeze fuel on strength`);
    }
  }
  derivScore = clamp(derivScore);

  // 5. Relative Volume (RVOL) & Institutional Accumulation Score
  let volScore = 0;
  if (indicators.volume.cmf20 !== null) volScore += clamp(indicators.volume.cmf20 * 140, -40, 40);
  if (indicators.volume.obvSlope !== null) volScore += indicators.volume.obvSlope > 0 ? 18 : -18;
  if (sessionInfo.relativeVolume !== null) {
    if (sessionInfo.relativeVolume >= 1.5 && sessionInfo.overnightGapPct != null) {
      const gapSign = sessionInfo.overnightGapPct >= 0 ? 1 : -1;
      volScore += gapSign * Math.min(24, sessionInfo.relativeVolume * 10);
      reasoning.push(
        `RVOL ${sessionInfo.relativeVolume.toFixed(2)}x confirms ${sessionInfo.overnightGapPct >= 0 ? 'gap-up' : 'gap-down'} institutional participation`
      );
    }
  }
  volScore = clamp(volScore);

  // 6. Macro VIX, Earnings PEAD & Analyst Consensus Score
  let sentScore = 0;
  if (vixLevel !== null) {
    if (vixLevel >= 28) {
      sentScore -= 22;
      reasoning.push(`Elevated VIX (${vixLevel.toFixed(1)}) tightens broad equity risk appetite`);
    } else if (vixLevel <= 15) {
      sentScore += 14;
    }
  }
  if (fundamentals?.lastEpsSurprisePct != null) {
    if (fundamentals.lastEpsSurprisePct >= 6) {
      sentScore += 18;
      reasoning.push(`Post-earnings drift (+${fundamentals.lastEpsSurprisePct.toFixed(1)}% EPS beat)`);
    } else if (fundamentals.lastEpsSurprisePct <= -6) {
      sentScore -= 18;
    }
  }
  if (fundamentals?.analystUpsidePct != null) {
    sentScore += clamp(fundamentals.analystUpsidePct * 0.8, -20, 22);
  }
  sentScore = clamp(sentScore);

  const nw = {
    technical: w.technical / weightTotal,
    structure: w.structure / weightTotal,
    forecast: w.forecast / weightTotal,
    derivatives: w.derivatives / weightTotal,
    volume: w.volume / weightTotal,
    sentiment: w.sentiment / weightTotal,
  };

  let composite = clamp(
    techScore * nw.technical +
      structScore * nw.structure +
      forecastScore * nw.forecast +
      derivScore * nw.derivatives +
      volScore * nw.volume +
      sentScore * nw.sentiment
  );

  // Dampen conviction around binary earnings events (0-2 trading days away)
  if (fundamentals?.daysToEarnings != null && fundamentals.daysToEarnings >= 0 && fundamentals.daysToEarnings <= 2) {
    composite *= 0.78;
    reasoning.push(`Earnings in ${fundamentals.daysToEarnings}d adds binary gap risk (Edge Gate cautioned)`);
  }
  if (isChoppy && indicators.momentum.rsiDivergence === 'none') {
    composite *= 0.88;
  }

  let label: SignalLabel = 'Neutral';
  if (composite >= 40) label = 'Strong Buy';
  else if (composite >= 13) label = 'Buy';
  else if (composite <= -40) label = 'Strong Sell';
  else if (composite <= -13) label = 'Sell';

  const directionalPillars = [techScore, structScore, forecastScore, volScore];
  const sameSide = directionalPillars.filter((s) => (composite >= 0 ? s > 10 : s < -10)).length;
  const earningsBlocked =
    fundamentals?.daysToEarnings != null && fundamentals.daysToEarnings >= 0 && fundamentals.daysToEarnings <= 2;

  const conviction: 'High' | 'Moderate' | 'Low' =
    Math.abs(composite) >= 34 && sameSide >= 3 && !isChoppy && !earningsBlocked
      ? 'High'
      : Math.abs(composite) >= 16 && sameSide >= 2
        ? 'Moderate'
        : 'Low';

  return {
    score: Number(composite.toFixed(1)),
    label,
    conviction,
    regime: indicators.regime,
    components: {
      technical: { raw: Number(techScore.toFixed(1)), weight: w.technical, weighted: Number((techScore * nw.technical).toFixed(1)) },
      structure: { raw: Number(structScore.toFixed(1)), weight: w.structure, weighted: Number((structScore * nw.structure).toFixed(1)) },
      forecast: { raw: Number(forecastScore.toFixed(1)), weight: w.forecast, weighted: Number((forecastScore * nw.forecast).toFixed(1)) },
      derivatives: { raw: Number(derivScore.toFixed(1)), weight: w.derivatives, weighted: Number((derivScore * nw.derivatives).toFixed(1)) },
      volume: { raw: Number(volScore.toFixed(1)), weight: w.volume, weighted: Number((volScore * nw.volume).toFixed(1)) },
      sentiment: { raw: Number(sentScore.toFixed(1)), weight: w.sentiment, weighted: Number((sentScore * nw.sentiment).toFixed(1)) },
    },
    reasoning: reasoning.slice(0, 7),
  };
}

