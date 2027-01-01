import { Candle } from '../../src/types/quant.ts';

export type HmmRegimeState = 'accumulation' | 'breakout' | 'chop' | 'flush';

export interface HmmRegimeResult {
  state: HmmRegimeState;
  label: string;
  probabilities: Record<HmmRegimeState, number>;
  persistencePct: number;
  tpMultiplier: number;
  slMultiplier: number;
  trendBiasMult: number;
}

export interface HarRvGarchResult {
  sigmaPerBar: number;
  horizonVol: number;
  harRvGarchVolPct: number;
  garchPersistence: number;
  volRatioShortToLong: number;
}

export interface QuantileGbmResult {
  q10Return: number;
  q50Return: number;
  q90Return: number;
  skewRatio: number;
}

export interface MicrostructureBreakoutResult {
  vpinToxicityPct: number;
  breakoutQualityPct: number;
  verdict: 'clean_breakout' | 'fakeout_risk' | 'squeeze_setup' | 'neutral';
  tiltAdjustment: number;
}

export interface CrossSectionalRankEntry {
  symbol: string;
  betaVsBenchmark: number;
  residualReturnPct: number;
  rankScorePct: number;
}

export interface AlphaHazardRiskResult {
  hazardScorePct: number;
  survivalProbPct: number;
  tier: 'low_risk' | 'elevated_dilution' | 'high_hazard';
  warnings: string[];
  scoreAdjustment: number;
}

export interface DexCexLeadLagResult {
  status: 'dex_accumulating' | 'dex_distributing' | 'wash_suspect' | 'neutral';
  leadBps: number | null;
  flowScoreAdjustment: number;
  note: string | null;
}

export interface AlphaContextualBanditResult {
  sampledScorePct: number;
  confidenceMultiplier: number;
  priorTilt: number;
  uncertaintyWidth: number;
}

export interface StockIdiosyncraticFactorResult {
  betaSpy: number;
  betaSector: number;
  alphaIdioPct: number;
  residualZScore: number;
  tilt: number;
}

export interface StockKalmanOuResult {
  zScore: number;
  halfLifeHours: number | null;
  meanReversionTilt: number;
  isStationaryEdge: boolean;
}

export interface StockOptionsSkewGexResult {
  expectedMovePct: number | null;
  regime: 'gamma_pin' | 'gamma_expansion' | 'put_hedged' | 'neutral';
  tpCapMultiplier: number;
  tilt: number;
}

export interface StockGapPeadResult {
  gapVerdict: 'continuation' | 'fade_risk' | 'neutral';
  peadTilt: number;
  gapTilt: number;
  combinedTilt: number;
}

export interface CryptoLeadLagSpilloverResult {
  regime: 'btc_lead_up' | 'btc_lead_down' | 'eth_alt_rotation' | 'decoupled_alpha' | 'neutral';
  leadLagLagBars: number;
  spilloverReturnPct: number;
  ethBtcRotationPct: number;
  btcCorrelation: number;
  spilloverTilt: number;
}

export interface CryptoLiquidationTermResult {
  termStructureState: 'backwardation_squeeze' | 'steep_contango_flush' | 'balanced_carry';
  crowdingIndexPct: number; // -100 (crowded shorts) to +100 (crowded longs)
  nearestMagnetSide: 'above' | 'below' | 'none';
  magnetDistancePct: number | null;
  slMagnetMultiplier: number;
  squeezeBiasTilt: number;
}

export interface TemporalSequenceSignal {
  tcnMicroImpulse: number;
  tcnSwingWave: number;
  tcnMacroRegime: number;
  mtfStackAlignment: number;
}

export interface CryptoExecutionFilterResult {
  spreadBps: number;
  depthImpactBps: number;
  roundTripCostBps: number;
  grossExpectedMovePct: number;
  netExpectedEdgePct: number;
  verdict: 'optimal' | 'tight_margin' | 'cost_blocked';
  reason: string | null;
}

