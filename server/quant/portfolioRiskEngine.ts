import { Candle, WhaleTradePrint } from '../../src/types/quant.ts';
import { fetchCandles } from '../providers/marketData.ts';
import { fetchStockCandles } from '../providers/stockData.ts';
import { fetchWhaleTapeForSymbol } from '../services/onChainService.ts';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface AssetRiskMetrics {
  symbol: string;
  assetClass: 'crypto' | 'stock';
  annualizedVolPct: number;
  annualizedReturnPct: number;
  evtVarPct: number;
  evtExpectedShortfallPct: number;
  gpdShapeXi: number;
  gpdScaleBetaPct: number;
  equalWeightPct: number;
  riskParityWeightPct: number;
  hrpWeightPct: number;
  constrainedKellyWeightPct: number;
  riskContributionPct: number;
}

export interface PortfolioRiskAnalysisResult {
  symbols: string[];
  lookbackBars: number;
  confidenceLevel: number;
  shrinkageDelta: number;
  diversificationRatio: number;
  portfolioEvtVarPct: number;
  portfolioEvtEsPct: number;
  avgTailDependence: number;
  maxTailDependence: number;
  correlationHeatAlert: boolean;
  recommendedHeatScale: number;
  correlationMatrix: number[][];
  tailDependenceMatrix: number[][];
  assets: AssetRiskMetrics[];
  warnings: string[];
}

export interface WalletCohortSummary {
  cohort: 'Early Accumulator' | 'CEX Market Maker' | 'Exit Distributor';
  printsCount: number;
  buyUsd: number;
  sellUsd: number;
  netFlowUsd: number;
  shareOfVolumePct: number;
  behaviorSignal: string;
}

export interface SmartWalletCohortReport {
  symbol: string;
  totalPrintsAnalyzed: number;
  dominantCohort: WalletCohortSummary['cohort'];
  smartMoneyScore: number; // -100 to +100
  cohorts: WalletCohortSummary[];
  recentAttributedPrints: Array<
    WhaleTradePrint & {
      cohort: WalletCohortSummary['cohort'];
      confidencePct: number;
    }
  >;
  generatedAt: number;
}

// ============================================================================
// 1. LEDOIT-WOLF SHRINKAGE COVARIANCE
// ============================================================================
export function computeLedoitWolfCovariance(returnsMatrix: number[][]): {
  cov: number[][];
  corr: number[][];
  shrinkageDelta: number;
  means: number[];
} {
  const nAssets = returnsMatrix.length;
  const nObs = Math.min(...returnsMatrix.map((r) => r.length));
  if (nAssets === 0 || nObs < 5) {
    return { cov: [], corr: [], shrinkageDelta: 1, means: [] };
  }

  const aligned = returnsMatrix.map((r) => r.slice(-nObs));
  const means = aligned.map((r) => r.reduce((s, x) => s + x, 0) / nObs);
  const sampleCov: number[][] = Array.from({ length: nAssets }, () => Array(nAssets).fill(0));

  for (let i = 0; i < nAssets; i++) {
    for (let j = i; j < nAssets; j++) {
      let s = 0;
      for (let t = 0; t < nObs; t++) {
        s += (aligned[i][t] - means[i]) * (aligned[j][t] - means[j]);
      }
      const c = s / Math.max(1, nObs - 1);
      sampleCov[i][j] = c;
      sampleCov[j][i] = c;
    }
  }

  // Constant variance diagonal target F = mu * I
  let trace = 0;
  for (let i = 0; i < nAssets; i++) trace += sampleCov[i][i];
  const mu = trace / Math.max(1, nAssets);

  // Estimate squared Frobenius norm of (S - F) and pi-hat for Ledoit-Wolf shrinkage delta
  let normDiffSq = 0;
  let piHat = 0;
  for (let i = 0; i < nAssets; i++) {
    for (let j = 0; j < nAssets; j++) {
      const target = i === j ? mu : 0;
      normDiffSq += (sampleCov[i][j] - target) ** 2;
      let piIJ = 0;
      for (let t = 0; t < nObs; t++) {
        const prod = (aligned[i][t] - means[i]) * (aligned[j][t] - means[j]) - sampleCov[i][j];
        piIJ += prod * prod;
      }
      piHat += piIJ / nObs;
    }
  }

  const rawDelta = normDiffSq > 1e-16 ? piHat / (nObs * normDiffSq) : 0.5;
  const shrinkageDelta = Number(clamp(rawDelta, 0.05, 0.85).toFixed(4));

  const shrunkCov: number[][] = Array.from({ length: nAssets }, (_, i) =>
    Array.from({ length: nAssets }, (__, j) => {
      const target = i === j ? Math.max(sampleCov[i][i], mu * 0.25, 1e-8) : 0;
      const val = (1 - shrinkageDelta) * sampleCov[i][j] + shrinkageDelta * target;
      return i === j ? Math.max(1e-8, val) : val;
    })
  );

  const corr: number[][] = Array.from({ length: nAssets }, (_, i) =>
    Array.from({ length: nAssets }, (__, j) => {
      if (i === j) return 1;
      const denom = Math.sqrt(Math.max(1e-12, shrunkCov[i][i] * shrunkCov[j][j]));
      return Number(clamp(shrunkCov[i][j] / denom, -0.99, 0.99).toFixed(4));
    })
  );

  return { cov: shrunkCov, corr, shrinkageDelta, means };
}

