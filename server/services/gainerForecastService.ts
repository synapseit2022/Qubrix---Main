import { sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import type { CoinSummaryQuant, ForecastHorizon, HorizonForecast } from '../../src/types/quant.ts';
import type {
  DayForecastProjection,
  ForecastDayHorizon,
  GainerForecastCandidate,
  GainerForecastResponse,
  GainerForecastRiskTier,
  GainerForecastSortBy,
} from '../../src/types/gainerForecast.ts';
import { fetchCandles, fetchGlobalMarketStats, discoverCoinsUniverse } from '../providers/marketData.ts';
import { analyzeCoinDeep, getMarketQuantSummary } from '../quant/scanner.ts';

// Strictly honors platform rule: exclude setups whose expected profit <= 0.20% (exchange fees)
const MIN_NET_PROFIT_PCT = 0.20;

const STABLE_OR_WRAPPED = new Set([
  'USDT', 'USDC', 'BUSD', 'DAI', 'TUSD', 'FDUSD', 'USDE', 'PYUSD', 'USDD', 'FRAX', 'GUSD',
  'WBTC', 'WETH', 'STETH', 'WSTETH', 'CBETH', 'RETH', 'EZETH', 'WEETH', 'PAXG', 'XAUT',
  'USDS', 'EURC', 'EURI', 'RLUSD', 'USD1', 'USDJ', 'USTC',
]);

interface CachedBundle {
  candidates: GainerForecastCandidate[];
  totalUniverseScanned: number;
  deepAnalyzedCount: number;
  excludedLowEdgeCount: number;
  generatedAt: number;
  expiresAt: number;
}

const CACHE_TTL_MS = 180_000; // 3 minutes
let cachedBundle: CachedBundle | null = null;
let inflightRefresh: Promise<CachedBundle> | null = null;

function safeNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function interpolateHorizon(
  day: ForecastDayHorizon,
  a: HorizonForecast,
  b: HorizonForecast,
  tFrac: number,
  currentPrice: number,
  sourceHorizon: '24h-3d' | '3d-7d'
): DayForecastProjection {
  // Smooth blend for drift & probabilities, sqrt-time scaling for volatility bands
  const frac = clamp(tFrac, 0, 1);
  const lerp = (x: number, y: number) => x + (y - x) * frac;

  const expectedGainPct = Number(lerp(safeNum(a.expectedChangePct), safeNum(b.expectedChangePct)).toFixed(2));
  const predictedPrice = currentPrice > 0 ? currentPrice * (1 + expectedGainPct / 100) : lerp(a.predictedPrice, b.predictedPrice);

  const volA = safeNum(a.volatilityPct, 4);
  const volB = safeNum(b.volatilityPct, 8);
  const hoursA = safeNum(a.horizonHours, sourceHorizon === '24h-3d' ? 24 : 72);
  const hoursB = safeNum(b.horizonHours, sourceHorizon === '24h-3d' ? 72 : 168);
  const targetHours = day * 24;
  const volBlend = lerp(volA / Math.sqrt(Math.max(1, hoursA)), volB / Math.sqrt(Math.max(1, hoursB))) * Math.sqrt(targetHours);

  const rawUpper = lerp(safeNum(a.upperBound, a.bullishTarget), safeNum(b.upperBound, b.bullishTarget));
  const rawLower = lerp(safeNum(a.lowerBound, a.bearishTarget), safeNum(b.lowerBound, b.bearishTarget));
  const bullishTarget = Math.max(predictedPrice, lerp(safeNum(a.bullishTarget, rawUpper), safeNum(b.bullishTarget, rawUpper)));
  const bearishFloor = Math.min(predictedPrice, lerp(safeNum(a.bearishTarget, rawLower), safeNum(b.bearishTarget, rawLower)));

  const q10A = a.advancedMl?.quantileQ10Price ?? null;
  const q10B = b.advancedMl?.quantileQ10Price ?? null;
  const q50A = a.advancedMl?.quantileQ50Price ?? null;
  const q50B = b.advancedMl?.quantileQ50Price ?? null;
  const q90A = a.advancedMl?.quantileQ90Price ?? null;
  const q90B = b.advancedMl?.quantileQ90Price ?? null;

  const metaA = a.metaWinProbPct ?? null;
  const metaB = b.metaWinProbPct ?? null;

  const upsideBase = Math.max(bullishTarget, rawUpper);
  const downsideBase = Math.min(bearishFloor, rawLower);

  return {
    day,
    label: `Day ${day} (${day * 24}h)`,
    shortLabel: `D${day}`,
    sourceType: 'interpolated',
    sourceHorizon,
    predictedPrice,
    bullishTarget,
    bearishFloor,
    upperBound: rawUpper,
    lowerBound: rawLower,
    expectedGainPct,
    upsideStretchPct: currentPrice > 0 ? Number((((upsideBase - currentPrice) / currentPrice) * 100).toFixed(2)) : expectedGainPct,
    downsideRiskPct: currentPrice > 0 ? Number((((downsideBase - currentPrice) / currentPrice) * 100).toFixed(2)) : -volBlend,
    bullishProb: Number(lerp(safeNum(a.bullishProb, 50), safeNum(b.bullishProb, 50)).toFixed(1)),
    bearishProb: Number(lerp(safeNum(a.bearishProb, 25), safeNum(b.bearishProb, 25)).toFixed(1)),
    neutralProb: Number(lerp(safeNum(a.neutralProb, 25), safeNum(b.neutralProb, 25)).toFixed(1)),
    confidence: Number(lerp(safeNum(a.confidence, 55), safeNum(b.confidence, 55)).toFixed(1)),
    metaWinProbPct:
      metaA !== null && metaB !== null ? Number(lerp(metaA, metaB).toFixed(1)) : metaA ?? metaB,
    volatilityPct: Number(volBlend.toFixed(2)),
    quantileQ10Price: q10A !== null && q10B !== null ? lerp(q10A, q10B) : null,
    quantileQ50Price: q50A !== null && q50B !== null ? lerp(q50A, q50B) : null,
    quantileQ90Price: q90A !== null && q90B !== null ? lerp(q90A, q90B) : null,
  };
}

function directProjection(
  day: ForecastDayHorizon,
  f: HorizonForecast,
  sourceHorizon: '24h' | '3d' | '7d',
  currentPrice: number
): DayForecastProjection {
  const expectedGainPct = Number(safeNum(f.expectedChangePct).toFixed(2));
  const upsideBase = Math.max(safeNum(f.bullishTarget, f.predictedPrice), safeNum(f.upperBound, f.predictedPrice));
  const downsideBase = Math.min(safeNum(f.bearishTarget, f.predictedPrice), safeNum(f.lowerBound, f.predictedPrice));
  return {
    day,
    label: `Day ${day} (${day * 24}h)`,
    shortLabel: `D${day}`,
    sourceType: 'direct',
    sourceHorizon,
    predictedPrice: safeNum(f.predictedPrice, currentPrice),
    bullishTarget: safeNum(f.bullishTarget, f.predictedPrice),
    bearishFloor: safeNum(f.bearishTarget, f.lowerBound),
    upperBound: safeNum(f.upperBound, f.bullishTarget),
    lowerBound: safeNum(f.lowerBound, f.bearishTarget),
    expectedGainPct,
    upsideStretchPct: currentPrice > 0 ? Number((((upsideBase - currentPrice) / currentPrice) * 100).toFixed(2)) : expectedGainPct,
    downsideRiskPct: currentPrice > 0 ? Number((((downsideBase - currentPrice) / currentPrice) * 100).toFixed(2)) : -safeNum(f.volatilityPct, 4),
    bullishProb: Number(safeNum(f.bullishProb, 50).toFixed(1)),
    bearishProb: Number(safeNum(f.bearishProb, 25).toFixed(1)),
    neutralProb: Number(safeNum(f.neutralProb, 25).toFixed(1)),
    confidence: Number(safeNum(f.confidence, 55).toFixed(1)),
    metaWinProbPct: f.metaWinProbPct !== undefined && f.metaWinProbPct !== null ? Number(f.metaWinProbPct.toFixed(1)) : null,
    volatilityPct: Number(safeNum(f.volatilityPct, 4).toFixed(2)),
    quantileQ10Price: f.advancedMl?.quantileQ10Price ?? null,
    quantileQ50Price: f.advancedMl?.quantileQ50Price ?? null,
    quantileQ90Price: f.advancedMl?.quantileQ90Price ?? null,
  };
}

function classifyRiskTier(vol7d: number, fundingRatePct: number | null, signalScore: number): GainerForecastRiskTier {
  const crowded = fundingRatePct !== null && Math.abs(fundingRatePct) >= 0.06;
  if (vol7d >= 26 || (vol7d >= 20 && crowded)) return 'high';
  if (vol7d >= 16 || crowded) return 'elevated';
  if (vol7d >= 9 || signalScore < 55) return 'moderate';
  return 'low';
}

async function fetchRecentDbAccuracyMap(symbols: string[]): Promise<Map<string, { winRatePct: number; calls: number }>> {
  const out = new Map<string, { winRatePct: number; calls: number }>();
  if (symbols.length === 0) return out;
  try {
    const res = await db.execute(sql`
      SELECT
        UPPER(symbol) AS sym,
        COUNT(*)::int AS total_calls,
        SUM(CASE WHEN status IN ('GOAL_HIT', 'STRETCH_GOAL_HIT', 'DIR_CORRECT') THEN 1 ELSE 0 END)::int AS wins
      FROM bull_bear_calls
      WHERE asset_class = 'crypto'
        AND status <> 'PENDING'
        AND created_at >= NOW() - INTERVAL '30 days'
      GROUP BY UPPER(symbol)
    `);
    const wanted = new Set(symbols.map((s) => s.toUpperCase()));
    for (const row of (res.rows || []) as Array<{ sym: string; total_calls: number; wins: number }>) {
      if (!wanted.has(row.sym) || row.total_calls < 1) continue;
      out.set(row.sym, {
        winRatePct: Number(((row.wins / row.total_calls) * 100).toFixed(1)),
        calls: row.total_calls,
      });
    }
  } catch {
    // Non-fatal: continue purely on live model output if DB query times out
  }
  return out;
}

function preScoreSummary(s: CoinSummaryQuant): number {
  const sym = s.asset.symbol.toUpperCase();
  if (STABLE_OR_WRAPPED.has(sym)) return -999;
  const volUsd = safeNum(s.asset.volume24h, 0);
  if (volUsd < 1_000_000) return -500;
  const sig = safeNum(s.signal?.score, 0);
  const exp24 = safeNum(s.forecast24h?.expectedChangePct, 0);
  const prob = safeNum(s.forecast24h?.bullishProb, 50);
  const chg = safeNum(s.asset.change24hPct, 0);
  const volScore = Math.log10(Math.max(10, volUsd)) * 2.5;
  // Favor positive momentum & bullish setups, avoid extreme parabolic blow-offs
  const chgAdj = chg > 45 ? -8 : clamp(chg * 0.45, -6, 12);
  return sig * 0.65 + exp24 * 6 + (prob - 50) * 0.9 + volScore + chgAdj;
}

async function computeFreshForecastBundle(): Promise<CachedBundle> {
  const [{ summaries }, universe, globalStats, btc1hRes, eth1hRes] = await Promise.all([
    getMarketQuantSummary(false),
    discoverCoinsUniverse(300, false),
    fetchGlobalMarketStats(),
    fetchCandles('BTC', '1h', 160).catch(() => ({ candles: [], source: 'Unavailable' })),
    fetchCandles('ETH', '1h', 160).catch(() => ({ candles: [], source: 'Unavailable' })),
  ]);

  const rankedPool = [...summaries]
    .filter((s) => preScoreSummary(s) > -400)
    .sort((a, b) => preScoreSummary(b) - preScoreSummary(a));

  // Take top 12 bullish/momentum leaders for full multi-horizon (24h/3d/7d) quant + ML ensemble evaluation
  const shortlisted = rankedPool.slice(0, 12);
  const dbAccMap = await fetchRecentDbAccuracyMap(shortlisted.map((s) => s.asset.symbol));

  const candidates: GainerForecastCandidate[] = [];
  let deepAnalyzedCount = 0;
  let excludedLowEdgeCount = 0;

  // Bounded concurrency (4 at a time) to avoid upstream API throttling
  const batchSize = 4;
  for (let i = 0; i < shortlisted.length; i += batchSize) {
    const chunk = shortlisted.slice(i, i + batchSize);
    const results = await Promise.allSettled(
      chunk.map((item) =>
        analyzeCoinDeep(item.asset.symbol, '1h', undefined, 0.35, {
          radarFastMode: false,
          sharedUniverse: universe,
          sharedGlobalStats: globalStats,
          sharedBtcCandles: btc1hRes.candles,
          sharedEthCandles: eth1hRes.candles,
        })
      )
    );

    for (const r of results) {
      if (r.status !== 'fulfilled' || !r.value) continue;
      deepAnalyzedCount++;
      const a = r.value;
      const currentPrice = safeNum(a.asset?.currentPrice, 0);
      if (currentPrice <= 0) continue;

      const byH = new Map<ForecastHorizon, HorizonForecast>();
      for (const f of a.forecasts || []) byH.set(f.horizon, f);

      const f24 = byH.get('24h') ?? a.forecasts[0];
      const f3d = byH.get('3d') ?? f24;
      const f7d = byH.get('7d') ?? f3d;
      if (!f24 || !f3d || !f7d) continue;

      const day1 = directProjection(1, f24, '24h', currentPrice);
      const day2 = interpolateHorizon(2, f24, f3d, 0.5, currentPrice, '24h-3d');
      const day3 = directProjection(3, f3d, '3d', currentPrice);
      const day4 = interpolateHorizon(4, f3d, f7d, 0.25, currentPrice, '3d-7d');
      const day5 = interpolateHorizon(5, f3d, f7d, 0.5, currentPrice, '3d-7d');
      const day6 = interpolateHorizon(6, f3d, f7d, 0.75, currentPrice, '3d-7d');
      const day7 = directProjection(7, f7d, '7d', currentPrice);

      const dayList: DayForecastProjection[] = [day1, day2, day3, day4, day5, day6, day7];
      const days: Record<ForecastDayHorizon, DayForecastProjection> = {
        1: day1,
        2: day2,
        3: day3,
        4: day4,
        5: day5,
        6: day6,
        7: day7,
      };

      const peakProj = [...dayList].sort((x, y) => y.expectedGainPct - x.expectedGainPct)[0];
      // Strict exchange-fee filter: drop assets whose peak 1–7D projected upside <= 0.20%
      if (peakProj.expectedGainPct <= MIN_NET_PROFIT_PCT) {
        excludedLowEdgeCount++;
        continue;
      }

      const mtfFrames = Array.isArray(a.multiTimeframeConfluence) ? a.multiTimeframeConfluence : [];
      const mtfBullishCount = mtfFrames.filter((tf) =>
        String(tf.trend || '').toLowerCase().includes('bull')
      ).length;
      const mtfTotalCount = mtfFrames.length || 6;
      const mtfLabel = `${mtfBullishCount}/${mtfTotalCount} Bullish`;

      const adv = f7d.advancedMl ?? f3d.advancedMl ?? f24.advancedMl ?? null;
      const fundingRatePct =
        a.derivatives?.fundingRatePct !== undefined && a.derivatives?.fundingRatePct !== null
          ? Number(safeNum(a.derivatives.fundingRatePct).toFixed(4))
          : null;

      const pickBtAccuracy = (rec: Record<string, { directionalAccuracyPct?: number }> | undefined): number | null => {
        if (!rec) return null;
        const ens = rec.ensemble;
        if (ens && typeof ens.directionalAccuracyPct === 'number' && Number.isFinite(ens.directionalAccuracyPct)) {
          return Number(ens.directionalAccuracyPct.toFixed(1));
        }
        const vals = Object.values(rec)
          .map((m) => m?.directionalAccuracyPct)
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
        if (vals.length === 0) return null;
        return Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1));
      };
      const backtestWinRatePct =
        pickBtAccuracy(a.backtestsByHorizon?.['7d']) ??
        pickBtAccuracy(a.backtestsByHorizon?.['24h']) ??
        null;

      const dbAcc = dbAccMap.get(a.asset.symbol.toUpperCase()) ?? null;
      const riskTier = classifyRiskTier(day7.volatilityPct, fundingRatePct, safeNum(a.signal?.score, 50));

      const rawStop = safeNum(
        a.consensusPlan?.stopLoss,
        Math.min(day1.lowerBound, currentPrice * (1 - clamp(day1.volatilityPct * 0.85, 2.5, 12) / 100))
      );
      const stopLossPrice = rawStop > 0 && rawStop < currentPrice ? rawStop : currentPrice * 0.95;
      const stopLossPct = Number((((stopLossPrice - currentPrice) / currentPrice) * 100).toFixed(2));
      const rewardToRisk =
        Math.abs(stopLossPct) > 0.2
          ? Number((peakProj.expectedGainPct / Math.abs(stopLossPct)).toFixed(2))
          : null;

      const smcBiasLabel = a.smc?.currentBias
        ? a.smc.currentBias.charAt(0).toUpperCase() + a.smc.currentBias.slice(1)
        : null;

      const modelTags: string[] = [];
      if (f7d.conformalAdjusted) modelTags.push('Conformal Bands');
      if (f7d.plattCalibrated) modelTags.push('Platt Calibrated');
      if (f7d.regimeStacked) modelTags.push('Regime-Stacked');
      if (adv?.hmmRegimeLabel) modelTags.push(`HMM: ${adv.hmmRegimeLabel}`);
      if (adv?.vpinBreakoutVerdict && adv.vpinBreakoutVerdict !== 'neutral') {
        modelTags.push(`VPIN: ${adv.vpinBreakoutVerdict.replace(/_/g, ' ')}`);
      }
      if (adv?.tcnSeqExpectedPct !== null && adv?.tcnSeqExpectedPct !== undefined) {
        modelTags.push('TCN Sequence');
      }
      if (smcBiasLabel) modelTags.push(`SMC: ${smcBiasLabel}`);
      if (fundingRatePct !== null) modelTags.push('Derivatives Flow');

      const whyLeadBullets: string[] = [];
      whyLeadBullets.push(
        `Multi-horizon ensemble projects +${peakProj.expectedGainPct.toFixed(2)}% peak upside by ${peakProj.label} (target $${peakProj.predictedPrice.toPrecision(5)}, upper stretch +${peakProj.upsideStretchPct.toFixed(2)}%).`
      );
      whyLeadBullets.push(
        `Signal consensus is ${a.signal?.label || 'Neutral'} (score ${safeNum(a.signal?.score).toFixed(1)}) with ${mtfLabel} timeframe alignment.`
      );
      if (adv?.hmmRegimeLabel) {
        whyLeadBullets.push(
          `HMM regime detector classifies ${a.asset.symbol} as "${adv.hmmRegimeLabel}" (${safeNum(adv.hmmPersistencePct).toFixed(0)}% persistence).`
        );
      }
      if (adv?.leadLagRegime && adv.leadLagRegime !== 'neutral') {
        whyLeadBullets.push(
          `Cross-asset lead-lag signal: ${adv.leadLagRegime.replace(/_/g, ' ')}.`
        );
      }
      if (backtestWinRatePct !== null) {
        whyLeadBullets.push(
          `Historical model directional backtest accuracy: ${backtestWinRatePct.toFixed(1)}%${dbAcc ? ` (${dbAcc.winRatePct.toFixed(1)}% across ${dbAcc.calls} live graded calls)` : ''}.`
        );
      }
      if (smcBiasLabel) {
        whyLeadBullets.push(`Smart Money Concepts structure bias: ${smcBiasLabel}.`);
      }

      const riskFlags: string[] = [];
      if (riskTier === 'high' || riskTier === 'elevated') {
        riskFlags.push(`Elevated 7D forecast volatility (~${day7.volatilityPct.toFixed(1)}%) — size positions conservatively.`);
      }
      if (fundingRatePct !== null && fundingRatePct >= 0.05) {
        riskFlags.push(`Positive crowded funding (+${fundingRatePct.toFixed(3)}%) raises long-squeeze pullback risk.`);
      }
      if (adv?.vpinBreakoutVerdict === 'fakeout_risk') {
        riskFlags.push('VPIN toxicity warns of elevated breakout fakeout risk.');
      }
      if (mtfBullishCount < Math.ceil(mtfTotalCount / 2)) {
        riskFlags.push(`Mixed multi-timeframe confirmation (${mtfLabel}).`);
      }
      if (f7d.edgeGate && !f7d.edgeGate.allowed) {
        riskFlags.push(`Edge gate caution: ${f7d.edgeGate.reason || 'tight reward after estimated fees'}.`);
      }

      const compositeScore = Number(
        clamp(
          peakProj.bullishProb * 0.32 +
            peakProj.confidence * 0.24 +
            clamp(peakProj.expectedGainPct * 2.4, 0, 26) +
            (mtfBullishCount / Math.max(1, mtfTotalCount)) * 12 +
            (backtestWinRatePct !== null ? (backtestWinRatePct - 45) * 0.3 : 2) +
            (riskTier === 'low' ? 6 : riskTier === 'moderate' ? 3 : riskTier === 'elevated' ? -2 : -5),
          10,
          99
        ).toFixed(1)
      );

      candidates.push({
        symbol: a.asset.symbol,
        name: a.asset.name,
        pair: `${a.asset.symbol}/USDT`,
        imageUrl: a.asset.image || null,
        currentPrice,
        change24hPct: Number(safeNum(a.asset.change24hPct).toFixed(2)),
        volume24hUsd: safeNum(a.asset.volume24h),
        marketCapUsd: a.asset.marketCap ? safeNum(a.asset.marketCap) : null,
        signalLabel: a.signal?.label || 'Neutral',
        signalScore: Number(safeNum(a.signal?.score).toFixed(1)),
        compositeScore,
        riskTier,
        stopLossPrice,
        stopLossPct,
        recommendedEntryPrice: safeNum(a.consensusPlan?.entryPrice, currentPrice),
        rewardToRisk,
        mtfBullishCount,
        mtfTotalCount,
        mtfLabel,
        hmmRegimeLabel: adv?.hmmRegimeLabel ?? null,
        vpinVerdict: adv?.vpinBreakoutVerdict ?? null,
        leadLagRegime: adv?.leadLagRegime ?? null,
        fundingRatePct,
        termStructureState: adv?.termStructureState ?? null,
        smcStructure: smcBiasLabel,
        backtestWinRatePct,
        dbRecentWinRatePct: dbAcc?.winRatePct ?? null,
        dbRecentCalls: dbAcc?.calls ?? 0,
        peakDay: peakProj.day,
        peakGainPct: peakProj.expectedGainPct,
        days,
        dayList,
        modelTags: modelTags.slice(0, 8),
        whyLeadHeadline: `Projected +${peakProj.expectedGainPct.toFixed(2)}% by ${peakProj.label} (${peakProj.bullishProb.toFixed(0)}% bull prob · ${peakProj.confidence.toFixed(0)}% confidence)`,
        whyLeadBullets: whyLeadBullets.slice(0, 6),
        riskFlags,
        scannerFlags: Array.isArray(a.scannerFlags) ? a.scannerFlags.slice(0, 6) : [],
      });
    }
  }

  return {
    candidates,
    totalUniverseScanned: summaries.length,
    deepAnalyzedCount,
    excludedLowEdgeCount,
    generatedAt: Date.now(),
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
}