export interface QuantFeatureSample {
  x: number[];
  y: number;
  weight: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function gaussianPdfLog(x: number, mean: number, std: number): number {
  const s = Math.max(0.05, std);
  const z = (x - mean) / s;
  return -0.5 * z * z - Math.log(s);
}

/**
 * 1. 4-State Hidden Markov Model (Forward Filter with Gaussian Emissions)
 * States: accumulation (low-vol positive drift), breakout (high-vol persistent trend),
 *         chop (low-directional efficiency mean-reversion), flush (high-vol negative stress)
 */
export function detectHmmMarketRegime(params: {
  candles: Candle[];
  fundingRatePct?: number | null;
  oiDeltaPct?: number | null;
}): HmmRegimeResult {
  const { candles, fundingRatePct = null, oiDeltaPct = null } = params;
  const slice = candles.length > 72 ? candles.slice(-72) : candles;
  const n = slice.length;

  const states: HmmRegimeState[] = ['accumulation', 'breakout', 'chop', 'flush'];
  if (n < 14) {
    return {
      state: 'accumulation',
      label: 'Low-Vol Accumulation',
      probabilities: { accumulation: 0.4, breakout: 0.2, chop: 0.3, flush: 0.1 },
      persistencePct: 40,
      tpMultiplier: 1.0,
      slMultiplier: 1.0,
      trendBiasMult: 1.0,
    };
  }

  const barRets: number[] = [];
  for (let i = 1; i < n; i++) {
    barRets.push(
      slice[i - 1].close > 0 ? Math.log(slice[i].close / slice[i - 1].close) : 0
    );
  }
  const fullStd = Math.max(
    0.002,
    Math.sqrt(barRets.reduce((s, r) => s + r * r, 0) / Math.max(1, barRets.length))
  );

  // Persistent Markov transition matrix
  const transition: Record<HmmRegimeState, Record<HmmRegimeState, number>> = {
    accumulation: { accumulation: 0.72, breakout: 0.14, chop: 0.11, flush: 0.03 },
    breakout: { accumulation: 0.10, breakout: 0.68, chop: 0.12, flush: 0.10 },
    chop: { accumulation: 0.15, breakout: 0.10, chop: 0.68, flush: 0.07 },
    flush: { accumulation: 0.08, breakout: 0.09, chop: 0.18, flush: 0.65 },
  };

  let probs: Record<HmmRegimeState, number> = {
    accumulation: 0.3,
    breakout: 0.2,
    chop: 0.35,
    flush: 0.15,
  };

  const windowStart = Math.max(8, n - 24);
  for (let i = windowStart; i < n; i++) {
    const winStart = Math.max(1, i - 7);
    let pathLen = 0;
    let sqSum = 0;
    let cnt = 0;
    for (let j = winStart; j <= i; j++) {
      const r =
        slice[j - 1].close > 0 ? Math.log(slice[j].close / slice[j - 1].close) : 0;
      pathLen += Math.abs(r);
      sqSum += r * r;
      cnt++;
    }
    const localVol = Math.sqrt(sqSum / Math.max(1, cnt));
    const volRatio = clamp(localVol / fullStd, 0.25, 3.2);
    const netRet =
      slice[winStart - 1].close > 0
        ? Math.log(slice[i].close / slice[winStart - 1].close)
        : 0;
    const efficiency = clamp(Math.abs(netRet) / Math.max(1e-5, pathLen), 0, 1);
    const signedEff = netRet >= 0 ? efficiency : -efficiency;
    const dirZ = clamp(netRet / Math.max(1e-4, fullStd * Math.sqrt(cnt)), -3.5, 3.5);

    const flushSignalBoost =
      i === n - 1
        ? (fundingRatePct != null && Math.abs(fundingRatePct) >= 0.045 ? 0.55 : 0) +
          (oiDeltaPct != null && oiDeltaPct < -2.0 ? 0.65 : 0)
        : 0;

    // Emission log-likelihood over [volRatio, signedEff, dirZ]
    const ll: Record<HmmRegimeState, number> = {
      accumulation:
        gaussianPdfLog(volRatio, 0.72, 0.34) +
        gaussianPdfLog(signedEff, 0.32, 0.28) +
        gaussianPdfLog(dirZ, 0.45, 0.78),
      breakout:
        gaussianPdfLog(volRatio, 1.48, 0.52) +
        gaussianPdfLog(signedEff, 0.62, 0.28) +
        gaussianPdfLog(dirZ, 1.65, 0.9),
      chop:
        gaussianPdfLog(volRatio, 0.92, 0.38) +
        gaussianPdfLog(efficiency, 0.16, 0.16) +
        gaussianPdfLog(dirZ, 0.0, 0.65),
      flush:
        gaussianPdfLog(volRatio, 1.65, 0.65) +
        gaussianPdfLog(signedEff, -0.58, 0.32) +
        gaussianPdfLog(dirZ, -1.65, 0.95) +
        flushSignalBoost,
    };

    const nextRaw: Record<HmmRegimeState, number> = {
      accumulation: 0,
      breakout: 0,
      chop: 0,
      flush: 0,
    };
    let maxLog = -Infinity;
    const logTotals: Record<HmmRegimeState, number> = {
      accumulation: 0,
      breakout: 0,
      chop: 0,
      flush: 0,
    };

    for (const sTo of states) {
      let transProb = 0;
      for (const sFrom of states) {
        transProb += probs[sFrom] * transition[sFrom][sTo];
      }
      const lp = Math.log(Math.max(1e-9, transProb)) + ll[sTo];
      logTotals[sTo] = lp;
      if (lp > maxLog) maxLog = lp;
    }

    let sumExp = 0;
    for (const s of states) {
      const val = Math.exp(clamp(logTotals[s] - maxLog, -20, 0));
      nextRaw[s] = val;
      sumExp += val;
    }
    for (const s of states) {
      probs[s] = Number((nextRaw[s] / Math.max(1e-9, sumExp)).toFixed(4));
    }
  }

  let bestState: HmmRegimeState = 'accumulation';
  let bestProb = -1;
  for (const s of states) {
    if (probs[s] > bestProb) {
      bestProb = probs[s];
      bestState = s;
    }
  }

  const labels: Record<HmmRegimeState, string> = {
    accumulation: 'Low-Vol Accumulation',
    breakout: 'High-Vol Trend Breakout',
    chop: 'Mean-Reverting Chop',
    flush: 'Leverage Flush Stress',
  };

  const tpMultiplier =
    bestState === 'breakout'
      ? 1.14
      : bestState === 'chop'
        ? 0.84
        : bestState === 'flush'
          ? 0.92
          : 1.04;
  const slMultiplier =
    bestState === 'flush'
      ? 1.18
      : bestState === 'breakout'
        ? 1.06
        : bestState === 'chop'
          ? 0.94
          : 0.98;
  const trendBiasMult =
    bestState === 'breakout'
      ? 1.15
      : bestState === 'chop'
        ? 0.72
        : bestState === 'flush'
          ? 0.86
          : 1.05;

  return {
    state: bestState,
    label: labels[bestState],
    probabilities: probs,
    persistencePct: Math.round(bestProb * 100),
    tpMultiplier,
    slMultiplier,
    trendBiasMult,
  };
}

/**
 * 2. HAR-RV + GARCH(1,1) Dynamic Multi-Scale Volatility Forecaster
 * Combines short (4-bar), medium (24-bar), and long (72-bar) realized variance
 * with GARCH(1,1) conditional variance recursion across horizon bars.
 */
export function forecastHarRvGarchVolatility(params: {
  candles: Candle[];
  barsInHorizon: number;
  baselineSigmaPerBar: number;
}): HarRvGarchResult {
  const { candles, barsInHorizon, baselineSigmaPerBar } = params;
  const rets: number[] = [];
  const start = Math.max(1, candles.length - 96);
  for (let i = start; i < candles.length; i++) {
    const prev = candles[i - 1]?.close ?? 0;
    const cur = candles[i]?.close ?? 0;
    if (prev > 0 && cur > 0) rets.push(Math.log(cur / prev));
  }

  if (rets.length < 8) {
    const hv = Math.max(0.0025, baselineSigmaPerBar * Math.sqrt(Math.max(0.25, barsInHorizon)));
    return {
      sigmaPerBar: baselineSigmaPerBar,
      horizonVol: hv,
      harRvGarchVolPct: Number((hv * 100).toFixed(2)),
      garchPersistence: 0.94,
      volRatioShortToLong: 1.0,
    };
  }

  const rvSlice = (len: number) => {
    const sub = rets.slice(-Math.min(rets.length, len));
    const mean = sub.reduce((a, b) => a + b, 0) / sub.length;
    return Math.max(
      1e-8,
      sub.reduce((s, r) => s + (r - mean) ** 2, 0) / Math.max(1, sub.length)
    );
  };

  const rvShort = rvSlice(4);
  const rvMed = rvSlice(24);
  const rvLong = rvSlice(72);

  // HAR-RV weighted variance forecast (0.38 short + 0.37 med + 0.25 long)
  const harVar = 0.38 * rvShort + 0.37 * rvMed + 0.25 * rvLong;

  // GARCH(1,1) recursion with mean-reverting variance omega
  const alpha = 0.11;
  const beta = 0.85;
  const persistence = alpha + beta;
  const longRunVar = Math.max(1e-7, rvLong);
  const omega = (1 - persistence) * longRunVar;

  let h = rvMed;
  const garchSlice = rets.slice(-Math.min(rets.length, 40));
  for (const r of garchSlice) {
    h = omega + alpha * r * r + beta * h;
  }

  // Multi-step GARCH expected integrated variance over H bars:
  // Sum_{k=0..H-1} (longRunVar + (alpha+beta)^k * (h - longRunVar))
  const H = Math.max(0.25, barsInHorizon);
  const stepsInt = Math.max(1, Math.round(H));
  let garchSumVar = 0;
  let curDiff = h - longRunVar;
  for (let k = 0; k < stepsInt; k++) {
    garchSumVar += Math.max(1e-8, longRunVar + curDiff);
    curDiff *= persistence;
  }
  const garchHorizonVar = garchSumVar * (H / stepsInt);
  const harHorizonVar = harVar * H;

  const blendedHorizonVol = Math.max(
    0.0022,
    Math.sqrt(0.55 * garchHorizonVar + 0.45 * harHorizonVar)
  );
  const sigmaPerBar = Math.sqrt(Math.max(1e-8, 0.55 * h + 0.45 * harVar));

  return {
    sigmaPerBar,
    horizonVol: blendedHorizonVol,
    harRvGarchVolPct: Number((blendedHorizonVol * 100).toFixed(2)),
    garchPersistence: persistence,
    volRatioShortToLong: Number(Math.sqrt(rvShort / Math.max(1e-8, rvLong)).toFixed(2)),
  };
}

/**
 * 3. Gradient Boosted Quantile Regression (Pinball Check Loss at Q10, Q50, Q90)
 * Learns asymmetric downside/upside quantiles directly from causal feature rows.
 */
export function trainQuantileGbmBounds(
  train: QuantFeatureSample[],
  xTest: number[],
  fallbackStepVol: number
): QuantileGbmResult {
  if (train.length < 14) {
    return {
      q10Return: -1.2816 * fallbackStepVol,
      q50Return: 0,
      q90Return: 1.2816 * fallbackStepVol,
      skewRatio: 1.0,
    };
  }

  const fitQuantile = (tau: number): number => {
    const sorted = [...train]
      .map((r) => r.y * fallbackStepVol)
      .sort((a, b) => a - b);
    const qIdx = Math.min(sorted.length - 1, Math.max(0, Math.floor(tau * (sorted.length - 1))));
    let pred = sorted[qIdx];
    const preds = new Array(train.length).fill(pred);
    const lr = 0.22;
    const rounds = 7;

    for (let round = 0; round < rounds; round++) {
      // Pinball loss pseudo-residuals: tau if y > f else tau - 1
      const grads = train.map((row, idx) => {
        const yRaw = row.y * fallbackStepVol;
        return (yRaw >= preds[idx] ? tau : tau - 1) * row.weight;
      });

      const featCount = xTest.length;
      let bestFeat = 0;
      let bestThresh = 0;
      let bestLeft = 0;
      let bestRight = 0;
      let bestScore = -Infinity;

      for (let f = 0; f < featCount; f += 2) {
        const vals = train.map((r) => r.x[f] ?? 0).sort((a, b) => a - b);
        const candidates = [
          vals[Math.floor(vals.length * 0.3)],
          vals[Math.floor(vals.length * 0.5)],
          vals[Math.floor(vals.length * 0.7)],
        ];
        for (const th of candidates) {
          let lSum = 0;
          let lW = 0;
          let rSum = 0;
          let rW = 0;
          for (let i = 0; i < train.length; i++) {
            const w = train[i].weight;
            if ((train[i].x[f] ?? 0) <= th) {
              lSum += grads[i];
              lW += w;
            } else {
              rSum += grads[i];
              rW += w;
            }
          }
          if (lW < 0.8 || rW < 0.8) continue;
          const score = (lSum * lSum) / lW + (rSum * rSum) / rW;
          if (score > bestScore) {
            bestScore = score;
            bestFeat = f;
            bestThresh = th;
            bestLeft = clamp((lSum / lW) * fallbackStepVol, -fallbackStepVol, fallbackStepVol);
            bestRight = clamp((rSum / rW) * fallbackStepVol, -fallbackStepVol, fallbackStepVol);
          }
        }
      }

      for (let i = 0; i < train.length; i++) {
        const step = (train[i].x[bestFeat] ?? 0) <= bestThresh ? bestLeft : bestRight;
        preds[i] += lr * step;
      }
      pred += lr * ((xTest[bestFeat] ?? 0) <= bestThresh ? bestLeft : bestRight);
    }

    return pred;
  };

  const raw10 = fitQuantile(0.1);
  const raw50 = fitQuantile(0.5);
  const raw90 = fitQuantile(0.9);

  // Enforce monotonicity across quantiles
  const q50 = raw50;
  const q10 = Math.min(raw10, q50 - fallbackStepVol * 0.35);
  const q90 = Math.max(raw90, q50 + fallbackStepVol * 0.35);

  const upWing = Math.max(1e-5, q90 - q50);
  const downWing = Math.max(1e-5, q50 - q10);
  const skewRatio = Number(clamp(upWing / downWing, 0.45, 2.2).toFixed(2));

  return {
    q10Return: q10,
    q50Return: q50,
    q90Return: q90,
    skewRatio,
  };
}

/**
 * 4. Causal Microstructure VPIN / Breakout vs Fakeout Classifier
 */
export function scoreMicrostructureBreakout(params: {
  candles: Candle[];
  cvdDivergence?: 'bullish' | 'bearish' | 'none';
  liveCvdImbalancePct?: number | null;
  venueLeadBps?: number | null;
  fundingRatePct?: number | null;
  oiChange1hPct?: number | null;
}): MicrostructureBreakoutResult {
  const {
    candles,
    cvdDivergence = 'none',
    liveCvdImbalancePct = null,
    venueLeadBps = null,
    fundingRatePct = null,
    oiChange1hPct = null,
  } = params;

  const recent = candles.slice(-20);
  if (recent.length < 6) {
    return {
      vpinToxicityPct: 35,
      breakoutQualityPct: 50,
      verdict: 'neutral',
      tiltAdjustment: 0,
    };
  }

  // Approximate Volume-Synchronized Probability of Informed Trading (VPIN) via bar close-location imbalance
  let sumAbsImbVol = 0;
  let sumVol = 0;
  let signedImb = 0;
  for (const c of recent) {
    const hl = Math.max(1e-12, c.high - c.low);
    const buyShare = clamp((c.close - c.low) / hl, 0, 1);
    const imb = Math.abs(2 * buyShare - 1);
    sumAbsImbVol += imb * Math.max(1, c.volume);
    signedImb += (2 * buyShare - 1) * Math.max(1, c.volume);
    sumVol += Math.max(1, c.volume);
  }
  const vpinToxicityPct = Number(clamp((sumAbsImbVol / Math.max(1, sumVol)) * 100, 5, 96).toFixed(1));
  const netFlowDir = signedImb / Math.max(1, sumVol);

  const last = recent[recent.length - 1];
  const prevHi = Math.max(...recent.slice(0, -1).map((c) => c.high));
  const prevLo = Math.min(...recent.slice(0, -1).map((c) => c.low));
  const breakingHigh =
    last.close > prevHi * 0.998 || (last.high > prevHi && last.close >= prevHi * 0.994);
  const breakingLow =
    last.close < prevLo * 1.002 || (last.low < prevLo && last.close <= prevLo * 1.006);

  const cvdConfirmsUp =
    cvdDivergence === 'bullish' || (liveCvdImbalancePct != null && liveCvdImbalancePct >= 14);
  const cvdConfirmsDown =
    cvdDivergence === 'bearish' || (liveCvdImbalancePct != null && liveCvdImbalancePct <= -14);
  const oiExpanding = oiChange1hPct != null && oiChange1hPct >= 0.8;
  const oiSqueezing = oiChange1hPct != null && oiChange1hPct <= -1.2;

  let verdict: MicrostructureBreakoutResult['verdict'] = 'neutral';
  let quality = 52;
  let tilt = 0;

  if (breakingHigh && (cvdConfirmsDown || netFlowDir < -0.15)) {
    verdict = 'fakeout_risk';
    quality = 28;
    tilt = -0.32;
  } else if (breakingLow && (cvdConfirmsUp || netFlowDir > 0.15)) {
    verdict = 'fakeout_risk';
    quality = 28;
    tilt = 0.32;
  } else if (
    (fundingRatePct != null && fundingRatePct <= -0.025 && (cvdConfirmsUp || netFlowDir > 0.12)) ||
    (oiSqueezing && Math.abs(netFlowDir) >= 0.2)
  ) {
    verdict = 'squeeze_setup';
    quality = 78;
    tilt = netFlowDir >= 0 ? 0.35 : -0.35;
  } else if (
    vpinToxicityPct >= 44 &&
    ((breakingHigh && (cvdConfirmsUp || oiExpanding || (venueLeadBps ?? 0) >= 3)) ||
      (breakingLow && (cvdConfirmsDown || oiExpanding || (venueLeadBps ?? 0) <= -3)))
  ) {
    verdict = 'clean_breakout';
    quality = Math.min(92, Math.round(62 + vpinToxicityPct * 0.25));
    tilt = breakingHigh ? 0.38 : -0.38;
  } else {
    quality = Math.round(clamp(50 + Math.abs(netFlowDir) * 30, 35, 76));
    tilt = clamp(netFlowDir * 0.2, -0.18, 0.18);
  }

  return {
    vpinToxicityPct,
    breakoutQualityPct: quality,
    verdict,
    tiltAdjustment: Number(tilt.toFixed(3)),
  };
}

/**
 * 5. Cross-Sectional Residual Ranker vs Benchmark (BTC for Crypto, SPY for Stocks)
 */
export function computeCrossSectionalRanker(
  assets: Array<{ symbol: string; candles: Candle[] }>,
  benchmarkCandles: Candle[],
  lookbackBars = 24
): Map<string, CrossSectionalRankEntry> {
  const out = new Map<string, CrossSectionalRankEntry>();
  if (assets.length === 0 || benchmarkCandles.length < lookbackBars + 2) return out;

  const benchSlice = benchmarkCandles.slice(-(lookbackBars + 1));
  const benchRets: number[] = [];
  for (let i = 1; i < benchSlice.length; i++) {
    benchRets.push(
      benchSlice[i - 1].close > 0 ? Math.log(benchSlice[i].close / benchSlice[i - 1].close) : 0
    );
  }
  const benchMean = benchRets.reduce((s, r) => s + r, 0) / Math.max(1, benchRets.length);
  const benchVar = benchRets.reduce((s, r) => s + (r - benchMean) ** 2, 0);
  const benchCumRet = benchRets.reduce((s, r) => s + r, 0);

  const rawEntries: Array<{ symbol: string; beta: number; residPct: number }> = [];
  for (const item of assets) {
    if (item.candles.length < lookbackBars + 2) continue;
    const sub = item.candles.slice(-(lookbackBars + 1));
    const rets: number[] = [];
    for (let i = 1; i < sub.length; i++) {
      rets.push(sub[i - 1].close > 0 ? Math.log(sub[i].close / sub[i - 1].close) : 0);
    }
    const n = Math.min(rets.length, benchRets.length);
    if (n < 6) continue;
    const assetSlice = rets.slice(-n);
    const bSlice = benchRets.slice(-n);
    const aMean = assetSlice.reduce((s, r) => s + r, 0) / n;
    const bMean = bSlice.reduce((s, r) => s + r, 0) / n;
    let cov = 0;
    for (let i = 0; i < n; i++) {
      cov += (assetSlice[i] - aMean) * (bSlice[i] - bMean);
    }
    const beta = benchVar > 1e-9 ? clamp(cov / benchVar, 0.1, 2.5) : 1.0;
    const assetCumRet = assetSlice.reduce((s, r) => s + r, 0);
    const residual = assetCumRet - beta * benchCumRet;
    rawEntries.push({
      symbol: item.symbol,
      beta: Number(beta.toFixed(2)),
      residPct: Number(((Math.exp(residual) - 1) * 100).toFixed(2)),
    });
  }

  const sorted = [...rawEntries].sort((a, b) => a.residPct - b.residPct);
  const total = Math.max(1, sorted.length - 1);
  sorted.forEach((entry, idx) => {
    const rankPct = sorted.length === 1 ? 50 : Math.round((idx / total) * 100);
    out.set(entry.symbol.toUpperCase(), {
      symbol: entry.symbol,
      betaVsBenchmark: entry.beta,
      residualReturnPct: entry.residPct,
      rankScorePct: rankPct,
    });
  });

  return out;
}

/**
 * 6. Alpha Survival / Rug & Dilution Hazard Classifier (Cox-Logistic Hazard Score)
 */
export function computeAlphaHazardRisk(params: {
  liquidityUsd?: number | null;
  marketCapUsd?: number | null;
  fdvUsd?: number | null;
  volume24hUsd?: number | null;
  holders?: number | null;
  listingTime?: number | null;
  onlineTge?: boolean;
  onlineAirdrop?: boolean;
  change24hPct?: number | null;
  dexNetBuyShare1hPct?: number | null;
  nowMs?: number;
}): AlphaHazardRiskResult {
  const now = params.nowMs ?? Date.now();
  let logit = -1.35; // baseline low-hazard prior (~20.5%)
  const warnings: string[] = [];

  const liq = params.liquidityUsd ?? 0;
  const mcap = params.marketCapUsd ?? 0;
  const fdv = params.fdvUsd ?? 0;
  const vol = params.volume24hUsd ?? 0;
  const holders = params.holders ?? 0;

  if (liq > 0 && liq < 120_000) {
    logit += 1.05;
    warnings.push(`Shallow DEX pool ($${Math.round(liq / 1000)}K liquidity) increases slippage dump risk`);
  } else if (liq >= 1_000_000) {
    logit -= 0.45;
  }

  if (mcap > 0 && fdv > 0) {
    const fdvRatio = fdv / mcap;
    if (fdvRatio >= 8) {
      logit += 0.95;
      warnings.push(`Severe ${fdvRatio.toFixed(1)}x FDV/MCap unlock overhang`);
    } else if (fdvRatio >= 4.5) {
      logit += 0.45;
    }
  }

  if (liq > 0 && vol / liq >= 14 && holders > 0 && holders < 2500) {
    logit += 0.85;
    warnings.push('Abnormal Vol/Liq churn with concentrated holder base');
  }

  if (params.listingTime && params.listingTime > 0 && now - params.listingTime < 72 * 3_600_000) {
    logit += 0.5;
    if (params.onlineTge || params.onlineAirdrop) {
      logit += 0.45;
    }
  }

  if ((params.change24hPct ?? 0) >= 35 && (params.dexNetBuyShare1hPct ?? 50) < 46) {
    logit += 0.75;
    warnings.push('Post-spike DEX distribution into +35% 24H move');
  }

  const hazardProb = 1 / (1 + Math.exp(-clamp(logit, -4, 4)));
  const hazardScorePct = Math.round(hazardProb * 100);
  const survivalProbPct = 100 - hazardScorePct;
  const tier: AlphaHazardRiskResult['tier'] =
    hazardScorePct >= 62 ? 'high_hazard' : hazardScorePct >= 40 ? 'elevated_dilution' : 'low_risk';

  const scoreAdjustment =
    tier === 'high_hazard' ? -10 : tier === 'elevated_dilution' ? -4 : 2;

  return {
    hazardScorePct,
    survivalProbPct,
    tier,
    warnings,
    scoreAdjustment,
  };
}

/**
 * 7. DEX-to-CEX Lead-Lag & Wash-Volume Filter
 */
export function computeDexCexLeadLag(params: {
  dexNetBuyShare1hPct?: number | null;
  dexFlowAcceleration?: number | null;
  dexTxCount1h?: number | null;
  volume24hUsd?: number | null;
  liquidityUsd?: number | null;
  deviationVsListPct?: number | null;
}): DexCexLeadLagResult {
  const share = params.dexNetBuyShare1hPct;
  const accel = params.dexFlowAcceleration ?? 1.0;
  const tx1h = params.dexTxCount1h ?? 0;
  const devPct = params.deviationVsListPct ?? 0;
  const liq = params.liquidityUsd ?? 0;
  const vol = params.volume24hUsd ?? 0;

  // Wash-trading suspect check: huge volume vs tiny tx count or tiny pool liquidity
  if (liq > 0 && vol > 1_000_000 && tx1h > 0 && tx1h < 15 && vol / liq > 12) {
    return {
      status: 'wash_suspect',
      leadBps: Math.round(devPct * 100),
      flowScoreAdjustment: -6,
      note: 'Wash-volume anomaly: high turnover vs very sparse 1H on-chain swap count',
    };
  }

  if (share != null && tx1h >= 20) {
    const leadBps = Math.round(devPct * 100);
    if (share >= 58 && accel >= 1.15 && devPct >= 0.15) {
      return {
        status: 'dex_accumulating',
        leadBps,
        flowScoreAdjustment: 5,
        note: `DEX smart-money accumulation (${share.toFixed(0)}% buys, ${accel.toFixed(2)}x accel) leading CEX (+${leadBps}bps)`,
      };
    }
    if (share <= 40 && devPct <= -0.15) {
      return {
        status: 'dex_distributing',
        leadBps,
        flowScoreAdjustment: -6,
        note: `On-chain DEX net selling (${share.toFixed(0)}% buys) leading downside repricing`,
      };
    }
  }

  return {
    status: 'neutral',
    leadBps: Number.isFinite(devPct) ? Math.round(devPct * 100) : null,
    flowScoreAdjustment: 0,
    note: null,
  };
}

/**
 * 8. Alpha Contextual Bandit (LinUCB / Ridge Contextual Scoring)
 * Context vector [bias, logLiqNorm, fdvRatioNorm, dexBuyNorm, ageFreshFlag, btcRegimeNorm]
 */
export function scoreAlphaContextualBandit(params: {
  liquidityUsd?: number | null;
  fdvUsd?: number | null;
  marketCapUsd?: number | null;
  dexNetBuyShare1hPct?: number | null;
  listingTime?: number | null;
  btcTrendScore?: number;
  learnedWeights?: number[] | null;
  nowMs?: number;
}): AlphaContextualBanditResult {
  const now = params.nowMs ?? Date.now();
  const liqNorm =
    params.liquidityUsd && params.liquidityUsd > 0
      ? clamp((Math.log10(params.liquidityUsd) - 5.5) / 1.5, -1, 1)
      : 0;
  const fdvRatio =
    params.marketCapUsd && params.fdvUsd && params.marketCapUsd > 0
      ? params.fdvUsd / params.marketCapUsd
      : 2.0;
  const fdvPenaltyNorm = clamp((3.0 - fdvRatio) / 5.0, -1, 0.5);
  const dexNorm =
    params.dexNetBuyShare1hPct != null
      ? clamp((params.dexNetBuyShare1hPct - 50) / 30, -1, 1)
      : 0;
  const isFresh =
    params.listingTime && now - params.listingTime < 72 * 3_600_000 ? -0.4 : 0.2;
  const btcNorm = clamp(params.btcTrendScore ?? 0, -1, 1);

  const features = [1, liqNorm, fdvPenaltyNorm, dexNorm, isFresh, btcNorm];
  const defaultWeights = [0.05, 0.35, 0.28, 0.42, 0.18, 0.25];
  const w =
    params.learnedWeights && params.learnedWeights.length === features.length
      ? params.learnedWeights
      : defaultWeights;

  let linearScore = 0;
  let normSq = 0;
  for (let i = 0; i < features.length; i++) {
    linearScore += features[i] * w[i];
    normSq += features[i] * features[i];
  }

  const prob = 1 / (1 + Math.exp(-clamp(linearScore, -2.5, 2.5)));
  const uncertaintyWidth = Number((0.08 * Math.sqrt(normSq)).toFixed(3));
  const sampledScorePct = Number((clamp(prob + uncertaintyWidth * 0.25, 0.15, 0.88) * 100).toFixed(1));
  const confidenceMultiplier = Number(clamp(0.9 + (prob - 0.5) * 0.34, 0.88, 1.12).toFixed(3));
  const priorTilt = Number(clamp((prob - 0.5) * 0.4, -0.2, 0.2).toFixed(3));

  return {
    sampledScorePct,
    confidenceMultiplier,
    priorTilt,
    uncertaintyWidth,
  };
}

/**
 * 9. Stock Idiosyncratic 2-Factor Model (Beta vs SPY & Sector ETF, isolating Stock Alpha)
 */
export function computeStockIdiosyncraticFactor(params: {
  stockCandles: Candle[];
  spyCandles?: Candle[];
  sectorCandles?: Candle[];
  lookbackBars?: number;
}): StockIdiosyncraticFactorResult {
  const { stockCandles, spyCandles = [], sectorCandles = [], lookbackBars = 40 } = params;
  if (stockCandles.length < 16 || spyCandles.length < 16) {
    return { betaSpy: 1.0, betaSector: 0, alphaIdioPct: 0, residualZScore: 0, tilt: 0 };
  }

  const buildRetMap = (bars: Candle[]) => {
    const map = new Map<number, number>();
    for (let i = 1; i < bars.length; i++) {
      if (bars[i - 1].close > 0 && bars[i].close > 0) {
        const b = Math.round(bars[i].timestamp / 3_600_000) * 3_600_000;
        map.set(b, Math.log(bars[i].close / bars[i - 1].close));
      }
    }
    return map;
  };

  const spyMap = buildRetMap(spyCandles);
  const secMap = buildRetMap(sectorCandles);
  const sub = stockCandles.slice(-Math.min(stockCandles.length, lookbackBars + 1));

  const paired: Array<{ rs: number; rSpy: number; rSec: number }> = [];
  for (let i = 1; i < sub.length; i++) {
    if (sub[i - 1].close <= 0 || sub[i].close <= 0) continue;
    const b = Math.round(sub[i].timestamp / 3_600_000) * 3_600_000;
    const rSpy = spyMap.get(b) ?? spyMap.get(b - 3_600_000) ?? spyMap.get(b + 3_600_000);
    if (rSpy == null) continue;
    const rSec = secMap.get(b) ?? secMap.get(b - 3_600_000) ?? rSpy;
    paired.push({
      rs: Math.log(sub[i].close / sub[i - 1].close),
      rSpy,
      rSec,
    });
  }

  if (paired.length < 10) {
    return { betaSpy: 1.0, betaSector: 0, alphaIdioPct: 0, residualZScore: 0, tilt: 0 };
  }

  const mSpy = paired.reduce((s, p) => s + p.rSpy, 0) / paired.length;
  const mStock = paired.reduce((s, p) => s + p.rs, 0) / paired.length;
  let covSpy = 0;
  let varSpy = 0;
  for (const p of paired) {
    covSpy += (p.rs - mStock) * (p.rSpy - mSpy);
    varSpy += (p.rSpy - mSpy) ** 2;
  }
  const betaSpy = Number(clamp(varSpy > 1e-9 ? covSpy / varSpy : 1.0, 0.2, 2.4).toFixed(2));

  // Residual return relative to SPY + sector rotation blend
  const residuals = paired.map((p) => p.rs - (0.65 * betaSpy * p.rSpy + 0.35 * p.rSec));
  const betaSector = sectorCandles.length >= 16 ? 0.35 : 0;
  const sumRes = residuals.reduce((s, r) => s + r, 0);
  const meanRes = sumRes / residuals.length;
  const stdRes = Math.max(
    0.002,
    Math.sqrt(residuals.reduce((s, r) => s + (r - meanRes) ** 2, 0) / Math.max(1, residuals.length - 1))
  );
  const recentRes = residuals.slice(-Math.min(6, residuals.length)).reduce((s, r) => s + r, 0);
  const residualZScore = Number(
    clamp(recentRes / (stdRes * Math.sqrt(Math.min(6, residuals.length))), -3.0, 3.0).toFixed(2)
  );
  const alphaIdioPct = Number(((Math.exp(sumRes) - 1) * 100).toFixed(2));
  const tilt = Number(clamp(residualZScore * 0.14, -0.28, 0.28).toFixed(3));

  return {
    betaSpy,
    betaSector,
    alphaIdioPct,
    residualZScore,
    tilt,
  };
}

/**
 * 10. 1D Kalman Filter + Ornstein-Uhlenbeck (OU) Mean-Reversion Estimator
 */
export function estimateKalmanOuMeanReversion(params: {
  stockCandles: Candle[];
  sectorCandles?: Candle[];
  barHours?: number;
}): StockKalmanOuResult {
  const { stockCandles, sectorCandles = [], barHours = 1 } = params;
  const sub = stockCandles.slice(-Math.min(stockCandles.length, 64));
  if (sub.length < 18) {
    return { zScore: 0, halfLifeHours: null, meanReversionTilt: 0, isStationaryEdge: false };
  }

  // Construct log-price series (or log spread vs Sector ETF when available)
  const secMap = new Map<number, number>();
  for (const c of sectorCandles) {
    if (c.close > 0) secMap.set(Math.round(c.timestamp / 3_600_000) * 3_600_000, c.close);
  }
  const series: number[] = [];
  for (const c of sub) {
    if (c.close <= 0) continue;
    const b = Math.round(c.timestamp / 3_600_000) * 3_600_000;
    const secClose = secMap.get(b) ?? secMap.get(b - 3_600_000);
    series.push(secClose && secClose > 0 ? Math.log(c.close / secClose) : Math.log(c.close));
  }
  if (series.length < 16) {
    return { zScore: 0, halfLifeHours: null, meanReversionTilt: 0, isStationaryEdge: false };
  }

  // Causal 1D Kalman Filter tracking latent equilibrium mean mu_t
  let xEst = series[0];
  let pEst = 0.001;
  const qProc = 0.00018;
  const rMeas = 0.00065;
  const deviations: number[] = [];

  for (const obs of series) {
    const pPred = pEst + qProc;
    const kGain = pPred / (pPred + rMeas);
    xEst = xEst + kGain * (obs - xEst);
    pEst = (1 - kGain) * pPred;
    deviations.push(obs - xEst);
  }

  // Fit AR(1) / OU speed of mean reversion: delta_d_t = c + phi * d_{t-1}
  let num = 0;
  let den = 0;
  for (let i = 1; i < deviations.length; i++) {
    const dPrev = deviations[i - 1];
    const diff = deviations[i] - dPrev;
    num += dPrev * diff;
    den += dPrev * dPrev;
  }
  const lambda = den > 1e-10 ? num / den : 0; // negative => mean reverting
  const halfLifeBars = lambda < -0.02 ? -Math.log(2) / lambda : null;
  const halfLifeHours =
    halfLifeBars !== null && Number.isFinite(halfLifeBars)
      ? Number(clamp(halfLifeBars * barHours, 1, 240).toFixed(1))
      : null;

  const devStd = Math.max(
    0.0015,
    Math.sqrt(deviations.reduce((s, d) => s + d * d, 0) / deviations.length)
  );
  const zScore = Number(clamp(deviations[deviations.length - 1] / devStd, -3.5, 3.5).toFixed(2));
  const isStationaryEdge = Boolean(
    halfLifeHours !== null && halfLifeHours >= 2 && halfLifeHours <= 96 && Math.abs(zScore) >= 1.25
  );

  // Mean reversion opposes extreme zScore when OU stationary half-life is valid
  const meanReversionTilt = isStationaryEdge
    ? Number(clamp(-zScore * 0.14, -0.3, 0.3).toFixed(3))
    : 0;

  return {
    zScore,
    halfLifeHours,
    meanReversionTilt,
    isStationaryEdge,
  };
}

/**
 * 11. Stock Options-Implied Skew & Dealer GEX Regime Model
 */
export function computeStockOptionsSkewGex(params: {
  optionsAtmIvPct?: number | null;
  optionsPutCallRatio?: number | null;
  vixLevel?: number | null;
  horizonHours: number;
}): StockOptionsSkewGexResult {
  const { optionsAtmIvPct = null, optionsPutCallRatio = null, vixLevel = null, horizonHours } = params;
  const expectedMovePct =
    optionsAtmIvPct != null && optionsAtmIvPct > 0
      ? Number(
          (optionsAtmIvPct * Math.sqrt(Math.max(0.25, horizonHours) / (252 * 6.5))).toFixed(2)
        )
      : null;

  let regime: StockOptionsSkewGexResult['regime'] = 'neutral';
  let tpCapMultiplier = 1.0;
  let tilt = 0;

  if (optionsPutCallRatio != null) {
    if (optionsPutCallRatio >= 1.35) {
      regime = 'put_hedged';
      tpCapMultiplier = 0.94;
      tilt = -0.18;
    } else if (optionsPutCallRatio <= 0.55 && (vixLevel ?? 16) <= 19) {
      regime = 'gamma_expansion';
      tpCapMultiplier = 1.1;
      tilt = 0.18;
    } else if ((vixLevel ?? 16) < 15.5 && optionsPutCallRatio >= 0.7 && optionsPutCallRatio <= 1.05) {
      regime = 'gamma_pin';
      tpCapMultiplier = 0.86;
      tilt = 0;
    }
  } else if (vixLevel != null && vixLevel < 14.5) {
    regime = 'gamma_pin';
    tpCapMultiplier = 0.88;
  }

  return {
    expectedMovePct,
    regime,
    tpCapMultiplier,
    tilt,
  };
}

/**
 * 12. Stock Overnight Gap & Post-Earnings Announcement Drift (PEAD) Model
 */
export function computeStockGapPeadModel(params: {
  overnightGapPct?: number | null;
  relativeVolume?: number | null;
  lastEpsSurprisePct?: number | null;
  daysToEarnings?: number | null;
  vixLevel?: number | null;
}): StockGapPeadResult {
  const gap = params.overnightGapPct ?? 0;
  const rvol = params.relativeVolume ?? 1.0;
  const eps = params.lastEpsSurprisePct ?? 0;
  const vix = params.vixLevel ?? 18;

  let gapVerdict: StockGapPeadResult['gapVerdict'] = 'neutral';
  let gapTilt = 0;
  if (Math.abs(gap) >= 1.0) {
    if (rvol >= 1.35 && vix < 28) {
      gapVerdict = 'continuation';
      gapTilt = clamp(gap / 6, -0.32, 0.32);
    } else if (rvol < 0.95 && Math.abs(gap) >= 2.0) {
      gapVerdict = 'fade_risk';
      gapTilt = clamp(-gap / 8, -0.25, 0.25);
    }
  }

  let peadTilt = 0;
  if (Math.abs(eps) >= 2.5) {
    // Post-earnings drift weakens cleanly before next earnings cycle
    const nearNextEarnings =
      params.daysToEarnings != null && params.daysToEarnings >= 0 && params.daysToEarnings <= 4;
    peadTilt = nearNextEarnings ? 0 : clamp(eps / 28, -0.35, 0.35);
  }

  return {
    gapVerdict,
    peadTilt: Number(peadTilt.toFixed(3)),
    gapTilt: Number(gapTilt.toFixed(3)),
    combinedTilt: Number(clamp(0.55 * gapTilt + 0.45 * peadTilt, -0.35, 0.35).toFixed(3)),
  };
}

export interface IsotonicBin {
  maxProb: number;
  calibratedProb: number;
  count: number;
}

/**
 * 13. Non-parametric Isotonic Regression Calibration via Pool Adjacent Violators Algorithm (PAVA)
 * Fits a monotonically non-decreasing probability map from raw predicted probabilities to empirical win rates.
 */
export function fitIsotonicCalibrationPava(
  samples: Array<{ predProb: number; outcome: number }>
): IsotonicBin[] {
  if (samples.length < 8) return [];
  const sorted = [...samples]
    .filter((s) => Number.isFinite(s.predProb) && Number.isFinite(s.outcome))
    .map((s) => ({
      predProb: clamp(s.predProb, 0.01, 0.99),
      outcome: clamp(s.outcome, 0, 1),
    }))
    .sort((a, b) => a.predProb - b.predProb);

  if (sorted.length < 8) return [];

  const targetBins = Math.min(8, Math.max(4, Math.floor(sorted.length / 4)));
  const blocks: Array<{ sumY: number; count: number; maxProb: number }> = [];
  const step = Math.ceil(sorted.length / targetBins);
  for (let i = 0; i < sorted.length; i += step) {
    const chunk = sorted.slice(i, i + step);
    const sumY = chunk.reduce((s, r) => s + r.outcome, 0);
    blocks.push({
      sumY,
      count: chunk.length,
      maxProb: chunk[chunk.length - 1].predProb,
    });
  }

  // PAVA pooling pass ensuring monotonic non-decreasing Empirical Rate
  let idx = 0;
  while (idx < blocks.length - 1) {
    const curAvg = blocks[idx].sumY / Math.max(1, blocks[idx].count);
    const nextAvg = blocks[idx + 1].sumY / Math.max(1, blocks[idx + 1].count);
    if (curAvg > nextAvg) {
      blocks[idx] = {
        sumY: blocks[idx].sumY + blocks[idx + 1].sumY,
        count: blocks[idx].count + blocks[idx + 1].count,
        maxProb: Math.max(blocks[idx].maxProb, blocks[idx + 1].maxProb),
      };
      blocks.splice(idx + 1, 1);
      if (idx > 0) idx -= 1;
    } else {
      idx += 1;
    }
  }

  return blocks.map((b, i) => ({
    maxProb: i === blocks.length - 1 ? 1.0 : Number(clamp(b.maxProb, 0.02, 0.98).toFixed(4)),
    calibratedProb: Number(clamp(b.sumY / Math.max(1, b.count), 0.04, 0.96).toFixed(4)),
    count: b.count,
  }));
}

export function applyIsotonicProbability(rawProb: number, bins?: IsotonicBin[]): number {
  const p = clamp(rawProb, 0.02, 0.98);
  if (!bins || bins.length < 2) return p;

  let prevMax = 0;
  let prevCal = Math.min(bins[0].calibratedProb, 0.12);
  for (let i = 0; i < bins.length; i++) {
    const curMax = Math.max(prevMax + 1e-4, bins[i].maxProb);
    const curCal = Math.max(prevCal, clamp(bins[i].calibratedProb, 0.04, 0.96));
    if (p <= curMax || i === bins.length - 1) {
      const frac = clamp((p - prevMax) / Math.max(1e-4, curMax - prevMax), 0, 1);
      return Number(clamp(prevCal + frac * (curCal - prevCal), 0.04, 0.96).toFixed(4));
    }
    prevMax = curMax;
    prevCal = curCal;
  }
  return p;
}

/**
 * 14. Per-Horizon Base-Learner Weight Optimization / Pruning from Closed-Loop Outcomes
 */
export function computeHorizonModelPrunedWeights(
  horizonStats: Record<string, { accPct: number; samples: number; stopRatePct: number }>
): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const [horizon, st] of Object.entries(horizonStats)) {
    if (!st || st.samples < 8) continue;
    if (st.accPct >= 60 && st.stopRatePct <= 24) {
      out[horizon] = {
        'LightGBM-GBDT': 1.15,
        'XGBoost-Reg': 1.15,
        'CatBoost-Sym': 1.12,
        RandomForest: 0.96,
        ARIMA: 0.8,
        'TCN-Seq': 1.18,
      };
    } else if (st.accPct < 48 || st.stopRatePct >= 34) {
      out[horizon] = {
        'LightGBM-GBDT': 0.86,
        'XGBoost-Reg': 0.86,
        'CatBoost-Sym': 0.92,
        RandomForest: 1.14,
        ARIMA: 1.24,
        'TCN-Seq': 0.94,
      };
    } else {
      out[horizon] = {
        'LightGBM-GBDT': 1.04,
        'XGBoost-Reg': 1.04,
        'CatBoost-Sym': 1.02,
        RandomForest: 1.0,
        ARIMA: 0.92,
        'TCN-Seq': 1.06,
      };
    }
  }
  return out;
}