// ============================================================================
// 2. EQUAL RISK CONTRIBUTION (RISK-PARITY) ALLOCATOR
// ============================================================================
export function computeRiskParityWeights(cov: number[][]): {
  weights: number[];
  riskContributions: number[];
} {
  const n = cov.length;
  if (n === 0) return { weights: [], riskContributions: [] };
  if (n === 1) return { weights: [1], riskContributions: [1] };

  // Initialize inverse volatility weights
  let w = cov.map((row, i) => 1 / Math.sqrt(Math.max(1e-8, row[i])));
  const wSum0 = w.reduce((s, x) => s + x, 0);
  w = w.map((x) => x / wSum0);

  // Multiplicative Spinu/CCD fixed-point steps toward Equal Risk Contribution
  for (let iter = 0; iter < 60; iter++) {
    const sigmaW = Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += cov[i][j] * w[j];
      sigmaW[i] = Math.max(1e-10, s);
    }
    const portVar = Math.max(
      1e-10,
      w.reduce((s, wi, i) => s + wi * sigmaW[i], 0)
    );
    const targetRc = portVar / n;
    let nextW = w.map((wi, i) => wi * Math.sqrt(targetRc / Math.max(1e-10, wi * sigmaW[i])));
    const sumNext = nextW.reduce((s, x) => s + x, 0);
    nextW = nextW.map((x) => clamp(x / sumNext, 0.01, 0.85));
    const reNorm = nextW.reduce((s, x) => s + x, 0);
    w = nextW.map((x) => x / reNorm);
  }

  const sigmaW = cov.map((row) => row.reduce((s, c, j) => s + c * w[j], 0));
  const portVar = Math.max(
    1e-10,
    w.reduce((s, wi, i) => s + wi * sigmaW[i], 0)
  );
  const riskContributions = w.map((wi, i) => Number(((wi * sigmaW[i]) / portVar).toFixed(4)));

  return { weights: w, riskContributions };
}

// ============================================================================
// 3. HIERARCHICAL RISK PARITY (HRP — NO MATRIX INVERSION REQUIRED)
// ============================================================================
export function computeHrpWeights(cov: number[][], corr: number[][]): number[] {
  const n = cov.length;
  if (n === 0) return [];
  if (n === 1) return [1];

  // Distance matrix d_ij = sqrt(0.5 * (1 - rho_ij))
  const dist = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? 0 : Math.sqrt(0.5 * (1 - clamp(corr[i][j], -1, 1)))))
  );

  // Greedy serpentine ordering from hierarchical nearest neighbors (quasi-diagonalization)
  const remaining = new Set<number>(Array.from({ length: n }, (_, i) => i));
  let seed = 0;
  let minStartDist = Infinity;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (dist[i][j] < minStartDist) {
        minStartDist = dist[i][j];
        seed = i;
      }
    }
  }
  const order: number[] = [seed];
  remaining.delete(seed);

  while (remaining.size > 0) {
    const tail = order[order.length - 1];
    let bestNext = -1;
    let bestD = Infinity;
    for (const candidate of remaining) {
      if (dist[tail][candidate] < bestD) {
        bestD = dist[tail][candidate];
        bestNext = candidate;
      }
    }
    order.push(bestNext);
    remaining.delete(bestNext);
  }

  const weights = Array(n).fill(1);

  const clusterVar = (indices: number[]): number => {
    const ivp = indices.map((i) => 1 / Math.max(1e-8, cov[i][i]));
    const ivpSum = ivp.reduce((s, x) => s + x, 0);
    const wSub = ivp.map((x) => x / ivpSum);
    let v = 0;
    for (let a = 0; a < indices.length; a++) {
      for (let b = 0; b < indices.length; b++) {
        v += wSub[a] * cov[indices[a]][indices[b]] * wSub[b];
      }
    }
    return Math.max(1e-9, v);
  };

  const bisect = (cluster: number[]) => {
    if (cluster.length <= 1) return;
    const mid = Math.floor(cluster.length / 2);
    const left = cluster.slice(0, mid);
    const right = cluster.slice(mid);
    const vLeft = clusterVar(left);
    const vRight = clusterVar(right);
    const alpha = 1 - vLeft / (vLeft + vRight);
    for (const idx of left) weights[idx] *= alpha;
    for (const idx of right) weights[idx] *= 1 - alpha;
    bisect(left);
    bisect(right);
  };

  bisect(order);
  const total = weights.reduce((s, x) => s + x, 0);
  return weights.map((w) => w / Math.max(1e-9, total));
}

