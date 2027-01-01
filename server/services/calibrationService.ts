import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  appVersionNotes,
  bullBearCalls,
  candleHistory,
  forecastSnapshots,
  mlCalibrationState,
} from '../../src/db/schema.ts';
import { getPlatformSettings } from './accessControlService.ts';
import { emitVerifiedTradeEvent, getActiveTelegramSentSignalRefs } from './telegramService.ts';
import {
  AlphaPredictionAnalysis,
  AlphaThompsonSegmentPosterior,
  AlphaTokenRecord,
  AssetClass,
  BullBearAccuracyReport,
  BullBearCallRecord,
  BullBearDayCohortSummary,
  BullBearGoalStatus,
  BullBearLookbackWindow,
  CallMultiDayCheckpoint,
  Candle,
  CoinSummaryQuant,
  DailyPredictionDateSummary,
  DailyPredictionMatrixCell,
  DailyPredictionMatrixReport,
  DailyPredictionMatrixRow,
  DEFAULT_SIGNAL_WEIGHTS,
  ForecastHorizon,
  HorizonForecast,
  LiveAccuracyScorecard,
  MlCalibrationSnapshot,
  SignalWeights,
  VersionNoteRecord,
  VersionSummaryMetrics,
} from '../../src/types/quant.ts';
import {
  buildAnnouncementRef,
  calculateLockedCallReturnPct,
  getGoalStatusRank,
  resolveProgressToGoalPct,
} from '../../src/utils/callReturnMath.ts';
import { classifyAlphaLongCandidates } from '../../src/utils/alphaLongClassifier.ts';
import {
  classifyBullBearCandidates,
  meetsMinProfitThreshold,
  MIN_TRADE_PROFIT_PCT,
} from '../../src/utils/bullBearClassifier.ts';
import { computeVersionSummary, parseSemverTag, compareSemverDesc } from '../../src/utils/versionCounter.ts';
import {
  applyIsotonicProbability,
  computeAlphaContextualBanditWeights,
  computeHorizonModelPrunedWeights,
  fitIsotonicCalibrationPava,
  IsotonicBin,
} from '../quant/advancedMlModels.ts';
export { applyIsotonicProbability, fitIsotonicCalibrationPava };
import {
  discoverCoinsUniverse,
  fetchAlphaLiveKlines,
  fetchAlphaMarketOverview,
  fetchCandles,
  verifyAlphaTokenLivePrice,
} from '../providers/marketData.ts';
import { fetchStockCandles } from '../providers/stockData.ts';

function parseAlphaPairHint(pairStr: string): { venue?: string; pairSymbol?: string } {
  const raw = String(pairStr || '');
  const venue = raw.includes('Bybit Alpha') || raw.includes('BYBIT')
    ? 'Bybit Alpha'
    : raw.includes('Binance Alpha') || raw.includes('BINANCE') || raw.includes('ALPHA_')
      ? 'Binance Alpha'
      : undefined;
  const bracketMatch = raw.match(/\[([A-Z0-9_]+)\]/i);
  const pairSymbol = bracketMatch ? bracketMatch[1].toUpperCase() : undefined;
  return { venue, pairSymbol };
}

function candlesMatchEntryScale(candles: Candle[], referencePrice: number | null | undefined): boolean {
  if (!candles.length || !referencePrice || !Number.isFinite(referencePrice) || referencePrice <= 0) {
    return candles.length > 0;
  }
  const sample = candles
    .slice(-24)
    .map((c) => c.close)
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (sample.length === 0) return false;
  const med = sample[Math.floor(sample.length / 2)];
  const ratio = med / referencePrice;
  return ratio >= 0.25 && ratio <= 4.0;
}

function spotPriceMatchesEntryScale(spot: number | null | undefined, entryPrice: number | null | undefined): boolean {
  if (!spot || !Number.isFinite(spot) || spot <= 0) return false;
  if (!entryPrice || !Number.isFinite(entryPrice) || entryPrice <= 0) return true;
  const ratio = spot / entryPrice;
  return ratio >= 0.2 && ratio <= 5.0;
}

function stitchCandlesPreferFiner(coarse: Candle[], fine: Candle[]): Candle[] {
  if (fine.length === 0) return coarse;
  if (coarse.length === 0) return fine;
  const fineStart = fine[0].timestamp;
  return [...coarse.filter((c) => c.timestamp < fineStart), ...fine];
}

const lastSnapshotBatchBySymbol = new Map<string, number>();
const lastBullBearCallByKey = new Map<string, number>();

function computeTargetTimestampForClass(
  nowMs: number,
  horizonHours: number,
  assetClass: AssetClass
): Date {
  if (assetClass === 'crypto' || assetClass === 'alpha') {
    return new Date(nowMs + horizonHours * 3_600_000);
  }
  // Stocks trade ~6.5h/day Mon-Fri: scale horizons into calendar ms avoiding Sat/Sun settlement
  const tradingDays = horizonHours / 6.5;
  let targetMs =
    tradingDays <= 1.05
      ? nowMs + Math.max(15, horizonHours * 60) * 60_000
      : nowMs + Math.round(tradingDays * 86_400_000);
  const dt = new Date(targetMs);
  const day = dt.getUTCDay();
  if (day === 6) targetMs += 2 * 86_400_000;
  else if (day === 0) targetMs += 86_400_000;
  return new Date(targetMs);
}

export async function upsertCandleHistory(
  symbol: string,
  timeframe: string,
  candles: Candle[],
  source: string,
  assetClass: AssetClass = 'crypto'
): Promise<number> {
  if (!candles || candles.length === 0) return 0;
  try {
    const cleanSym = symbol.toUpperCase();
    const existingRows = await db
      .select({ timestampMs: candleHistory.timestampMs })
      .from(candleHistory)
      .where(
        and(
          eq(candleHistory.symbol, cleanSym),
          eq(candleHistory.timeframe, timeframe),
          eq(candleHistory.assetClass, assetClass)
        )
      )
      .orderBy(desc(candleHistory.timestampMs))
      .limit(1200);

    const existingTs = new Set(existingRows.map((r) => r.timestampMs));
    const toInsert = candles
      .filter((c) => c.timestamp > 0 && c.close > 0 && !existingTs.has(c.timestamp))
      .map((c) => ({
        assetClass,
        symbol: cleanSym,
        timeframe,
        timestampMs: c.timestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        source,
      }));

    if (toInsert.length === 0) return 0;

    for (let i = 0; i < toInsert.length; i += 200) {
      await db.insert(candleHistory).values(toInsert.slice(i, i + 200));
    }
    return toInsert.length;
  } catch {
    return 0;
  }
}

export async function getMergedCandlesWithDbHistory(
  symbol: string,
  timeframe: string,
  liveCandles: Candle[],
  maxBars = 1000,
  assetClass: AssetClass = 'crypto'
): Promise<Candle[]> {
  try {
    const cleanSym = symbol.toUpperCase();
    const dbRows = await db
      .select()
      .from(candleHistory)
      .where(
        and(
          eq(candleHistory.symbol, cleanSym),
          eq(candleHistory.timeframe, timeframe),
          eq(candleHistory.assetClass, assetClass)
        )
      )
      .orderBy(desc(candleHistory.timestampMs))
      .limit(maxBars);

    if (dbRows.length === 0) return liveCandles;

    const mergedMap = new Map<number, Candle>();
    for (const r of dbRows) {
      mergedMap.set(r.timestampMs, {
        timestamp: r.timestampMs,
        open: r.open,
        high: r.high,
        low: r.low,
        close: r.close,
        volume: r.volume,
      });
    }
    for (const c of liveCandles) {
      mergedMap.set(c.timestamp, c);
    }

    return Array.from(mergedMap.values())
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-maxBars);
  } catch {
    return liveCandles;
  }
}

export async function persistMultiHorizonSnapshots(
  analysis: {
    asset: { symbol: string; primaryPair: string };
    timeframe: string;
    forecasts: HorizonForecast[];
    signal: { label: string; score: number };
  },
  force = false,
  assetClass: AssetClass = 'crypto'
): Promise<void> {
  try {
    const sym = analysis.asset.symbol;
    const dedupKey = `${assetClass}:${sym}`;
    const nowMs = Date.now();
    const lastLogged = lastSnapshotBatchBySymbol.get(dedupKey) ?? 0;
    if (!force && nowMs - lastLogged < 15 * 60_000) return;

    lastSnapshotBatchBySymbol.set(dedupKey, nowMs);
    const values = analysis.forecasts.map((f) => ({
      assetClass,
      symbol: sym,
      pair: analysis.asset.primaryPair,
      timeframe: analysis.timeframe,
      horizon: f.horizon,
      modelName: 'Ensemble',
      currentPrice: f.currentPrice,
      predictedPrice: f.predictedPrice,
      bullishTarget: f.bullishTarget,
      bearishTarget: f.bearishTarget,
      lowerBound: f.lowerBound,
      upperBound: f.upperBound,
      expectedChangePct: f.expectedChangePct,
      bullishProb: f.bullishProb,
      bearishProb: f.bearishProb,
      neutralProb: f.neutralProb,
      confidence: f.confidence,
      volatility: f.volatilityPct,
      signalLabel: analysis.signal.label,
      signalScore: analysis.signal.score,
      priceIdeaBias: f.priceIdea.bias,
      entryZoneLow: f.priceIdea.entryZoneLow,
      entryZoneHigh: f.priceIdea.entryZoneHigh,
      stopLoss: f.priceIdea.stopLoss,
      takeProfit1: f.priceIdea.takeProfit1,
      takeProfit2: f.priceIdea.takeProfit2,
      targetTimestamp: computeTargetTimestampForClass(nowMs, f.horizonHours, assetClass),
    }));

    if (values.length > 0) {
      await db.insert(forecastSnapshots).values(values);
    }
  } catch {
    // Non-blocking telemetry
  }
}

export async function gradeDueForecastSnapshots(): Promise<{ graded: number }> {
  try {
    const now = new Date();
    const nowMs = now.getTime();
    const sevenDaysAgo = new Date(nowMs - 7 * 86_400_000);

    // Fetch BOTH matured snapshots AND active barrier calls (TP1/TP2/SL) created within 7 days
    const due = await db
      .select()
      .from(forecastSnapshots)
      .where(
        or(
          and(
            isNull(forecastSnapshots.gradedAt),
            isNotNull(forecastSnapshots.targetTimestamp),
            lte(forecastSnapshots.targetTimestamp, now)
          ),
          and(
            gte(forecastSnapshots.createdAt, sevenDaysAgo),
            isNotNull(forecastSnapshots.takeProfit1),
            isNotNull(forecastSnapshots.stopLoss),
            isNotNull(forecastSnapshots.priceIdeaBias),
            isNotNull(forecastSnapshots.targetTimestamp),
            or(
              isNull(forecastSnapshots.gradedAt),
              and(
                eq(forecastSnapshots.tp1Hit, true),
                isNull(forecastSnapshots.tp2Hit),
                or(isNull(forecastSnapshots.slHit), eq(forecastSnapshots.slHit, false))
              )
            )
          )
        )
      )
      .orderBy(forecastSnapshots.targetTimestamp)
      .limit(110);

    if (due.length === 0) return { graded: 0 };

    const hasCryptoDue = due.some((d) => (d.assetClass || 'crypto') === 'crypto');
    const hasAlphaDue = due.some((d) => d.assetClass === 'alpha');
    const [universe, alphaOv] = await Promise.all([
      hasCryptoDue ? discoverCoinsUniverse(300).catch(() => []) : Promise.resolve([]),
      hasAlphaDue ? fetchAlphaMarketOverview(true).catch(() => null) : Promise.resolve(null),
    ]);
    const spotMap = new Map(universe.map((c) => [`crypto:${c.symbol}`, c.currentPrice]));
    const alphaPairHint = new Map<
      string,
      { venue: string; pairSymbol: string; contractAddress: string | null; chainName: string; listingCex: boolean; verifiedPrice?: number | null }
    >();
    if (alphaOv) {
      for (const tok of alphaOv.tokens) {
        const symUpper = tok.symbol.toUpperCase();
        const livePx = tok.verifiedPrice && tok.verifiedPrice > 0 ? tok.verifiedPrice : tok.price;
        const key = `alpha:${symUpper}:${tok.venue}`;
        spotMap.set(key, livePx);
        if (!spotMap.has(`alpha:${symUpper}`) || tok.volume24hUsd > 0) {
          spotMap.set(`alpha:${symUpper}`, livePx);
          alphaPairHint.set(symUpper, {
            venue: tok.venue,
            pairSymbol: tok.pairSymbol,
            contractAddress: tok.contractAddress,
            chainName: tok.chainName,
            listingCex: tok.listingCex,
            verifiedPrice: livePx,
          });
        }
        alphaPairHint.set(`${tok.venue}:${symUpper}`, {
          venue: tok.venue,
          pairSymbol: tok.pairSymbol,
          contractAddress: tok.contractAddress,
          chainName: tok.chainName,
          listingCex: tok.listingCex,
          verifiedPrice: livePx,
        });
      }
    }

    const resolveCls = (raw: string | null | undefined): AssetClass =>
      raw === 'stock' ? 'stock' : raw === 'alpha' ? 'alpha' : 'crypto';

    const getSnapshotCacheKey = (d: (typeof due)[number]): string => {
      const cls = resolveCls(d.assetClass);
      const ageHours = Math.max(1, (nowMs - d.createdAt.getTime()) / 3_600_000);
      const windowBucket = ageHours > 36 ? 'htf' : 'ltf';
      if (cls !== 'alpha') return `${cls}:${d.symbol}:${windowBucket}`;
      const parsed = parseAlphaPairHint(d.pair || '');
      return `${cls}:${d.symbol}:${parsed.venue || 'auto'}:${parsed.pairSymbol || ''}:${windowBucket}`;
    };

    const metaByKey = new Map<
      string,
      { cls: AssetClass; sym: string; pairStr: string; refPrice: number; needsHtf: boolean }
    >();
    for (const d of due) {
      const k = getSnapshotCacheKey(d);
      const ageHours = Math.max(1, (nowMs - d.createdAt.getTime()) / 3_600_000);
      if (!metaByKey.has(k)) {
        metaByKey.set(k, {
          cls: resolveCls(d.assetClass),
          sym: d.symbol,
          pairStr: d.pair || '',
          refPrice: d.currentPrice,
          needsHtf: ageHours > 36,
        });
      }
    }

    const candleCache = new Map<string, Candle[]>();
    await Promise.all(
      Array.from(metaByKey.entries()).map(async ([key, item]) => {
        const { cls, sym, pairStr, refPrice, needsHtf } = item;
        if (cls === 'stock') {
          const [res15, res1h] = await Promise.all([
            fetchStockCandles(sym, '15m', 240).catch(() => null),
            needsHtf ? fetchStockCandles(sym, '1h', 240).catch(() => null) : Promise.resolve(null),
          ]);
          const stitched = stitchCandlesPreferFiner(res1h?.candles ?? [], res15?.candles ?? []);
          if (stitched.length > 0) {
            candleCache.set(key, stitched);
            const px = res15?.meta.currentPrice || res1h?.meta.currentPrice;
            if (px) spotMap.set(`stock:${sym}`, px);
          } else {
            const fb = await fetchStockCandles(sym, '1h', 240).catch(() => null);
            candleCache.set(key, fb?.candles ?? []);
            if (fb?.meta.currentPrice) spotMap.set(`stock:${sym}`, fb.meta.currentPrice);
          }
        } else if (cls === 'alpha') {
          const parsed = parseAlphaPairHint(pairStr);
          const meta =
            (parsed.venue ? alphaPairHint.get(`${parsed.venue}:${sym.toUpperCase()}`) : undefined) ??
            alphaPairHint.get(sym.toUpperCase());
          const venue = parsed.venue || meta?.venue || 'Binance Alpha';
          const pairSym = parsed.pairSymbol || meta?.pairSymbol || `${sym}USDT`;
          const [bars15m, bars1h] = await Promise.all([
            fetchAlphaLiveKlines({
              venue,
              pairSymbol: pairSym,
              symbol: sym,
              interval: '15m',
              limit: 200,
              contractAddress: meta?.contractAddress,
              chainName: meta?.chainName,
              referencePrice: refPrice,
              force: true,
            }).catch(() => []),
            needsHtf
              ? fetchAlphaLiveKlines({
                  venue,
                  pairSymbol: pairSym,
                  symbol: sym,
                  interval: '1h',
                  limit: 260,
                  contractAddress: meta?.contractAddress,
                  chainName: meta?.chainName,
                  referencePrice: refPrice,
                  force: true,
                }).catch(() => [])
              : Promise.resolve([]),
          ]);
          const toCandles = (arr: typeof bars15m): Candle[] =>
            arr.map((b) => ({
              timestamp: b.time,
              open: b.open,
              high: b.high,
              low: b.low,
              close: b.close,
              volume: b.volume,
            }));
          const stitched = stitchCandlesPreferFiner(toCandles(bars1h), toCandles(bars15m));
          if (stitched.length > 0) {
            candleCache.set(key, stitched);
            const freshest = stitched[stitched.length - 1]?.close;
            if (freshest && freshest > 0) {
              spotMap.set(`alpha:${sym}:${venue}`, freshest);
              spotMap.set(`alpha:${sym}`, freshest);
            }
          } else if (meta?.listingCex) {
            const fb = await fetchCandles(sym, '1h', 120).catch(() => ({ candles: [] as Candle[] }));
            candleCache.set(key, candlesMatchEntryScale(fb.candles, refPrice) ? fb.candles : []);
          } else {
            candleCache.set(key, []);
          }
        } else {
          const [res15, res1h] = await Promise.all([
            fetchCandles(sym, '15m', 240).catch(() => ({ candles: [] as Candle[], source: '' })),
            needsHtf
              ? fetchCandles(sym, '1h', 240).catch(() => ({ candles: [] as Candle[], source: '' }))
              : Promise.resolve({ candles: [] as Candle[], source: '' }),
          ]);
          const stitched = stitchCandlesPreferFiner(res1h.candles, res15.candles);
          if (stitched.length > 0) {
            candleCache.set(key, stitched);
          } else {
            const fallback = await fetchCandles(sym, '1h', 240).catch(() => ({ candles: [] as Candle[], source: '' }));
            candleCache.set(key, fallback.candles);
          }
        }
      })
    );

    let graded = 0;
    for (const snap of due) {
      const cls = resolveCls(snap.assetClass);
      const key = getSnapshotCacheKey(snap);
      const parsedAlpha = cls === 'alpha' ? parseAlphaPairHint(snap.pair || '') : {};
      const spotKey =
        cls === 'alpha' && parsedAlpha.venue
          ? `alpha:${snap.symbol}:${parsedAlpha.venue}`
          : `${cls}:${snap.symbol}`;
      const targetMs = snap.targetTimestamp ? snap.targetTimestamp.getTime() : nowMs;
      const createdMs = snap.createdAt.getTime();
      const matured = nowMs >= targetMs;
      const rawCandles = candleCache.get(key) ?? [];
      const symCandles = candlesMatchEntryScale(rawCandles, snap.currentPrice) ? rawCandles : [];

      const rawSpot = spotMap.get(spotKey) ?? spotMap.get(`${cls}:${snap.symbol}`) ?? 0;
      const liveSpot = spotPriceMatchesEntryScale(rawSpot, snap.currentPrice) ? rawSpot : 0;
      let actualPrice = liveSpot;
      if (matured && symCandles.length > 0) {
        let bestDiff = Infinity;
        for (const c of symCandles) {
          const diff = Math.abs(c.timestamp - targetMs);
          if (diff < bestDiff) {
            bestDiff = diff;
            actualPrice = c.close;
          }
        }
      }

      // Path-dependent TP1 -> TP2 vs SL outcome check across post-entry candles up to min(now, targetTimestamp)
      let tp1Hit: boolean | null = snap.tp1Hit ?? null;
      let tp2Hit: boolean | null = snap.tp2Hit ?? null;
      let slHit: boolean | null = snap.slHit ?? null;
      let hitPrice: number | null = snap.hitPrice ?? null;

      if (snap.takeProfit1 != null && snap.stopLoss != null && snap.priceIdeaBias) {
        const windowCandles = symCandles.filter(
          (c) => c.timestamp >= createdMs - 60_000 && c.timestamp <= Math.min(nowMs, targetMs) + 300_000
        );
        const isShort = snap.priceIdeaBias === 'Short';
        const callDir: 'bullish' | 'bearish' = isShort ? 'bearish' : 'bullish';
        let hitTp1 = snap.tp1Hit === true || snap.highestStatus === 'GOAL_HIT' || snap.highestStatus === 'STRETCH_GOAL_HIT';
        let hitTp2 = snap.tp2Hit === true || snap.highestStatus === 'STRETCH_GOAL_HIT';
        let hitSl = false;
        let stoppedAfterTp1 = false;
        const hasTp2 =
          snap.takeProfit2 != null &&
          (isShort ? snap.takeProfit2 < snap.takeProfit1 : snap.takeProfit2 > snap.takeProfit1);

        if (!hitTp2) {
          for (const bar of windowCandles) {
            if (!isShort) {
              if (!hitTp1 && bar.low <= snap.stopLoss) {
                hitSl = true;
                break;
              }
              if (hitTp1 && bar.low <= snap.stopLoss) {
                stoppedAfterTp1 = true;
                break;
              }
              if (bar.high >= snap.takeProfit1) {
                hitTp1 = true;
              }
              if (hasTp2 && snap.takeProfit2 != null && bar.high >= snap.takeProfit2) {
                hitTp2 = true;
                break;
              }
            } else {
              if (!hitTp1 && bar.high >= snap.stopLoss) {
                hitSl = true;
                break;
              }
              if (hitTp1 && bar.high >= snap.stopLoss) {
                stoppedAfterTp1 = true;
                break;
              }
              if (bar.low <= snap.takeProfit1) {
                hitTp1 = true;
              }
              if (hasTp2 && snap.takeProfit2 != null && bar.low <= snap.takeProfit2) {
                hitTp2 = true;
                break;
              }
            }
          }

          // Check real-time live spot immediately for instant barrier triggers between candles
          if (!hitSl && !stoppedAfterTp1 && !hitTp2 && liveSpot > 0) {
            if (!isShort) {
              if (hasTp2 && snap.takeProfit2 != null && liveSpot >= snap.takeProfit2) {
                hitTp1 = true;
                hitTp2 = true;
              } else if (liveSpot >= snap.takeProfit1) {
                hitTp1 = true;
              } else if (hitTp1 && liveSpot <= snap.stopLoss) {
                stoppedAfterTp1 = true;
              } else if (!hitTp1 && liveSpot <= snap.stopLoss) {
                hitSl = true;
              }
            } else {
              if (hasTp2 && snap.takeProfit2 != null && liveSpot <= snap.takeProfit2) {
                hitTp1 = true;
                hitTp2 = true;
              } else if (liveSpot <= snap.takeProfit1) {
                hitTp1 = true;
              } else if (hitTp1 && liveSpot >= snap.stopLoss) {
                stoppedAfterTp1 = true;
              } else if (!hitTp1 && liveSpot >= snap.stopLoss) {
                hitSl = true;
              }
            }
          }
        }

        // Preserve highest achieved target status; skip DB write if still active & no barrier hit before maturity
        if (!matured && !hitTp1 && !hitTp2 && !hitSl) {
          continue;
        }

        const evalActual = actualPrice > 0 ? actualPrice : (hitTp2 ? snap.takeProfit2! : hitTp1 ? snap.takeProfit1 : snap.stopLoss);
        if (!evalActual || evalActual <= 0) continue;

        const absErrorPct = Number(
          ((Math.abs(snap.predictedPrice - evalActual) / evalActual) * 100).toFixed(3)
        );
        const predDir = snap.predictedPrice >= snap.currentPrice ? 1 : -1;
        const actDir = evalActual >= snap.currentPrice ? 1 : -1;
        let directionCorrect = predDir === actDir;
        let highestStatus: BullBearGoalStatus = directionCorrect ? 'DIR_CORRECT' : 'MISSED';

        if (snap.tp2Hit === true || hitTp2) {
          tp1Hit = true;
          tp2Hit = true;
          slHit = false;
          hitPrice = snap.takeProfit2 ?? snap.takeProfit1;
          highestStatus = 'STRETCH_GOAL_HIT';
          directionCorrect = true;
        } else if (snap.tp1Hit === true || hitTp1) {
          tp1Hit = true;
          tp2Hit = stoppedAfterTp1 || matured ? false : null;
          slHit = false;
          hitPrice = snap.takeProfit1;
          highestStatus = 'GOAL_HIT';
          directionCorrect = true;
        } else if (hitSl) {
          tp1Hit = false;
          tp2Hit = false;
          slHit = true;
          hitPrice = snap.stopLoss;
          highestStatus = 'STOP_HIT';
          directionCorrect = false;
        } else {
          tp1Hit = false;
          tp2Hit = false;
          slHit = false;
          hitPrice = evalActual;
          highestStatus = directionCorrect ? 'DIR_CORRECT' : 'MISSED';
        }

        // Avoid redundant DB writes for an already-locked TP1 waiting on TP2/maturity
        const nothingChanged =
          snap.gradedAt != null &&
          snap.highestStatus === highestStatus &&
          snap.tp1Hit === tp1Hit &&
          snap.tp2Hit === tp2Hit &&
          snap.slHit === slHit;
        if (nothingChanged) continue;

        const lockedReturnPct =
          snap.returnPct != null &&
          snap.highestStatus === highestStatus &&
          getGoalStatusRank(highestStatus) >= 4
            ? snap.returnPct
            : calculateLockedCallReturnPct(snap.currentPrice, hitPrice, callDir);

        await db
          .update(forecastSnapshots)
          .set({
            actualPrice: evalActual,
            absErrorPct,
            directionCorrect,
            tp1Hit,
            tp2Hit,
            slHit,
            hitPrice,
            returnPct: lockedReturnPct,
            highestStatus,
            gradedAt: snap.gradedAt ?? now,
          })
          .where(eq(forecastSnapshots.id, snap.id));
        graded++;
      } else {
        if (!matured || !actualPrice || actualPrice <= 0) continue;
        const absErrorPct = Number(
          ((Math.abs(snap.predictedPrice - actualPrice) / actualPrice) * 100).toFixed(3)
        );
        const predDir = snap.predictedPrice >= snap.currentPrice ? 1 : -1;
        const actDir = actualPrice >= snap.currentPrice ? 1 : -1;
        const directionCorrect = predDir === actDir;
        const callDir: 'bullish' | 'bearish' =
          snap.priceIdeaBias === 'Short' ||
          (snap.priceIdeaBias !== 'Long' && snap.predictedPrice < snap.currentPrice)
            ? 'bearish'
            : 'bullish';
        hitPrice = actualPrice;
        const highestStatus: BullBearGoalStatus = directionCorrect ? 'DIR_CORRECT' : 'MISSED';
        const lockedReturnPct = calculateLockedCallReturnPct(snap.currentPrice, hitPrice, callDir);

        await db
          .update(forecastSnapshots)
          .set({
            actualPrice,
            absErrorPct,
            directionCorrect,
            tp1Hit,
            tp2Hit,
            slHit,
            hitPrice,
            returnPct: lockedReturnPct,
            highestStatus,
            gradedAt: now,
          })
          .where(eq(forecastSnapshots.id, snap.id));
        graded++;
      }
    }

    return { graded };
  } catch {
    return { graded: 0 };
  }
}