/**
 * 15. Alpha Contextual Bandit Parameter Update (L2-regularized Logistic Ridge toward prior weights)
 */
export function computeAlphaContextualBanditWeights(
  observations: Array<{
    liquidityUsd?: number | null;
    fdvRatio?: number | null;
    dexNetBuyShare1hPct?: number | null;
    isFresh?: boolean;
    btcTrend?: number;
    win: number;
    goalHit: number;
  }>
): number[] {
  const prior = [0.05, 0.35, 0.28, 0.42, 0.18, 0.25];
  if (observations.length < 10) return prior;

  const w = [...prior];
  const lr = 0.06;
  const reg = 0.22;

  for (let epoch = 0; epoch < 30; epoch++) {
    const grads = new Array(w.length).fill(0);
    for (const obs of observations) {
      const liqNorm =
        obs.liquidityUsd && obs.liquidityUsd > 0
          ? clamp((Math.log10(obs.liquidityUsd) - 5.5) / 1.5, -1, 1)
          : 0;
      const fdvRatio = obs.fdvRatio && obs.fdvRatio > 0 ? obs.fdvRatio : 2.0;
      const fdvPenaltyNorm = clamp((3.0 - fdvRatio) / 5.0, -1, 0.5);
      const dexNorm =
        obs.dexNetBuyShare1hPct != null
          ? clamp((obs.dexNetBuyShare1hPct - 50) / 30, -1, 1)
          : 0;
      const isFreshFlag = obs.isFresh ? -0.4 : 0.2;
      const btcNorm = clamp(obs.btcTrend ?? 0, -1, 1);

      const x = [1, liqNorm, fdvPenaltyNorm, dexNorm, isFreshFlag, btcNorm];
      const y = obs.goalHit ? 1.0 : obs.win ? 0.65 : 0.0;
      const z = clamp(x.reduce((s, xi, idx) => s + xi * w[idx], 0), -4, 4);
      const p = 1 / (1 + Math.exp(-z));
      const err = p - y;
      for (let j = 0; j < w.length; j++) {
        grads[j] += err * x[j];
      }
    }
    for (let j = 0; j < w.length; j++) {
      w[j] -= lr * (grads[j] / observations.length + reg * (w[j] - prior[j]));
      w[j] = clamp(w[j], -0.4, 0.85);
    }
  }

  return w.map((v) => Number(v.toFixed(4)));
}