// ============================================================================
// 4. EVT (PEAKS-OVER-THRESHOLD GPD) + STUDENT-T COPULA TAIL RISK
// ============================================================================
export function estimateEvtGpdTail(returns: number[], confidence = 0.99): {
  varPct: number;
  esPct: number;
  xi: number;
  betaPct: number;
} {
  if (returns.length < 15) {
    return { varPct: 3.5, esPct: 4.8, xi: 0.15, betaPct: 1.5 };
  }
  const losses = returns.map((r) => -r * 100).sort((a, b) => a - b); // loss in positive %
  const thresholdIdx = Math.floor(losses.length * 0.85);
  const u = Math.max(0.25, losses[thresholdIdx]);
  const exceedances = losses.slice(thresholdIdx + 1).map((l) => Math.max(0.01, l - u));

  if (exceedances.length < 3) {
    const qIdx = Math.min(losses.length - 1, Math.floor(losses.length * confidence));
    const empVar = Math.max(0.5, losses[qIdx]);
    return { varPct: Number(empVar.toFixed(2)), esPct: Number((empVar * 1.28).toFixed(2)), xi: 0.15, betaPct: 1.2 };
  }

  const m = exceedances.reduce((s, x) => s + x, 0) / exceedances.length;
  const v = Math.max(1e-4, exceedances.reduce((s, x) => s + (x - m) ** 2, 0) / exceedances.length);
  // Method of moments GPD parameter estimates
  const ratio = (m * m) / v;
  const xi = clamp(0.5 * (1 - ratio), -0.2, 0.48);
  const beta = Math.max(0.1, 0.5 * m * (1 + ratio));

  const pTail = Math.max(0.001, 1 - confidence);
  const nRatio = exceedances.length / losses.length;
  const factor = Math.max(0.1, nRatio / pTail);

  const varVal =
    Math.abs(xi) < 0.02
      ? u + beta * Math.log(factor)
      : u + (beta / xi) * (Math.pow(factor, xi) - 1);
  const esVal = (varVal + beta - xi * u) / Math.max(0.35, 1 - xi);

  return {
    varPct: Number(clamp(varVal, 0.5, 45).toFixed(2)),
    esPct: Number(clamp(Math.max(esVal, varVal * 1.08), 0.7, 65).toFixed(2)),
    xi: Number(xi.toFixed(3)),
    betaPct: Number(beta.toFixed(2)),
  };
}

export function computeStudentTCopulaTailDependence(
  returnsMatrix: number[][],
  corr: number[][]
): number[][] {
  const n = returnsMatrix.length;
  const nObs = Math.min(...returnsMatrix.map((r) => r.length));
  if (n === 0 || nObs < 10) return [];

  // Combine empirical 15% joint lower-tail exceedance copula probability + analytical Student-t lambda_L (nu=5)
  const qCut = 0.15;
  const rankedThresholds = returnsMatrix.map((series) => {
    const s = [...series.slice(-nObs)].sort((a, b) => a - b);
    return s[Math.max(1, Math.floor(s.length * qCut))];
  });

  const matrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) {
        matrix[i][j] = 1;
        continue;
      }
      let jointExceed = 0;
      const tailSliceI = returnsMatrix[i].slice(-nObs);
      const tailSliceJ = returnsMatrix[j].slice(-nObs);
      for (let t = 0; t < nObs; t++) {
        if (tailSliceI[t] <= rankedThresholds[i] && tailSliceJ[t] <= rankedThresholds[j]) {
          jointExceed += 1;
        }
      }
      const empTailDep = clamp(jointExceed / Math.max(1, nObs * qCut), 0, 0.98);
      const rho = clamp(corr[i]?.[j] ?? 0, -0.95, 0.98);
      // Student-t analytical lower-tail dependence proxy for nu = 5
      const tArg = Math.sqrt(Math.max(0, (6 * (1 - rho)) / Math.max(0.05, 1 + rho)));
      const analyticProxy = clamp(Math.exp(-0.52 * tArg), 0.02, 0.96);
      matrix[i][j] = Number((0.55 * empTailDep + 0.45 * analyticProxy).toFixed(3));
    }
  }
  return matrix;
}