export async function getConformalErrorsForSymbol(
  symbol: string,
  assetClass: AssetClass = 'crypto'
): Promise<Partial<Record<ForecastHorizon, number>>> {
  try {
    const rows = await db
      .select({
        symbol: forecastSnapshots.symbol,
        horizon: forecastSnapshots.horizon,
        absErrorPct: forecastSnapshots.absErrorPct,
      })
      .from(forecastSnapshots)
      .where(and(isNotNull(forecastSnapshots.gradedAt), eq(forecastSnapshots.assetClass, assetClass)))
      .orderBy(desc(forecastSnapshots.gradedAt))
      .limit(500);

    const byHorizon = new Map<string, number[]>();
    const symRows = rows.filter((r) => r.symbol === symbol.toUpperCase());
    const sourceRows = symRows.length >= 12 ? symRows : rows;

    for (const r of sourceRows) {
      if (r.absErrorPct == null) continue;
      const list = byHorizon.get(r.horizon) ?? [];
      list.push(r.absErrorPct);
      byHorizon.set(r.horizon, list);
    }

    const out: Partial<Record<ForecastHorizon, number>> = {};
    for (const [h, errs] of byHorizon.entries()) {
      if (errs.length < 4) continue;
      const sorted = [...errs].sort((a, b) => a - b);
      const q90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
      out[h as ForecastHorizon] = Number(q90.toFixed(3));
    }
    return out;
  } catch {
    return {};
  }
}

export async function getLiveAccuracyScorecard(
  symbol?: string,
  assetClass: AssetClass = 'crypto'
): Promise<LiveAccuracyScorecard> {
  const cleanSym = symbol ? symbol.toUpperCase() : null;
  const allRows = cleanSym
    ? await db
        .select()
        .from(forecastSnapshots)
        .where(and(eq(forecastSnapshots.symbol, cleanSym), eq(forecastSnapshots.assetClass, assetClass)))
        .orderBy(desc(forecastSnapshots.createdAt))
        .limit(800)
    : await db
        .select()
        .from(forecastSnapshots)
        .where(eq(forecastSnapshots.assetClass, assetClass))
        .orderBy(desc(forecastSnapshots.createdAt))
        .limit(800);

  const gradedRows = allRows.filter((r) => r.gradedAt != null && r.actualPrice != null);
  const pendingCount = allRows.length - gradedRows.length;

  const overallDirectionalAccPct =
    gradedRows.length > 0
      ? Number(
          (
            (gradedRows.filter((r) => r.directionCorrect).length / gradedRows.length) *
            100
          ).toFixed(1)
        )
      : null;

  const overallMapePct =
    gradedRows.length > 0
      ? Number(
          (
            gradedRows.reduce((acc, r) => acc + (r.absErrorPct ?? 0), 0) / gradedRows.length
          ).toFixed(2)
        )
      : null;

  const barrierRows = gradedRows.filter((r) => r.tp1Hit !== null || r.slHit !== null);
  const overallTp1HitRatePct =
    barrierRows.length > 0
      ? Number(
          ((barrierRows.filter((r) => r.tp1Hit).length / barrierRows.length) * 100).toFixed(1)
        )
      : null;
  const overallSlHitRatePct =
    barrierRows.length > 0
      ? Number(
          ((barrierRows.filter((r) => r.slHit).length / barrierRows.length) * 100).toFixed(1)
        )
      : null;

  const horizonMap = new Map<string, typeof gradedRows>();
  for (const r of gradedRows) {
    const arr = horizonMap.get(r.horizon) ?? [];
    arr.push(r);
    horizonMap.set(r.horizon, arr);
  }

  const horizonOrder = ['15m', '30m', '1h', '2h', '4h', '6h', '12h', '24h', '3d', '7d', '14d', '30d'];
  const byHorizon = Array.from(horizonMap.entries())
    .sort((a, b) => horizonOrder.indexOf(a[0]) - horizonOrder.indexOf(b[0]))
    .map(([horizon, list]) => {
      const errs = list.map((x) => x.absErrorPct ?? 0).sort((a, b) => a - b);
      const q90 = errs[Math.min(errs.length - 1, Math.floor(errs.length * 0.9))] ?? 0;
      const bList = list.filter((x) => x.tp1Hit !== null || x.slHit !== null);
      return {
        horizon,
        gradedCount: list.length,
        directionalAccPct: Number(
          ((list.filter((x) => x.directionCorrect).length / list.length) * 100).toFixed(1)
        ),
        mapePct: Number((errs.reduce((a, b) => a + b, 0) / list.length).toFixed(2)),
        conformalP90ErrorPct: Number(q90.toFixed(2)),
        tp1HitRatePct:
          bList.length > 0
            ? Number(((bList.filter((x) => x.tp1Hit).length / bList.length) * 100).toFixed(1))
            : null,
      };
    });

  const recentGraded = gradedRows
    .sort((a, b) => (b.gradedAt?.getTime() ?? 0) - (a.gradedAt?.getTime() ?? 0))
    .slice(0, 25)
    .map((r) => ({
      id: r.id,
      symbol: r.symbol,
      horizon: r.horizon,
      currentPrice: r.currentPrice,
      predictedPrice: r.predictedPrice,
      actualPrice: r.actualPrice!,
      absErrorPct: r.absErrorPct ?? 0,
      directionCorrect: Boolean(r.directionCorrect),
      tp1Hit: r.tp1Hit ?? null,
      slHit: r.slHit ?? null,
      priceIdeaBias: r.priceIdeaBias ?? null,
      createdAt: r.createdAt.toISOString(),
      gradedAt: (r.gradedAt ?? r.createdAt).toISOString(),
    }));

  return {
    symbol: cleanSym,
    totalLogged: allRows.length,
    gradedCount: gradedRows.length,
    pendingCount,
    overallDirectionalAccPct,
    overallMapePct,
    overallTp1HitRatePct,
    overallSlHitRatePct,
    byHorizon,
    recentGraded,
  };
}

export async function persistBullBearRadarCalls(
  summaries: CoinSummaryQuant[],
  force = false,
  assetClass: AssetClass = 'crypto'
): Promise<{ inserted: number }> {
  try {
    if (!summaries || summaries.length === 0) return { inserted: 0 };

    const { bullish, bearish } = classifyBullBearCandidates(summaries);
    const rawCandidates = [...bullish.slice(0, 12), ...bearish.slice(0, 12)];
    const gatedCandidates = rawCandidates.filter(
      (c) => !c.summary.forecast24h?.edgeGate || c.summary.forecast24h.edgeGate.allowed
    );
    const candidates = (gatedCandidates.length > 0 ? gatedCandidates : rawCandidates).slice(0, 16);
    if (candidates.length === 0) return { inserted: 0 };

    const nowMs = Date.now();
    const minCooldownMs = force ? 10 * 60_000 : 60 * 60_000;

    // Also check active PENDING calls in DB to prevent duplicates across restarts
    const activePending = await db
      .select({
        symbol: bullBearCalls.symbol,
        direction: bullBearCalls.direction,
        createdAt: bullBearCalls.createdAt,
      })
      .from(bullBearCalls)
      .where(and(eq(bullBearCalls.status, 'PENDING'), eq(bullBearCalls.assetClass, assetClass)))
      .orderBy(desc(bullBearCalls.createdAt))
      .limit(120);

    const pendingKeys = new Set(
      activePending
        .filter((r) => nowMs - r.createdAt.getTime() < minCooldownMs)
        .map((r) => `${assetClass}:${r.symbol}-${r.direction}`)
    );

    const rowsToInsert: Array<typeof bullBearCalls.$inferInsert> = [];

    for (const c of candidates) {
      const s = c.summary;
      const entryPrice = s.asset.currentPrice;
      if (!entryPrice || entryPrice <= 0) continue;

      const key = `${assetClass}:${s.asset.symbol}-${c.direction}`;
      const lastLogged = lastBullBearCallByKey.get(key) ?? 0;
      if (nowMs - lastLogged < minCooldownMs || pendingKeys.has(key)) {
        continue;
      }

      const f = s.forecast24h;
      let goalPrice = entryPrice;
      let stretchGoalPrice = entryPrice;
      let stopLossPrice = entryPrice;

      if (c.direction === 'bullish') {
        if (f?.priceIdea?.bias === 'Long' && f.priceIdea.takeProfit1 > entryPrice) {
          goalPrice = f.priceIdea.takeProfit1;
        } else if (f && f.predictedPrice > entryPrice * 1.003) {
          goalPrice = f.predictedPrice;
        } else if (f && f.bullishTarget > entryPrice) {
          goalPrice = (entryPrice + f.bullishTarget) / 2;
        } else {
          goalPrice = entryPrice * 1.025;
        }

        if (f?.priceIdea?.bias === 'Long' && f.priceIdea.takeProfit2 > goalPrice) {
          stretchGoalPrice = f.priceIdea.takeProfit2;
        } else if (f && f.bullishTarget > goalPrice) {
          stretchGoalPrice = f.bullishTarget;
        } else {
          stretchGoalPrice = goalPrice * 1.02;
        }

        if (f?.priceIdea?.bias === 'Long' && f.priceIdea.stopLoss < entryPrice) {
          stopLossPrice = f.priceIdea.stopLoss;
        } else if (f && f.bearishTarget < entryPrice) {
          stopLossPrice = f.bearishTarget;
        } else {
          stopLossPrice = entryPrice * 0.975;
        }
      } else {
        if (f?.priceIdea?.bias === 'Short' && f.priceIdea.takeProfit1 < entryPrice) {
          goalPrice = f.priceIdea.takeProfit1;
        } else if (f && f.predictedPrice < entryPrice * 0.997) {
          goalPrice = f.predictedPrice;
        } else if (f && f.bearishTarget < entryPrice) {
          goalPrice = (entryPrice + f.bearishTarget) / 2;
        } else {
          goalPrice = entryPrice * 0.975;
        }

        if (f?.priceIdea?.bias === 'Short' && f.priceIdea.takeProfit2 < goalPrice) {
          stretchGoalPrice = f.priceIdea.takeProfit2;
        } else if (f && f.bearishTarget < goalPrice) {
          stretchGoalPrice = f.bearishTarget;
        } else {
          stretchGoalPrice = goalPrice * 0.98;
        }

        if (f?.priceIdea?.bias === 'Short' && f.priceIdea.stopLoss > entryPrice) {
          stopLossPrice = f.priceIdea.stopLoss;
        } else if (f && f.bullishTarget > entryPrice) {
          stopLossPrice = f.bullishTarget;
        } else {
          stopLossPrice = entryPrice * 1.025;
        }
      }

      const expectedChangePct = Number((((goalPrice - entryPrice) / entryPrice) * 100).toFixed(2));
      if (
        Math.abs(expectedChangePct) <= MIN_TRADE_PROFIT_PCT + 1e-9 ||
        !meetsMinProfitThreshold({
          entryPrice,
          tp1: goalPrice,
          expectedChangePct,
          direction: c.direction,
        })
      ) {
        continue;
      }
      lastBullBearCallByKey.set(key, nowMs);

      rowsToInsert.push({
        assetClass,
        symbol: s.asset.symbol,
        pair: s.asset.primaryPair,
        direction: c.direction,
        probabilityScore: c.probabilityScore,
        signalLabel: s.signal.label,
        signalScore: s.signal.score,
        reasons: c.reasons,
        entryPrice,
        goalPrice,
        stretchGoalPrice,
        stopLossPrice,
        expectedChangePct,
        horizon: '24h',
        targetTimestamp: computeTargetTimestampForClass(nowMs, 24, assetClass),
        status: 'PENDING',
        announcementRef: buildAnnouncementRef(s.asset.symbol, nowMs, `${assetClass[0].toUpperCase()}${nowMs.toString(36).slice(-4)}`),
      });
    }

    if (rowsToInsert.length > 0) {
      const plat = await getPlatformSettings().catch(() => null);
      if (plat?.signalsKillSwitch || plat?.siteClosed) {
        return { inserted: 0 };
      }
      await db.insert(bullBearCalls).values(rowsToInsert);
      for (const call of rowsToInsert) {
        const risk = Math.abs(call.entryPrice - call.stopLossPrice);
        const reward = Math.abs(call.goalPrice - call.entryPrice);
        const rr = risk > 0 ? `${(reward / risk).toFixed(2)}:1` : 'N/A';
        emitVerifiedTradeEvent({
          eventType: 'NEW_SIGNAL',
          eventRef: `call:${call.announcementRef || `${call.symbol}:${Date.now()}`}`,
          symbol: call.symbol,
          pair: call.pair,
          assetClass: call.assetClass,
          exchange: call.assetClass === 'stock' ? 'Stock' : call.assetClass === 'alpha' ? 'Alpha' : 'Binance',
          marketType: 'Spot',
          direction: call.direction === 'bearish' ? 'SHORT' : 'LONG',
          entryPrice: call.entryPrice,
          currentPrice: call.entryPrice,
          stopLoss: call.stopLossPrice,
          tp1: call.goalPrice,
          tp2: call.stretchGoalPrice,
          riskReward: rr,
          timeframe: call.horizon,
          confidence: call.probabilityScore,
          signalId: call.announcementRef || `BB-${call.symbol}`,
          triggerSource: 'radar_engine',
        });
      }
    }

    return { inserted: rowsToInsert.length };
  } catch (err) {
    console.warn('persistBullBearRadarCalls failed:', err);
    return { inserted: 0 };
  }
}

let gradeBullBearInFlight = false;