/**
 * 16. Crypto Cross-Asset Spillover / Lead-Lag VAR-X Graph Model (BTC -> ETH -> Alts)
 * Estimates lagged Granger-style cross-asset beta across lags 1, 2, 3, 6 bars plus ETH/BTC rotation.
 */
export function computeCryptoLeadLagSpillover(params: {
  candles: Candle[];
  btcCandles?: Candle[];
  ethCandles?: Candle[];
  btcDominancePct?: number | null;
  marketBreadthScore?: number | null;
}): CryptoLeadLagSpilloverResult {
  const {
    candles,
    btcCandles = [],
    ethCandles = [],
    btcDominancePct = null,
    marketBreadthScore = null,
  } = params;

  if (candles.length < 24 || btcCandles.length < 24) {
    return {
      regime: 'neutral',
      leadLagLagBars: 1,
      spilloverReturnPct: 0,
      ethBtcRotationPct: 0,
      btcCorrelation: 0,
      spilloverTilt: 0,
    };
  }

  const alignCount = Math.min(80, candles.length, btcCandles.length);
  const aSub = candles.slice(-alignCount);
  const bSub = btcCandles.slice(-alignCount);
  const eSub = ethCandles.length >= alignCount ? ethCandles.slice(-alignCount) : [];

  const aRets: number[] = [];
  const bRets: number[] = [];
  const eRets: number[] = [];
  for (let i = 1; i < alignCount; i++) {
    aRets.push(aSub[i - 1].close > 0 ? Math.log(aSub[i].close / aSub[i - 1].close) : 0);
    bRets.push(bSub[i - 1].close > 0 ? Math.log(bSub[i].close / bSub[i - 1].close) : 0);
    if (eSub.length === alignCount) {
      eRets.push(eSub[i - 1].close > 0 ? Math.log(eSub[i].close / eSub[i - 1].close) : 0);
    }
  }

  const n = aRets.length;
  if (n < 14) {
    return {
      regime: 'neutral',
      leadLagLagBars: 1,
      spilloverReturnPct: 0,
      ethBtcRotationPct: 0,
      btcCorrelation: 0,
      spilloverTilt: 0,
    };
  }

  // Contemporaneous correlation
  const aMean = aRets.reduce((s, r) => s + r, 0) / n;
  const bMean = bRets.reduce((s, r) => s + r, 0) / n;
  let cov0 = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    cov0 += (aRets[i] - aMean) * (bRets[i] - bMean);
    varA += (aRets[i] - aMean) ** 2;
    varB += (bRets[i] - bMean) ** 2;
  }
  const btcCorr =
    varA > 1e-10 && varB > 1e-10
      ? clamp(cov0 / Math.sqrt(varA * varB), -1, 1)
      : 0;

  // Lagged VAR-X spillover: find strongest predictive lag k in [1, 2, 3, 6]
  const candidateLags = [1, 2, 3, 6];
  let bestLag = 1;
  let bestBeta = 0;
  let bestScore = -1;
  for (const lag of candidateLags) {
    if (n - lag < 12) continue;
    let sumX = 0;
    let sumY = 0;
    const cnt = n - lag;
    for (let i = lag; i < n; i++) {
      sumX += bRets[i - lag];
      sumY += aRets[i];
    }
    const mx = sumX / cnt;
    const my = sumY / cnt;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = lag; i < n; i++) {
      const dx = bRets[i - lag] - mx;
      const dy = aRets[i] - my;
      sxy += dx * dy;
      sxx += dx * dx;
      syy += dy * dy;
    }
    const corrSq = sxx > 1e-10 && syy > 1e-10 ? (sxy * sxy) / (sxx * syy) : 0;
    if (corrSq > bestScore) {
      bestScore = corrSq;
      bestLag = lag;
      bestBeta = sxx > 1e-10 ? clamp(sxy / sxx, -2.2, 2.2) : 0;
    }
  }

  // Recent BTC lead impulse over bestLag..bestLag+3 bars & ETH/BTC rotation
  const btcImpulseWindow = Math.max(2, Math.min(6, bestLag + 1));
  const btcRecentImpulse = bRets.slice(-btcImpulseWindow).reduce((s, r) => s + r, 0);
  const btcCumulative12 = bRets.slice(-12).reduce((s, r) => s + r, 0);
  const ethCumulative12 = eRets.length >= 12 ? eRets.slice(-12).reduce((s, r) => s + r, 0) : btcCumulative12;
  const ethBtcRotation = ethCumulative12 - btcCumulative12;
  const ethBtcRotationPct = Number(((Math.exp(ethBtcRotation) - 1) * 100).toFixed(2));

  // Combine VAR-X lagged BTC spillover + ETH rotation spillover for alts
  const assetCum6 = aRets.slice(-6).reduce((s, r) => s + r, 0);
  const catchupGap = clamp(bestBeta * btcRecentImpulse - assetCum6 * 0.4, -0.04, 0.04);
  const domPressure =
    btcDominancePct != null
      ? clamp((55 - btcDominancePct) / 25, -0.25, 0.25)
      : 0;
  const breadthBoost = marketBreadthScore != null ? clamp(marketBreadthScore * 0.22, -0.22, 0.22) : 0;

  const projectedLog = clamp(
    bestBeta * btcRecentImpulse * 0.55 + catchupGap * 0.35 + ethBtcRotation * 0.25,
    -0.06,
    0.06
  );
  const spilloverReturnPct = Number(((Math.exp(projectedLog) - 1) * 100).toFixed(2));
  const rawTilt = clamp(
    (projectedLog / 0.015) * 0.55 + (ethBtcRotation / 0.012) * 0.25 + domPressure * 0.4 + breadthBoost * 0.5,
    -1,
    1
  );

  let regime: CryptoLeadLagSpilloverResult['regime'] = 'neutral';
  if (Math.abs(btcCorr) < 0.22 && Math.abs(assetCum6) >= 0.012) {
    regime = 'decoupled_alpha';
  } else if (ethBtcRotationPct >= 0.65 && (btcDominancePct == null || btcDominancePct < 59)) {
    regime = 'eth_alt_rotation';
  } else if (spilloverReturnPct >= 0.35 || rawTilt >= 0.28) {
    regime = 'btc_lead_up';
  } else if (spilloverReturnPct <= -0.35 || rawTilt <= -0.28) {
    regime = 'btc_lead_down';
  }

  return {
    regime,
    leadLagLagBars: bestLag,
    spilloverReturnPct,
    ethBtcRotationPct,
    btcCorrelation: Number(btcCorr.toFixed(2)),
    spilloverTilt: Number(rawTilt.toFixed(3)),
  };
}