export async function getNext7DaysGainersForecast(opts: {
  day?: ForecastDayHorizon | 'all';
  minConfidence?: number;
  riskFilter?: GainerForecastRiskTier | 'all';
  q?: string;
  sortBy?: GainerForecastSortBy;
  forceRefresh?: boolean;
}): Promise<GainerForecastResponse> {
  const selectedDay: ForecastDayHorizon | 'all' = opts.day ?? 'all';
  const minConfidence = clamp(safeNum(opts.minConfidence, 0), 0, 100);
  const riskFilter = opts.riskFilter ?? 'all';
  const q = String(opts.q || '').trim().toUpperCase().slice(0, 32);
  const sortBy: GainerForecastSortBy = opts.sortBy ?? 'projected_gain';

  let bundle: CachedBundle;
  if (!opts.forceRefresh && cachedBundle && cachedBundle.expiresAt > Date.now()) {
    bundle = cachedBundle;
  } else {
    if (!inflightRefresh || opts.forceRefresh) {
      inflightRefresh = computeFreshForecastBundle()
        .then((res) => {
          cachedBundle = res;
          return res;
        })
        .finally(() => {
          inflightRefresh = null;
        });
    }
    bundle = await inflightRefresh;
  }

  // Compute day-by-day projected leader across all qualified candidates
  const dayLeaders = ([1, 2, 3, 4, 5, 6, 7] as ForecastDayHorizon[]).map((d) => {
    const sorted = [...bundle.candidates].sort(
      (a, b) => b.days[d].expectedGainPct - a.days[d].expectedGainPct
    );
    const top = sorted[0];
    if (!top) {
      return {
        day: d,
        label: `Day ${d}`,
        topSymbol: '—',
        expectedGainPct: 0,
        bullishProb: 0,
        confidence: 0,
        predictedPrice: 0,
      };
    }
    const p = top.days[d];
    return {
      day: d,
      label: p.label,
      topSymbol: top.symbol,
      expectedGainPct: p.expectedGainPct,
      bullishProb: p.bullishProb,
      confidence: p.confidence,
      predictedPrice: p.predictedPrice,
    };
  });

  // Apply interactive filters
  let filtered = bundle.candidates.filter((c) => {
    const refProj = selectedDay === 'all' ? c.days[c.peakDay] : c.days[selectedDay];
    // Respect fee floor on the selected day as well
    if (refProj.expectedGainPct <= MIN_NET_PROFIT_PCT) return false;
    if (minConfidence > 0 && refProj.confidence < minConfidence) return false;
    if (riskFilter !== 'all' && c.riskTier !== riskFilter) return false;
    if (q && !c.symbol.toUpperCase().includes(q) && !c.name.toUpperCase().includes(q)) return false;
    return true;
  });

  // Sort by selected metric relative to selected day (or peak 1-7D)
  filtered = [...filtered].sort((a, b) => {
    const pA = selectedDay === 'all' ? a.days[a.peakDay] : a.days[selectedDay];
    const pB = selectedDay === 'all' ? b.days[b.peakDay] : b.days[selectedDay];
    if (sortBy === 'composite') return b.compositeScore - a.compositeScore;
    if (sortBy === 'probability') return pB.bullishProb - pA.bullishProb;
    if (sortBy === 'volume') return b.volume24hUsd - a.volume24hUsd;
    if (sortBy === 'accuracy') {
      const aAcc = a.dbRecentWinRatePct ?? a.backtestWinRatePct ?? 0;
      const bAcc = b.dbRecentWinRatePct ?? b.backtestWinRatePct ?? 0;
      return bAcc - aAcc;
    }
    return pB.expectedGainPct - pA.expectedGainPct;
  });

  const metricRef = (c: GainerForecastCandidate) =>
    selectedDay === 'all' ? c.days[c.peakDay] : c.days[selectedDay];

  const topItem = filtered[0] ?? null;
  const avgGain =
    filtered.length > 0
      ? filtered.reduce((acc, c) => acc + metricRef(c).expectedGainPct, 0) / filtered.length
      : 0;
  const avgProb =
    filtered.length > 0
      ? filtered.reduce((acc, c) => acc + metricRef(c).bullishProb, 0) / filtered.length
      : 0;
  const highConvictionCount = filtered.filter((c) => {
    const p = metricRef(c);
    return p.bullishProb >= 60 && p.confidence >= 55;
  }).length;

  return {
    selectedDay,
    sortBy,
    totalUniverseScanned: bundle.totalUniverseScanned,
    deepAnalyzedCount: bundle.deepAnalyzedCount,
    qualifiedCount: filtered.length,
    excludedLowEdgeCount: bundle.excludedLowEdgeCount,
    modelsUsed: [
      'Multi-Horizon Calibrated Drift (24h / 3D / 7D)',
      'PatchTST / TFT / BiLSTM / BSTS Ensemble',
      'HMM Regime & Quantile Q10–Q90 Bands',
      'VPIN Breakout Toxicity',
      'Conformal & Platt Probability Calibration',
      'SMC Structure & MTF Confluence',
      'Derivatives Funding & Backtest Accuracy',
      'Live 30D Graded Ledger Feedback',
    ],
    summary: {
      topSymbol: topItem?.symbol || '—',
      topGainPct: topItem ? Number(metricRef(topItem).expectedGainPct.toFixed(2)) : 0,
      topDay: topItem ? (selectedDay === 'all' ? topItem.peakDay : selectedDay) : 1,
      avgProjectedGainPct: Number(avgGain.toFixed(2)),
      avgBullishProbPct: Number(avgProb.toFixed(1)),
      highConvictionCount,
    },
    dayLeaders,
    items: filtered,
    methodologyNote:
      'Day 1 (24h), Day 3 (3D), and Day 7 (7D) values are generated directly by the live Qubrix quantitative + ML prediction ensemble. Day 2, Day 4, Day 5, and Day 6 values are drift- and sqrt(time)-volatility-interpolated between those calibrated anchor horizons. Setups with projected gain <= +0.20% are automatically excluded to account for exchange fees. Forecasts are probabilistic analytics, not guaranteed returns or financial advice.',
    generatedAt: bundle.generatedAt,
    cacheTtlSeconds: Math.round(CACHE_TTL_MS / 1000),
  };
}