export async function gradeBullBearCalls(): Promise<{ graded: number; checked: number }> {
  if (gradeBullBearInFlight) return { graded: 0, checked: 0 };
  gradeBullBearInFlight = true;
  try {
    const openFilter = or(
      eq(bullBearCalls.status, 'PENDING'),
      and(eq(bullBearCalls.status, 'GOAL_HIT'), isNull(bullBearCalls.stretchGoalHit))
    );

    // Always prioritize open calls whose NEW_SIGNAL was actually SENT to Telegram
    // so live TP1/TP2/SL hit alerts are never starved behind old un-sent backlog rows.
    const telegramRefs = await getActiveTelegramSentSignalRefs(14).catch(() => []);
    const priorityRows =
      telegramRefs.length > 0
        ? await db
            .select()
            .from(bullBearCalls)
            .where(and(openFilter, inArray(bullBearCalls.announcementRef, telegramRefs)))
            .orderBy(desc(bullBearCalls.createdAt))
            .limit(150)
        : [];

    const priorityIds = new Set(priorityRows.map((r) => r.id));
    const remainingBudget = Math.max(40, 150 - priorityRows.length);
    const backlogRows = await db
      .select()
      .from(bullBearCalls)
      .where(openFilter)
      .orderBy(bullBearCalls.createdAt)
      .limit(remainingBudget);

    const pendingRows = [
      ...priorityRows,
      ...backlogRows.filter((r) => !priorityIds.has(r.id)),
    ];

    if (pendingRows.length === 0) return { graded: 0, checked: 0 };

    const resolveCls = (raw: string | null | undefined): AssetClass =>
      raw === 'stock' ? 'stock' : raw === 'alpha' ? 'alpha' : 'crypto';

    const hasCrypto = pendingRows.some((r) => resolveCls(r.assetClass) === 'crypto');
    const hasAlpha = pendingRows.some((r) => resolveCls(r.assetClass) === 'alpha');
    const [universe, alphaOv] = await Promise.all([
      hasCrypto ? discoverCoinsUniverse(300).catch(() => []) : Promise.resolve([]),
      hasAlpha ? fetchAlphaMarketOverview(true).catch(() => null) : Promise.resolve(null),
    ]);
    const spotMap = new Map(universe.map((c) => [`crypto:${c.symbol}`, c.currentPrice]));
    const alphaPairHint = new Map<
      string,
      { venue: string; pairSymbol: string; contractAddress: string | null; chainName: string; listingCex: boolean }
    >();
    if (alphaOv) {
      for (const tok of alphaOv.tokens) {
        const symUpper = tok.symbol.toUpperCase();
        const livePx = tok.verifiedPrice && tok.verifiedPrice > 0 ? tok.verifiedPrice : tok.price;
        spotMap.set(`alpha:${symUpper}:${tok.venue}`, livePx);
        if (!spotMap.has(`alpha:${symUpper}`) || tok.volume24hUsd > 0) {
          spotMap.set(`alpha:${symUpper}`, livePx);
          alphaPairHint.set(symUpper, {
            venue: tok.venue,
            pairSymbol: tok.pairSymbol,
            contractAddress: tok.contractAddress,
            chainName: tok.chainName,
            listingCex: tok.listingCex,
          });
        }
        alphaPairHint.set(`${tok.venue}:${symUpper}`, {
          venue: tok.venue,
          pairSymbol: tok.pairSymbol,
          contractAddress: tok.contractAddress,
          chainName: tok.chainName,
          listingCex: tok.listingCex,
        });
      }
    }

    const nowMsForKeys = Date.now();
    const getCallCacheKey = (r: (typeof pendingRows)[number]): string => {
      const cls = resolveCls(r.assetClass);
      if (cls !== 'alpha') return `${cls}:${r.symbol}`;
      const parsed = parseAlphaPairHint(r.pair || '');
      const ageHours = Math.max(0, (nowMsForKeys - r.createdAt.getTime()) / 3_600_000);
      return `${cls}:${r.symbol}:${parsed.venue || 'auto'}:${parsed.pairSymbol || ''}:${ageHours > 36 ? 'htf' : 'ltf'}`;
    };

    const metaByKey = new Map<
      string,
      { cls: AssetClass; sym: string; pairStr: string; refPrice: number; needsHtf: boolean }
    >();
    for (const r of pendingRows) {
      const k = getCallCacheKey(r);
      const ageHours = Math.max(0, (nowMsForKeys - r.createdAt.getTime()) / 3_600_000);
      if (!metaByKey.has(k)) {
        metaByKey.set(k, {
          cls: resolveCls(r.assetClass),
          sym: r.symbol,
          pairStr: r.pair || '',
          refPrice: r.entryPrice,
          needsHtf: ageHours > 36,
        });
      }
    }

    const candleCache = new Map<string, Candle[]>();
    await Promise.all(
      Array.from(metaByKey.entries()).map(async ([key, item]) => {
        const { cls, sym, pairStr, refPrice, needsHtf } = item;
        if (cls === 'stock') {
          const [res15, res1h] = await Promise.all([
            fetchStockCandles(sym, '15m', 240).catch(() => null),
            needsHtf ? fetchStockCandles(sym, '1h', 160).catch(() => null) : Promise.resolve(null),
          ]);
          const stitched = stitchCandlesPreferFiner(res1h?.candles ?? [], res15?.candles ?? []);
          if (stitched.length > 0) {
            candleCache.set(key, stitched);
            const px = res15?.meta.currentPrice || res1h?.meta.currentPrice;
            if (px) spotMap.set(`stock:${sym}`, px);
          } else {
            const fb = await fetchStockCandles(sym, '1h', 160).catch(() => null);
            candleCache.set(key, fb?.candles ?? []);
            if (fb?.meta.currentPrice) spotMap.set(`stock:${sym}`, fb.meta.currentPrice);
          }
        } else if (cls === 'alpha') {
          const parsed = parseAlphaPairHint(pairStr);
          const meta =
            (parsed.venue ? alphaPairHint.get(`${parsed.venue}:${sym.toUpperCase()}`) : undefined) ??
            alphaPairHint.get(sym.toUpperCase());
          const venue = parsed.venue || meta?.venue || 'Binance Alpha';
          const pairSym = parsed.pairSymbol || meta?.pairSymbol || `${sym}USDT`;
          const [bars15m, bars1h] = await Promise.all([
            fetchAlphaLiveKlines({
              venue,
              pairSymbol: pairSym,
              symbol: sym,
              interval: '15m',
              limit: 200,
              contractAddress: meta?.contractAddress,
              chainName: meta?.chainName,
              referencePrice: refPrice,
              force: true,
            }).catch(() => []),
            needsHtf
              ? fetchAlphaLiveKlines({
                  venue,
                  pairSymbol: pairSym,
                  symbol: sym,
                  interval: '1h',
                  limit: 240,
                  contractAddress: meta?.contractAddress,
                  chainName: meta?.chainName,
                  referencePrice: refPrice,
                  force: true,
                }).catch(() => [])
              : Promise.resolve([]),
          ]);
          const toCandles = (arr: typeof bars15m): Candle[] =>
            arr.map((b) => ({
              timestamp: b.time,
              open: b.open,
              high: b.high,
              low: b.low,
              close: b.close,
              volume: b.volume,
            }));
          const stitched = stitchCandlesPreferFiner(toCandles(bars1h), toCandles(bars15m));
          if (stitched.length > 0) {
            candleCache.set(key, stitched);
            const freshest = stitched[stitched.length - 1]?.close;
            if (freshest && freshest > 0) {
              spotMap.set(`alpha:${sym}:${venue}`, freshest);
              spotMap.set(`alpha:${sym}`, freshest);
            }
          } else if (meta?.listingCex) {
            const fb = await fetchCandles(sym, '1h', 120).catch(() => ({ candles: [] as Candle[] }));
            candleCache.set(key, candlesMatchEntryScale(fb.candles, refPrice) ? fb.candles : []);
          } else {
            candleCache.set(key, []);
          }
        } else {
          const [res15, res1h] = await Promise.all([
            fetchCandles(sym, '15m', 240).catch(() => ({ candles: [] as Candle[], source: '' })),
            needsHtf
              ? fetchCandles(sym, '1h', 180).catch(() => ({ candles: [] as Candle[], source: '' }))
              : Promise.resolve({ candles: [] as Candle[], source: '' }),
          ]);
          const stitched = stitchCandlesPreferFiner(res1h.candles, res15.candles);
          if (stitched.length > 0) {
            candleCache.set(key, stitched);
          } else {
            const fallback = await fetchCandles(sym, '1h', 160).catch(() => ({ candles: [] as Candle[], source: '' }));
            candleCache.set(key, fallback.candles);
          }
        }
      })
    );

    const nowMs = Date.now();
    let graded = 0;

    for (const row of pendingRows) {
      const cls = resolveCls(row.assetClass);
      const key = getCallCacheKey(row);
      const parsedAlpha = cls === 'alpha' ? parseAlphaPairHint(row.pair || '') : {};
      const spotKey = cls === 'alpha' && parsedAlpha.venue
        ? `alpha:${row.symbol}:${parsedAlpha.venue}`
        : `${cls}:${row.symbol}`;
      const createdMs = row.createdAt.getTime();
      const targetMs = row.targetTimestamp.getTime();
      const rawCandles = candleCache.get(key) ?? [];
      const symCandles = candlesMatchEntryScale(rawCandles, row.entryPrice) ? rawCandles : [];
      const rawSpot = spotMap.get(spotKey) ?? spotMap.get(`${cls}:${row.symbol}`) ?? null;
      const liveSpot = spotPriceMatchesEntryScale(rawSpot, row.entryPrice) ? rawSpot : null;

      // Filter strictly post-entry bars so pre-entry wicks never false-trigger TP1/SL
      const windowCandles = symCandles.filter(
        (c) => c.timestamp >= createdMs - 60_000 && c.timestamp <= Math.min(nowMs, targetMs) + 300_000
      );

      const wasAlreadyStretchHit = row.status === 'STRETCH_GOAL_HIT' || Boolean(row.stretchGoalHit);
      const wasAlreadyGoalHit = row.status === 'GOAL_HIT' || Boolean(row.goalHit) || wasAlreadyStretchHit;
      let goalHit = wasAlreadyGoalHit;
      let stretchGoalHit = wasAlreadyStretchHit;
      let stopHit = false;
      let stoppedAfterTp1 = false;
      let peakPrice = row.peakPrice ?? row.entryPrice;
      const isBull = row.direction === 'bullish';

      if (!stretchGoalHit) {
        for (const bar of windowCandles) {
          if (isBull) {
            if (bar.high > peakPrice) peakPrice = bar.high;
            if (!goalHit && bar.low <= row.stopLossPrice) {
              stopHit = true;
              break;
            }
            if (goalHit && bar.low <= row.stopLossPrice) {
              stoppedAfterTp1 = true;
              break;
            }
            if (bar.high >= row.goalPrice) {
              goalHit = true;
            }
            if (bar.high >= row.stretchGoalPrice) {
              stretchGoalHit = true;
              break;
            }
          } else {
            if (bar.low < peakPrice) peakPrice = bar.low;
            if (!goalHit && bar.high >= row.stopLossPrice) {
              stopHit = true;
              break;
            }
            if (goalHit && bar.high >= row.stopLossPrice) {
              stoppedAfterTp1 = true;
              break;
            }
            if (bar.low <= row.goalPrice) {
              goalHit = true;
            }
            if (bar.low <= row.stretchGoalPrice) {
              stretchGoalHit = true;
              break;
            }
          }
        }
      }

      // Also check real-time spot ticker for immediate goal/stretch/stop hit
      if (!stopHit && !stoppedAfterTp1 && !stretchGoalHit && liveSpot && liveSpot > 0) {
        if (isBull) {
          if (liveSpot > peakPrice) peakPrice = liveSpot;
          if (liveSpot >= row.stretchGoalPrice) {
            goalHit = true;
            stretchGoalHit = true;
          } else if (liveSpot >= row.goalPrice) {
            goalHit = true;
          } else if (goalHit && liveSpot <= row.stopLossPrice) {
            stoppedAfterTp1 = true;
          } else if (!goalHit && liveSpot <= row.stopLossPrice) {
            stopHit = true;
          }
        } else {
          if (liveSpot < peakPrice) peakPrice = liveSpot;
          if (liveSpot <= row.stretchGoalPrice) {
            goalHit = true;
            stretchGoalHit = true;
          } else if (liveSpot <= row.goalPrice) {
            goalHit = true;
          } else if (goalHit && liveSpot >= row.stopLossPrice) {
            stoppedAfterTp1 = true;
          } else if (!goalHit && liveSpot >= row.stopLossPrice) {
            stopHit = true;
          }
        }
      }

      // Never downgrade a previously confirmed TP1/TP2 row if sparse candle/live history omits the earlier wick
      if (wasAlreadyStretchHit) {
        goalHit = true;
        stretchGoalHit = true;
        stopHit = false;
      } else if (wasAlreadyGoalHit && !goalHit && !stretchGoalHit) {
        goalHit = true;
        if (stopHit) {
          stopHit = false;
          stoppedAfterTp1 = true;
        }
      }

      const matured = nowMs >= targetMs;
      let status: BullBearGoalStatus | null = null;
      let settledPrice: number | null = null;
      let directionCorrect: boolean | null = null;
      let stretchGoalHitVal: boolean | null = stretchGoalHit;

      if (stretchGoalHit) {
        status = 'STRETCH_GOAL_HIT';
        settledPrice = row.stretchGoalPrice;
        directionCorrect = true;
        stretchGoalHitVal = true;
      } else if (goalHit) {
        status = 'GOAL_HIT';
        settledPrice = row.goalPrice;
        directionCorrect = true;
        stretchGoalHitVal = stoppedAfterTp1 || matured ? false : null;
      } else if (stopHit) {
        status = 'STOP_HIT';
        settledPrice = row.stopLossPrice;
        directionCorrect = false;
        stretchGoalHitVal = false;
      } else if (matured) {
        let actual = liveSpot ?? row.entryPrice;
        if (symCandles.length > 0) {
          let bestDiff = Infinity;
          for (const c of symCandles) {
            const diff = Math.abs(c.timestamp - targetMs);
            if (diff < bestDiff) {
              bestDiff = diff;
              actual = c.close;
            }
          }
        }
        settledPrice = actual;
        directionCorrect = isBull ? actual > row.entryPrice : actual < row.entryPrice;
        status = directionCorrect ? 'DIR_CORRECT' : 'MISSED';
        stretchGoalHitVal = false;
      }

      if (status && settledPrice !== null && directionCorrect !== null) {
        const existingStatus = (row.status || 'PENDING') as BullBearGoalStatus;
        const nextRank = getGoalStatusRank(status);
        const existingRank = getGoalStatusRank(existingStatus);

        // Enforce highest achieved target status & locked return persistence
        if (existingRank > nextRank) {
          status = existingStatus;
          settledPrice = row.settledPrice ?? settledPrice;
          directionCorrect = row.directionCorrect ?? directionCorrect;
        }

        const statusChanged = row.status !== status;
        const stretchChanged = row.stretchGoalHit !== stretchGoalHitVal;
        const peakChanged = peakPrice !== row.peakPrice;
        const needsReturnBackfill = row.returnPct == null || row.settledPrice == null;

        if (statusChanged || stretchChanged || peakChanged || needsReturnBackfill) {
          // Lock Triggered Hit_Price & Return % once achieved; do NOT recalculate using later market prices
          const lockedSettledPrice =
            row.status === status && row.settledPrice != null && existingRank >= 4
              ? row.settledPrice
              : settledPrice;
          const lockedReturnPct =
            row.status === status && row.returnPct != null && existingRank >= 4
              ? row.returnPct
              : calculateLockedCallReturnPct(
                  row.entryPrice,
                  lockedSettledPrice,
                  isBull ? 'bullish' : 'bearish'
                );

          await db
            .update(bullBearCalls)
            .set({
              status,
              goalHit,
              stretchGoalHit: stretchGoalHitVal,
              stopHit,
              directionCorrect,
              settledPrice: lockedSettledPrice,
              peakPrice,
              returnPct: lockedReturnPct,
              achievedAt:
                status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT' || status === 'STOP_HIT'
                  ? (row.achievedAt ?? new Date())
                  : row.achievedAt,
              gradedAt: statusChanged || stretchGoalHitVal === true || !row.gradedAt ? new Date() : row.gradedAt,
            })
            .where(eq(bullBearCalls.id, row.id));

          if (statusChanged || stretchGoalHitVal === true) {
            graded++;
            const direction: 'LONG' | 'SHORT' = isBull ? 'LONG' : 'SHORT';
            const refId = row.announcementRef || `CALL-${row.id}`;
            const baseEventPayload = {
              symbol: row.symbol,
              pair: row.pair,
              assetClass: row.assetClass,
              exchange: row.assetClass === 'stock' ? 'Stock' : row.assetClass === 'alpha' ? 'Alpha' : 'Binance',
              marketType: 'Spot' as const,
              direction,
              entryPrice: row.entryPrice,
              stopLoss: row.stopLossPrice,
              tp1: row.goalPrice,
              tp2: row.stretchGoalPrice,
              timeframe: row.horizon,
              confidence: row.probabilityScore,
              signalId: refId,
              triggerSource: 'radar_grader',
            };

            if (status === 'GOAL_HIT' && statusChanged) {
              emitVerifiedTradeEvent({
                ...baseEventPayload,
                eventType: 'TP1_HIT',
                eventRef: `call:${refId}:tp1`,
                currentPrice: lockedSettledPrice,
              });
            } else if ((status === 'STRETCH_GOAL_HIT' && statusChanged) || (stretchGoalHitVal === true && !row.stretchGoalHit)) {
              // If price jumped directly from PENDING -> STRETCH_GOAL_HIT between checks,
              // emit TP1_HIT first so subscribers never miss the TP1 confirmation.
              if (!wasAlreadyGoalHit) {
                emitVerifiedTradeEvent({
                  ...baseEventPayload,
                  eventType: 'TP1_HIT',
                  eventRef: `call:${refId}:tp1`,
                  currentPrice: row.goalPrice,
                });
              }
              emitVerifiedTradeEvent({
                ...baseEventPayload,
                eventType: 'TP2_HIT',
                eventRef: `call:${refId}:tp2`,
                currentPrice: lockedSettledPrice,
              });
            } else if (
              status === 'STOP_HIT' &&
              statusChanged &&
              !wasAlreadyGoalHit &&
              !wasAlreadyStretchHit &&
              !goalHit &&
              !stretchGoalHit
            ) {
              emitVerifiedTradeEvent({
                ...baseEventPayload,
                eventType: 'SL_CONFIRMED',
                eventRef: `call:${refId}:sl`,
                exitPrice: lockedSettledPrice,
                statusLabel: 'STOP-LOSS HIT (CONFIRMED)',
              });
            }
          }
        }
      } else if (peakPrice !== row.peakPrice) {
        await db
          .update(bullBearCalls)
          .set({ peakPrice })
          .where(eq(bullBearCalls.id, row.id));
      }
    }

    return { graded, checked: pendingRows.length };
  } catch (err) {
    console.warn('gradeBullBearCalls failed:', err);
    return { graded: 0, checked: 0 };
  } finally {
    gradeBullBearInFlight = false;
  }
}

const DAY_MS = 86_400_000;

function getLocalMidnightUtcMs(nowMs: number, tzOffsetMin: number): number {
  const shifted = new Date(nowMs - tzOffsetMin * 60_000);
  shifted.setUTCHours(0, 0, 0, 0);
  return shifted.getTime() + tzOffsetMin * 60_000;
}