/**
 * 17. Crypto Liquidation-Cluster & Derivatives Term-Structure Model
 * Evaluates perp/spot basis curve, cross-exchange funding crowding, OI buildup, whale positioning,
 * DVOL skew, and liquidation magnet pools to prevent stop hunts and detect squeeze regimes.
 */
export function computeCryptoLiquidationTermModel(params: {
  currentPrice: number;
  candles: Candle[];
  fundingRatePct?: number | null;
  crossExchangeFundingMeanPct?: number | null;
  fundingHistory?: Array<{ timestamp: number; fundingRatePct: number }>;
  openInterestHistory?: Array<{ timestamp: number; openInterestUsd: number }>;
  basisHistory?: Array<{ timestamp: number; basisPct: number }>;
  basisVelocityPct?: number | null;
  longShortRatio?: number | null;
  whaleRatioHistory?: Array<{ timestamp: number; longShortRatio: number }>;
  liveLiquidationImbalancePct?: number | null;
  liquidationSweep?: { status?: string; magnetPrice?: number | null } | null;
  optionsDvolPct?: number | null;
  optionsSkewBias?: 'put_heavy' | 'call_heavy' | 'balanced';
}): CryptoLiquidationTermResult {
  const {
    currentPrice,
    candles,
    fundingRatePct = null,
    crossExchangeFundingMeanPct = null,
    fundingHistory = [],
    openInterestHistory = [],
    basisHistory = [],
    basisVelocityPct = null,
    longShortRatio = null,
    whaleRatioHistory = [],
    liveLiquidationImbalancePct = null,
    liquidationSweep = null,
    optionsDvolPct = null,
    optionsSkewBias = 'balanced',
  } = params;

  const effFunding = crossExchangeFundingMeanPct ?? fundingRatePct ?? 0;
  const latestBasis =
    basisHistory.length > 0 ? basisHistory[basisHistory.length - 1].basisPct : effFunding * 1.4;
  const bVel = basisVelocityPct ?? 0;

  let oiBuildPct = 0;
  if (openInterestHistory.length >= 6) {
    const oiStart = openInterestHistory[Math.max(0, openInterestHistory.length - 8)].openInterestUsd;
    const oiEnd = openInterestHistory[openInterestHistory.length - 1].openInterestUsd;
    if (oiStart > 0) oiBuildPct = ((oiEnd - oiStart) / oiStart) * 100;
  }

  // Funding z-score relative to recent funding history
  let fundingZ = 0;
  if (fundingHistory.length >= 6) {
    const vals = fundingHistory.map((f) => f.fundingRatePct);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const std = Math.max(0.005, Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length));
    fundingZ = clamp((effFunding - mean) / std, -3, 3);
  } else {
    fundingZ = clamp(effFunding / 0.02, -3, 3);
  }

  const whaleLatest =
    whaleRatioHistory.length > 0
      ? whaleRatioHistory[whaleRatioHistory.length - 1].longShortRatio
      : longShortRatio ?? 1.0;
  const lsrCrowding = clamp((whaleLatest - 1.0) * 1.6, -1, 1);

  const crowdingRaw = clamp(
    0.45 * (fundingZ / 2.2) +
      0.32 * lsrCrowding +
      0.23 * clamp(latestBasis / 0.15, -1, 1) * (1 + Math.max(0, oiBuildPct) / 18),
    -1,
    1
  );
  const crowdingIndexPct = Math.round(crowdingRaw * 100);

  let termStructureState: CryptoLiquidationTermResult['termStructureState'] = 'balanced_carry';
  if (latestBasis <= -0.025 || (effFunding <= -0.015 && bVel <= -0.01)) {
    termStructureState = 'backwardation_squeeze';
  } else if (latestBasis >= 0.085 || (effFunding >= 0.032 && bVel >= 0.02 && oiBuildPct >= 3)) {
    termStructureState = 'steep_contango_flush';
  }

  // Detect nearest liquidation magnet cluster (live sweep magnet OR high-leverage swing clusters)
  let nearestMagnetSide: CryptoLiquidationTermResult['nearestMagnetSide'] = 'none';
  let magnetDistancePct: number | null = null;
  if (
    liquidationSweep?.magnetPrice &&
    liquidationSweep.magnetPrice > 0 &&
    currentPrice > 0
  ) {
    const dist = ((liquidationSweep.magnetPrice - currentPrice) / currentPrice) * 100;
    magnetDistancePct = Number(Math.abs(dist).toFixed(2));
    nearestMagnetSide = dist >= 0 ? 'above' : 'below';
  } else if (candles.length >= 24 && currentPrice > 0) {
    const recent = candles.slice(-24);
    const swingHi = Math.max(...recent.map((c) => c.high));
    const swingLo = Math.min(...recent.map((c) => c.low));
    const distAbove = ((swingHi - currentPrice) / currentPrice) * 100;
    const distBelow = ((currentPrice - swingLo) / currentPrice) * 100;
    if (crowdingIndexPct >= 28 && distBelow <= 5.5) {
      nearestMagnetSide = 'below';
      magnetDistancePct = Number(distBelow.toFixed(2));
    } else if (crowdingIndexPct <= -28 && distAbove <= 5.5) {
      nearestMagnetSide = 'above';
      magnetDistancePct = Number(distAbove.toFixed(2));
    }
  }

  // Widen SL slightly when liquidation cluster sits dangerously close so stop hunts don't clip the trade
  const dvolStress = optionsDvolPct != null && optionsDvolPct >= 75 ? 0.05 : 0;
  const slMagnetMultiplier =
    magnetDistancePct != null && magnetDistancePct <= 3.2
      ? Number((1.12 + dvolStress).toFixed(2))
      : termStructureState === 'steep_contango_flush' || termStructureState === 'backwardation_squeeze'
        ? Number((1.07 + dvolStress).toFixed(2))
        : 1.0;

  let squeezeBiasTilt = 0;
  if (termStructureState === 'backwardation_squeeze') {
    squeezeBiasTilt += 0.42;
  } else if (termStructureState === 'steep_contango_flush') {
    squeezeBiasTilt -= 0.38;
  }
  if (liveLiquidationImbalancePct != null && Math.abs(liveLiquidationImbalancePct) >= 20) {
    // Net short liquidations positive = squeeze upward continuation or reclaim; net long liq = flush risk
    squeezeBiasTilt += clamp(liveLiquidationImbalancePct / 180, -0.25, 0.25);
  }
  if (optionsSkewBias === 'put_heavy' && crowdingIndexPct > 25) {
    squeezeBiasTilt -= 0.14;
  } else if (optionsSkewBias === 'call_heavy' && crowdingIndexPct < -10) {
    squeezeBiasTilt += 0.14;
  }

  return {
    termStructureState,
    crowdingIndexPct,
    nearestMagnetSide,
    magnetDistancePct,
    slMagnetMultiplier,
    squeezeBiasTilt: Number(clamp(squeezeBiasTilt, -1, 1).toFixed(3)),
  };
}