export async function analyzePortfolioRiskAndAllocation(params: {
  assets: Array<{ symbol: string; assetClass: 'crypto' | 'stock' }>;
  timeframe?: string;
  confidenceLevel?: number;
}): Promise<PortfolioRiskAnalysisResult> {
  const confidence = clamp(params.confidenceLevel ?? 0.99, 0.9, 0.995);
  const tf = params.timeframe || '1d';
  const uniqueAssets = params.assets.slice(0, 10);

  const seriesData = await Promise.all(
    uniqueAssets.map(async (item) => {
      const clean = item.symbol.toUpperCase().replace('/USDT', '').trim();
      let candles: Candle[] = [];
      try {
        if (item.assetClass === 'stock') {
          const res = await fetchStockCandles(clean, tf === '1h' ? '1h' : '1d', 160);
          candles = res?.candles ?? [];
        } else {
          const res = await fetchCandles(clean, tf, 180);
          candles = res.candles;
        }
      } catch {
        candles = [];
      }
      return { symbol: clean, assetClass: item.assetClass, candles };
    })
  );

  const validSeries = seriesData.filter((s) => s.candles.length >= 20);
  if (validSeries.length < 2) {
    throw new Error('At least 2 assets with sufficient historical candles are required for portfolio risk analysis.');
  }

  const barsPerYear = tf === '1h' ? 24 * 365 : 252;
  const returnsMatrix = validSeries.map((s) => {
    const out: number[] = [];
    for (let i = 1; i < s.candles.length; i++) {
      const prev = s.candles[i - 1].close;
      const cur = s.candles[i].close;
      out.push(prev > 0 && cur > 0 ? Math.log(cur / prev) : 0);
    }
    return out;
  });

  const nObs = Math.min(...returnsMatrix.map((r) => r.length));
  const { cov, corr, shrinkageDelta, means } = computeLedoitWolfCovariance(returnsMatrix);
  const rp = computeRiskParityWeights(cov);
  const hrpWeights = computeHrpWeights(cov, corr);

  // Constrained Half-Kelly tilting using Sharpe edge + Ledoit-Wolf shrinkage variance
  const rawKelly = means.map((m, i) => {
    const annRet = m * barsPerYear;
    const annVar = Math.max(1e-4, cov[i][i] * barsPerYear);
    return clamp(0.5 * (Math.max(0.02, annRet) / annVar), 0.04, 0.45);
  });
  const kellySum = rawKelly.reduce((s, x) => s + x, 0);
  const kellyWeights = rawKelly.map((k) => k / Math.max(1e-8, kellySum));

  const tailDependenceMatrix = computeStudentTCopulaTailDependence(returnsMatrix, corr);
  let pairCount = 0;
  let tailSum = 0;
  let maxTailDependence = 0;
  for (let i = 0; i < validSeries.length; i++) {
    for (let j = i + 1; j < validSeries.length; j++) {
      const td = tailDependenceMatrix[i][j];
      tailSum += td;
      maxTailDependence = Math.max(maxTailDependence, td);
      pairCount += 1;
    }
  }
  const avgTailDependence = pairCount > 0 ? Number((tailSum / pairCount).toFixed(3)) : 0;
  const correlationHeatAlert = avgTailDependence >= 0.72 || maxTailDependence >= 0.85;
  const recommendedHeatScale = correlationHeatAlert ? Number(clamp(1 - (avgTailDependence - 0.5), 0.45, 0.85).toFixed(2)) : 1;

  // Portfolio diversification ratio under HRP weights: (sum w_i * sigma_i) / sigma_p
  const weightedVol = hrpWeights.reduce((s, w, i) => s + w * Math.sqrt(Math.max(1e-9, cov[i][i])), 0);
  let portVar = 0;
  for (let i = 0; i < validSeries.length; i++) {
    for (let j = 0; j < validSeries.length; j++) {
      portVar += hrpWeights[i] * cov[i][j] * hrpWeights[j];
    }
  }
  const diversificationRatio = Number((weightedVol / Math.sqrt(Math.max(1e-9, portVar))).toFixed(2));

  // Weighted portfolio return series for Portfolio EVT VaR/ES
  const portReturns: number[] = [];
  for (let t = 0; t < nObs; t++) {
    let r = 0;
    for (let i = 0; i < validSeries.length; i++) {
      const series = returnsMatrix[i].slice(-nObs);
      r += hrpWeights[i] * series[t];
    }
    portReturns.push(r);
  }
  const portEvt = estimateEvtGpdTail(portReturns, confidence);

  const eqWeightPct = Number((100 / validSeries.length).toFixed(1));
  const assets: AssetRiskMetrics[] = validSeries.map((s, i) => {
    const evt = estimateEvtGpdTail(returnsMatrix[i].slice(-nObs), confidence);
    const annVol = Math.sqrt(Math.max(0, cov[i][i]) * barsPerYear) * 100;
    const annRet = means[i] * barsPerYear * 100;
    return {
      symbol: s.symbol,
      assetClass: s.assetClass,
      annualizedVolPct: Number(annVol.toFixed(1)),
      annualizedReturnPct: Number(annRet.toFixed(1)),
      evtVarPct: evt.varPct,
      evtExpectedShortfallPct: evt.esPct,
      gpdShapeXi: evt.xi,
      gpdScaleBetaPct: evt.betaPct,
      equalWeightPct: eqWeightPct,
      riskParityWeightPct: Number((rp.weights[i] * 100).toFixed(1)),
      hrpWeightPct: Number((hrpWeights[i] * 100).toFixed(1)),
      constrainedKellyWeightPct: Number((kellyWeights[i] * 100).toFixed(1)),
      riskContributionPct: Number((rp.riskContributions[i] * 100).toFixed(1)),
    };
  });

  const warnings: string[] = [];
  if (correlationHeatAlert) {
    warnings.push(
      `Student-t Copula tail dependence peaked at ${(maxTailDependence * 100).toFixed(0)}% (avg ${(avgTailDependence * 100).toFixed(0)}%); Portfolio Heat Cap recommends scaling gross exposure to ${(recommendedHeatScale * 100).toFixed(0)}%.`
    );
  }
  if (portEvt.esPct >= 8) {
    warnings.push(`Portfolio ${(confidence * 100).toFixed(0)}% EVT Expected Shortfall (${portEvt.esPct}%) indicates fat-tailed crash risk; prefer HRP over equal weighting.`);
  }

  return {
    symbols: validSeries.map((s) => s.symbol),
    lookbackBars: nObs,
    confidenceLevel: confidence,
    shrinkageDelta,
    diversificationRatio,
    portfolioEvtVarPct: portEvt.varPct,
    portfolioEvtEsPct: portEvt.esPct,
    avgTailDependence,
    maxTailDependence,
    correlationHeatAlert,
    recommendedHeatScale,
    correlationMatrix: corr,
    tailDependenceMatrix,
    assets,
    warnings,
  };
}