function formatCohortDateLabel(utcStartMs: number, tzOffsetMin: number): string {
  const local = new Date(utcStartMs - tzOffsetMin * 60_000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[local.getUTCMonth()]} ${local.getUTCDate()}`;
}

function resolveLookbackBounds(
  window: BullBearLookbackWindow,
  dateStr: string | undefined,
  tzOffsetMin: number,
  nowMs: number
): { fromMs: number | null; toMs: number | null; appliedWindow: BullBearLookbackWindow; appliedDate: string | null } {
  const todayStart = getLocalMidnightUtcMs(nowMs, tzOffsetMin);

  if (window === 'date' && dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [yy, mm, dd] = dateStr.split('-').map(Number);
    const startUtc = Date.UTC(yy, mm - 1, dd, 0, 0, 0) + tzOffsetMin * 60_000;
    return {
      fromMs: startUtc,
      toMs: startUtc + DAY_MS,
      appliedWindow: 'date',
      appliedDate: dateStr,
    };
  }

  switch (window) {
    case 'today':
      return { fromMs: todayStart, toMs: null, appliedWindow: 'today', appliedDate: null };
    case 'last_1d':
      return { fromMs: nowMs - DAY_MS, toMs: null, appliedWindow: 'last_1d', appliedDate: null };
    case '1d_ago':
      return { fromMs: todayStart - DAY_MS, toMs: todayStart, appliedWindow: '1d_ago', appliedDate: null };
    case '2d_ago':
      return {
        fromMs: todayStart - 2 * DAY_MS,
        toMs: todayStart - DAY_MS,
        appliedWindow: '2d_ago',
        appliedDate: null,
      };
    case '3d_ago':
      return {
        fromMs: todayStart - 3 * DAY_MS,
        toMs: todayStart - 2 * DAY_MS,
        appliedWindow: '3d_ago',
        appliedDate: null,
      };
    case 'last_3d':
      return { fromMs: nowMs - 3 * DAY_MS, toMs: null, appliedWindow: 'last_3d', appliedDate: null };
    case 'last_7d':
      return { fromMs: nowMs - 7 * DAY_MS, toMs: null, appliedWindow: 'last_7d', appliedDate: null };
    default:
      return { fromMs: null, toMs: null, appliedWindow: 'all', appliedDate: null };
  }
}

function matchesHorizonFilter(horizon: string, filter: string | undefined): boolean {
  if (!filter || filter === 'all') return true;
  if (filter === 'intraday') return ['15m', '30m', '1h', '2h', '4h', '6h', '12h'].includes(horizon);
  if (filter === 'swing') return ['3d', '7d', '14d', '30d'].includes(horizon);
  return horizon === filter;
}

function computeCallMultiDayCheckpoints(params: {
  createdMs: number;
  nowMs: number;
  direction: 'bullish' | 'bearish';
  entryPrice: number;
  goalPrice: number;
  stretchGoalPrice: number;
  stopLossPrice: number;
  status: BullBearGoalStatus;
  candles: Candle[];
  liveSpot: number | null;
}): CallMultiDayCheckpoint[] {
  const {
    createdMs,
    nowMs,
    direction,
    entryPrice,
    goalPrice,
    stretchGoalPrice,
    stopLossPrice,
    status,
    candles,
    liveSpot,
  } = params;

  const isBull = direction === 'bullish';
  const checkpoints: CallMultiDayCheckpoint[] = [];

  for (const day of [1, 2, 3] as const) {
    const label: '1D' | '2D' | '3D' = day === 1 ? '1D' : day === 2 ? '2D' : '3D';
    const endMs = createdMs + day * DAY_MS;
    const matured = nowMs >= endMs;
    const scanEndMs = Math.min(nowMs, endMs) + 300_000;

    const bars = candles.filter((b) => b.timestamp >= createdMs - 300_000 && b.timestamp <= scanEndMs);

    let hitGoal = false;
    let hitStretch = false;
    let hitStop = false;
    let stoppedAfterGoal = false;
    let maxHigh: number | null = null;
    let minLow: number | null = null;
    let lastClose: number | null = null;

    for (const bar of bars) {
      if (maxHigh === null || bar.high > maxHigh) maxHigh = bar.high;
      if (minLow === null || bar.low < minLow) minLow = bar.low;
      lastClose = bar.close;

      if (isBull) {
        if (!hitGoal && bar.low <= stopLossPrice) {
          hitStop = true;
          break;
        }
        if (hitGoal && bar.low <= stopLossPrice) {
          stoppedAfterGoal = true;
          break;
        }
        if (bar.high >= goalPrice) hitGoal = true;
        if (bar.high >= stretchGoalPrice) {
          hitStretch = true;
          break;
        }
      } else {
        if (!hitGoal && bar.high >= stopLossPrice) {
          hitStop = true;
          break;
        }
        if (hitGoal && bar.high >= stopLossPrice) {
          stoppedAfterGoal = true;
          break;
        }
        if (bar.low <= goalPrice) hitGoal = true;
        if (bar.low <= stretchGoalPrice) {
          hitStretch = true;
          break;
        }
      }
    }

    // Check real-time spot if call is still inside this day window and hasn't settled on a candle yet
    if (!matured && !hitStretch && !hitStop && !stoppedAfterGoal && liveSpot && liveSpot > 0) {
      lastClose = liveSpot;
      if (maxHigh === null || liveSpot > maxHigh) maxHigh = liveSpot;
      if (minLow === null || liveSpot < minLow) minLow = liveSpot;
      if (isBull) {
        if (liveSpot >= stretchGoalPrice) {
          hitGoal = true;
          hitStretch = true;
        } else if (liveSpot >= goalPrice) {
          hitGoal = true;
        } else if (!hitGoal && liveSpot <= stopLossPrice) {
          hitStop = true;
        }
      } else {
        if (liveSpot <= stretchGoalPrice) {
          hitGoal = true;
          hitStretch = true;
        } else if (liveSpot <= goalPrice) {
          hitGoal = true;
        } else if (!hitGoal && liveSpot >= stopLossPrice) {
          hitStop = true;
        }
      }
    }

    // Inherit Day 1 settled Radar outcome when candle window wasn't archived yet
    if (bars.length === 0) {
      if (status === 'STRETCH_GOAL_HIT') {
        hitStretch = true;
        hitGoal = true;
      } else if (status === 'GOAL_HIT') {
        hitGoal = true;
      } else if (status === 'STOP_HIT') {
        hitStop = true;
      }
    }

    let state: CallMultiDayCheckpoint['state'] = 'AWAITING';
    let refPrice = lastClose ?? (!matured ? liveSpot : null);

    if (hitStretch) {
      state = 'STRETCH_HIT';
      refPrice = stretchGoalPrice;
    } else if (hitGoal) {
      state = 'GOAL_HIT';
      refPrice = goalPrice;
    } else if (hitStop) {
      state = 'STOP_HIT';
      refPrice = stopLossPrice;
    } else if (matured && refPrice && refPrice > 0) {
      const favorable = isBull ? refPrice >= entryPrice : refPrice <= entryPrice;
      state = favorable ? 'AHEAD' : 'BEHIND';
    } else if (matured && day === 1) {
      if (status === 'DIR_CORRECT') state = 'AHEAD';
      else if (status === 'MISSED') state = 'BEHIND';
    }

    const returnPct =
      refPrice && refPrice > 0 && entryPrice > 0
        ? Number(
            (isBull
              ? ((refPrice - entryPrice) / entryPrice) * 100
              : ((entryPrice - refPrice) / entryPrice) * 100
            ).toFixed(2)
          )
        : null;

    checkpoints.push({
      day,
      label,
      state,
      returnPct,
      closePrice: lastClose,
      highPrice: maxHigh,
      lowPrice: minLow,
      evaluatedAt: matured || state === 'GOAL_HIT' || state === 'STRETCH_HIT' || state === 'STOP_HIT'
        ? new Date(Math.min(nowMs, endMs)).toISOString()
        : null,
    });
  }

  return checkpoints;
}

export async function getBullBearAccuracyReport(options?: {
  symbol?: string;
  direction?: 'all' | 'bullish' | 'bearish';
  window?: BullBearLookbackWindow;
  date?: string;
  horizon?: string;
  tzOffsetMin?: number;
  liveSpotMap?: Map<string, number>;
  assetClass?: AssetClass;
}): Promise<BullBearAccuracyReport> {
  const assetClass: AssetClass = options?.assetClass ?? 'crypto';
  const cleanSym = options?.symbol?.trim().toUpperCase() || undefined;
  const dirFilter = options?.direction && options.direction !== 'all' ? options.direction : undefined;
  const tzOffsetMin = Number.isFinite(options?.tzOffsetMin) ? Number(options?.tzOffsetMin) : 0;
  const nowMs = Date.now();
  const requestedWindow: BullBearLookbackWindow = options?.window ?? 'all';
  const requestedHorizon = options?.horizon && options.horizon !== 'all' ? options.horizon : undefined;

  const { fromMs, toMs, appliedWindow, appliedDate } = resolveLookbackBounds(
    requestedWindow,
    options?.date,
    tzOffsetMin,
    nowMs
  );

  // Build Cloud SQL filter conditions for main query
  const radarConds = [eq(bullBearCalls.assetClass, assetClass)];
  if (cleanSym) radarConds.push(eq(bullBearCalls.symbol, cleanSym));
  if (fromMs !== null) radarConds.push(gte(bullBearCalls.createdAt, new Date(fromMs)));
  if (toMs !== null) radarConds.push(lt(bullBearCalls.createdAt, new Date(toMs)));

  const snapConds = [isNotNull(forecastSnapshots.gradedAt), eq(forecastSnapshots.assetClass, assetClass)];
  if (cleanSym) snapConds.push(eq(forecastSnapshots.symbol, cleanSym));
  if (fromMs !== null) snapConds.push(gte(forecastSnapshots.createdAt, new Date(fromMs)));
  if (toMs !== null) snapConds.push(lt(forecastSnapshots.createdAt, new Date(toMs)));

  const todayStart = getLocalMidnightUtcMs(nowMs, tzOffsetMin);
  const sevenDaysAgo = new Date(todayStart - 7 * DAY_MS);

  const cohortRadarConds = [gte(bullBearCalls.createdAt, sevenDaysAgo), eq(bullBearCalls.assetClass, assetClass)];
  if (cleanSym) cohortRadarConds.push(eq(bullBearCalls.symbol, cleanSym));
  const cohortSnapConds = [
    isNotNull(forecastSnapshots.gradedAt),
    gte(forecastSnapshots.createdAt, sevenDaysAgo),
    eq(forecastSnapshots.assetClass, assetClass),
  ];
  if (cleanSym) cohortSnapConds.push(eq(forecastSnapshots.symbol, cleanSym));

  const [radarRows, snapshotRows, cohortRadarRows, cohortSnapRows] = await Promise.all([
    db
      .select()
      .from(bullBearCalls)
      .where(radarConds.length > 0 ? and(...radarConds) : undefined)
      .orderBy(desc(bullBearCalls.createdAt))
      .limit(appliedWindow === 'all' ? 1200 : 800),
    db
      .select()
      .from(forecastSnapshots)
      .where(and(...snapConds))
      .orderBy(desc(forecastSnapshots.createdAt))
      .limit(appliedWindow === 'all' ? 1500 : 1000),
    db
      .select({
        symbol: bullBearCalls.symbol,
        createdAt: bullBearCalls.createdAt,
        status: bullBearCalls.status,
        goalHit: bullBearCalls.goalHit,
        directionCorrect: bullBearCalls.directionCorrect,
        horizon: bullBearCalls.horizon,
        direction: bullBearCalls.direction,
        entryPrice: bullBearCalls.entryPrice,
        goalPrice: bullBearCalls.goalPrice,
        expectedChangePct: bullBearCalls.expectedChangePct,
      })
      .from(bullBearCalls)
      .where(and(...cohortRadarConds))
      .limit(1200),
    db
      .select({
        symbol: forecastSnapshots.symbol,
        createdAt: forecastSnapshots.createdAt,
        tp1Hit: forecastSnapshots.tp1Hit,
        slHit: forecastSnapshots.slHit,
        directionCorrect: forecastSnapshots.directionCorrect,
        horizon: forecastSnapshots.horizon,
        priceIdeaBias: forecastSnapshots.priceIdeaBias,
        predictedPrice: forecastSnapshots.predictedPrice,
        currentPrice: forecastSnapshots.currentPrice,
        signalScore: forecastSnapshots.signalScore,
        takeProfit1: forecastSnapshots.takeProfit1,
        bullishTarget: forecastSnapshots.bullishTarget,
        bearishTarget: forecastSnapshots.bearishTarget,
        expectedChangePct: forecastSnapshots.expectedChangePct,
      })
      .from(forecastSnapshots)
      .where(and(...cohortSnapConds))
      .limit(2000),
  ]);

  // Compute 7-day Cohort Rollup cards (Today, Yesterday, 2 Days Ago, 3 Days Ago, 4-7 Days Ago)
  const cohortDefs: Array<{
    window: BullBearDayCohortSummary['window'];
    label: string;
    dateLabel: string;
    startMs: number;
    endMs: number;
  }> = [
    {
      window: 'today',
      label: 'Today',
      dateLabel: formatCohortDateLabel(todayStart, tzOffsetMin),
      startMs: todayStart,
      endMs: nowMs + DAY_MS,
    },
    {
      window: '1d_ago',
      label: 'Yesterday (1D)',
      dateLabel: formatCohortDateLabel(todayStart - DAY_MS, tzOffsetMin),
      startMs: todayStart - DAY_MS,
      endMs: todayStart,
    },
    {
      window: '2d_ago',
      label: '2 Days Ago',
      dateLabel: formatCohortDateLabel(todayStart - 2 * DAY_MS, tzOffsetMin),
      startMs: todayStart - 2 * DAY_MS,
      endMs: todayStart - DAY_MS,
    },
    {
      window: '3d_ago',
      label: '3 Days Ago',
      dateLabel: formatCohortDateLabel(todayStart - 3 * DAY_MS, tzOffsetMin),
      startMs: todayStart - 3 * DAY_MS,
      endMs: todayStart - 2 * DAY_MS,
    },
    {
      window: '4_to_7d_ago',
      label: '4–7 Days Ago',
      dateLabel: `${formatCohortDateLabel(todayStart - 7 * DAY_MS, tzOffsetMin)}–${formatCohortDateLabel(todayStart - 4 * DAY_MS, tzOffsetMin)}`,
      startMs: todayStart - 7 * DAY_MS,
      endMs: todayStart - 3 * DAY_MS,
    },
  ];

  const pct = (num: number, den: number) =>
    den > 0 ? Number(((num / den) * 100).toFixed(1)) : null;

  const spotMap = options?.liveSpotMap ?? new Map<string, number>();
  const hasVenueWhitelist = spotMap.size > 0;

  const dayCohorts: BullBearDayCohortSummary[] = cohortDefs.map((cd) => {
    let totalCalls = 0;
    let gradedCalls = 0;
    let pendingCalls = 0;
    let goalHits = 0;
    let accurateCount = 0;
    let missedOrStopCount = 0;

    for (const r of cohortRadarRows) {
      if (hasVenueWhitelist && !spotMap.has(r.symbol)) continue;
      const ts = r.createdAt.getTime();
      if (ts < cd.startMs || ts >= cd.endMs) continue;
      if (!matchesHorizonFilter(r.horizon, requestedHorizon)) continue;
      if (dirFilter && r.direction !== dirFilter) continue;
      if (
        !meetsMinProfitThreshold({
          entryPrice: r.entryPrice,
          tp1: r.goalPrice,
          expectedChangePct: r.expectedChangePct,
          direction: r.direction,
        })
      ) {
        continue;
      }
      totalCalls++;
      if (r.status === 'PENDING') {
        pendingCalls++;
      } else {
        gradedCalls++;
        const gHit = r.status === 'GOAL_HIT' || r.status === 'STRETCH_GOAL_HIT';
        const acc = gHit || r.status === 'DIR_CORRECT';
        if (gHit) goalHits++;
        if (acc) accurateCount++;
        else missedOrStopCount++;
      }
    }

    for (const s of cohortSnapRows) {
      if (hasVenueWhitelist && !spotMap.has(s.symbol)) continue;
      const ts = s.createdAt.getTime();
      if (ts < cd.startMs || ts >= cd.endMs) continue;
      if (
        !(
          s.priceIdeaBias === 'Long' ||
          s.priceIdeaBias === 'Short' ||
          Math.abs(s.signalScore) >= 10
        )
      ) {
        continue;
      }
      if (!matchesHorizonFilter(s.horizon, requestedHorizon)) continue;
      const snapDir =
        s.priceIdeaBias === 'Short' || (s.priceIdeaBias !== 'Long' && s.predictedPrice < s.currentPrice)
          ? 'bearish'
          : 'bullish';
      if (dirFilter && snapDir !== dirFilter) continue;
      const snapGoal =
        snapDir === 'bullish'
          ? s.takeProfit1 != null && s.takeProfit1 > s.currentPrice
            ? s.takeProfit1
            : s.predictedPrice > s.currentPrice
              ? s.predictedPrice
              : s.bullishTarget
          : s.takeProfit1 != null && s.takeProfit1 < s.currentPrice
            ? s.takeProfit1
            : s.predictedPrice < s.currentPrice
              ? s.predictedPrice
              : s.bearishTarget;
      if (
        !meetsMinProfitThreshold({
          entryPrice: s.currentPrice,
          tp1: snapGoal,
          expectedChangePct: s.expectedChangePct,
          direction: snapDir,
        })
      ) {
        continue;
      }

      totalCalls++;
      gradedCalls++;
      const gHit = s.tp1Hit === true;
      const acc = gHit || (s.slHit !== true && s.directionCorrect === true);
      if (gHit) goalHits++;
      if (acc) accurateCount++;
      else missedOrStopCount++;
    }

    return {
      window: cd.window,
      label: cd.label,
      dateLabel: cd.dateLabel,
      totalCalls,
      gradedCalls,
      pendingCalls,
      goalHits,
      accurateCount,
      missedOrStopCount,
      goalHitRatePct: pct(goalHits, gradedCalls),
      accuracyPct: pct(accurateCount, gradedCalls),
    };
  });

  const calcAgeDays = (createdMs: number): number => {
    if (createdMs >= todayStart) return 0;
    return Math.max(1, Math.ceil((todayStart - createdMs) / DAY_MS));
  };

  const mappedRadar: BullBearCallRecord[] = radarRows.map((r) => {
    const livePrice = spotMap.get(r.symbol) ?? null;
    const dir: 'bullish' | 'bearish' = r.direction === 'bearish' ? 'bearish' : 'bullish';
    const status = r.status as BullBearGoalStatus;
    const progressToGoalPct = resolveProgressToGoalPct(
      r.entryPrice,
      r.goalPrice,
      livePrice,
      dir,
      status
    );

    const isPending = status === 'PENDING';
    // Lock Hit_Price and Call Return % strictly after TP1/TP2/SL/settlement; never prematurely calculate from live price
    const lockedSettledPrice = isPending ? null : (r.settledPrice ?? null);
    const lockedReturnPct = isPending
      ? null
      : (r.returnPct ??
          (lockedSettledPrice != null
            ? calculateLockedCallReturnPct(r.entryPrice, lockedSettledPrice, dir)
            : null));

    const absErrorPct =
      lockedSettledPrice && r.goalPrice > 0
        ? Number(((Math.abs(r.goalPrice - lockedSettledPrice) / lockedSettledPrice) * 100).toFixed(2))
        : null;

    return {
      id: `radar-${r.id}`,
      source: 'radar',
      symbol: r.symbol,
      pair: r.pair,
      direction: dir,
      horizon: r.horizon,
      probabilityScore: Number(r.probabilityScore.toFixed(1)),
      signalLabel: r.signalLabel,
      signalScore: Number(r.signalScore.toFixed(1)),
      reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [],
      entryPrice: r.entryPrice,
      goalPrice: r.goalPrice,
      stretchGoalPrice: r.stretchGoalPrice,
      stopLossPrice: r.stopLossPrice,
      expectedChangePct: Number(r.expectedChangePct.toFixed(2)),
      status,
      goalHit: r.goalHit ?? null,
      stretchGoalHit: r.stretchGoalHit ?? null,
      stopHit: r.stopHit ?? null,
      directionCorrect: r.directionCorrect ?? null,
      settledPrice: lockedSettledPrice,
      livePrice,
      peakPrice: r.peakPrice ?? null,
      returnPct: lockedReturnPct,
      absErrorPct,
      progressToGoalPct,
      ageDays: calcAgeDays(r.createdAt.getTime()),
      announcementRef: r.announcementRef || buildAnnouncementRef(r.symbol, r.createdAt, `R${r.id}`),
      achievedAt: r.achievedAt ? r.achievedAt.toISOString() : null,
      targetTimestamp: r.targetTimestamp.toISOString(),
      gradedAt: r.gradedAt ? r.gradedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  });

  const mappedSnapshots: BullBearCallRecord[] = snapshotRows
    .filter(
      (r) =>
        (r.actualPrice != null || r.tp1Hit === true || r.tp2Hit === true || r.slHit === true) &&
        (r.priceIdeaBias === 'Long' || r.priceIdeaBias === 'Short' || Math.abs(r.signalScore) >= 10)
    )
    .map((r) => {
      const direction: 'bullish' | 'bearish' =
        r.priceIdeaBias === 'Short' || (r.priceIdeaBias !== 'Long' && r.predictedPrice < r.currentPrice)
          ? 'bearish'
          : 'bullish';
      const goalPrice =
        direction === 'bullish'
          ? r.takeProfit1 != null && r.takeProfit1 > r.currentPrice
            ? r.takeProfit1
            : r.predictedPrice > r.currentPrice
              ? r.predictedPrice
              : r.bullishTarget
          : r.takeProfit1 != null && r.takeProfit1 < r.currentPrice
            ? r.takeProfit1
            : r.predictedPrice < r.currentPrice
              ? r.predictedPrice
              : r.bearishTarget;
      const stretchGoalPrice =
        direction === 'bullish'
          ? r.takeProfit2 != null && r.takeProfit2 > goalPrice
            ? r.takeProfit2
            : r.bullishTarget
          : r.takeProfit2 != null && r.takeProfit2 < goalPrice
            ? r.takeProfit2
            : r.bearishTarget;
      const stopLossPrice =
        direction === 'bullish'
          ? r.stopLoss != null && r.stopLoss < r.currentPrice
            ? r.stopLoss
            : r.bearishTarget
          : r.stopLoss != null && r.stopLoss > r.currentPrice
            ? r.stopLoss
            : r.bullishTarget;

      let status: BullBearGoalStatus = 'MISSED';
      if (r.tp2Hit === true || r.highestStatus === 'STRETCH_GOAL_HIT') {
        status = 'STRETCH_GOAL_HIT';
      } else if (r.tp1Hit === true || r.highestStatus === 'GOAL_HIT') {
        status = 'GOAL_HIT';
      } else if (r.slHit === true || r.highestStatus === 'STOP_HIT') {
        status = 'STOP_HIT';
      } else if (r.directionCorrect === true || r.highestStatus === 'DIR_CORRECT') {
        status = 'DIR_CORRECT';
      }

      // Lock Hit_Price to the highest achieved target level rather than fluctuating later close
      const hitPrice =
        r.hitPrice != null && r.hitPrice > 0
          ? r.hitPrice
          : status === 'STRETCH_GOAL_HIT'
            ? stretchGoalPrice
            : status === 'GOAL_HIT'
              ? goalPrice
              : status === 'STOP_HIT'
                ? stopLossPrice
                : r.actualPrice!;

      const returnPct =
        r.returnPct != null
          ? r.returnPct
          : calculateLockedCallReturnPct(r.currentPrice, hitPrice, direction);

      const prob = Math.round(
        Math.max(r.bullishProb, r.bearishProb, Math.min(95, 50 + Math.abs(r.signalScore) * 0.45))
      );

      return {
        id: `forecast-${r.id}`,
        source: 'forecast',
        symbol: r.symbol,
        pair: r.pair,
        direction,
        horizon: r.horizon,
        probabilityScore: prob,
        signalLabel: r.signalLabel,
        signalScore: Number(r.signalScore.toFixed(1)),
        reasons: [
          `${r.horizon} ML Target ${r.expectedChangePct >= 0 ? '+' : ''}${r.expectedChangePct.toFixed(2)}%`,
          `Signal: ${r.signalLabel} (${r.signalScore})`,
          direction === 'bullish'
            ? `Bull Prob ${r.bullishProb}%`
            : `Bear Prob ${r.bearishProb}%`,
        ],
        entryPrice: r.currentPrice,
        goalPrice,
        stretchGoalPrice,
        stopLossPrice,
        expectedChangePct: Number(r.expectedChangePct.toFixed(2)),
        status,
        goalHit: status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT' ? true : (r.tp1Hit ?? null),
        stretchGoalHit: status === 'STRETCH_GOAL_HIT' ? true : (r.tp2Hit ?? null),
        stopHit: status === 'STOP_HIT' ? true : (r.slHit ?? null),
        directionCorrect: r.directionCorrect ?? null,
        settledPrice: hitPrice,
        livePrice: spotMap.get(r.symbol) ?? null,
        peakPrice: null,
        returnPct,
        absErrorPct: r.absErrorPct != null ? Number(r.absErrorPct.toFixed(2)) : null,
        progressToGoalPct: status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT' ? 100 : null,
        ageDays: calcAgeDays(r.createdAt.getTime()),
        announcementRef: buildAnnouncementRef(r.symbol, r.createdAt, `F${r.id}`),
        achievedAt: (r.gradedAt ?? r.createdAt).toISOString(),
        targetTimestamp: (r.targetTimestamp ?? r.createdAt).toISOString(),
        gradedAt: (r.gradedAt ?? r.createdAt).toISOString(),
        createdAt: r.createdAt.toISOString(),
      };
    });

  let allCalls = [...mappedRadar, ...mappedSnapshots]
    .filter((c) =>
      meetsMinProfitThreshold({
        entryPrice: c.entryPrice,
        tp1: c.goalPrice,
        expectedChangePct: c.expectedChangePct,
        direction: c.direction,
      })
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  if (hasVenueWhitelist) {
    allCalls = allCalls.filter((c) => spotMap.has(c.symbol));
  }
  if (dirFilter) {
    allCalls = allCalls.filter((c) => c.direction === dirFilter);
  }
  if (requestedHorizon) {
    allCalls = allCalls.filter((c) => matchesHorizonFilter(c.horizon, requestedHorizon));
  }

  // Real OHLC 1D / 2D / 3D Multi-Day Goal Trail verification for displayed calls (up to 300 calls)
  const displayCalls = allCalls.slice(0, 300);
  if (displayCalls.length > 0) {
    const evalSyms = Array.from(new Set(displayCalls.map((c) => c.symbol)));
    const minCreatedMs = Math.min(...displayCalls.map((c) => new Date(c.createdAt).getTime()));
    const dbCandleMap = new Map<string, Candle[]>();

    try {
      const dbCandles = await db
        .select({
          symbol: candleHistory.symbol,
          timestampMs: candleHistory.timestampMs,
          open: candleHistory.open,
          high: candleHistory.high,
          low: candleHistory.low,
          close: candleHistory.close,
          volume: candleHistory.volume,
        })
        .from(candleHistory)
        .where(
          and(
            eq(candleHistory.timeframe, '1h'),
            eq(candleHistory.assetClass, assetClass),
            inArray(candleHistory.symbol, evalSyms),
            gte(candleHistory.timestampMs, minCreatedMs - 3_600_000)
          )
        )
        .limit(12000);

      for (const row of dbCandles) {
        const arr = dbCandleMap.get(row.symbol) ?? [];
        arr.push({
          timestamp: row.timestampMs,
          open: row.open,
          high: row.high,
          low: row.low,
          close: row.close,
          volume: row.volume,
        });
        dbCandleMap.set(row.symbol, arr);
      }
    } catch {
      // fallback to live fetchCandles below
    }

    // Supplement any symbol missing recent 1h bars from live cached exchange OHLCV (top 24 symbols for snappy response)
    const symsNeedingLive = evalSyms
      .filter((sym) => {
        const list = dbCandleMap.get(sym);
        if (!list || list.length < 6) return true;
        const newest = list.reduce((mx, c) => (c.timestamp > mx ? c.timestamp : mx), 0);
        return nowMs - newest > 2 * 3_600_000;
      })
      .slice(0, 24);

    if (symsNeedingLive.length > 0) {
      let alphaOvForReport: Awaited<ReturnType<typeof fetchAlphaMarketOverview>> | null = null;
      if (assetClass === 'alpha') {
        alphaOvForReport = await fetchAlphaMarketOverview(false).catch(() => null);
      }
      const alphaReportMeta = new Map<
        string,
        { venue: string; pairSymbol: string; contractAddress: string | null; chainName: string }
      >();
      if (alphaOvForReport) {
        for (const tok of alphaOvForReport.tokens) {
          const su = tok.symbol.toUpperCase();
          if (!alphaReportMeta.has(su) || tok.volume24hUsd > 0) {
            alphaReportMeta.set(su, {
              venue: tok.venue,
              pairSymbol: tok.pairSymbol,
              contractAddress: tok.contractAddress,
              chainName: tok.chainName,
            });
          }
          alphaReportMeta.set(`${tok.venue}:${su}`, {
            venue: tok.venue,
            pairSymbol: tok.pairSymbol,
            contractAddress: tok.contractAddress,
            chainName: tok.chainName,
          });
        }
      }
      const callMetaBySym = new Map<string, { pairStr: string; entryPrice: number }>();
      for (const c of displayCalls) {
        if (!callMetaBySym.has(c.symbol)) {
          callMetaBySym.set(c.symbol, { pairStr: c.pair, entryPrice: c.entryPrice });
        }
      }

      await Promise.all(
        symsNeedingLive.map(async (sym) => {
          try {
            let liveCandles: Candle[] = [];
            const cMeta = callMetaBySym.get(sym);
            if (assetClass === 'alpha') {
              const parsed = parseAlphaPairHint(cMeta?.pairStr || '');
              const ovMeta =
                (parsed.venue ? alphaReportMeta.get(`${parsed.venue}:${sym.toUpperCase()}`) : undefined) ??
                alphaReportMeta.get(sym.toUpperCase());
              const bars = await Promise.race([
                fetchAlphaLiveKlines({
                  venue: parsed.venue || ovMeta?.venue || 'Binance Alpha',
                  pairSymbol: parsed.pairSymbol || ovMeta?.pairSymbol || `${sym}USDT`,
                  symbol: sym,
                  interval: '1h',
                  limit: 120,
                  contractAddress: ovMeta?.contractAddress,
                  chainName: ovMeta?.chainName,
                }),
                new Promise<never[]>((resolve) => setTimeout(() => resolve([]), 2400)),
              ]);
              liveCandles = bars.map((b) => ({
                timestamp: b.time,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                volume: b.volume,
              }));
              if (!candlesMatchEntryScale(liveCandles, cMeta?.entryPrice)) {
                liveCandles = [];
              }
            } else {
              const res = await Promise.race([
                assetClass === 'stock'
                  ? fetchStockCandles(sym, '1h', 120).then((r) => ({ candles: r?.candles ?? [], source: r?.source ?? '' }))
                  : fetchCandles(sym, '1h', 120),
                new Promise<{ candles: Candle[]; source: string }>((resolve) =>
                  setTimeout(() => resolve({ candles: [], source: '' }), 2200)
                ),
              ]);
              liveCandles = res.candles;
            }
            if (liveCandles.length > 0) {
              const merged = new Map<number, Candle>();
              for (const c of dbCandleMap.get(sym) ?? []) merged.set(c.timestamp, c);
              for (const c of liveCandles) merged.set(c.timestamp, c);
              dbCandleMap.set(
                sym,
                Array.from(merged.values()).sort((a, b) => a.timestamp - b.timestamp)
              );
            }
          } catch {
            // ignore feed miss
          }
        })
      );
    }

    for (const [sym, list] of dbCandleMap.entries()) {
      list.sort((a, b) => a.timestamp - b.timestamp);
      dbCandleMap.set(sym, list);
    }

    // Track stretchGoalHit (TP2) cleanly across both Radar calls & forecast snapshots using verified window candles and persist highest achieved target
    const callUpdatesById = new Map<
      string,
      { status: BullBearGoalStatus; stretchGoalHit: boolean; settledPrice: number; returnPct: number | null }
    >();
    const dbSnapshotUpgrades: Array<{
      snapshotId: number;
      hitPrice: number;
      returnPct: number | null;
      highestStatus: BullBearGoalStatus;
    }> = [];

    for (const c of displayCalls) {
      const rawCandles = dbCandleMap.get(c.symbol) ?? [];
      const symCandles = candlesMatchEntryScale(rawCandles, c.entryPrice) ? rawCandles : [];
      if (c.source === 'forecast' && c.stretchGoalHit === null && c.status !== 'STOP_HIT' && symCandles.length > 0) {
        const createdMs = new Date(c.createdAt).getTime();
        const targetMs = new Date(c.targetTimestamp).getTime();
        const winBars = symCandles.filter((bar) => bar.timestamp >= createdMs - 900_000 && bar.timestamp <= targetMs + 900_000);
        const isBull = c.direction === 'bullish';
        let hitTp1 = c.goalHit === true;
        let hitTp2 = false;
        let hitSlBeforeTp2 = false;
        for (const bar of winBars) {
          if (isBull) {
            if (!hitTp1 && bar.low <= c.stopLossPrice) {
              hitSlBeforeTp2 = true;
              break;
            }
            if (hitTp1 && bar.low <= c.stopLossPrice) {
              hitSlBeforeTp2 = true;
              break;
            }
            if (bar.high >= c.goalPrice) hitTp1 = true;
            if (bar.high >= c.stretchGoalPrice) {
              hitTp2 = true;
              break;
            }
          } else {
            if (!hitTp1 && bar.high >= c.stopLossPrice) {
              hitSlBeforeTp2 = true;
              break;
            }
            if (hitTp1 && bar.high >= c.stopLossPrice) {
              hitSlBeforeTp2 = true;
              break;
            }
            if (bar.low <= c.goalPrice) hitTp1 = true;
            if (bar.low <= c.stretchGoalPrice) {
              hitTp2 = true;
              break;
            }
          }
        }
        if (hitTp2 && !hitSlBeforeTp2) {
          const lockedHit = c.stretchGoalPrice;
          const lockedRet = calculateLockedCallReturnPct(c.entryPrice, lockedHit, c.direction);
          c.stretchGoalHit = true;
          c.goalHit = true;
          c.status = 'STRETCH_GOAL_HIT';
          c.settledPrice = lockedHit;
          c.returnPct = lockedRet;
          c.progressToGoalPct = 100;
          callUpdatesById.set(c.id, {
            status: 'STRETCH_GOAL_HIT',
            stretchGoalHit: true,
            settledPrice: lockedHit,
            returnPct: lockedRet,
          });
          const snapNumId = Number(c.id.replace('forecast-', ''));
          if (Number.isFinite(snapNumId) && snapNumId > 0) {
            dbSnapshotUpgrades.push({
              snapshotId: snapNumId,
              hitPrice: lockedHit,
              returnPct: lockedRet,
              highestStatus: 'STRETCH_GOAL_HIT',
            });
          }
        } else if (c.stretchGoalHit === null && c.gradedAt) {
          c.stretchGoalHit = false;
        }
      }

      const rawSpot = c.livePrice ?? spotMap.get(c.symbol) ?? null;
      const safeSpot = spotPriceMatchesEntryScale(rawSpot, c.entryPrice) ? rawSpot : null;
      c.livePrice = safeSpot;
      if (c.status === 'PENDING') {
        c.progressToGoalPct = resolveProgressToGoalPct(
          c.entryPrice,
          c.goalPrice,
          safeSpot,
          c.direction,
          c.status
        );
        c.returnPct = null;
      }
      c.multiDayCheckpoints = computeCallMultiDayCheckpoints({
        createdMs: new Date(c.createdAt).getTime(),
        nowMs,
        direction: c.direction,
        entryPrice: c.entryPrice,
        goalPrice: c.goalPrice,
        stretchGoalPrice: c.stretchGoalPrice,
        stopLossPrice: c.stopLossPrice,
        status: c.status,
        candles: symCandles,
        liveSpot: safeSpot,
      });
    }
    if (callUpdatesById.size > 0) {
      for (const item of allCalls) {
        const up = callUpdatesById.get(item.id);
        if (up) {
          item.stretchGoalHit = up.stretchGoalHit;
          item.goalHit = true;
          item.status = up.status;
          item.settledPrice = up.settledPrice;
          item.returnPct = up.returnPct;
        }
      }
    }
    if (dbSnapshotUpgrades.length > 0) {
      await Promise.all(
        dbSnapshotUpgrades.slice(0, 40).map((up) =>
          db
            .update(forecastSnapshots)
            .set({
              tp1Hit: true,
              tp2Hit: true,
              hitPrice: up.hitPrice,
              returnPct: up.returnPct,
              highestStatus: up.highestStatus,
            })
            .where(eq(forecastSnapshots.id, up.snapshotId))
            .catch(() => {})
        )
      );
    }
  }

  // Multi-day cumulative hit rates across calls evaluated with >=24h / 48h / 72h elapsed or settled
  let d1Elig = 0;
  let d1Hit = 0;
  let d2Elig = 0;
  let d2Hit = 0;
  let d3Elig = 0;
  let d3Hit = 0;
  for (const c of displayCalls) {
    const cps = c.multiDayCheckpoints;
    if (!cps) continue;
    const c1 = cps[0];
    const c2 = cps[1];
    const c3 = cps[2];
    if (c1 && c1.state !== 'AWAITING') {
      d1Elig++;
      if (c1.state === 'GOAL_HIT' || c1.state === 'STRETCH_HIT') d1Hit++;
    }
    if (c2 && c2.state !== 'AWAITING') {
      d2Elig++;
      if (c2.state === 'GOAL_HIT' || c2.state === 'STRETCH_HIT') d2Hit++;
    }
    if (c3 && c3.state !== 'AWAITING') {
      d3Elig++;
      if (c3.state === 'GOAL_HIT' || c3.state === 'STRETCH_HIT') d3Hit++;
    }
  }

  const isGoalHit = (c: BullBearCallRecord) =>
    c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT';
  const isAccurate = (c: BullBearCallRecord) =>
    c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT' || c.status === 'DIR_CORRECT';

  const graded = allCalls.filter((c) => c.status !== 'PENDING');
  const pending = allCalls.filter((c) => c.status === 'PENDING');
  const goalHitCount = graded.filter(isGoalHit).length;
  const stretchGoalHitCount = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
  const dirCorrectCount = graded.filter((c) => c.status === 'DIR_CORRECT').length;
  const stopHitCount = graded.filter((c) => c.status === 'STOP_HIT').length;
  const missedCount = graded.filter((c) => c.status === 'MISSED').length;
  const accurateCount = graded.filter(isAccurate).length;

  const bullAll = allCalls.filter((c) => c.direction === 'bullish');
  const bullGraded = bullAll.filter((c) => c.status !== 'PENDING');
  const bullGoalHits = bullGraded.filter(isGoalHit).length;
  const bullAccurate = bullGraded.filter(isAccurate).length;

  const bearAll = allCalls.filter((c) => c.direction === 'bearish');
  const bearGraded = bearAll.filter((c) => c.status !== 'PENDING');
  const bearGoalHits = bearGraded.filter(isGoalHit).length;
  const bearAccurate = bearGraded.filter(isAccurate).length;

  const returns = graded.map((c) => c.returnPct).filter((v): v is number => v !== null);
  const errors = graded.map((c) => c.absErrorPct).filter((v): v is number => v !== null);

  // Per-Symbol Breakdown
  const symMap = new Map<string, BullBearCallRecord[]>();
  for (const c of allCalls) {
    const arr = symMap.get(c.symbol) ?? [];
    arr.push(c);
    symMap.set(c.symbol, arr);
  }
  const bySymbol = Array.from(symMap.entries())
    .map(([sym, list]) => {
      const gList = list.filter((x) => x.status !== 'PENDING');
      const gHits = gList.filter(isGoalHit).length;
      const gAcc = gList.filter(isAccurate).length;
      const rets = gList.map((x) => x.returnPct).filter((v): v is number => v !== null);
      return {
        symbol: sym,
        totalCalls: list.length,
        gradedCalls: gList.length,
        goalHits: gHits,
        accurateCount: gAcc,
        goalHitRatePct: pct(gHits, gList.length),
        accuracyPct: pct(gAcc, gList.length),
        avgReturnPct:
          rets.length > 0
            ? Number((rets.reduce((a, b) => a + b, 0) / rets.length).toFixed(2))
            : null,
      };
    })
    .sort((a, b) => b.gradedCalls - a.gradedCalls || b.totalCalls - a.totalCalls)
    .slice(0, 25);

  // Per-Horizon Breakdown
  const horizonOrder = ['15m', '30m', '1h', '2h', '4h', '6h', '12h', '24h', '3d', '7d', '14d', '30d'];
  const hMap = new Map<string, BullBearCallRecord[]>();
  for (const c of graded) {
    const arr = hMap.get(c.horizon) ?? [];
    arr.push(c);
    hMap.set(c.horizon, arr);
  }
  const byHorizon = Array.from(hMap.entries())
    .sort((a, b) => horizonOrder.indexOf(a[0]) - horizonOrder.indexOf(b[0]))
    .map(([h, list]) => {
      const gHits = list.filter(isGoalHit).length;
      const gAcc = list.filter(isAccurate).length;
      const errs = list.map((x) => x.absErrorPct).filter((v): v is number => v !== null);
      return {
        horizon: h,
        gradedCalls: list.length,
        goalHits: gHits,
        accurateCount: gAcc,
        goalHitRatePct: pct(gHits, list.length),
        accuracyPct: pct(gAcc, list.length),
        avgAbsErrorPct:
          errs.length > 0
            ? Number((errs.reduce((a, b) => a + b, 0) / errs.length).toFixed(2))
            : null,
      };
    });

  return {
    generatedAt: nowMs,
    appliedWindow,
    appliedDate,
    appliedHorizon: requestedHorizon ?? 'all',
    dayCohorts,
    multiDayFollowUp: {
      evaluatedCalls: d1Elig,
      day1GoalHitRatePct: pct(d1Hit, d1Elig),
      day2GoalHitRatePct: pct(d2Hit, d2Elig),
      day3GoalHitRatePct: pct(d3Hit, d3Elig),
    },
    summary: {
      totalCalls: allCalls.length,
      gradedCalls: graded.length,
      pendingCalls: pending.length,
      goalHitCount,
      stretchGoalHitCount,
      dirCorrectCount,
      stopHitCount,
      missedCount,
      goalHitRatePct: pct(goalHitCount, graded.length),
      overallAccuracyPct: pct(accurateCount, graded.length),
      stopHitRatePct: pct(stopHitCount, graded.length),
      avgDirectionalReturnPct:
        returns.length > 0
          ? Number((returns.reduce((a, b) => a + b, 0) / returns.length).toFixed(2))
          : null,
      avgAbsErrorPct:
        errors.length > 0
          ? Number((errors.reduce((a, b) => a + b, 0) / errors.length).toFixed(2))
          : null,
      bullishTotal: bullAll.length,
      bullishGraded: bullGraded.length,
      bullishGoalHits: bullGoalHits,
      bullishAccurateCount: bullAccurate,
      bullishGoalHitRatePct: pct(bullGoalHits, bullGraded.length),
      bullishAccuracyPct: pct(bullAccurate, bullGraded.length),
      bearishTotal: bearAll.length,
      bearishGraded: bearGraded.length,
      bearishGoalHits: bearGoalHits,
      bearishAccurateCount: bearAccurate,
      bearishGoalHitRatePct: pct(bearGoalHits, bearGraded.length),
      bearishAccuracyPct: pct(bearAccurate, bearGraded.length),
    },
    bySymbol,
    byHorizon,
    calls: displayCalls,
  };
}

export async function persistAlphaLongRadarCalls(
  tokens: AlphaTokenRecord[],
  force = false
): Promise<{ inserted: number }> {
  try {
    if (!tokens || tokens.length === 0) return { inserted: 0 };
    const initial = classifyAlphaLongCandidates(tokens, {
      researchMode: 'strict',
      includeGuarded: false,
      minScore: 66,
      maxCandidates: 16,
    });
    const topRawCandidates = initial.candidates;
    if (topRawCandidates.length === 0) return { inserted: 0 };

    const { auditAlphaLongWithCandles } = await import('../quant/alphaPredictor.ts');

    // Verify top candidates in sequential batches of 4 to avoid parallel upstream rate-limit timeouts
    const auditedOutcomes: Array<(typeof topRawCandidates)[number] | null> = [];
    for (let i = 0; i < topRawCandidates.length; i += 4) {
      const batch = topRawCandidates.slice(i, i + 4);
      const batchRes = await Promise.all(
        batch.map(async (c) => {
          const tok = c.token;
          try {
            const [bars1h, verified] = await Promise.race([
              Promise.all([
                fetchAlphaLiveKlines({
                  venue: tok.venue,
                  pairSymbol: tok.pairSymbol,
                  symbol: tok.symbol,
                  interval: '1h',
                  limit: 100,
                  contractAddress: tok.contractAddress,
                  chainName: tok.chainName,
                  referencePrice: tok.price,
                  force,
                }).catch(() => []),
                verifyAlphaTokenLivePrice(tok, null, force).catch(() => null),
              ]),
              new Promise<[never[], null]>((resolve) => setTimeout(() => resolve([[], null]), 6000)),
            ]);

            const candles1h = bars1h
              .map((b) => ({
                timestamp: b.time,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                volume: b.volume,
              }))
              .filter((bar) => Number.isFinite(bar.close) && bar.close > 0);

            if (candles1h.length >= 24) {
              const audit = auditAlphaLongWithCandles({
                candidate: c,
                candles1h,
                priceVerification: verified,
                candleSource: `${tok.venue} 1H`,
              });
              return audit.accepted ? audit.candidate : null;
            }

            if (verified && verified.verifiedPrice > 0) {
              const updatedTok = {
                ...tok,
                price: verified.verifiedPrice,
                verifiedPrice: verified.verifiedPrice,
                pairSymbol: verified.resolvedPairSymbol || tok.pairSymbol,
                priceConfidenceGrade: verified.confidenceGrade,
                priceSourceTag: verified.primarySource,
              };
              const reScored = classifyAlphaLongCandidates([updatedTok], {
                researchMode: 'strict',
                includeGuarded: false,
                minScore: 68,
                maxCandidates: 1,
              });
              return reScored.candidates[0] ?? null;
            }
            return c.probabilityScore >= 72 ? c : null;
          } catch {
            return c.probabilityScore >= 74 ? c : null;
          }
        })
      );
      auditedOutcomes.push(...batchRes);
    }

    const topCandidates = auditedOutcomes
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => {
        const scoreA = a.probabilityScore * 0.6 + a.tp1ReachabilityPct * 0.4;
        const scoreB = b.probabilityScore * 0.6 + b.tp1ReachabilityPct * 0.4;
        return scoreB - scoreA;
      })
      .slice(0, 10);

    if (topCandidates.length === 0) return { inserted: 0 };

    const nowMs = Date.now();
    const minCooldownMs = force ? 10 * 60_000 : 60 * 60_000;

    const activePending = await db
      .select({
        symbol: bullBearCalls.symbol,
        pair: bullBearCalls.pair,
        direction: bullBearCalls.direction,
        createdAt: bullBearCalls.createdAt,
      })
      .from(bullBearCalls)
      .where(and(eq(bullBearCalls.status, 'PENDING'), eq(bullBearCalls.assetClass, 'alpha')))
      .orderBy(desc(bullBearCalls.createdAt))
      .limit(120);

    const pendingKeys = new Set(
      activePending
        .filter((r) => nowMs - r.createdAt.getTime() < minCooldownMs)
        .map((r) => {
          const hint = parseAlphaPairHint(r.pair || '');
          return `alpha:${r.symbol}:${hint.venue || 'any'}-${r.direction}`;
        })
    );

    const rowsToInsert: Array<typeof bullBearCalls.$inferInsert> = [];
    for (const c of topCandidates) {
      const tok = c.token;
      const entryPrice = tok.verifiedPrice && tok.verifiedPrice > 0 ? tok.verifiedPrice : tok.price;
      if (!entryPrice || entryPrice <= 0) continue;

      const sym = tok.symbol.toUpperCase();
      const key = `alpha:${sym}:${tok.venue}-bullish`;
      const lastLogged = lastBullBearCallByKey.get(key) ?? 0;
      if (nowMs - lastLogged < minCooldownMs || pendingKeys.has(key) || pendingKeys.has(`alpha:${sym}:any-bullish`)) {
        continue;
      }

      const goalPrice = c.takeProfit1 > entryPrice ? c.takeProfit1 : entryPrice * 1.045;
      const stretchGoalPrice = c.takeProfit2 > goalPrice ? c.takeProfit2 : goalPrice * 1.035;
      const stopLossPrice = c.stopLoss > 0 && c.stopLoss < entryPrice ? c.stopLoss : entryPrice * 0.945;
      const expectedChangePct = Number((((goalPrice - entryPrice) / entryPrice) * 100).toFixed(2));
      if (
        Math.abs(expectedChangePct) <= MIN_TRADE_PROFIT_PCT + 1e-9 ||
        !meetsMinProfitThreshold({
          entryPrice,
          tp1: goalPrice,
          expectedChangePct,
          direction: 'bullish',
        })
      ) {
        continue;
      }
      const signalScore = Math.round(Math.max(10, Math.min(95, (c.probabilityScore - 50) * 2)));
      const quoteUnit = tok.pairSymbol.endsWith('USDC') ? 'USDC' : 'USDT';

      lastBullBearCallByKey.set(key, nowMs);
      rowsToInsert.push({
        assetClass: 'alpha',
        symbol: sym,
        pair: `${sym}/${quoteUnit} · ${tok.venue} [${tok.pairSymbol}]`,
        direction: 'bullish',
        probabilityScore: c.probabilityScore,
        signalLabel: c.tier,
        signalScore,
        reasons: c.reasons,
        entryPrice,
        goalPrice,
        stretchGoalPrice,
        stopLossPrice,
        expectedChangePct,
        horizon: '24h',
        targetTimestamp: computeTargetTimestampForClass(nowMs, 24, 'alpha'),
        status: 'PENDING',
        announcementRef: buildAnnouncementRef(sym, nowMs, `A${nowMs.toString(36).slice(-4)}`),
      });
    }

    if (rowsToInsert.length > 0) {
      const plat = await getPlatformSettings().catch(() => null);
      if (plat?.signalsKillSwitch || plat?.siteClosed) {
        return { inserted: 0 };
      }
      await db.insert(bullBearCalls).values(rowsToInsert);
      for (const call of rowsToInsert) {
        const hint = parseAlphaPairHint(call.pair || '');
        const risk = Math.abs(call.entryPrice - call.stopLossPrice);
        const reward = Math.abs(call.goalPrice - call.entryPrice);
        const rr = risk > 0 ? `${(reward / risk).toFixed(2)}:1` : 'N/A';
        emitVerifiedTradeEvent({
          eventType: 'NEW_SIGNAL',
          eventRef: `call:${call.announcementRef || `alpha:${call.symbol}:${Date.now()}`}`,
          symbol: call.symbol,
          pair: call.pair,
          assetClass: 'alpha',
          exchange: hint.venue || 'Alpha',
          marketType: 'Spot',
          direction: 'LONG',
          entryPrice: call.entryPrice,
          currentPrice: call.entryPrice,
          stopLoss: call.stopLossPrice,
          tp1: call.goalPrice,
          tp2: call.stretchGoalPrice,
          riskReward: rr,
          timeframe: call.horizon,
          confidence: call.probabilityScore,
          signalId: call.announcementRef || `ALPHA-${call.symbol}`,
          triggerSource: 'alpha_radar_engine',
        });
      }
    }

    return { inserted: rowsToInsert.length };
  } catch (err) {
    console.warn('persistAlphaLongRadarCalls failed:', err);
    return { inserted: 0 };
  }
}

export async function persistAlphaForecastSnapshots(
  analysis: AlphaPredictionAnalysis,
  force = false
): Promise<void> {
  if (!analysis || !analysis.token || !analysis.forecasts?.length) return;
  const quoteUnit = analysis.token.pairSymbol.endsWith('USDC') ? 'USDC' : 'USDT';
  await persistMultiHorizonSnapshots(
    {
      asset: {
        symbol: analysis.token.symbol.toUpperCase(),
        primaryPair: `${analysis.token.symbol.toUpperCase()}/${quoteUnit} · ${analysis.token.venue} [${analysis.token.pairSymbol}]`,
      },
      timeframe: analysis.timeframe,
      forecasts: analysis.forecasts,
      signal: { label: analysis.signal.label, score: analysis.signal.score },
    },
    force,
    'alpha'
  );
}

// ---------------------------------------------------------------------------
// Closed-Loop ML Calibration (Platt Logistic Scaling + Adaptive Pillar Weights)
// ---------------------------------------------------------------------------

export const CURRENT_ENGINE_VERSION = 'v3.8.05';

let cachedMlCalibration: MlCalibrationSnapshot = {
  engineVersion: CURRENT_ENGINE_VERSION,
  adaptiveWeights: { ...DEFAULT_SIGNAL_WEIGHTS },
  plattSlope: 1.0,
  plattIntercept: 0.0,
  horizonWinPriors: {},
  perHorizonPlatt: {},
  sampleCount: 0,
  goalHitRatePct: null,
  directionalAccPct: null,
  regimeAccuracy: {},
  isotonicBins: [],
  horizonModelWeights: {},
  calibrationNotes: 'Default baseline weights awaiting closed-loop grading batch.',
  updatedAt: new Date().toISOString(),
};

let cachedStockMlCalibration: MlCalibrationSnapshot = {
  engineVersion: CURRENT_ENGINE_VERSION,
  adaptiveWeights: { ...DEFAULT_SIGNAL_WEIGHTS },
  plattSlope: 1.0,
  plattIntercept: 0.0,
  horizonWinPriors: {},
  perHorizonPlatt: {},
  sampleCount: 0,
  goalHitRatePct: null,
  directionalAccPct: null,
  regimeAccuracy: {},
  isotonicBins: [],
  horizonModelWeights: {},
  calibrationNotes: 'Stock equity model weights awaiting closed-loop grading batch.',
  updatedAt: new Date().toISOString(),
};

let cachedAlphaMlCalibration: MlCalibrationSnapshot = {
  engineVersion: CURRENT_ENGINE_VERSION,
  adaptiveWeights: { ...DEFAULT_SIGNAL_WEIGHTS },
  plattSlope: 1.0,
  plattIntercept: 0.0,
  horizonWinPriors: {},
  perHorizonPlatt: {},
  sampleCount: 0,
  goalHitRatePct: null,
  directionalAccPct: null,
  regimeAccuracy: {},
  thompsonSegments: {},
  isotonicBins: [],
  horizonModelWeights: {},
  contextualBanditWeights: [0.05, 0.35, 0.28, 0.42, 0.18, 0.25],
  calibrationNotes: 'Alpha token long-momentum calibration awaiting closed-loop grading batch.',
  updatedAt: new Date().toISOString(),
};

const ALPHA_THOMPSON_STORAGE_KEY = 'alpha_thompson_segments';
const ML_EXT_KEY_SUFFIX = '_ml_ext';

function hashStringSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function sampleGamma(shape: number, rng: () => number): number {
  if (shape < 1) {
    const u = Math.max(1e-9, rng());
    return sampleGamma(shape + 1, rng) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (let iter = 0; iter < 64; iter++) {
    const z = sampleStandardNormal(rng);
    const v = Math.pow(1 + c * z, 3);
    if (v <= 0) continue;
    const u = Math.max(1e-9, rng());
    if (u < 1 - 0.0331 * Math.pow(z, 4)) return d * v;
    if (Math.log(u) < 0.5 * z * z + d * (1 - v + Math.log(v))) return d * v;
  }
  return Math.max(0.1, shape);
}

export function sampleBetaPosterior(alpha: number, beta: number, seed: number): number {
  const a = Math.max(0.5, alpha);
  const b = Math.max(0.5, beta);
  const rng = createMulberry32(seed);
  const gA = sampleGamma(a, rng);
  const gB = sampleGamma(b, rng);
  const denom = gA + gB;
  return denom > 0 ? Math.max(0.02, Math.min(0.98, gA / denom)) : 0.5;
}

export interface AlphaThompsonObservationInput {
  venue?: string;
  regime: 'trending' | 'neutral' | 'ranging';
  win: number;
  goalHit: number;
}

export function computeAlphaThompsonPosteriors(
  observations: AlphaThompsonObservationInput[],
  epochBucket = Math.floor(Date.now() / 900_000)
): Record<string, AlphaThompsonSegmentPosterior> {
  const PRIOR_ALPHA = 3.0;
  const PRIOR_BETA = 3.0;

  const defs: Array<{ key: string; label: string; segmentType: 'venue' | 'regime' }> = [
    { key: 'venue:Binance Alpha', label: 'Binance Alpha', segmentType: 'venue' },
    { key: 'venue:Bybit Alpha', label: 'Bybit Alpha', segmentType: 'venue' },
    { key: 'regime:trending', label: 'Trending Regime', segmentType: 'regime' },
    { key: 'regime:neutral', label: 'Neutral Regime', segmentType: 'regime' },
    { key: 'regime:ranging', label: 'Ranging Regime', segmentType: 'regime' },
  ];

  const acc = new Map<
    string,
    { label: string; segmentType: 'venue' | 'chain' | 'regime'; alpha: number; beta: number; count: number }
  >();
  for (const d of defs) {
    acc.set(d.key, {
      label: d.label,
      segmentType: d.segmentType,
      alpha: PRIOR_ALPHA,
      beta: PRIOR_BETA,
      count: 0,
    });
  }

  for (const obs of observations) {
    const reward = obs.goalHit ? 1.0 : obs.win ? 0.65 : 0.0;
    const keys = [`regime:${obs.regime}`];
    if (obs.venue === 'Binance Alpha' || obs.venue === 'Bybit Alpha') {
      keys.push(`venue:${obs.venue}`);
    }
    for (const k of keys) {
      const slot = acc.get(k);
      if (!slot) continue;
      slot.alpha += reward;
      slot.beta += 1 - reward;
      slot.count += 1;
    }
  }

  const out: Record<string, AlphaThompsonSegmentPosterior> = {};
  for (const [k, st] of acc.entries()) {
    const seed = hashStringSeed(`${k}:${epochBucket}`);
    const sampled = sampleBetaPosterior(st.alpha, st.beta, seed);
    const meanProb = st.alpha / (st.alpha + st.beta);
    const effective = st.count >= 4 ? sampled : meanProb * 0.65 + sampled * 0.35;
    out[k] = {
      key: k,
      label: st.label,
      segmentType: st.segmentType,
      alpha: Number(st.alpha.toFixed(2)),
      beta: Number(st.beta.toFixed(2)),
      sampleCount: st.count,
      posteriorMeanPct: Number((meanProb * 100).toFixed(1)),
      sampledScorePct: Number((effective * 100).toFixed(1)),
      confidenceMultiplier: Number(
        Math.max(0.88, Math.min(1.12, 0.9 + (effective - 0.5) * 0.36)).toFixed(3)
      ),
      priorTilt: Number(
        Math.max(-0.22, Math.min(0.22, (effective - 0.5) * 0.45)).toFixed(3)
      ),
    };
  }
  return out;
}

export function getCachedMlCalibration(): MlCalibrationSnapshot {
  return cachedMlCalibration;
}

export function getCachedStockMlCalibration(): MlCalibrationSnapshot {
  return cachedStockMlCalibration;
}

export function getCachedAlphaMlCalibration(): MlCalibrationSnapshot {
  return cachedAlphaMlCalibration;
}

function getCalibrationStorageKey(assetClass: AssetClass): string {
  if (assetClass === 'stock') return 'stock_global';
  if (assetClass === 'alpha') return 'alpha_global';
  return 'global';
}

function getFallbackCalibrationForClass(assetClass: AssetClass): MlCalibrationSnapshot {
  if (assetClass === 'stock') return cachedStockMlCalibration;
  if (assetClass === 'alpha') return cachedAlphaMlCalibration;
  return cachedMlCalibration;
}

function setCachedCalibrationForClass(assetClass: AssetClass, val: MlCalibrationSnapshot) {
  if (assetClass === 'stock') cachedStockMlCalibration = val;
  else if (assetClass === 'alpha') cachedAlphaMlCalibration = val;
  else cachedMlCalibration = val;
}

async function getMlCalibrationSnapshotByClass(assetClass: AssetClass): Promise<MlCalibrationSnapshot> {
  const key = getCalibrationStorageKey(assetClass);
  const extKey = `${key}${ML_EXT_KEY_SUFFIX}`;
  const fallback = getFallbackCalibrationForClass(assetClass);
  try {
    const [row, thompsonRow, extRow] = await Promise.all([
      db
        .select()
        .from(mlCalibrationState)
        .where(eq(mlCalibrationState.key, key))
        .limit(1)
        .then((r) => r[0]),
      assetClass === 'alpha'
        ? db
            .select()
            .from(mlCalibrationState)
            .where(eq(mlCalibrationState.key, ALPHA_THOMPSON_STORAGE_KEY))
            .limit(1)
            .then((r) => r[0])
        : Promise.resolve(undefined),
      db
        .select()
        .from(mlCalibrationState)
        .where(eq(mlCalibrationState.key, extKey))
        .limit(1)
        .then((r) => r[0]),
    ]);
    if (row) {
      const thompsonPayload = thompsonRow?.adaptiveWeights as
        | { segments?: Record<string, AlphaThompsonSegmentPosterior> }
        | undefined;
      const extPayload = extRow?.adaptiveWeights as
        | {
            isotonicBins?: IsotonicBin[];
            horizonModelWeights?: Record<string, Record<string, number>>;
            contextualBanditWeights?: number[];
          }
        | undefined;
      const parsed: MlCalibrationSnapshot = {
        engineVersion: row.engineVersion,
        adaptiveWeights: (row.adaptiveWeights as SignalWeights) || DEFAULT_SIGNAL_WEIGHTS,
        plattSlope: row.plattSlope,
        plattIntercept: row.plattIntercept,
        horizonWinPriors: (row.horizonWinPriors as Record<string, number>) || {},
        perHorizonPlatt:
          (row.perHorizonPlatt as Record<
            string,
            { slope: number; intercept: number; samples: number }
          >) || {},
        sampleCount: row.sampleCount,
        goalHitRatePct: row.goalHitRatePct,
        directionalAccPct: row.directionalAccPct,
        isotonicBins: extPayload?.isotonicBins ?? fallback.isotonicBins ?? [],
        horizonModelWeights: extPayload?.horizonModelWeights ?? fallback.horizonModelWeights ?? {},
        ...(assetClass === 'alpha'
          ? {
              thompsonSegments: thompsonPayload?.segments ?? fallback.thompsonSegments ?? {},
              contextualBanditWeights:
                extPayload?.contextualBanditWeights ?? fallback.contextualBanditWeights,
            }
          : {}),
        calibrationNotes: row.calibrationNotes,
        updatedAt: row.updatedAt.toISOString(),
      };
      setCachedCalibrationForClass(assetClass, parsed);
      return parsed;
    }
  } catch {
    // fallback to in-memory snapshot
  }
  return fallback;
}

export async function getMlCalibrationSnapshot(): Promise<MlCalibrationSnapshot> {
  return getMlCalibrationSnapshotByClass('crypto');
}

export async function getStockMlCalibrationSnapshot(): Promise<MlCalibrationSnapshot> {
  return getMlCalibrationSnapshotByClass('stock');
}

export async function getAlphaMlCalibrationSnapshot(): Promise<MlCalibrationSnapshot> {
  return getMlCalibrationSnapshotByClass('alpha');
}

async function recomputeClosedLoopCalibrationByClass(
  assetClass: AssetClass
): Promise<MlCalibrationSnapshot> {
  const key = getCalibrationStorageKey(assetClass);
  try {
    const [gradedCalls, gradedSnaps] = await Promise.all([
      db
        .select()
        .from(bullBearCalls)
        .where(and(isNotNull(bullBearCalls.gradedAt), eq(bullBearCalls.assetClass, assetClass)))
        .orderBy(desc(bullBearCalls.gradedAt))
        .limit(400),
      db
        .select()
        .from(forecastSnapshots)
        .where(and(isNotNull(forecastSnapshots.gradedAt), eq(forecastSnapshots.assetClass, assetClass)))
        .orderBy(desc(forecastSnapshots.gradedAt))
        .limit(400),
    ]);

    const samples: Array<{
      x: number;
      rawProb: number;
      win: number;
      goalHit: number;
      horizon: string;
      stopHit: number;
      regime: 'trending' | 'neutral' | 'ranging';
      venue?: string;
    }> = [];
    for (const c of gradedCalls) {
      const x = (c.probabilityScore - 50) / 18;
      const rawProb = Math.max(0.05, Math.min(0.95, c.probabilityScore / 100));
      const goalHit = c.goalHit ? 1 : 0;
      const win = c.goalHit || c.directionCorrect ? 1 : 0;
      const stopHit = c.stopHit ? 1 : 0;
      const regime: 'trending' | 'neutral' | 'ranging' =
        Math.abs(c.signalScore) >= 42 ? 'trending' : c.probabilityScore < 54 ? 'ranging' : 'neutral';
      const venue = assetClass === 'alpha' ? parseAlphaPairHint(c.pair || '').venue : undefined;
      samples.push({ x, rawProb, win, goalHit, horizon: c.horizon, stopHit, regime, venue });
    }
    for (const s of gradedSnaps) {
      const probEdge = Math.max(s.bullishProb, s.bearishProb);
      const x = (probEdge - 50) / 18;
      const rawProb = Math.max(0.05, Math.min(0.95, probEdge / 100));
      const goalHit = s.tp1Hit ? 1 : 0;
      const win = s.tp1Hit || s.directionCorrect ? 1 : 0;
      const stopHit = s.slHit ? 1 : 0;
      const regime: 'trending' | 'neutral' | 'ranging' =
        Math.abs(s.signalScore) >= 42 ? 'trending' : probEdge < 52 ? 'ranging' : 'neutral';
      const venue = assetClass === 'alpha' ? parseAlphaPairHint(s.pair || '').venue : undefined;
      samples.push({ x, rawProb, win, goalHit, horizon: s.horizon, stopHit, regime, venue });
    }

    if (samples.length < 12) {
      return await getMlCalibrationSnapshotByClass(assetClass);
    }

    const regimeBuckets: Record<'trending' | 'neutral' | 'ranging', { count: number; wins: number; goals: number }> = {
      trending: { count: 0, wins: 0, goals: 0 },
      neutral: { count: 0, wins: 0, goals: 0 },
      ranging: { count: 0, wins: 0, goals: 0 },
    };
    for (const sm of samples) {
      regimeBuckets[sm.regime].count++;
      regimeBuckets[sm.regime].wins += sm.win;
      regimeBuckets[sm.regime].goals += sm.goalHit;
    }
    const regimeAccuracy: MlCalibrationSnapshot['regimeAccuracy'] = {};
    for (const [regKey, st] of Object.entries(regimeBuckets)) {
      regimeAccuracy[regKey] = {
        gradedCount: st.count,
        accuracyPct: st.count > 0 ? Number(((st.wins / st.count) * 100).toFixed(1)) : null,
        goalHitRatePct: st.count > 0 ? Number(((st.goals / st.count) * 100).toFixed(1)) : null,
      };
    }

    let slope = 1.0;
    let intercept = 0.0;
    const lr = 0.08;
    const reg = 0.12;
    for (let ep = 0; ep < 45; ep++) {
      let gSlope = 0;
      let gInt = 0;
      for (const sm of samples) {
        const z = Math.max(-5, Math.min(5, slope * sm.x + intercept));
        const p = 1 / (1 + Math.exp(-z));
        const diff = p - sm.win;
        gSlope += diff * sm.x;
        gInt += diff;
      }
      slope -= lr * (gSlope / samples.length + reg * (slope - 1.0));
      intercept -= lr * (gInt / samples.length + reg * intercept);
      slope = Math.max(0.65, Math.min(1.35, slope));
      intercept = Math.max(-0.35, Math.min(0.35, intercept));
    }

    const totalGoals = samples.reduce((a, b) => a + b.goalHit, 0);
    const totalWins = samples.reduce((a, b) => a + b.win, 0);
    const totalStops = samples.reduce((a, b) => a + b.stopHit, 0);
    const goalHitRatePct = Number(((totalGoals / samples.length) * 100).toFixed(1));
    const directionalAccPct = Number(((totalWins / samples.length) * 100).toFixed(1));
    const stopRatePct = (totalStops / samples.length) * 100;

    const hGroups = new Map<string, Array<{ x: number; win: number; stopHit: number }>>();
    for (const sm of samples) {
      const list = hGroups.get(sm.horizon) ?? [];
      list.push({ x: sm.x, win: sm.win, stopHit: sm.stopHit });
      hGroups.set(sm.horizon, list);
    }
    const horizonWinPriors: Record<string, number> = {};
    const perHorizonPlatt: Record<string, { slope: number; intercept: number; samples: number }> = {};
    const horizonStatsForPruning: Record<string, { accPct: number; samples: number; stopRatePct: number }> = {};

    for (const [h, list] of hGroups.entries()) {
      const wins = list.reduce((a, b) => a + b.win, 0);
      const stops = list.reduce((a, b) => a + b.stopHit, 0);
      const accPct = Number(((wins / list.length) * 100).toFixed(1));
      horizonWinPriors[h] = accPct;
      horizonStatsForPruning[h] = {
        accPct,
        samples: list.length,
        stopRatePct: Number(((stops / list.length) * 100).toFixed(1)),
      };

      if (list.length >= 10) {
        let hSlope = slope;
        let hInt = intercept;
        const hLr = 0.07;
        const hReg = 0.18;
        for (let ep = 0; ep < 40; ep++) {
          let gS = 0;
          let gI = 0;
          for (const item of list) {
            const z = Math.max(-5, Math.min(5, hSlope * item.x + hInt));
            const p = 1 / (1 + Math.exp(-z));
            const diff = p - item.win;
            gS += diff * item.x;
            gI += diff;
          }
          hSlope -= hLr * (gS / list.length + hReg * (hSlope - slope));
          hInt -= hLr * (gI / list.length + hReg * (hInt - intercept));
          hSlope = Math.max(0.6, Math.min(1.4, hSlope));
          hInt = Math.max(-0.4, Math.min(0.4, hInt));
        }
        perHorizonPlatt[h] = {
          slope: Number(hSlope.toFixed(4)),
          intercept: Number(hInt.toFixed(4)),
          samples: list.length,
        };
      }
    }

    const isotonicBins = fitIsotonicCalibrationPava(
      samples.map((sm) => ({ predProb: sm.rawProb, outcome: sm.win }))
    );
    const horizonModelWeights = computeHorizonModelPrunedWeights(horizonStatsForPruning);

    let wTech = DEFAULT_SIGNAL_WEIGHTS.technical;
    let wStruct = DEFAULT_SIGNAL_WEIGHTS.structure;
    let wForecast = DEFAULT_SIGNAL_WEIGHTS.forecast;
    let wDeriv = DEFAULT_SIGNAL_WEIGHTS.derivatives;
    let wVol = DEFAULT_SIGNAL_WEIGHTS.volume;
    const wSent = DEFAULT_SIGNAL_WEIGHTS.sentiment;

    if (directionalAccPct >= 62) {
      wForecast = 29;
      wStruct = 22;
      wTech = 21;
      wDeriv = 14;
      wVol = 9;
    } else if (stopRatePct >= 28) {
      wStruct = 25;
      wDeriv = 18;
      wForecast = 23;
      wTech = 20;
      wVol = 9;
    }

    const totalW = wTech + wStruct + wForecast + wDeriv + wVol + wSent;
    const adaptiveWeights: SignalWeights = {
      technical: Math.round((wTech / totalW) * 100),
      structure: Math.round((wStruct / totalW) * 100),
      forecast: Math.round((wForecast / totalW) * 100),
      derivatives: Math.round((wDeriv / totalW) * 100),
      volume: Math.round((wVol / totalW) * 100),
      sentiment: 0,
    };
    adaptiveWeights.sentiment = Math.max(
      3,
      100 -
        (adaptiveWeights.technical +
          adaptiveWeights.structure +
          adaptiveWeights.forecast +
          adaptiveWeights.derivatives +
          adaptiveWeights.volume)
    );

    const perHorizonCount = Object.keys(perHorizonPlatt).length;
    const scopeLabel = assetClass === 'stock' ? 'Equities' : assetClass === 'alpha' ? 'Alpha' : 'Crypto';
    const calibrationNotes = `${CURRENT_ENGINE_VERSION} ${scopeLabel} closed-loop Platt + regime feedback fitted on ${samples.length} Cloud SQL outcomes (${perHorizonCount} per-horizon fits · Acc ${directionalAccPct}%, TP1 Goal Hit ${goalHitRatePct}%, Stop Rate ${stopRatePct.toFixed(1)}%).`;

    const now = new Date();
    const [existing] = await db
      .select({ id: mlCalibrationState.id })
      .from(mlCalibrationState)
      .where(eq(mlCalibrationState.key, key))
      .limit(1);

    if (existing) {
      await db
        .update(mlCalibrationState)
        .set({
          engineVersion: CURRENT_ENGINE_VERSION,
          adaptiveWeights,
          plattSlope: Number(slope.toFixed(4)),
          plattIntercept: Number(intercept.toFixed(4)),
          horizonWinPriors,
          perHorizonPlatt,
          sampleCount: samples.length,
          goalHitRatePct,
          directionalAccPct,
          calibrationNotes,
          updatedAt: now,
        })
        .where(eq(mlCalibrationState.id, existing.id));
    } else {
      await db.insert(mlCalibrationState).values({
        key,
        engineVersion: CURRENT_ENGINE_VERSION,
        adaptiveWeights,
        plattSlope: Number(slope.toFixed(4)),
        plattIntercept: Number(intercept.toFixed(4)),
        horizonWinPriors,
        perHorizonPlatt,
        sampleCount: samples.length,
        goalHitRatePct,
        directionalAccPct,
        calibrationNotes,
        updatedAt: now,
      });
    }

    let thompsonSegments: Record<string, AlphaThompsonSegmentPosterior> | undefined;
    let contextualBanditWeights: number[] | undefined;
    if (assetClass === 'alpha') {
      thompsonSegments = computeAlphaThompsonPosteriors(
        samples.map((s) => ({
          venue: s.venue,
          regime: s.regime,
          win: s.win,
          goalHit: s.goalHit,
        }))
      );
      contextualBanditWeights = computeAlphaContextualBanditWeights(
        samples.map((s) => ({
          btcTrend: s.regime === 'trending' ? 0.5 : s.regime === 'ranging' ? -0.35 : 0,
          win: s.win,
          goalHit: s.goalHit,
        }))
      );
      const [existingThompson] = await db
        .select({ id: mlCalibrationState.id })
        .from(mlCalibrationState)
        .where(eq(mlCalibrationState.key, ALPHA_THOMPSON_STORAGE_KEY))
        .limit(1);
      if (existingThompson) {
        await db
          .update(mlCalibrationState)
          .set({
            engineVersion: CURRENT_ENGINE_VERSION,
            adaptiveWeights: { segments: thompsonSegments },
            horizonWinPriors,
            sampleCount: samples.length,
            goalHitRatePct,
            directionalAccPct,
            calibrationNotes: `Alpha per-venue & per-regime Thompson-Sampling posteriors (${samples.length} samples).`,
            updatedAt: now,
          })
          .where(eq(mlCalibrationState.id, existingThompson.id));
      } else {
        await db.insert(mlCalibrationState).values({
          key: ALPHA_THOMPSON_STORAGE_KEY,
          engineVersion: CURRENT_ENGINE_VERSION,
          adaptiveWeights: { segments: thompsonSegments },
          plattSlope: Number(slope.toFixed(4)),
          plattIntercept: Number(intercept.toFixed(4)),
          horizonWinPriors,
          perHorizonPlatt,
          sampleCount: samples.length,
          goalHitRatePct,
          directionalAccPct,
          calibrationNotes: `Alpha per-venue & per-regime Thompson-Sampling posteriors (${samples.length} samples).`,
          updatedAt: now,
        });
      }
    }

    const extKey = `${key}${ML_EXT_KEY_SUFFIX}`;
    const extPayload = {
      isotonicBins,
      horizonModelWeights,
      ...(contextualBanditWeights ? { contextualBanditWeights } : {}),
    };
    const [existingExt] = await db
      .select({ id: mlCalibrationState.id })
      .from(mlCalibrationState)
      .where(eq(mlCalibrationState.key, extKey))
      .limit(1);
    if (existingExt) {
      await db
        .update(mlCalibrationState)
        .set({
          engineVersion: CURRENT_ENGINE_VERSION,
          adaptiveWeights: extPayload,
          horizonWinPriors,
          sampleCount: samples.length,
          goalHitRatePct,
          directionalAccPct,
          calibrationNotes: `Extended ML Isotonic PAVA (${isotonicBins.length} bins) & per-horizon weights (${samples.length} samples).`,
          updatedAt: now,
        })
        .where(eq(mlCalibrationState.id, existingExt.id));
    } else {
      await db.insert(mlCalibrationState).values({
        key: extKey,
        engineVersion: CURRENT_ENGINE_VERSION,
        adaptiveWeights: extPayload,
        plattSlope: Number(slope.toFixed(4)),
        plattIntercept: Number(intercept.toFixed(4)),
        horizonWinPriors,
        perHorizonPlatt,
        sampleCount: samples.length,
        goalHitRatePct,
        directionalAccPct,
        calibrationNotes: `Extended ML Isotonic PAVA (${isotonicBins.length} bins) & per-horizon weights (${samples.length} samples).`,
        updatedAt: now,
      });
    }

    const result: MlCalibrationSnapshot = {
      engineVersion: CURRENT_ENGINE_VERSION,
      adaptiveWeights,
      plattSlope: Number(slope.toFixed(4)),
      plattIntercept: Number(intercept.toFixed(4)),
      horizonWinPriors,
      perHorizonPlatt,
      sampleCount: samples.length,
      goalHitRatePct,
      directionalAccPct,
      regimeAccuracy,
      isotonicBins,
      horizonModelWeights,
      ...(thompsonSegments ? { thompsonSegments } : {}),
      ...(contextualBanditWeights ? { contextualBanditWeights } : {}),
      calibrationNotes,
      updatedAt: now.toISOString(),
    };
    setCachedCalibrationForClass(assetClass, result);
    return result;
  } catch {
    return getFallbackCalibrationForClass(assetClass);
  }
}

export async function recomputeClosedLoopCalibration(): Promise<MlCalibrationSnapshot> {
  return recomputeClosedLoopCalibrationByClass('crypto');
}

export async function recomputeStockClosedLoopCalibration(): Promise<MlCalibrationSnapshot> {
  return recomputeClosedLoopCalibrationByClass('stock');
}

export async function recomputeAlphaClosedLoopCalibration(): Promise<MlCalibrationSnapshot> {
  return recomputeClosedLoopCalibrationByClass('alpha');
}

// ---------------------------------------------------------------------------
// App Version Log & Persistent Upgrade Roadmap Notes
// ---------------------------------------------------------------------------

const DEFAULT_VERSION_SEED = [
  {
    versionTag: 'v3.7.0',
    title:
      'Multi-Person Authorized Signatories, Live Signature Pad & Round Qubrix Verified Logo Seal',
    category: 'UI & Reports',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Any authorized officer can sign invoices & official letters with handwritten PNG capture and circular Qubrix Quantum-Q Verified Seal across UI, PDF & DOCX',
    notes:
      'Added Authorized Signatories roster (Signatories & Seals sub-menu) supporting multiple officers with Department, Email, Auth Code & drawn/uploaded PNG signatures; added inline per-invoice Authorizer selector & Signature Canvas inside Billing Invoices; stamped circular double-ring Qubrix Verified Official Seal across all Official Letters, Letterhead Pads & Invoices in browser preview, jsPDF, and OOXML Word (.docx) files.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.6.0',
    title:
      'Corporate Letterhead Studio, Appointment/Internship Letter Writer & Upgraded Billing Invoices',
    category: 'UI & Reports',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Full A4 Letterhead Pad Designer, 7 1-click official letter templates & dual PDF + Word (.docx) corporate export',
    notes:
      'Built Corporate Letterhead Studio with customizable header layouts (Executive Slate Band, Editorial Split, Classic Centered), accent palettes & emblem styles; created 1-click templates for Appointment Letters, Internship Letters, Offers, Experience Certificates, Relieving Letters, Notices & Custom Correspondence with HR Directory auto-fill and instant PDF + Word (.docx) generation.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.5.0',
    title: 'Workplace Employee Chat Channels, Direct Messages & Member Questionnaires Suite',
    category: 'BOS & HRM',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Real-time internal team messaging channels & structured member questionnaires with live analytics aggregation',
    notes:
      'Launched Workplace Team Chat supporting #announcements, #quant-research, #ops-support channels & direct messages; added interactive Member Questionnaires builder with rating, single-choice, multi-choice, boolean & text questions, required-field validation, and Admin analytics summaries.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.4.5',
    title: 'HRM Attendance Clock-In/Out Ledger & Payroll Compensation Runs',
    category: 'BOS & HRM',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Live employee shift clock-in/clock-out tracking & draft/approved/paid payroll compensation runs',
    notes:
      'Implemented live HRM Attendance clock-in/clock-out shift ledger (Remote, Hybrid, On-Site) and monthly Payroll Compensation Runs computing Net Pay (Base + Bonus - Deductions) with approval & payment status workflows inside the HRM Workspace.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.4.0',
    title: 'Business Operating System (BOS) & Human Resource Management (HRM) Workspace',
    category: 'BOS & HRM',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Unified OKRs, KPIs, SOP Playbooks, Employee Directory, Attendance, Leave Requests & Payroll inside sidebar sub-menus',
    notes:
      'Built complete Business Operating System (Company OKRs & key-result progress, KPI Scorecard, Operations SOP Hub) and Human Resource Management suite (Employee Directory linked to Letterhead Writer, Attendance clock-ins, Leave approvals, Monthly Payroll slips, and Onboarding checklists).',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.3.0',
    title: 'Standalone Webapp PWA Auth Sync & Zero-Downtime Cloud SQL Auto-Retry Pool',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Eliminated standalone PWA auth token lockouts & transient Cloud SQL cold-start connection drops',
    notes:
      'Upgraded Firebase RS256 JWT verification & standalone Webapp token hydration; hardened Cloud SQL pg-pool with transient error recovery, automatic retry backoff during instance wake-ups, and clean health readiness endpoints.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.2.5',
    title: 'Active Session Device Manager, Force Sign-Out, Role Matrix & Legal/FAQ CMS',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Live device session inspection with remote force sign-out, dynamic role permission matrix & editable Legal/FAQ docs',
    notes:
      'Shipped Admin Security & CMS hub tracking active user device sessions with 1-click session revocation (/api/admin/sessions/:id/revoke), configurable Member/Support/AppTester role capability toggles, and live Terms, Privacy, Disclaimer, and FAQ CMS publishing.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.2.0',
    title: 'Mandatory Per-Account Scrypt Security Password & Real-Time Admin Role Synchronization',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Individual per-user scrypt password protection + live Admin toggling across Member, Support, AppTester & Admin roles',
    notes:
      'Replaced shared site access gate with mandatory per-user scrypt-hashed personal security passwords & HMAC device-fingerprinted verification; upgraded Admin Members tab for instant role toggling and Admin security password resets across all accounts.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.1.0',
    title: 'Role-Scoped Sidebar Navigation Architecture & Collapsible Workspace Sub-Menus',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Clean separation of Trading, BOS, HRM, Documents, Help & Admin workspaces with sidebar-only sub-menus',
    notes:
      'Separated Admin Control from Member/Staff workflows into role-scoped collapsible sidebar groups and nested sidebar sub-menus so pages stay uncluttered with instant keyboard/touch navigation.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.0.9',
    title: 'Agency Partner Directory, Tiered Commissions & Payout Statement Ledger',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Automated referral tracking, 4-tier agency commission models & monthly USDC/Bank/Wise payout statements',
    notes:
      'Built Admin Agencies & Payouts portal supporting agency onboarding, custom referral invite & coupon links, Gross/Net/Hybrid/Tiered Volume commission models, and monthly payout statement approval & settlement tracking.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.0.8',
    title: 'Multi-Exchange & Broker Portfolio Sync (Binance, Bybit & Alpaca Encrypted Vault)',
    category: 'Trading Tools',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Live AES-256-GCM encrypted read-only spot/margin/broker holdings & unrealized PnL tracking',
    notes:
      'Added encrypted read-only API key connections for Binance (Spot & Testnet), Bybit, and Alpaca Markets to pull live account equity, asset breakdown, and unrealized PnL directly inside Portfolio Sync.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.0.5',
    title: 'Automated Stripe / Web3 USDC Checkout & Multi-Channel Alert Delivery (Telegram, Discord, Push)',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Self-serve Stripe + Base/Arbitrum/ETH USDC verification + 24/7 Discord, Telegram & Web Push alert dispatch',
    notes:
      'Shipped Stripe Checkout webhook verification, on-chain EVM USDC receipt settlement verification, automated billing ledger invoices, and SSRF-safe Delivery Channels for Telegram Bot, Discord Webhooks, and VAPID Web Push alerts.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.0.0',
    title:
      'Stock Market & Equity Intelligence Suite: Split-Adjusted Feeds, Session-Aware ML, Fundamentals & Options Walls',
    category: 'ML & Quant',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      '+Session-Aware Equity Horizons, SPY & Sector ETF Beta Anchors, ATM Options IV & GEX Walls, Fundamentals & Binary Earnings Edge Gate',
    notes:
      'Launched full US Equities & ETFs intelligence terminal: live Yahoo Finance split/dividend-adjusted candles, US market session clock (Pre/Regular/After/Closed), Macro Pulse (SPY, QQQ, IWM, VIX, 10Y Yield, DXY), 11-Sector ETF Rotation Heatmap, live Options Flow (Put/Call ratio, ATM IV, 1D/7D Expected Move, Max Pain, Call/Put Walls), Fundamentals & Valuation grid, Earnings PEAD + binary event Edge Gate (<=2d), and separate stock_global closed-loop calibration & Stock Goal Accuracy scorecard.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.9.0',
    title:
      'Paper Trading Journal, 24/7 Email Alert Dispatch, Saved Screener Presets & Scheduled Market Digest',
    category: 'Trading Tools',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Live mark-to-market Paper Portfolio PnL, instant SMTP alert emails, persistent Explorer filter presets & automated retention cleanup',
    notes:
      'Added Cloud SQL-backed Paper Trading Journal (Long/Short simulated positions with live unrealized PnL, leverage, SL/TP, and realized win-rate tracking); wired 24/7 server-side Price Alert evaluation to dispatch branded SMTP emails when enabled; added Saved Multi-Factor Screener Presets in Live Explorer; added Daily/Weekly Market Digest member preferences + Admin digest trigger; added automated retention cleanup & searchable Admin Audit Trail.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.8.0',
    title:
      'SMTP Member Mailing System, Admin Analytics, Guided Onboarding Tour, Browser History Sync & On-Chain Whale Flows',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      '+AES-256-GCM Encrypted SMTP Mailer, Bulk Member Controls, Time-Travel Backtest Replay, H-Line Chart Alerts & On-Chain Netflows',
    notes:
      'Added full SMTP configuration + member broadcast/targeted campaigns with delivery audit logs; added Admin Usage & Revenue analytics, CSV member export, bulk package/suspension actions, and AI quota resets; created 6-step localStorage-persisted Onboarding Guided Tour; added browser-history URL hash Back/Forward/Home navigation switch; added On-Chain & Whale Flow metrics, Time-Travel Candle Replay, and One-Click Chart H-Line Alerts.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.7.0',
    title: 'Binance & Bybit Precision Suite: Historical Microstructure, VPVR Snapping, Edge Gate & Sweep Detection',
    category: 'ML & Quant',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      '+24h Taker/Whale/Basis ML Features, VPVR POC/VAH/VAL Snapping, No-Trade Chop Gate, Liquidation Sweep Reclaim & ETH/BTC Rotation',
    notes:
      'Replaced live-only training zeros with historical 24h Binance Futures Taker Buy/Sell Ratio, Binance Perp-Spot Basis Klines, Bybit Whale Account-Ratio, and backward VPVR POC distance; added ETH/BTC lead-lag rotation; built trailing Volume-by-Price (VPVR) POC/VAH/VAL TP1 & SL snapping; added Liquidation Magnet & Sweep-Reclaim detection; enforced Confidence/Chop Edge Gate to filter low-edge setups; added Regime-Specific Cloud SQL accuracy feedback strictly across Binance & Bybit feeds.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.6.0',
    title: 'Full Precision Quant Suite: Per-Horizon Platt, Regime Stacking & Purged CV',
    category: 'ML & Quant',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      '+Sharpe-Normalized Targets, Purged OOB CV, Regime-Gated Stacking, Cross-Venue Funding & Conformal SL Floor',
    notes:
      'Upgraded forecasting targets to volatility-normalized Sharpe returns; enforced purged + embargoed walk-forward OOB cross-validation; introduced CHOP-conditioned Regime-Gated Ensemble Stacking; added per-horizon closed-loop Platt logistic scaling persisted in Cloud SQL; integrated Binance & Bybit cross-venue funding consensus, BTC volume dominance tilt, idiosyncratic beta residual, and Conformal MAE-aware dynamic Stop-Loss buffer.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.5.0',
    title: 'Live @aggTrade Cumulative Volume Delta (CVD) & Anti-Spoofing L2 Book EMA',
    category: 'Data Feeds',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Separates real-time aggressive taker buying/selling absorption from passive L2 spoofing on top 20 pairs',
    notes:
      'Subscribed to Binance Futures @aggTrade WebSocket stream for top 20 liquid pairs to compute rolling 15m/1h USD CVD & price-vs-CVD absorption/distribution divergences, paired with time-weighted EMA L2 order-book imbalance smoothing.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.4.0',
    title: 'Closed-Loop ML & Microstructure Accuracy Suite',
    category: 'ML & Quant',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact: '+Yang-Zhang Vol, Triple-Barrier Meta-Labeler, Platt Calibration & Live Liquidations',
    notes:
      'Aligned historical Funding & Open-Interest time-series into ML training rows; added UTC session & 8h funding-clock cyclical features; replaced close-to-close vol with Yang-Zhang OHLC volatility; added exponential time-decay & CHOP regime sample weighting; trained direct Triple-Barrier Meta-Labeling logistic classifier; added live Binance Futures !forceOrder liquidation tape + L2 order-book micro-price slope; closed-loop Platt scaling & adaptive pillar weights tuned automatically from Cloud SQL graded outcomes.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.3.0',
    title: 'Qubrix Branded Institutional PDF Reports & Low-Opacity Watermark',
    category: 'UI & Reports',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact: 'Full vector Qubrix Quantum-Q cube logo, architectural masthead & 3-4% watermark',
    notes:
      'Upgraded Coin Research Note, Bull & Bear Radar Brief, Goal Hit Accuracy Audit, and AI Terminal Briefing PDFs with crisp vector emblems, dealing-range visual gauges, calibration outcome bars, and whisper-faint fill+stroke watermarks.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.2.0',
    title: 'Goal Hit & Accuracy Verification Menu (Cloud SQL Grader)',
    category: 'ML & Quant',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact: 'Live tracking of TP1 Goal Hits, Stretch TP2 Hits, Stops & Directional Accuracy',
    notes:
      'Persists Bull/Bear Radar setups and Multi-Horizon Forecast calls in Cloud SQL and continuously grades them against live market candles and WebSocket spot ticks.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.1.0',
    title: 'Zero-Token AI Cost-Saver & Per-Report AI Toggle',
    category: 'UI & Reports',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact: '0 AI tokens required for live charts, ML predictions, Bull/Bear Radar & PDF exports',
    notes:
      'Added global AI Engine ON/OFF switch plus per-download AI narrative toggle so 100% of quantitative math runs locally at zero LLM cost when disabled.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.9.2',
    title: 'Launch Coupons, Shareable Invite Links, Package Tiers & Firebase Auth Gate',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'high',
    accuracyImpact:
      'Full Free/Pro/VIP tier gating, promo coupon redemption on entry & invite-link onboarding flows',
    notes:
      'Implemented Google + Email/Password Firebase Auth gate with inline Coupon redemption, shareable Admin Invite Links with max-use & expiry controls, and Free/Pro/VIP subscription package pricing & quota management.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v2.9.1',
    title: 'SMTP Credentials Vault, Test Verification & Automated Welcome / Digest Mailer',
    category: 'Platform & Admin',
    status: 'shipped',
    impactPriority: 'critical',
    accuracyImpact:
      'Encrypted SMTP host config, live test verification, Auto-Welcome, Auto-Upgrade & Scheduled Market Digest emails',
    notes:
      'Built Admin Control -> Mail & SMTP settings panel with AES-256-GCM encrypted password storage, 1-click Verify & Send Test Email diagnostics, automated Welcome & Tier-Upgrade emails, and daily/weekly Market Digest dispatch.',
    isSystemRelease: true,
  },
  {
    versionTag: 'v3.8.06-plan',
    title: 'Future Plan: Public QR Verification Portal for Invoices & Official Letters',
    category: 'Documents & Security',
    status: 'planned',
    impactPriority: 'critical',
    accuracyImpact: 'Instant 1-scan authenticity verification by banks, universities & enterprise partners',
    notes:
      'Embed a tamper-evident QR code & SHA-256 verification hash inside every Invoice, Appointment Letter, and Internship Certificate PDF/DOCX. Scanning opens a public read-only /verify/:ref page displaying the issuer, Qubrix Verified Seal, authorized officer name, and document status without requiring login.',
    isSystemRelease: false,
  },
  {
    versionTag: 'v3.8.07-plan',
    title: 'Future Plan: WebAuthn Biometric Passkeys (TouchID / FaceID / Hardware Keys)',
    category: 'Platform & Admin',
    status: 'planned',
    impactPriority: 'high',
    accuracyImpact: 'Passwordless TouchID / FaceID / YubiKey step-up verification on top of active session controls',
    notes:
      'Layer hardware-backed WebAuthn passkeys alongside mandatory personal security passwords and existing Active Session Management for zero-friction biometric sign-in on PWA & mobile devices.',
    isSystemRelease: false,
  },
  {
    versionTag: 'v3.8.08-plan',
    title: 'Future Plan: Candidate E-Signature Acceptance Links for HR & Offer Letters',
    category: 'Documents & Security',
    status: 'planned',
    impactPriority: 'high',
    accuracyImpact: 'End-to-end digital counter-signing for Appointment, Offer & Internship Letters',
    notes:
      'Generate time-limited tokenized acceptance links from Letter Writer so prospective hires or interns can inspect their letter on Qubrix letterhead, draw their counter-signature on mobile or desktop, and lock a dual-signed PDF archive copy automatically.',
    isSystemRelease: false,
  },
  {
    versionTag: 'v3.8.09-idea',
    title: 'Future Plan: AI Quant Copilot & Visual No-Code Strategy Backtest Builder',
    category: 'ML & Quant',
    status: 'idea',
    impactPriority: 'high',
    accuracyImpact: 'Lets Pro/VIP traders build & walk-forward test custom SMC + VPVR + GEX playbooks',
    notes:
      'Provide a visual rule builder and natural-language Quant Copilot where members can combine SMC Order Blocks, CVD absorption, VPVR POC distance, and Equity Options Walls into custom strategies scored with Sharpe ratio, max drawdown, and purged out-of-sample equity curves.',
    isSystemRelease: false,
  },
  {
    versionTag: 'v3.8.10-idea',
    title: 'Future Plan: Automated Payslip PDF Packets & Annual Compliance Tax Exports',
    category: 'BOS & HRM',
    status: 'idea',
    impactPriority: 'medium',
    accuracyImpact: 'Auto-calculated prorated attendance adjustments, letterhead PDF payslips & tax packets',
    notes:
      'Extend the live HRM Attendance & Payroll Ledger to automatically prorate overtime and unpaid leave deductions, batch-export verified company-letterhead PDF payslips with authorized finance signatures, and compile annual compliance tax summary packets.',
    isSystemRelease: false,
  },
  {
    versionTag: 'v3.9.01-idea',
    title: 'Future Plan: White-Label Custom Domains & Co-Branded Partner Seals',
    category: 'Platform & Admin',
    status: 'idea',
    impactPriority: 'medium',
    accuracyImpact: 'Custom CNAME portals & co-branded letterhead seals on top of the Agency Partner Ledger',
    notes:
      'Extend the live Agency Partners & Payouts portal so approved partners can attach custom domains, co-branded letterhead pads & round verified seals, and manage isolated client sub-portals under their agency ledger.',
    isSystemRelease: false,
  },
];

let versionSeeded = false;

export async function ensureSeededVersionNotes(): Promise<void> {
  if (versionSeeded) return;
  try {
    const existing = await db
      .select({ id: appVersionNotes.id, versionTag: appVersionNotes.versionTag })
      .from(appVersionNotes);
    if (existing.length === 0) {
      await db.insert(appVersionNotes).values(DEFAULT_VERSION_SEED);
      versionSeeded = true;
      return;
    }

    const byTag = new Map(existing.map((r) => [r.versionTag, r.id]));
    const promoteOrInsert = async (targetTag: string, legacyTag?: string) => {
      const seed = DEFAULT_VERSION_SEED.find((s) => s.versionTag === targetTag);
      if (!seed) return;
      if (byTag.has(targetTag)) return;
      const legacyId = legacyTag ? byTag.get(legacyTag) : undefined;
      if (legacyId !== undefined) {
        await db
          .update(appVersionNotes)
          .set({
            versionTag: seed.versionTag,
            title: seed.title,
            category: seed.category,
            status: seed.status,
            impactPriority: seed.impactPriority,
            accuracyImpact: seed.accuracyImpact,
            notes: seed.notes,
            isSystemRelease: seed.isSystemRelease,
            updatedAt: new Date(),
          })
          .where(eq(appVersionNotes.id, legacyId));
        if (legacyTag) byTag.delete(legacyTag);
        byTag.set(targetTag, legacyId);
      } else {
        const [inserted] = await db
          .insert(appVersionNotes)
          .values(seed)
          .returning({ id: appVersionNotes.id });
        if (inserted) byTag.set(targetTag, inserted.id);
      }
    };

    await promoteOrInsert('v2.5.0', 'v2.5.0-next');
    await promoteOrInsert('v2.6.0', 'v2.6.0-next');
    await promoteOrInsert('v2.7.0', 'v2.7.0-next');
    await promoteOrInsert('v2.8.0', 'v2.8.0-next');
    await promoteOrInsert('v2.9.0');
    await promoteOrInsert('v2.9.1', 'v2.9.1-launch');
    await promoteOrInsert('v2.9.2', 'v2.9.2-launch');
    await promoteOrInsert('v3.0.0');
    await promoteOrInsert('v3.0.5', 'v3.0.0-next');
    await promoteOrInsert('v3.0.8', 'v3.1.0-next');
    await promoteOrInsert('v3.0.9');
    await promoteOrInsert('v3.1.0');
    await promoteOrInsert('v3.2.0');
    await promoteOrInsert('v3.2.5');
    await promoteOrInsert('v3.3.0');
    await promoteOrInsert('v3.4.0');
    await promoteOrInsert('v3.4.5');
    await promoteOrInsert('v3.5.0');
    await promoteOrInsert('v3.6.0');
    await promoteOrInsert('v3.7.0');
    await promoteOrInsert('v3.8.05', 'v3.8.06-plan');
    await promoteOrInsert('v3.9.01-idea', 'v3.8.06-idea');
    await promoteOrInsert('v3.8.10-idea', 'v3.8.05-idea');
    await promoteOrInsert('v3.8.09-idea', 'v3.8.04-idea');
    await promoteOrInsert('v3.8.08-plan', 'v3.8.03-plan');
    await promoteOrInsert('v3.8.07-plan', 'v3.8.02-plan');
    await promoteOrInsert('v3.8.06-plan', 'v3.8.05-plan');
    versionSeeded = true;
  } catch {
    // ignore seed error
  }
}

function mapVersionRow(r: typeof appVersionNotes.$inferSelect): VersionNoteRecord {
  return {
    id: r.id,
    versionTag: r.versionTag,
    title: r.title,
    category: r.category,
    status: r.status,
    impactPriority: r.impactPriority,
    accuracyImpact: r.accuracyImpact,
    notes: r.notes,
    isSystemRelease: r.isSystemRelease,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function listVersionNotes(): Promise<VersionNoteRecord[]> {
  await ensureSeededVersionNotes();
  const rows = await db
    .select()
    .from(appVersionNotes)
    .orderBy(desc(appVersionNotes.createdAt), desc(appVersionNotes.id));
  const mapped = rows.map(mapVersionRow);
  return mapped.sort((a, b) => {
    const aShipped = a.status === 'shipped' ? 0 : 1;
    const bShipped = b.status === 'shipped' ? 0 : 1;
    if (aShipped !== bShipped) return aShipped - bShipped;
    const sa = parseSemverTag(a.versionTag);
    const sb = parseSemverTag(b.versionTag);
    if (sa && sb) {
      const cmp = aShipped === 0 ? compareSemverDesc(sa, sb) : compareSemverDesc(sb, sa);
      if (cmp !== 0) return cmp;
    }
    return b.id - a.id;
  });
}

export async function getVersionSummarySnapshot(): Promise<VersionSummaryMetrics> {
  const notes = await listVersionNotes();
  return computeVersionSummary(notes, CURRENT_ENGINE_VERSION);
}

export async function createVersionNote(input: {
  versionTag: string;
  title: string;
  category: string;
  status: string;
  impactPriority: string;
  accuracyImpact?: string;
  notes: string;
}): Promise<VersionNoteRecord> {
  await ensureSeededVersionNotes();
  const [inserted] = await db
    .insert(appVersionNotes)
    .values({
      versionTag: input.versionTag.trim() || 'v2.5.0-idea',
      title: input.title.trim(),
      category: input.category.trim() || 'User Idea',
      status: input.status.trim() || 'idea',
      impactPriority: input.impactPriority.trim() || 'high',
      accuracyImpact: (input.accuracyImpact || '').trim(),
      notes: input.notes.trim(),
      isSystemRelease: false,
    })
    .returning();
  return mapVersionRow(inserted);
}

export async function updateVersionNote(
  id: number,
  patch: Partial<{
    versionTag: string;
    title: string;
    category: string;
    status: string;
    impactPriority: string;
    accuracyImpact: string;
    notes: string;
  }>
): Promise<VersionNoteRecord | null> {
  const [updated] = await db
    .update(appVersionNotes)
    .set({
      ...(patch.versionTag !== undefined ? { versionTag: patch.versionTag.trim() } : {}),
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.category !== undefined ? { category: patch.category.trim() } : {}),
      ...(patch.status !== undefined ? { status: patch.status.trim() } : {}),
      ...(patch.impactPriority !== undefined ? { impactPriority: patch.impactPriority.trim() } : {}),
      ...(patch.accuracyImpact !== undefined ? { accuracyImpact: patch.accuracyImpact.trim() } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes.trim() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(appVersionNotes.id, id))
    .returning();
  return updated ? mapVersionRow(updated) : null;
}

export async function deleteVersionNote(id: number): Promise<boolean> {
  const [deleted] = await db
    .delete(appVersionNotes)
    .where(eq(appVersionNotes.id, id))
    .returning({ id: appVersionNotes.id });
  return Boolean(deleted);
}

// ---------------------------------------------------------------------------
// 7-Day Date-Based One-Line Tabulation Prediction Report
// ---------------------------------------------------------------------------

function toLocalDateStr(utcMs: number, tzOffsetMin: number): string {
  const shifted = new Date(utcMs - tzOffsetMin * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function formatMatrixDayLabel(offsetFromToday: number, dateStr: string): string {
  const [, mm, dd] = dateStr.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const shortDate = `${months[(mm || 1) - 1]} ${dd}`;
  if (offsetFromToday === 0) return `Today (${shortDate})`;
  if (offsetFromToday === 1) return `Yesterday (${shortDate})`;
  return `${offsetFromToday}D Ago (${shortDate})`;
}

export async function getDailyPredictionsMatrixReport(options?: {
  assetClass?: AssetClass;
  days?: number;
  allHistory?: boolean;
  fullExport?: boolean;
  tzOffsetMin?: number;
  symbol?: string;
  direction?: 'all' | 'bullish' | 'bearish';
  liveSpotMap?: Map<string, number>;
}): Promise<DailyPredictionMatrixReport> {
  const assetClass: AssetClass = options?.assetClass ?? 'crypto';
  const tzOffsetMin = Number.isFinite(options?.tzOffsetMin) ? Number(options?.tzOffsetMin) : 0;
  const cleanSym = options?.symbol?.trim().toUpperCase() || undefined;
  const dirFilter = options?.direction && options.direction !== 'all' ? options.direction : undefined;
  const spotMap = options?.liveSpotMap ?? new Map<string, number>();
  const fullExport = Boolean(options?.fullExport);

  const nowMs = Date.now();
  const todayStart = getLocalMidnightUtcMs(nowMs, tzOffsetMin);

  // Discover exact earliest available record across radar calls & forecast snapshots for this asset class
  const [minRadarRow, minSnapRow] = await Promise.all([
    db
      .select({ minDt: sql<Date | string | null>`MIN(${bullBearCalls.createdAt})` })
      .from(bullBearCalls)
      .where(
        cleanSym
          ? and(eq(bullBearCalls.assetClass, assetClass), eq(bullBearCalls.symbol, cleanSym))
          : eq(bullBearCalls.assetClass, assetClass)
      ),
    db
      .select({ minDt: sql<Date | string | null>`MIN(${forecastSnapshots.createdAt})` })
      .from(forecastSnapshots)
      .where(
        cleanSym
          ? and(eq(forecastSnapshots.assetClass, assetClass), eq(forecastSnapshots.symbol, cleanSym))
          : eq(forecastSnapshots.assetClass, assetClass)
      ),
  ]);

  const parseMinMs = (val: Date | string | null | undefined): number | null => {
    if (!val) return null;
    const ms = val instanceof Date ? val.getTime() : new Date(val).getTime();
    return Number.isFinite(ms) ? ms : null;
  };
  const minRadarMs = parseMinMs(minRadarRow[0]?.minDt);
  const minSnapMs = parseMinMs(minSnapRow[0]?.minDt);
  const earliestMs =
    minRadarMs != null && minSnapMs != null
      ? Math.min(minRadarMs, minSnapMs)
      : (minRadarMs ?? minSnapMs);

  const earliestDate = earliestMs != null ? toLocalDateStr(earliestMs, tzOffsetMin) : null;
  const availableDays =
    earliestMs != null
      ? Math.max(
          1,
          Math.floor((todayStart - getLocalMidnightUtcMs(earliestMs, tzOffsetMin)) / DAY_MS) + 1
        )
      : 0;

  const requestedDays = options?.allHistory
    ? Math.max(2, Math.min(120, availableDays || 30))
    : Math.max(2, Math.min(120, Math.round(options?.days ?? 7)));
  const days = requestedDays;
  const windowStart = new Date(todayStart - (days - 1) * DAY_MS);

  const dateBuckets: Array<{ date: string; label: string; startMs: number; endMs: number }> = [];
  for (let i = 0; i < days; i++) {
    const startMs = todayStart - i * DAY_MS;
    const endMs = startMs + DAY_MS;
    const dateStr = toLocalDateStr(startMs, tzOffsetMin);
    dateBuckets.push({
      date: dateStr,
      label: formatMatrixDayLabel(i, dateStr),
      startMs,
      endMs,
    });
  }

  const radarConds = [eq(bullBearCalls.assetClass, assetClass), gte(bullBearCalls.createdAt, windowStart)];
  if (cleanSym) radarConds.push(eq(bullBearCalls.symbol, cleanSym));

  const snapConds = [
    eq(forecastSnapshots.assetClass, assetClass),
    gte(forecastSnapshots.createdAt, windowStart),
    or(
      eq(forecastSnapshots.priceIdeaBias, 'Long'),
      eq(forecastSnapshots.priceIdeaBias, 'Short'),
      sql`ABS(${forecastSnapshots.signalScore}) >= 10`
    )!,
  ];
  if (cleanSym) snapConds.push(eq(forecastSnapshots.symbol, cleanSym));

  const [radarRows, snapRows] = await Promise.all([
    db
      .select()
      .from(bullBearCalls)
      .where(and(...radarConds))
      .orderBy(desc(bullBearCalls.createdAt))
      .limit(30000),
    db
      .select({
        id: forecastSnapshots.id,
        symbol: forecastSnapshots.symbol,
        pair: forecastSnapshots.pair,
        horizon: forecastSnapshots.horizon,
        currentPrice: forecastSnapshots.currentPrice,
        predictedPrice: forecastSnapshots.predictedPrice,
        bullishTarget: forecastSnapshots.bullishTarget,
        bearishTarget: forecastSnapshots.bearishTarget,
        expectedChangePct: forecastSnapshots.expectedChangePct,
        bullishProb: forecastSnapshots.bullishProb,
        bearishProb: forecastSnapshots.bearishProb,
        signalLabel: forecastSnapshots.signalLabel,
        signalScore: forecastSnapshots.signalScore,
        priceIdeaBias: forecastSnapshots.priceIdeaBias,
        stopLoss: forecastSnapshots.stopLoss,
        takeProfit1: forecastSnapshots.takeProfit1,
        takeProfit2: forecastSnapshots.takeProfit2,
        targetTimestamp: forecastSnapshots.targetTimestamp,
        actualPrice: forecastSnapshots.actualPrice,
        absErrorPct: forecastSnapshots.absErrorPct,
        directionCorrect: forecastSnapshots.directionCorrect,
        tp1Hit: forecastSnapshots.tp1Hit,
        tp2Hit: forecastSnapshots.tp2Hit,
        slHit: forecastSnapshots.slHit,
        hitPrice: forecastSnapshots.hitPrice,
        returnPct: forecastSnapshots.returnPct,
        highestStatus: forecastSnapshots.highestStatus,
        gradedAt: forecastSnapshots.gradedAt,
        createdAt: forecastSnapshots.createdAt,
      })
      .from(forecastSnapshots)
      .where(and(...snapConds))
      .orderBy(desc(forecastSnapshots.createdAt))
      .limit(60000),
  ]);

  const ledger: BullBearCallRecord[] = [];

  for (const r of radarRows) {
    const dir: 'bullish' | 'bearish' = r.direction === 'bearish' ? 'bearish' : 'bullish';
    if (dirFilter && dir !== dirFilter) continue;
    if (
      !meetsMinProfitThreshold({
        entryPrice: r.entryPrice,
        tp1: r.goalPrice,
        expectedChangePct: r.expectedChangePct,
        direction: dir,
      })
    ) {
      continue;
    }
    const status = r.status as BullBearGoalStatus;
    const livePrice = spotMap.get(r.symbol) ?? null;
    const isPending = status === 'PENDING';
    const settledPrice = isPending ? null : (r.settledPrice ?? null);
    const returnPct = isPending
      ? null
      : (r.returnPct ??
          (settledPrice != null
            ? calculateLockedCallReturnPct(r.entryPrice, settledPrice, dir)
            : null));
    const progressToGoalPct = resolveProgressToGoalPct(
      r.entryPrice,
      r.goalPrice,
      livePrice,
      dir,
      status
    );
    ledger.push({
      id: `radar-${r.id}`,
      source: 'radar',
      symbol: r.symbol,
      pair: r.pair,
      direction: dir,
      horizon: r.horizon,
      probabilityScore: Number(r.probabilityScore.toFixed(1)),
      signalLabel: r.signalLabel,
      signalScore: Number(r.signalScore.toFixed(1)),
      reasons: Array.isArray(r.reasons) ? (r.reasons as string[]) : [],
      entryPrice: r.entryPrice,
      goalPrice: r.goalPrice,
      stretchGoalPrice: r.stretchGoalPrice,
      stopLossPrice: r.stopLossPrice,
      expectedChangePct: Number(r.expectedChangePct.toFixed(2)),
      status,
      goalHit: r.goalHit ?? null,
      stretchGoalHit: r.stretchGoalHit ?? null,
      stopHit: r.stopHit ?? null,
      directionCorrect: r.directionCorrect ?? null,
      settledPrice,
      livePrice,
      peakPrice: r.peakPrice ?? null,
      returnPct,
      absErrorPct: null,
      progressToGoalPct,
      announcementRef: r.announcementRef || buildAnnouncementRef(r.symbol, r.createdAt, `R${r.id}`),
      achievedAt: r.achievedAt ? r.achievedAt.toISOString() : null,
      targetTimestamp: r.targetTimestamp.toISOString(),
      gradedAt: r.gradedAt ? r.gradedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    });
  }

  for (const r of snapRows) {
    if (!(r.priceIdeaBias === 'Long' || r.priceIdeaBias === 'Short' || Math.abs(r.signalScore) >= 10)) {
      continue;
    }
    const dir: 'bullish' | 'bearish' =
      r.priceIdeaBias === 'Short' || (r.priceIdeaBias !== 'Long' && r.predictedPrice < r.currentPrice)
        ? 'bearish'
        : 'bullish';
    if (dirFilter && dir !== dirFilter) continue;

    const goalPrice =
      dir === 'bullish'
        ? r.takeProfit1 != null && r.takeProfit1 > r.currentPrice
          ? r.takeProfit1
          : r.predictedPrice > r.currentPrice
            ? r.predictedPrice
            : r.bullishTarget
        : r.takeProfit1 != null && r.takeProfit1 < r.currentPrice
          ? r.takeProfit1
          : r.predictedPrice < r.currentPrice
            ? r.predictedPrice
            : r.bearishTarget;
    if (
      !meetsMinProfitThreshold({
        entryPrice: r.currentPrice,
        tp1: goalPrice,
        expectedChangePct: r.expectedChangePct,
        direction: dir,
      })
    ) {
      continue;
    }
    const stretchGoalPrice =
      dir === 'bullish'
        ? r.takeProfit2 != null && r.takeProfit2 > goalPrice
          ? r.takeProfit2
          : r.bullishTarget
        : r.takeProfit2 != null && r.takeProfit2 < goalPrice
          ? r.takeProfit2
          : r.bearishTarget;
    const stopLossPrice =
      dir === 'bullish'
        ? r.stopLoss != null && r.stopLoss < r.currentPrice
          ? r.stopLoss
          : r.bearishTarget
        : r.stopLoss != null && r.stopLoss > r.currentPrice
          ? r.stopLoss
          : r.bullishTarget;

    const isGraded = r.gradedAt != null && r.actualPrice != null;
    let status: BullBearGoalStatus = 'PENDING';
    if (isGraded) {
      if (r.tp2Hit === true || r.highestStatus === 'STRETCH_GOAL_HIT') status = 'STRETCH_GOAL_HIT';
      else if (r.tp1Hit === true || r.highestStatus === 'GOAL_HIT') status = 'GOAL_HIT';
      else if (r.slHit === true || r.highestStatus === 'STOP_HIT') status = 'STOP_HIT';
      else if (r.directionCorrect === true || r.highestStatus === 'DIR_CORRECT') status = 'DIR_CORRECT';
      else status = 'MISSED';
    }

    const livePrice = spotMap.get(r.symbol) ?? null;
    const settledPrice =
      status === 'PENDING'
        ? null
        : (r.hitPrice != null && r.hitPrice > 0
            ? r.hitPrice
            : status === 'STRETCH_GOAL_HIT'
              ? stretchGoalPrice
              : status === 'GOAL_HIT'
                ? goalPrice
                : status === 'STOP_HIT'
                  ? stopLossPrice
                  : r.actualPrice!);
    const returnPct =
      status === 'PENDING'
        ? null
        : (r.returnPct ??
            (settledPrice != null
              ? calculateLockedCallReturnPct(r.currentPrice, settledPrice, dir)
              : null));
    const progressToGoalPct = resolveProgressToGoalPct(
      r.currentPrice,
      goalPrice,
      livePrice,
      dir,
      status
    );
    const prob = Math.round(
      Math.max(r.bullishProb, r.bearishProb, Math.min(95, 50 + Math.abs(r.signalScore) * 0.45))
    );

    ledger.push({
      id: `forecast-${r.id}`,
      source: 'forecast',
      symbol: r.symbol,
      pair: r.pair,
      direction: dir,
      horizon: r.horizon,
      probabilityScore: prob,
      signalLabel: r.signalLabel,
      signalScore: Number(r.signalScore.toFixed(1)),
      reasons: [`${r.horizon} ML Target ${r.expectedChangePct >= 0 ? '+' : ''}${r.expectedChangePct.toFixed(2)}%`],
      entryPrice: r.currentPrice,
      goalPrice,
      stretchGoalPrice,
      stopLossPrice,
      expectedChangePct: Number(r.expectedChangePct.toFixed(2)),
      status,
      goalHit: status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT' ? true : (r.tp1Hit ?? null),
      stretchGoalHit: status === 'STRETCH_GOAL_HIT' ? true : (r.tp2Hit ?? null),
      stopHit: status === 'STOP_HIT' ? true : (r.slHit ?? null),
      directionCorrect: r.directionCorrect ?? null,
      settledPrice,
      livePrice,
      peakPrice: null,
      returnPct,
      absErrorPct: r.absErrorPct != null ? Number(r.absErrorPct.toFixed(2)) : null,
      progressToGoalPct,
      announcementRef: buildAnnouncementRef(r.symbol, r.createdAt, `F${r.id}`),
      achievedAt: r.gradedAt ? r.gradedAt.toISOString() : null,
      targetTimestamp: (r.targetTimestamp ?? r.createdAt).toISOString(),
      gradedAt: r.gradedAt ? r.gradedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    });
  }

  ledger.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Build daily summary columns
  const dates: DailyPredictionDateSummary[] = dateBuckets.map((b) => {
    const dayCalls = ledger.filter((c) => {
      const ts = new Date(c.createdAt).getTime();
      return ts >= b.startMs && ts < b.endMs;
    });
    const graded = dayCalls.filter((c) => c.status !== 'PENDING');
    const tp1Hits = graded.filter((c) => c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT').length;
    const tp2Hits = graded.filter((c) => c.status === 'STRETCH_GOAL_HIT').length;
    const stopHits = graded.filter((c) => c.status === 'STOP_HIT').length;
    const accurate = graded.filter(
      (c) => c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT' || c.status === 'DIR_CORRECT'
    ).length;
    const lockedRets = graded.map((c) => c.returnPct).filter((v): v is number => v !== null);
    return {
      date: b.date,
      label: b.label,
      totalPredictions: dayCalls.length,
      bullishCount: dayCalls.filter((c) => c.direction === 'bullish').length,
      bearishCount: dayCalls.filter((c) => c.direction === 'bearish').length,
      tp1Hits,
      tp2Hits,
      stopHits,
      pendingCount: dayCalls.length - graded.length,
      accuracyPct: graded.length > 0 ? Number(((accurate / graded.length) * 100).toFixed(1)) : null,
      avgLockedReturnPct:
        lockedRets.length > 0
          ? Number((lockedRets.reduce((acc, v) => acc + v, 0) / lockedRets.length).toFixed(2))
          : null,
    };
  });

  // Group into one-line-per-symbol matrix rows
  const callsBySym = new Map<string, BullBearCallRecord[]>();
  for (const c of ledger) {
    const arr = callsBySym.get(c.symbol) ?? [];
    arr.push(c);
    callsBySym.set(c.symbol, arr);
  }

  const pickBestDayCall = (list: BullBearCallRecord[]): BullBearCallRecord => {
    const scored = [...list].sort((a, b) => {
      const rankDiff = getGoalStatusRank(b.status) - getGoalStatusRank(a.status);
      if (rankDiff !== 0) return rankDiff;
      const aRadar = a.source === 'radar' ? 1 : 0;
      const bRadar = b.source === 'radar' ? 1 : 0;
      if (bRadar !== aRadar) return bRadar - aRadar;
      const a24 = a.horizon === '24h' || a.horizon === '1d' ? 1 : 0;
      const b24 = b.horizon === '24h' || b.horizon === '1d' ? 1 : 0;
      if (b24 !== a24) return b24 - a24;
      return b.probabilityScore - a.probabilityScore;
    });
    return scored[0];
  };

  const rows: DailyPredictionMatrixRow[] = Array.from(callsBySym.entries())
    .map(([sym, symCalls]) => {
      const cellsByDate: Record<string, DailyPredictionMatrixCell | null> = {};
      for (const b of dateBuckets) {
        const dayCalls = symCalls.filter((c) => {
          const ts = new Date(c.createdAt).getTime();
          return ts >= b.startMs && ts < b.endMs;
        });
        if (dayCalls.length === 0) {
          cellsByDate[b.date] = null;
          continue;
        }
        const best = pickBestDayCall(dayCalls);
        cellsByDate[b.date] = {
          date: b.date,
          direction: best.direction,
          horizon: best.horizon,
          entryPrice: best.entryPrice,
          predictedPrice: best.goalPrice,
          goalPrice: best.goalPrice,
          stretchGoalPrice: best.stretchGoalPrice,
          stopLossPrice: best.stopLossPrice,
          expectedChangePct: best.expectedChangePct,
          probabilityScore: best.probabilityScore,
          status: best.status,
          settledPrice: best.settledPrice,
          returnPct: best.returnPct,
          progressToGoalPct: best.progressToGoalPct,
          source: best.source,
          callCountForDay: dayCalls.length,
          createdAt: best.createdAt,
        };
      }
      const graded = symCalls.filter((c) => c.status !== 'PENDING');
      const goalHits = graded.filter(
        (c) => c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT'
      ).length;
      const rets = graded.map((c) => c.returnPct).filter((v): v is number => v !== null);
      return {
        symbol: sym,
        pair: symCalls[0]?.pair || `${sym}/USDT`,
        assetClass,
        totalCalls: symCalls.length,
        gradedCalls: graded.length,
        goalHits,
        avgReturnPct:
          rets.length > 0
            ? Number((rets.reduce((a, b) => a + b, 0) / rets.length).toFixed(2))
            : null,
        cellsByDate,
      };
    })
    .sort((a, b) => b.totalCalls - a.totalCalls || b.goalHits - a.goalHits);

  const uiLedgerLimit = 2000;
  const radarCallsInWindow = ledger.filter((c) => c.source === 'radar').length;
  const forecastCallsInWindow = ledger.length - radarCallsInWindow;
  const ledgerToReturn = fullExport ? ledger : ledger.slice(0, uiLedgerLimit);

  return {
    generatedAt: nowMs,
    assetClass,
    days,
    dates,
    rows,
    ledger: ledgerToReturn,
    totalAssetsInWindow: rows.length,
    totalCallsInWindow: ledger.length,
    radarCallsInWindow,
    forecastCallsInWindow,
    ledgerTruncated: !fullExport && ledger.length > uiLedgerLimit,
    availableDays,
    earliestDate,
    isFullExport: fullExport,
  };
}