/**
 * 18. Causal Multi-Scale Temporal Sequence Encoder (TCN-Seq)
 * Extracts causal multi-scale dilated temporal convolution features over candle streams & MTF alignment.
 */
export function extractTemporalSequenceSignals(
  candles: Candle[],
  tIdx: number,
  mtfBiasScore = 0
): TemporalSequenceSignal {
  if (tIdx < 24 || candles.length <= tIdx) {
    return {
      tcnMicroImpulse: 0,
      tcnSwingWave: 0,
      tcnMacroRegime: 0,
      mtfStackAlignment: clamp(mtfBiasScore, -1, 1),
    };
  }

  let volSum = 0;
  let rngSum = 0;
  for (let i = tIdx - 23; i <= tIdx; i++) {
    volSum += Math.max(1, candles[i].volume);
    const prev = candles[i - 1]?.close ?? candles[i].close;
    rngSum += prev > 0 ? Math.abs(candles[i].close - prev) / prev : 0.005;
  }
  const avgVol = volSum / 24;
  const scaleStd = Math.max(0.002, rngSum / 24);

  const barToken = (idx: number): { retZ: number; bodyShare: number; volRatio: number } => {
    const c = candles[idx];
    const p = candles[idx - 1]?.close ?? c.open;
    const r = p > 0 ? Math.log(Math.max(1e-9, c.close) / Math.max(1e-9, p)) : 0;
    const hl = Math.max(1e-9, c.high - c.low);
    const bodyShare = clamp((c.close - c.open) / hl, -1, 1);
    const volRatio = clamp(Math.log1p(Math.max(0, c.volume) / Math.max(1, avgVol)), 0, 2.2);
    return { retZ: clamp(r / scaleStd, -4, 4), bodyShare, volRatio };
  };

  // Kernel 1 (dilation=1, micro 3-bar impulse): causal depthwise conv
  const k1Offsets = [0, 1, 2];
  const k1Weights = [0.55, 0.3, 0.15];
  let microSum = 0;
  k1Offsets.forEach((off, idx) => {
    const tok = barToken(tIdx - off);
    microSum += k1Weights[idx] * (0.65 * tok.retZ + 0.35 * tok.bodyShare * tok.volRatio);
  });
  const tcnMicroImpulse = Math.tanh(microSum * 0.75);

  // Kernel 2 (dilation=3, swing wave across lags 0, 3, 6, 9)
  const k2Offsets = [0, 3, 6, 9];
  const k2Weights = [0.42, 0.28, 0.18, 0.12];
  let swingSum = 0;
  k2Offsets.forEach((off, idx) => {
    const tok = barToken(tIdx - off);
    swingSum += k2Weights[idx] * (0.72 * tok.retZ + 0.28 * tok.bodyShare);
  });
  const tcnSwingWave = Math.tanh(swingSum * 0.85);

  // Kernel 3 (dilation=6, macro structural envelope across lags 0, 6, 12, 18, 24)
  const k3Offsets = [0, 6, 12, 18, 24];
  const k3Weights = [0.34, 0.25, 0.19, 0.13, 0.09];
  let macroSum = 0;
  k3Offsets.forEach((off, idx) => {
    const tok = barToken(tIdx - off);
    macroSum += k3Weights[idx] * tok.retZ;
  });
  const tcnMacroRegime = Math.tanh(macroSum * 0.9);

  return {
    tcnMicroImpulse: Number(tcnMicroImpulse.toFixed(4)),
    tcnSwingWave: Number(tcnSwingWave.toFixed(4)),
    tcnMacroRegime: Number(tcnMacroRegime.toFixed(4)),
    mtfStackAlignment: Number(clamp(mtfBiasScore, -1, 1).toFixed(4)),
  };
}