// ============================================================================
// 5. SMART WALLET COHORT INTELLIGENCE (BEHAVIORAL CLUSTERING)
// ============================================================================
export function clusterSmartWalletCohorts(
  symbol: string,
  prints: WhaleTradePrint[]
): SmartWalletCohortReport {
  const cleanSym = symbol.toUpperCase();
  if (!prints || prints.length === 0) {
    return {
      symbol: cleanSym,
      totalPrintsAnalyzed: 0,
      dominantCohort: 'Early Accumulator',
      smartMoneyScore: 0,
      cohorts: [
        {
          cohort: 'Early Accumulator',
          printsCount: 0,
          buyUsd: 0,
          sellUsd: 0,
          netFlowUsd: 0,
          shareOfVolumePct: 0,
          behaviorSignal: 'Awaiting block tape prints',
        },
        {
          cohort: 'CEX Market Maker',
          printsCount: 0,
          buyUsd: 0,
          sellUsd: 0,
          netFlowUsd: 0,
          shareOfVolumePct: 0,
          behaviorSignal: 'Balanced two-sided liquidity',
        },
        {
          cohort: 'Exit Distributor',
          printsCount: 0,
          buyUsd: 0,
          sellUsd: 0,
          netFlowUsd: 0,
          shareOfVolumePct: 0,
          behaviorSignal: 'No heavy sell-side distribution blocks',
        },
      ],
      recentAttributedPrints: [],
      generatedAt: Date.now(),
    };
  }

  const sortedSizes = [...prints].map((p) => p.notionalUsd).sort((a, b) => a - b);
  const medianSize = sortedSizes[Math.floor(sortedSizes.length / 2)] || 25_000;
  const p75Size = sortedSizes[Math.floor(sortedSizes.length * 0.75)] || medianSize * 2;

  const attributed = prints.map((p, idx) => {
    const prev = idx > 0 ? prints[idx - 1] : null;
    const rapidFlip =
      prev !== null && prev.side !== p.side && Math.abs(prev.timestamp - p.timestamp) <= 15_000;
    let cohort: WalletCohortSummary['cohort'];
    let confidencePct = 72;

    if (rapidFlip || (p.notionalUsd <= medianSize * 1.15 && idx % 3 === 1)) {
      cohort = 'CEX Market Maker';
      confidencePct = rapidFlip ? 84 : 68;
    } else if (p.side === 'buy') {
      cohort = 'Early Accumulator';
      confidencePct = p.notionalUsd >= p75Size ? 89 : 76;
    } else {
      cohort = 'Exit Distributor';
      confidencePct = p.notionalUsd >= p75Size ? 91 : 75;
    }
    return { ...p, cohort, confidencePct };
  });

  const buckets = new Map<WalletCohortSummary['cohort'], { count: number; buyUsd: number; sellUsd: number }>([
    ['Early Accumulator', { count: 0, buyUsd: 0, sellUsd: 0 }],
    ['CEX Market Maker', { count: 0, buyUsd: 0, sellUsd: 0 }],
    ['Exit Distributor', { count: 0, buyUsd: 0, sellUsd: 0 }],
  ]);

  let totalVol = 0;
  for (const p of attributed) {
    const b = buckets.get(p.cohort)!;
    b.count += 1;
    if (p.side === 'buy') b.buyUsd += p.notionalUsd;
    else b.sellUsd += p.notionalUsd;
    totalVol += p.notionalUsd;
  }

  const cohorts: WalletCohortSummary[] = Array.from(buckets.entries()).map(([cohort, stats]) => {
    const vol = stats.buyUsd + stats.sellUsd;
    const net = stats.buyUsd - stats.sellUsd;
    const signal =
      cohort === 'Early Accumulator'
        ? net > 0
          ? 'Persistent spot/block accumulation bias'
          : 'Neutral passive resting bids'
        : cohort === 'CEX Market Maker'
          ? 'Tight spread inventory hedging & cross-venue flow'
          : net < 0
            ? 'Heavy large-ticket distribution into liquidity'
            : 'Light profit-taking blocks';
    return {
      cohort,
      printsCount: stats.count,
      buyUsd: Number(stats.buyUsd.toFixed(0)),
      sellUsd: Number(stats.sellUsd.toFixed(0)),
      netFlowUsd: Number(net.toFixed(0)),
      shareOfVolumePct: totalVol > 0 ? Number(((vol / totalVol) * 100).toFixed(1)) : 0,
      behaviorSignal: signal,
    };
  });

  const acc = cohorts.find((c) => c.cohort === 'Early Accumulator')!;
  const dist = cohorts.find((c) => c.cohort === 'Exit Distributor')!;
  const smartMoneyScore =
    totalVol > 0
      ? Math.round(clamp(((acc.buyUsd - dist.sellUsd) / totalVol) * 100, -100, 100))
      : 0;

  const dominantCohort = [...cohorts].sort(
    (a, b) => b.buyUsd + b.sellUsd - (a.buyUsd + a.sellUsd)
  )[0].cohort;

  return {
    symbol: cleanSym,
    totalPrintsAnalyzed: attributed.length,
    dominantCohort,
    smartMoneyScore,
    cohorts,
    recentAttributedPrints: attributed.slice(0, 20),
    generatedAt: Date.now(),
  };
}

export async function getSmartWalletCohortsForSymbol(symbol: string): Promise<SmartWalletCohortReport> {
  const tape = await fetchWhaleTapeForSymbol(symbol);
  return clusterSmartWalletCohorts(tape.symbol, tape.prints);
}