/**
 * Online L2-Regularized Causal TCN Sequence Readout Learner (`TCN-Seq`)
 * Fits causal dilated sequence weights + gated interactions strictly on historical walk-forward rows.
 */
export function trainTemporalSequenceEncoder(
  train: QuantFeatureSample[],
  xTest: number[]
): number {
  if (train.length < 10) return 0;

  // Build compact temporal sequence feature vector from the feature row's momentum/vol/MTF/lag channels
  const seqProject = (x: number[]): number[] => {
    const f0 = x[0] ?? 0; // 1-bar impulse
    const f1 = x[1] ?? 0; // 3-bar swing
    const f2 = x[2] ?? 0; // 6-bar trend
    const f3 = x[3] ?? 0; // 12-bar macro
    const volZ = x[4] ?? 0;
    const rsi = x[5] ?? 0;
    const mtf = x[x.length - 4] ?? 0;
    const seqMicro = x[x.length - 3] ?? Math.tanh(f0 * 0.6 + f1 * 0.4);
    const seqSwing = x[x.length - 2] ?? Math.tanh(f1 * 0.5 + f2 * 0.5);
    const seqMacro = x[x.length - 1] ?? Math.tanh(f2 * 0.4 + f3 * 0.6);
    // Nonlinear gated interaction terms (mimicking TCN residual + gating layer)
    const gatePulse = Math.tanh(seqMicro * (1 + Math.max(-0.4, volZ * 0.35)));
    const alignGate = Math.tanh((seqSwing + seqMacro) * 0.5 * (1 + Math.abs(mtf) * 0.4));
    return [1, seqMicro, seqSwing, seqMacro, gatePulse, alignGate, Math.tanh(rsi * 0.8), mtf];
  };

  const featTest = seqProject(xTest);
  const d = featTest.length;
  const w = new Array(d).fill(0);
  const lr = 0.045;
  const l2 = 0.14;

  let wSum = 0;
  for (const row of train) wSum += Math.max(0.1, row.weight);
  const normBase = Math.max(1, wSum);

  for (let epoch = 0; epoch < 26; epoch++) {
    const grads = new Array(d).fill(0);
    for (const row of train) {
      const phi = seqProject(row.x);
      const pred = phi.reduce((s, val, idx) => s + val * w[idx], 0);
      const err = clamp(pred - row.y, -4, 4) * (Math.max(0.1, row.weight) / normBase);
      for (let j = 0; j < d; j++) {
        grads[j] += err * phi[j];
      }
    }
    for (let j = 0; j < d; j++) {
      const regTerm = j === 0 ? 0.02 * w[j] : l2 * w[j];
      w[j] -= lr * (grads[j] * train.length * 0.12 + regTerm);
      w[j] = clamp(w[j], -1.8, 1.8);
    }
  }

  const out = featTest.reduce((s, val, idx) => s + val * w[idx], 0);
  return clamp(out, -3.2, 3.2);
}

/**
 * 19. Crypto Spread & L2 Depth-Impact Execution Filter (Expected Alpha vs Realistic Slippage)
 */
export function evaluateCryptoExecutionFilter(params: {
  expectedMovePct: number;
  horizonHours: number;
  orderBook?: {
    spreadBps?: number;
    bidDepthUsd?: number;
    askDepthUsd?: number;
    topBids?: Array<{ price: number; quantity: number; totalUsd: number }>;
    topAsks?: Array<{ price: number; quantity: number; totalUsd: number }>;
  } | null;
  assumedNotionalUsd?: number;
}): CryptoExecutionFilterResult {
  const {
    expectedMovePct,
    horizonHours,
    orderBook = null,
    assumedNotionalUsd = 10_000,
  } = params;

  const grossMove = Math.abs(expectedMovePct);
  const spreadBps =
    orderBook?.spreadBps != null && Number.isFinite(orderBook.spreadBps)
      ? clamp(orderBook.spreadBps, 0.2, 180)
      : 4.0;

  // Estimate market-impact bps against top-of-book depth for entry + exit
  let depthImpactBps = 1.5;
  if (orderBook && (orderBook.bidDepthUsd || orderBook.askDepthUsd)) {
    const minBookDepth = Math.max(
      1_500,
      Math.min(orderBook.bidDepthUsd || 250_000, orderBook.askDepthUsd || 250_000)
    );
    const utilization = assumedNotionalUsd / minBookDepth;
    depthImpactBps = Number(clamp(utilization * 18, 0.5, 95).toFixed(2));
  }

  // Round-trip blended taker/maker fee (14 bps) + spread crossing + L2 depth slippage
  const feeBps = 14.0;
  const roundTripCostBps = Number((feeBps + spreadBps + depthImpactBps).toFixed(2));
  const costPct = roundTripCostBps / 100;
  const netExpectedEdgePct = Number((grossMove - costPct).toFixed(2));

  let verdict: CryptoExecutionFilterResult['verdict'] = 'optimal';
  let reason: string | null = null;

  if (horizonHours <= 4 && (netExpectedEdgePct < 0.08 || (grossMove > 0 && costPct / grossMove > 0.58))) {
    verdict = 'cost_blocked';
    reason = `Expected move (${grossMove.toFixed(2)}%) cleared only ${netExpectedEdgePct.toFixed(2)}% net of ${roundTripCostBps} bps spread+depth+fees`;
  } else if (netExpectedEdgePct < 0.35 || costPct / Math.max(0.05, grossMove) > 0.36) {
    verdict = 'tight_margin';
    reason = `Tight execution margin (${netExpectedEdgePct.toFixed(2)}% net after ${roundTripCostBps} bps cost)`;
  }

  return {
    spreadBps: Number(spreadBps.toFixed(2)),
    depthImpactBps,
    roundTripCostBps,
    grossExpectedMovePct: Number(grossMove.toFixed(2)),
    netExpectedEdgePct,
    verdict,
    reason,
  };
}


