import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ShareTradeCardModal } from './ShareTradeCardModal.tsx';
import { ConsensusSetupCard, planToHorizonPriceIdea } from './ConsensusSetupCard.tsx';
import { QuantChartBar, QuantProChart } from './QuantProChart.tsx';
import type { PaperTradePrefill } from './PaperTradingView.tsx';
import {
  AlertRule,
  AlphaMarketOverview,
  AlphaMarketPulseSummary,
  AlphaPredictionAnalysis,
  AlphaTokenRecord,
  Candle,
  HorizonForecast,
  PaperTradeRecord,
} from '../types/quant.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  formatTimestamp,
  getSignalStyles,
  getTimeframeDurationMs,
} from '../utils/format.ts';
import {
  ALPHA_TOP_N_PRESETS,
  AlphaTopSortMetric,
  clampAlphaCustomTopN,
  selectTopAlphaTokens,
} from '../utils/alphaTopFilter.ts';
import {
  buildTelegramPredictionMessage,
  copyTextSafely,
  downloadSvgGraphAsPng,
} from '../utils/exportGraphPng.ts';
import { downloadCsvFile, formatForecastsAsCsv } from '../utils/exportReport.ts';

interface AlphaPredictorViewProps {
  alphaOverview: AlphaMarketOverview | null;
  selectedTokenId?: string | null;
  selectedSymbol?: string | null;
  longOnlyMode?: boolean;
  onSelectToken?: (token: AlphaTokenRecord) => void;
  onRefreshAlpha?: () => void;
  onPaperTradeCreated?: () => void;
  onOpenPaperJournal?: () => void;
  onOpenAlphaAccuracy?: () => void;
  onOpenAlphaRadar?: () => void;
  onOpenAlertModal?: (symbol?: string, tab?: 'configure' | 'manage', assetClass?: 'crypto' | 'stock') => void;
  onQuickPaperTrade?: (prefill: PaperTradePrefill) => void;
  onSetupDispatched?: () => void;
  onCreateChartAlert?: (
    symbol: string,
    conditionType: 'price_above' | 'price_below',
    threshold: number,
    timeframe: string
  ) => Promise<boolean>;
  activeAlerts?: AlertRule[];
  onDeleteChartAlert?: (alertId: number) => Promise<void>;
  openTrades?: PaperTradeRecord[];
}

function AlphaTrajectoryChart({
  candles,
  forecast24h,
  forecast7d,
  supportLevel,
  resistanceLevel,
  svgRef,
}: {
  candles: Candle[];
  forecast24h: HorizonForecast | null;
  forecast7d: HorizonForecast | null;
  supportLevel: number | null;
  resistanceLevel: number | null;
  svgRef?: RefObject<SVGSVGElement | null>;
}) {
  const recent = useMemo(() => candles.slice(-52), [candles]);
  if (recent.length < 2) {
    return (
      <div className="h-72 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
        Insufficient live candles to plot trajectory.
      </div>
    );
  }

  const width = 820;
  const height = 280;
  const padLeft = 14;
  const padRight = 76;
  const padTop = 18;
  const padBottom = 34;
  const projCols = 12; // right-hand projection zone
  const totalSlots = recent.length + projCols;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  let minP = Infinity;
  let maxP = -Infinity;
  for (const c of recent) {
    if (c.low < minP) minP = c.low;
    if (c.high > maxP) maxP = c.high;
  }
  if (forecast24h) {
    minP = Math.min(minP, forecast24h.lowerBound, forecast24h.predictedPrice);
    maxP = Math.max(maxP, forecast24h.upperBound, forecast24h.predictedPrice);
  }
  if (forecast7d) {
    minP = Math.min(minP, forecast7d.lowerBound, forecast7d.predictedPrice);
    maxP = Math.max(maxP, forecast7d.upperBound, forecast7d.predictedPrice);
  }
  if (supportLevel && supportLevel > 0) minP = Math.min(minP, supportLevel);
  if (resistanceLevel && resistanceLevel > 0) maxP = Math.max(maxP, resistanceLevel);

  const span = Math.max(maxP - minP, maxP * 0.002, 1e-10);
  const padSpan = span * 0.08;
  const yMin = minP - padSpan;
  const yMax = maxP + padSpan;
  const yFor = (p: number) => padTop + ((yMax - p) / Math.max(yMax - yMin, 1e-10)) * chartH;

  const stepX = chartW / Math.max(1, totalSlots);
  const candleW = Math.max(3, Math.min(9, stepX * 0.62));
  const lastCandle = recent[recent.length - 1];
  const lastX = padLeft + (recent.length - 1) * stepX + stepX / 2;
  const lastY = yFor(lastCandle.close);

  const x24h = padLeft + (recent.length + 5) * stepX;
  const x7d = padLeft + (totalSlots - 1) * stepX;
  const target24 = forecast24h?.predictedPrice ?? lastCandle.close;
  const target7d = forecast7d?.predictedPrice ?? target24;
  const upper24 = forecast24h?.upperBound ?? target24;
  const lower24 = forecast24h?.lowerBound ?? target24;
  const upper7 = forecast7d?.upperBound ?? upper24;
  const lower7 = forecast7d?.lowerBound ?? lower24;

  const isBullProj = target24 >= lastCandle.close;
  const projColor = isBullProj ? '#10B981' : '#F43F5E';

  const conePoints = [
    `${lastX.toFixed(1)},${lastY.toFixed(1)}`,
    `${x24h.toFixed(1)},${yFor(upper24).toFixed(1)}`,
    `${x7d.toFixed(1)},${yFor(upper7).toFixed(1)}`,
    `${x7d.toFixed(1)},${yFor(lower7).toFixed(1)}`,
    `${x24h.toFixed(1)},${yFor(lower24).toFixed(1)}`,
  ].join(' ');

  const midPath = `M${lastX.toFixed(1)},${lastY.toFixed(1)} L${x24h.toFixed(1)},${yFor(target24).toFixed(
    1
  )} L${x7d.toFixed(1)},${yFor(target7d).toFixed(1)}`;

  const ticks = [yMax - padSpan, (yMax + yMin) / 2, yMin + padSpan];

  return (
    <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="w-full h-72 select-none">
      {/* Horizontal Price Grid */}
      {ticks.map((t, i) => {
        const y = yFor(t);
        return (
          <g key={i}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={y}
              y2={y}
              stroke="currentColor"
              strokeOpacity={0.1}
              strokeDasharray="3 3"
            />
            <text
              x={width - padRight + 6}
              y={y + 3}
              fontSize={10}
              fill="currentColor"
              fillOpacity={0.65}
              fontFamily="monospace"
            >
              {formatPrice(t)}
            </text>
          </g>
        );
      })}

      {/* Support & Resistance Key Levels */}
      {supportLevel && supportLevel > 0 && (
        <g>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={yFor(supportLevel)}
            y2={yFor(supportLevel)}
            stroke="#10B981"
            strokeOpacity={0.45}
            strokeDasharray="4 4"
          />
          <text
            x={padLeft + 4}
            y={yFor(supportLevel) - 4}
            fontSize={9.5}
            fill="#10B981"
            fontFamily="monospace"
          >
            SUP {formatPrice(supportLevel)}
          </text>
        </g>
      )}
      {resistanceLevel && resistanceLevel > 0 && (
        <g>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={yFor(resistanceLevel)}
            y2={yFor(resistanceLevel)}
            stroke="#F43F5E"
            strokeOpacity={0.45}
            strokeDasharray="4 4"
          />
          <text
            x={padLeft + 4}
            y={yFor(resistanceLevel) - 4}
            fontSize={9.5}
            fill="#F43F5E"
            fontFamily="monospace"
          >
            RES {formatPrice(resistanceLevel)}
          </text>
        </g>
      )}

      {/* Divider between Live History & Predicted Trajectory */}
      <line
        x1={lastX + stepX * 0.5}
        x2={lastX + stepX * 0.5}
        y1={padTop}
        y2={height - padBottom}
        stroke="currentColor"
        strokeOpacity={0.18}
        strokeDasharray="2 3"
      />

      {/* Historical Candlesticks */}
      {recent.map((c, idx) => {
        const cx = padLeft + idx * stepX + stepX / 2;
        const up = c.close >= c.open;
        const color = up ? '#10B981' : '#F43F5E';
        const bodyTop = Math.min(yFor(c.open), yFor(c.close));
        const bodyH = Math.max(1.5, Math.abs(yFor(c.close) - yFor(c.open)));
        return (
          <g key={`${c.timestamp}-${idx}`}>
            <line x1={cx} x2={cx} y1={yFor(c.high)} y2={yFor(c.low)} stroke={color} strokeWidth={1.15} />
            <rect x={cx - candleW / 2} y={bodyTop} width={candleW} height={bodyH} fill={color} rx={1} />
          </g>
        );
      })}

      {/* Forecast Confidence Cone & Projected Median Path */}
      {forecast24h && (
        <g>
          <polygon points={conePoints} fill={projColor} fillOpacity={0.14} />
          <path
            d={midPath}
            fill="none"
            stroke={projColor}
            strokeWidth={2}
            strokeDasharray="5 3"
          />
          <circle cx={x24h} cy={yFor(target24)} r={4} fill={projColor} />
          <circle cx={x7d} cy={yFor(target7d)} r={3.5} fill={projColor} fillOpacity={0.75} />
          <text
            x={x24h}
            y={yFor(target24) - 8}
            textAnchor="middle"
            fontSize={10}
            fontWeight="bold"
            fill={projColor}
            fontFamily="monospace"
          >
            24H {formatPrice(target24)}
          </text>
          {forecast7d && (
            <text
              x={x7d - 4}
              y={yFor(target7d) - 8}
              textAnchor="end"
              fontSize={9.5}
              fill={projColor}
              fontFamily="monospace"
            >
              7D {formatPrice(target7d)}
            </text>
          )}
        </g>
      )}

      {/* Axis Labels */}
      <text x={padLeft} y={height - 6} fontSize={10} fill="currentColor" fillOpacity={0.6} fontFamily="monospace">
        {new Date(recent[0].timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })}
      </text>
      <text
        x={lastX}
        y={height - 6}
        textAnchor="middle"
        fontSize={10}
        fill="currentColor"
        fillOpacity={0.75}
        fontFamily="monospace"
      >
        Now
      </text>
      <text
        x={x7d}
        y={height - 6}
        textAnchor="end"
        fontSize={10}
        fill={projColor}
        fontFamily="monospace"
      >
        +24H → +7D Forecast
      </text>
    </svg>
  );
}

export function AlphaPredictorView({
  alphaOverview,
  selectedTokenId = null,
  selectedSymbol = null,
  longOnlyMode = false,
  onSelectToken,
  onRefreshAlpha,
  onPaperTradeCreated,
  onOpenPaperJournal,
  onOpenAlphaAccuracy,
  onOpenAlphaRadar,
  onOpenAlertModal,
  onQuickPaperTrade,
  onSetupDispatched,
  onCreateChartAlert,
  activeAlerts = [],
  onDeleteChartAlert,
  openTrades = [],
}: AlphaPredictorViewProps) {
  const { getToken } = useAuth();
  const [venueFilter, setVenueFilter] = useState<'ALL' | 'Binance Alpha' | 'Bybit Alpha'>('ALL');
  const [search, setSearch] = useState('');
  const [alphaTopLimit, setAlphaTopLimit] = useState<number | 'ALL'>('ALL');
  const [alphaCustomLimitInput, setAlphaCustomLimitInput] = useState<string>('10');
  const [alphaSortMetric, setAlphaSortMetric] = useState<AlphaTopSortMetric>('volume');
  const [timeframe, setTimeframe] = useState<'15m' | '1h' | '4h' | '1d'>('1h');
  const [activeTokenId, setActiveTokenId] = useState<string>(selectedTokenId || '');
  const [marketUpdate, setMarketUpdate] = useState<AlphaMarketPulseSummary | null>(null);
  const [analysis, setAnalysis] = useState<AlphaPredictionAnalysis | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingTrade, setLoggingTrade] = useState(false);
  const [tradeToast, setTradeToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [copiedTelegram, setCopiedTelegram] = useState(false);
  const [downloadingGraph, setDownloadingGraph] = useState(false);
  const [liveSync, setLiveSync] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [alphaSnapshotNonce, setAlphaSnapshotNonce] = useState(0);
  const chartSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const alphaChartBars = useMemo<QuantChartBar[]>(() => {
    if (!analysis?.candles?.length || !analysis?.indicators?.series?.length) return [];
    const seriesMap = new Map(analysis.indicators.series.map((s) => [s.timestamp, s]));
    return analysis.candles.map((c) => {
      const ind = seriesMap.get(c.timestamp);
      return {
        timestamp: c.timestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        isBull: c.close >= c.open,
        ema20: ind?.ema20 ?? null,
        ema50: ind?.ema50 ?? null,
        bbUpper: ind?.bbUpper ?? null,
        bbLower: ind?.bbLower ?? null,
        supertrend: ind?.supertrend ?? null,
        vwap: ind?.vwap ?? null,
        rsi14: ind?.rsi14 ?? null,
        macdLine: ind?.macdLine ?? null,
        macdSignal: ind?.macdSignal ?? null,
        macdHist: ind?.macdHist ?? null,
      };
    });
  }, [analysis?.candles, analysis?.indicators?.series]);

  const alphaTfDurationMs = getTimeframeDurationMs(timeframe);
  const alphaCandleCloseRemainingMs = alphaTfDurationMs - (nowMs % alphaTfDurationMs);

  const matchingTokens = useMemo(() => {
    const tokens = alphaOverview?.tokens ?? [];
    const q = search.trim().toLowerCase();
    return tokens.filter((t) => {
      if (venueFilter !== 'ALL' && t.venue !== venueFilter) return false;
      if (q) {
        const hay = `${t.symbol} ${t.name} ${t.chainName} ${t.alphaId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [alphaOverview?.tokens, venueFilter, search]);

  const filteredTokens = useMemo(
    () =>
      selectTopAlphaTokens(matchingTokens, {
        limit: alphaTopLimit,
        sortBy: alphaSortMetric,
        sortDir: 'desc',
      }),
    [matchingTokens, alphaTopLimit, alphaSortMetric]
  );

  const moverDisplayCount = alphaTopLimit === 'ALL' ? 6 : alphaTopLimit;

  // Keep synced with external token selection (e.g. clicking "Predict" in Explorer or Overview)
  useEffect(() => {
    if (selectedTokenId) {
      setActiveTokenId(selectedTokenId);
      return;
    }
    if (selectedSymbol && alphaOverview?.tokens?.length) {
      const match = alphaOverview.tokens.find(
        (t) => t.symbol.toUpperCase() === selectedSymbol.toUpperCase()
      );
      if (match) {
        setActiveTokenId(match.id);
        return;
      }
    }
    if (!activeTokenId && alphaOverview?.tokens?.length) {
      setActiveTokenId(alphaOverview.tokens[0].id);
    }
  }, [selectedTokenId, selectedSymbol, alphaOverview?.tokens, activeTokenId]);

  const loadPrediction = useCallback(
    async (targetId: string, tf: '15m' | '1h' | '4h' | '1d', force = false) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) {
          setError('Sign in required to load live Alpha Price Predictor.');
          setLoading(false);
          return;
        }
        const qs = new URLSearchParams({ timeframe: tf });
        if (targetId) qs.set('id', targetId);
        else if (selectedSymbol) qs.set('symbol', selectedSymbol);
        if (force) qs.set('refresh', '1');

        const res = await siteFetch(`/api/market/alpha/predict?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json().catch(() => ({}))) as {
          analysis?: AlphaPredictionAnalysis;
          marketUpdate?: AlphaMarketPulseSummary;
          error?: string;
        };
        if (json.marketUpdate) {
          setMarketUpdate(json.marketUpdate);
        }
        if (!res.ok || !json.analysis) {
          setAnalysis(null);
          setError(json.error || 'Insufficient live candle history for this Alpha pair.');
          return;
        }
        setAnalysis(json.analysis);
        if (!targetId && json.analysis.token?.id) {
          setActiveTokenId(json.analysis.token.id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach Alpha prediction engine.');
      } finally {
        setLoading(false);
      }
    },
    [getToken, selectedSymbol]
  );

  useEffect(() => {
    loadPrediction(activeTokenId, timeframe);
  }, [activeTokenId, timeframe, loadPrediction]);

  const getLiveAlphaPrice = (t: AlphaTokenRecord) =>
    t.verifiedPrice && t.verifiedPrice > 0 ? t.verifiedPrice : t.price;

  const handleChooseToken = (tok: AlphaTokenRecord) => {
    setActiveTokenId(tok.id);
    setTradeToast(null);
    onSelectToken?.(tok);
  };

  const handleLogPaperTrial = async () => {
    if (!analysis) return;
    setLoggingTrade(true);
    setTradeToast(null);
    try {
      const token = await getToken();
      if (!token) {
        setTradeToast({ ok: false, text: 'Sign in required to log Paper Trial.' });
        return;
      }
      const plan = analysis.consensusPlan;
      const side: 'long' | 'short' =
        !longOnlyMode && plan.action === 'SHORT' ? 'short' : 'long';
      const entryPrice = analysis.token.price || analysis.candles[analysis.candles.length - 1]?.close;
      const res = await siteFetch('/api/paper-trades', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          symbol: analysis.token.symbol,
          pair: `${analysis.token.symbol.toUpperCase()}/${analysis.token.pairSymbol.endsWith('USDC') ? 'USDC' : 'USDT'} · ${analysis.token.venue} [${analysis.token.pairSymbol}]`,
          pairSymbol: analysis.token.pairSymbol,
          venue: analysis.token.venue,
          assetClass: 'crypto',
          side,
          entryPrice,
          sizeUsd: 1000,
          leverage: 1,
          stopLoss: plan.stopLoss,
          takeProfit: plan.takeProfit1,
          takeProfit2: plan.takeProfit2,
          trailingBreakeven: true,
          notes: `Alpha Predictor (${analysis.token.venue} · ${analysis.verdictHeadline}) · Signal ${
            analysis.signal.score > 0 ? '+' : ''
          }${analysis.signal.score}`,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to log Alpha paper trial.');
      }
      setTradeToast({
        ok: true,
        text: `Logged $1,000 ${side.toUpperCase()} Paper Trial for ${analysis.token.symbol} (${analysis.token.venue}).`,
      });
      onPaperTradeCreated?.();
    } catch (err) {
      setTradeToast({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to create paper trial.',
      });
    } finally {
      setLoggingTrade(false);
    }
  };

  const f24 = useMemo(
    () => analysis?.forecasts.find((f) => f.horizon === '24h') ?? analysis?.forecasts[0] ?? null,
    [analysis]
  );
  const f7d = useMemo(
    () => analysis?.forecasts.find((f) => f.horizon === '7d') ?? f24,
    [analysis, f24]
  );

  const sigStyle = analysis ? getSignalStyles(analysis.signal.label) : null;
  const plan = analysis?.consensusPlan;
  const planSuppressed = Boolean(longOnlyMode && plan?.action === 'SHORT');

  const handleCopyTelegram = async () => {
    if (!analysis) return;
    const activeAction: 'LONG' | 'SHORT' | 'WAIT' =
      longOnlyMode && analysis.consensusPlan.action === 'SHORT'
        ? 'WAIT'
        : analysis.consensusPlan.action;
    const msg = buildTelegramPredictionMessage({
      symbol: analysis.token.symbol,
      assetClass: 'alpha',
      venueOrExchange: analysis.token.venue,
      timeframe: analysis.timeframe || timeframe,
      horizon: f24?.horizon || '24h',
      action: activeAction,
      signalLabel: analysis.signal.label,
      signalScore: analysis.signal.score,
      confidencePct: analysis.consensusPlan.confidencePct,
      currentPrice: getLiveAlphaPrice(analysis.token),
      entryPrice: analysis.consensusPlan.entryPrice || getLiveAlphaPrice(analysis.token),
      entryZoneLow: analysis.consensusPlan.entryZoneLow,
      entryZoneHigh: analysis.consensusPlan.entryZoneHigh,
      tp1: analysis.consensusPlan.takeProfit1,
      tp2: analysis.consensusPlan.takeProfit2,
      stopLoss: analysis.consensusPlan.stopLoss,
      rr1: analysis.consensusPlan.riskReward1,
      rr2: analysis.consensusPlan.riskReward2,
      headline: analysis.verdictHeadline,
      alignmentText: `${analysis.consensusPlan.alignedTimeframes}/${analysis.consensusPlan.totalTimeframes} TFs Aligned`,
      forecasts: analysis.forecasts.map((f) => ({
        horizon: f.horizon,
        targetPrice: f.predictedPrice,
        expectedChangePct: f.expectedChangePct,
        lowerBound: f.lowerBound,
        upperBound: f.upperBound,
        confidence: f.confidence,
        bullishProb: f.bullishProb,
        bearishProb: f.bearishProb,
      })),
    });
    const ok = await copyTextSafely(msg);
    if (ok) {
      setCopiedTelegram(true);
      setTimeout(() => setCopiedTelegram(false), 2000);
      setTradeToast({ ok: true, text: `Copied Telegram prediction signal for ${analysis.token.symbol} (${timeframe.toUpperCase()}).` });
    }
  };

  const handleDownloadGraph = async () => {
    if (!analysis || !chartSvgRef.current) return;
    setDownloadingGraph(true);
    try {
      const ok = await downloadSvgGraphAsPng(
        chartSvgRef.current,
        `alpha-${analysis.token.symbol}-${analysis.timeframe || timeframe}-graph.png`,
        {
          title: `${analysis.token.symbol}/ALPHA · Price Timeframe ${(analysis.timeframe || timeframe).toUpperCase()} · ${analysis.token.venue}`,
          subtitle: `Live ${formatPrice(getLiveAlphaPrice(analysis.token))} · ${analysis.signal.label} (${analysis.signal.score > 0 ? '+' : ''}${analysis.signal.score})${f24 ? ` · 24H Target ${formatPrice(f24.predictedPrice)} (${formatPct(f24.expectedChangePct)})` : ''}`,
        }
      );
      if (ok) {
        setTradeToast({ ok: true, text: `Downloaded ${analysis.token.symbol} (${(analysis.timeframe || timeframe).toUpperCase()}) prediction graph PNG.` });
      }
    } finally {
      setDownloadingGraph(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Alpha Market Update Section ("What's happening in Alpha right now?") */}
      <section className="rounded-xl qb-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Binance Alpha &amp; Bybit Innovation</span>
              <span aria-hidden="true">·</span>
              <span>Live Market Telemetry</span>
              {marketUpdate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Updated {formatTimestamp(marketUpdate.lastUpdated)}
                  </span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50">
              Alpha Market Update &amp; Price Predictor
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-4xl">
              {marketUpdate?.marketSummary ??
                'Scanning live Binance Alpha chains and Bybit Innovation markets to summarize breadth, liquidity rotation, and multi-horizon price direction.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenAlphaRadar && (
              <button
                type="button"
                onClick={onOpenAlphaRadar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Alpha Long Radar</span>
              </button>
            )}
            {onOpenAlphaAccuracy && (
              <button
                type="button"
                onClick={onOpenAlphaAccuracy}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] hover:bg-slate-50 dark:hover:bg-white/[0.05] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
              >
                Alpha Goal Accuracy
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onRefreshAlpha?.();
                loadPrediction(activeTokenId, timeframe, true);
              }}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-700 dark:text-sky-300 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Verifying...' : 'Verify Live Price & Predict'}</span>
            </button>
          </div>
        </div>

        {/* Market Breadth & Key Stats Row */}
        {marketUpdate && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200 dark:border-white/[0.07]">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Market Regime</div>
              <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {marketUpdate.marketHeadline}
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {marketUpdate.advancingCount} Green / {marketUpdate.decliningCount} Red ({marketUpdate.breadthPct}%)
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Alpha 24H Turnover</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50">
                {formatCompactUsd(marketUpdate.totalVolume24hUsd)}
              </div>
              <div
                className={`text-xs font-mono tabular-nums ${
                  marketUpdate.avgChange24hPct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                Avg 24H Move {formatPct(marketUpdate.avgChange24hPct)}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Top Chain Rotation</div>
              <div className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">
                {marketUpdate.topChain?.chain ?? 'Multi-Chain'}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {marketUpdate.topChain
                  ? `${marketUpdate.topChain.count} pairs · ${formatCompactUsd(marketUpdate.topChain.volumeUsd)}`
                  : `${marketUpdate.totalTokens} active Alpha tokens`}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Active Alpha Catalysts</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50">
                {marketUpdate.binanceAlphaCount} Binance / {marketUpdate.bybitAlphaCount} Bybit
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {marketUpdate.hotCount} Hot · {marketUpdate.tgeCount} TGE · {marketUpdate.airdropCount} Airdrop
              </div>
            </div>
          </div>
        )}

        {/* Clickable Alpha Market Update Movers */}
        {marketUpdate && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-200 dark:border-white/[0.07]">
            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                Top Gaining Alpha Tokens ({Math.min(moverDisplayCount, marketUpdate.topGainers.length)})
              </div>
              <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[340px] overflow-y-auto">
                {marketUpdate.topGainers.slice(0, moverDisplayCount).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleChooseToken(t)}
                    className={`w-full py-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] px-1.5 rounded transition-colors ${
                      analysis?.token.id === t.id ? 'bg-sky-500/10' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                        {t.symbol}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                        {t.venue} · {t.chainName}
                      </span>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs shrink-0">
                      <span className="text-slate-700 dark:text-slate-300 mr-2">
                        {formatPrice(getLiveAlphaPrice(t))}
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {formatPct(t.change24hPct)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                Highest 24H Volume Leaders ({Math.min(moverDisplayCount, marketUpdate.highestVolume.length)})
              </div>
              <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[340px] overflow-y-auto">
                {marketUpdate.highestVolume.slice(0, moverDisplayCount).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleChooseToken(t)}
                    className={`w-full py-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] px-1.5 rounded transition-colors ${
                      analysis?.token.id === t.id ? 'bg-sky-500/10' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                        {t.symbol}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                        {t.venue}
                      </span>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs shrink-0">
                      <span className="text-slate-700 dark:text-slate-300 mr-2">
                        {formatCompactUsd(t.volume24hUsd)}
                      </span>
                      <span
                        className={
                          t.change24hPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {formatPct(t.change24hPct)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                TGE, Airdrop &amp; Pullback Watch ({Math.min(moverDisplayCount, (marketUpdate.newLaunches.length > 0 ? marketUpdate.newLaunches : marketUpdate.topPullbacks).length)})
              </div>
              <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[340px] overflow-y-auto">
                {(marketUpdate.newLaunches.length > 0 ? marketUpdate.newLaunches : marketUpdate.topPullbacks)
                  .slice(0, moverDisplayCount)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleChooseToken(t)}
                      className={`w-full py-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] px-1.5 rounded transition-colors ${
                        analysis?.token.id === t.id ? 'bg-sky-500/10' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                          {t.symbol}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                          {t.onlineTge ? 'TGE' : t.onlineAirdrop ? 'Airdrop' : t.chainName}
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums text-xs shrink-0">
                        <span className="text-slate-700 dark:text-slate-300 mr-2">
                          {formatPrice(getLiveAlphaPrice(t))}
                        </span>
                        <span
                          className={
                            t.change24hPct >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {formatPct(t.change24hPct)}
                        </span>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Token Selector & Timeframe Bar */}
      <section className="rounded-xl qb-panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Alpha token..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] text-xs text-slate-900 dark:text-slate-100 w-44"
            />
          </div>

          <select
            value={venueFilter}
            onChange={(e) => setVenueFilter(e.target.value as typeof venueFilter)}
            aria-label="Filter Alpha venue"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Venues ({alphaOverview?.totalCount ?? 0})</option>
            <option value="Binance Alpha">Binance Alpha ({alphaOverview?.binanceAlphaCount ?? 0})</option>
            <option value="Bybit Alpha">Bybit Alpha ({alphaOverview?.bybitAlphaCount ?? 0})</option>
          </select>

          <select
            value={alphaSortMetric}
            onChange={(e) => setAlphaSortMetric(e.target.value as AlphaTopSortMetric)}
            aria-label="Rank Alpha coins by metric"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="volume">Rank: Top 24H Volume</option>
            <option value="change24h">Rank: Top 24H Gainers</option>
            <option value="liquidity">Rank: Top Liquidity</option>
            <option value="marketCap">Rank: Top Market Cap</option>
            <option value="score">Rank: Top Alpha Score</option>
            <option value="price">Rank: Highest Price</option>
          </select>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] overflow-hidden">
            <select
              value={
                alphaTopLimit === 'ALL'
                  ? 'ALL'
                  : ALPHA_TOP_N_PRESETS.includes(alphaTopLimit as (typeof ALPHA_TOP_N_PRESETS)[number])
                  ? String(alphaTopLimit)
                  : 'CUSTOM'
              }
              onChange={(e) => {
                if (e.target.value === 'ALL') {
                  setAlphaTopLimit('ALL');
                } else if (e.target.value !== 'CUSTOM') {
                  const n = Number(e.target.value);
                  setAlphaTopLimit(n);
                  setAlphaCustomLimitInput(String(n));
                }
              }}
              aria-label="Top N Alpha coins limit"
              className="px-2.5 py-1.5 text-xs bg-transparent font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
            >
              <option value="ALL">Show All ({matchingTokens.length})</option>
              {ALPHA_TOP_N_PRESETS.map((n) => (
                <option key={n} value={String(n)}>
                  Top {n} Coins
                </option>
              ))}
              {alphaTopLimit !== 'ALL' &&
                !ALPHA_TOP_N_PRESETS.includes(alphaTopLimit as (typeof ALPHA_TOP_N_PRESETS)[number]) && (
                  <option value="CUSTOM">Top {alphaTopLimit} (Custom)</option>
                )}
            </select>
            <div className="w-px h-5 bg-slate-200 dark:bg-white/[0.1]" />
            <input
              type="number"
              min={1}
              max={250}
              value={alphaTopLimit === 'ALL' ? '' : alphaCustomLimitInput}
              placeholder="N"
              onChange={(e) => {
                const val = e.target.value;
                setAlphaCustomLimitInput(val);
                if (!val.trim()) {
                  setAlphaTopLimit('ALL');
                  return;
                }
                const clamped = clampAlphaCustomTopN(val, 1, 250);
                if (clamped !== null) setAlphaTopLimit(clamped);
              }}
              aria-label="Custom Top N Alpha coin count"
              title="Enter custom Top N Alpha coins to show (1–250)"
              className="w-12 px-1.5 py-1.5 text-xs text-center font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <select
            value={activeTokenId}
            onChange={(e) => {
              const tok = alphaOverview?.tokens.find((t) => t.id === e.target.value);
              if (tok) handleChooseToken(tok);
              else setActiveTokenId(e.target.value);
            }}
            aria-label="Select Alpha token to predict"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] text-xs font-medium text-slate-900 dark:text-slate-100 min-w-[220px] max-w-xs"
          >
            {filteredTokens.map((t, idx) => (
              <option key={t.id} value={t.id}>
                #{idx + 1} {t.symbol} — {t.name} ({t.venue} · {formatPrice(getLiveAlphaPrice(t))})
              </option>
            ))}
          </select>

          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Showing {filteredTokens.length} / {matchingTokens.length}
          </span>
        </div>

        {/* Timeframe Segmented Selector */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] shrink-0">
          {(['15m', '1h', '4h', '1d'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`px-3 py-1 rounded-md text-xs font-mono transition-colors whitespace-nowrap ${
                timeframe === tf
                  ? 'bg-white dark:bg-sky-500/20 text-slate-900 dark:text-sky-200 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </section>

      {tradeToast && (
        <div
          className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 text-xs ${
            tradeToast.ok
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{tradeToast.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {tradeToast.ok && onOpenPaperJournal && (
              <button
                type="button"
                onClick={onOpenPaperJournal}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 font-semibold"
              >
                <Briefcase className="w-3 h-3" />
                <span>Open Paper Journal</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTradeToast(null)}
              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
              aria-label="Dismiss alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Main Alpha Price Predictor ("Where is this Alpha going?") */}
      {loading && !analysis ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-44 rounded-xl qb-panel" />
          <div className="h-80 rounded-xl qb-panel" />
        </div>
      ) : error && !analysis ? (
        <div className="rounded-xl qb-panel p-8 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{error}</div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select another Alpha token from the Market Update list above or switch to a 15m/1h timeframe.
          </p>
        </div>
      ) : analysis ? (
        <div className="space-y-6">
          {/* Primary Forecast Chart + Directional Verdict */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            {/* Left 8 cols: Live Candlestick & Forecast Cone */}
            <section className="xl:col-span-8 rounded-xl qb-panel p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{analysis.token.venue}</span>
                    <span aria-hidden="true">·</span>
                    <span>{analysis.token.chainName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {analysis.candleSource.replace(/\s*open\s*api\s*/gi, '').trim()}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 font-mono text-[10.5px] font-semibold text-sky-700 dark:text-sky-300">
                      TF: {(analysis.timeframe || timeframe).toUpperCase()}
                    </span>
                    {analysis.token.contractAddress && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {analysis.token.contractAddress.slice(0, 6)}…{analysis.token.contractAddress.slice(-4)}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50">
                      {analysis.token.symbol}
                    </h2>
                    <span className="text-sm text-slate-500 dark:text-slate-400">{analysis.token.name}</span>
                    <span className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-50">
                      {formatPrice(analysis.token.price)}
                    </span>
                    <span
                      className={`font-mono tabular-nums text-sm font-semibold ${
                        analysis.token.change24hPct >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatPct(analysis.token.change24hPct)} (24H)
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={
                      analysis.token.annUrl ||
                      (analysis.token.venue === 'Binance Alpha'
                        ? 'https://www.binance.com/en/alpha'
                        : `https://www.bybit.com/en/trade/spot/${encodeURIComponent(analysis.token.symbol)}/USDT`)
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
                  >
                    <span>Open Venue</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    disabled={loggingTrade}
                    onClick={handleLogPaperTrial}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>{loggingTrade ? 'Logging...' : 'Paper Trial ($1K)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyTelegram}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-700 dark:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedTelegram ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{copiedTelegram ? 'Copied Telegram' : 'Copy Telegram'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlphaSnapshotNonce((n) => n + 1);
                      if (analysis) {
                        setTradeToast({
                          ok: true,
                          text: `Downloaded ${analysis.token.symbol} (${(analysis.timeframe || timeframe).toUpperCase()}) live chart PNG snapshot.`,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Chart PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareCardOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-700 dark:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Share Card</span>
                  </button>
                </div>
              </div>

              {/* Live Multi-Source Price Verification & alpha_global Calibration Strip */}
              {(analysis.priceVerification ||
                analysis.calibrationActive ||
                analysis.postTgeLifecycle ||
                analysis.token.dexNetBuyShare1hPct != null ||
                f24?.priceIdea?.barrierModelLabel) && (
                <div className="rounded-lg qb-subpanel px-3.5 py-2.5 flex flex-col gap-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {analysis.priceVerification && (
                        <>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-mono font-semibold ${
                              analysis.priceVerification.confidenceGrade === 'Divergence Alert'
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : analysis.priceVerification.confidenceGrade === 'High Precision'
                                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>{analysis.priceVerification.confidenceGrade}</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            Cross-Source Spread {analysis.priceVerification.crossSourceSpreadPct.toFixed(2)}%
                          </span>
                          {analysis.priceVerification.bidAskSpreadPct !== null && (
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              · Book Spread {analysis.priceVerification.bidAskSpreadPct.toFixed(2)}%
                            </span>
                          )}
                          {Math.abs(analysis.priceVerification.deviationVsListPct) >= 0.01 && (
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              (vs List {analysis.priceVerification.deviationVsListPct >= 0 ? '+' : ''}
                              {analysis.priceVerification.deviationVsListPct.toFixed(2)}%)
                            </span>
                          )}
                        </>
                      )}
                      {analysis.postTgeLifecycle && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-mono font-semibold ${
                            analysis.postTgeLifecycle.phase === 'fresh_tge'
                              ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : analysis.postTgeLifecycle.phase === 'unlock_watch'
                                ? 'border-orange-500/35 bg-orange-500/10 text-orange-700 dark:text-orange-300'
                                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {analysis.postTgeLifecycle.label}
                        </span>
                      )}
                    </div>
                    {analysis.calibrationActive && (
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        alpha_global ML: {analysis.calibrationActive.sampleCount} samples ·{' '}
                        {analysis.calibrationActive.conformalHorizons} conformal bounds
                        {analysis.calibrationActive.thompsonVenueWinPct != null &&
                          ` · Venue Win ${analysis.calibrationActive.thompsonVenueWinPct}%`}
                        {analysis.calibrationActive.thompsonRegimeWinPct != null &&
                          ` · Regime ${analysis.calibrationActive.thompsonRegimeWinPct}%`}
                        {analysis.calibrationActive.thompsonConfidenceMult != null &&
                          ` (${analysis.calibrationActive.thompsonConfidenceMult.toFixed(2)}x)`}
                      </span>
                    )}
                  </div>
                  {(analysis.token.dexNetBuyShare1hPct != null ||
                    f24?.priceIdea?.barrierModelLabel ||
                    analysis.alphaMlTelemetry ||
                    f24?.advancedMl) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {analysis.token.dexNetBuyShare1hPct != null && (
                        <span>
                          DEX 1H Buy Flow:{' '}
                          <strong
                            className={
                              analysis.token.dexNetBuyShare1hPct >= 55
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : analysis.token.dexNetBuyShare1hPct <= 42
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-900 dark:text-slate-100'
                            }
                          >
                            {analysis.token.dexNetBuyShare1hPct.toFixed(1)}%
                          </strong>
                          {analysis.token.dexTxCount1h != null && ` (${analysis.token.dexTxCount1h} txns)`}
                          {analysis.token.dexFlowAcceleration != null &&
                            ` · Accel ${analysis.token.dexFlowAcceleration.toFixed(2)}x`}
                        </span>
                      )}
                      {analysis.alphaMlTelemetry && (
                        <>
                          <span>
                            Survival Stability:{' '}
                            <strong
                              className={
                                analysis.alphaMlTelemetry.hazardTier === 'high_hazard'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : analysis.alphaMlTelemetry.hazardTier === 'elevated_dilution'
                                    ? 'text-amber-600 dark:text-amber-300'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              }
                            >
                              {analysis.alphaMlTelemetry.survivalProbPct}%
                            </strong>
                          </span>
                          <span>
                            DEX/CEX Lead:{' '}
                            <strong className="text-slate-900 dark:text-slate-100">
                              {analysis.alphaMlTelemetry.dexCexLeadStatus.replace(/_/g, ' ')}
                            </strong>
                            {analysis.alphaMlTelemetry.dexCexLeadBps != null &&
                              ` (${analysis.alphaMlTelemetry.dexCexLeadBps >= 0 ? '+' : ''}${analysis.alphaMlTelemetry.dexCexLeadBps}bps)`}
                          </span>
                          <span>
                            Bandit:{' '}
                            <strong className="text-sky-700 dark:text-sky-300">
                              {analysis.alphaMlTelemetry.contextualBanditScorePct}% ({analysis.alphaMlTelemetry.contextualBanditConfidenceMult.toFixed(2)}x)
                            </strong>
                          </span>
                          {analysis.alphaMlTelemetry.isolationAnomalyClass && (
                            <span title={analysis.alphaMlTelemetry.isolationAnomalyNote ?? undefined}>
                              Isolation Forest:{' '}
                              <strong
                                className={
                                  analysis.alphaMlTelemetry.isolationAnomalyClass === 'wash_trade_anomaly'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : analysis.alphaMlTelemetry.isolationAnomalyClass === 'smart_wallet_accumulation'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-slate-900 dark:text-slate-100'
                                }
                              >
                                {analysis.alphaMlTelemetry.isolationAnomalyClass.replace(/_/g, ' ')}
                              </strong>{' '}
                              <span className="text-slate-500 dark:text-slate-400">
                                ({analysis.alphaMlTelemetry.isolationAnomalyScorePct ?? 0}%)
                              </span>
                            </span>
                          )}
                          {analysis.alphaMlTelemetry.patchTstExpectedPct != null && (
                            <span>
                              PatchTST:{' '}
                              <strong
                                className={
                                  analysis.alphaMlTelemetry.patchTstExpectedPct >= 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {analysis.alphaMlTelemetry.patchTstExpectedPct >= 0 ? '+' : ''}
                                {analysis.alphaMlTelemetry.patchTstExpectedPct}%
                              </strong>
                            </span>
                          )}
                          {analysis.alphaMlTelemetry.gnnContagionPct != null && (
                            <span>
                              GNN:{' '}
                              <strong className="text-sky-700 dark:text-sky-300">
                                {analysis.alphaMlTelemetry.gnnContagionPct >= 0 ? '+' : ''}
                                {analysis.alphaMlTelemetry.gnnContagionPct}%
                              </strong>
                            </span>
                          )}
                          {analysis.alphaMlTelemetry.kellySizingMult != null && (
                            <span>
                              Safe-RL Kelly:{' '}
                              <strong className="text-slate-900 dark:text-slate-100">
                                {analysis.alphaMlTelemetry.kellySizingMult.toFixed(2)}x ({analysis.alphaMlTelemetry.recommendedRiskPct ?? 1}% risk)
                              </strong>
                            </span>
                          )}
                        </>
                      )}
                      {f24?.advancedMl && (
                        <span>
                          HMM: <strong className="text-slate-900 dark:text-slate-100">{f24.advancedMl.hmmRegimeLabel}</strong> · HAR-GARCH{' '}
                          <strong className="text-slate-900 dark:text-slate-100">{f24.advancedMl.harRvGarchVolPct}%</strong>
                          {f24.advancedMl.ppoExitAction &&
                            ` · PPO ${f24.advancedMl.ppoExitAction.replace(/_/g, ' ')}`}
                          {f24.advancedMl.conformalRadiusPct != null &&
                            ` · P90 ±${f24.advancedMl.conformalRadiusPct}%`}
                        </span>
                      )}
                      {f24?.priceIdea?.barrierModelLabel && (
                        <span className="text-sky-700 dark:text-sky-300">
                          Barrier Model: <strong>{f24.priceIdea.barrierModelLabel}</strong>
                        </span>
                      )}
                    </div>
                  )}
                  {analysis.priceVerification && analysis.priceVerification.sources.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {analysis.priceVerification.sources.map((src) => (
                        <span key={src.source}>
                          <span className="text-slate-500 dark:text-slate-400">{src.source}:</span>{' '}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatPrice(src.price)}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-white/[0.07]">
                <QuantProChart
                  symbol={analysis.token.symbol}
                  assetClass="alpha"
                  timeframe={timeframe}
                  bars={alphaChartBars}
                  liveSpotPrice={getLiveAlphaPrice(analysis.token)}
                  smc={analysis.smc}
                  tradePlan={planToHorizonPriceIdea(analysis.consensusPlan)}
                  derivatives={null}
                  longOnlyMode={longOnlyMode}
                  wsLive={false}
                  liveSync={liveSync}
                  onToggleLiveSync={() => setLiveSync((v) => !v)}
                  chartLoading={loading}
                  chartError={error}
                  onRetryChart={() => loadPrediction(activeTokenId, timeframe, true)}
                  candleCloseRemainingMs={alphaCandleCloseRemainingMs}
                  candleSource={analysis.token.venue}
                  snapshotTriggerNonce={alphaSnapshotNonce}
                  onCreatePriceAlert={
                    onCreateChartAlert
                      ? (cond, threshold) =>
                          onCreateChartAlert(analysis.token.symbol, cond, threshold, timeframe)
                      : undefined
                  }
                  activeAlerts={activeAlerts}
                  onDeletePriceAlert={onDeleteChartAlert}
                  onOpenAlertModal={
                    onOpenAlertModal
                      ? () => onOpenAlertModal(analysis.token.symbol, 'configure', 'crypto')
                      : undefined
                  }
                  openPositions={openTrades}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-200 dark:border-white/[0.07] text-xs font-mono tabular-nums">
                <div>
                  <div className="text-slate-500 dark:text-slate-400 font-sans">24H Volume</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatCompactUsd(analysis.token.volume24hUsd)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400 font-sans">Pool Liquidity</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {analysis.token.liquidityUsd ? formatCompactUsd(analysis.token.liquidityUsd) : 'CEX Book'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400 font-sans">Market Cap / FDV</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {analysis.token.marketCapUsd
                      ? formatCompactUsd(analysis.token.marketCapUsd)
                      : analysis.token.fdvUsd
                        ? formatCompactUsd(analysis.token.fdvUsd)
                        : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400 font-sans">Holders / 24H Txns</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {analysis.token.holders ? analysis.token.holders.toLocaleString() : '—'} /{' '}
                    {analysis.token.txCount24h ? analysis.token.txCount24h.toLocaleString() : '—'}
                  </div>
                </div>
              </div>
            </section>

            {/* Right 4 cols: Where Is This Alpha Going? Verdict + Consensus Setup */}
            <section className="xl:col-span-4 rounded-xl qb-panel p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                    <Compass className="w-4 h-4" />
                    <span>Where Is {analysis.token.symbol} Going?</span>
                  </div>
                  {sigStyle && (
                    <span className={`font-mono tabular-nums text-xs font-bold ${sigStyle.text}`}>
                      {analysis.signal.label} ({analysis.signal.score > 0 ? '+' : ''}
                      {analysis.signal.score})
                    </span>
                  )}
                </div>

                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                  {analysis.verdictHeadline}
                </h3>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {analysis.whereIsItGoing}
                </p>

                {/* Consensus Trade Levels */}
                {plan && (
                  <div className="pt-3 border-t border-slate-200 dark:border-white/[0.07] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Consensus Setup</span>
                      <span
                        className={`font-mono font-bold ${
                          planSuppressed || plan.action === 'WAIT'
                            ? 'text-amber-600 dark:text-amber-300'
                            : plan.action === 'LONG'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {planSuppressed ? 'WAIT (Longs-Only)' : `${plan.action} · ${plan.confidencePct}% conf`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block font-sans text-[11px]">
                          Entry Zone
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatPrice(plan.entryZoneLow)} – {formatPrice(plan.entryZoneHigh)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block font-sans text-[11px]">
                          Stop Loss ({plan.slPct > 0 ? `-${plan.slPct.toFixed(1)}%` : 'Risk'})
                        </span>
                        <span className="font-semibold text-rose-600 dark:text-rose-400">
                          {formatPrice(plan.stopLoss)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block font-sans text-[11px]">
                          TP1 ({plan.tp1Pct > 0 ? `${plan.action === 'SHORT' ? '-' : '+'}${plan.tp1Pct.toFixed(1)}%` : '—'}) / TP2 ({plan.tp2Pct > 0 ? `${plan.action === 'SHORT' ? '-' : '+'}${plan.tp2Pct.toFixed(1)}%` : '—'})
                        </span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatPrice(plan.takeProfit1)} / {formatPrice(plan.takeProfit2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block font-sans text-[11px]">
                          Risk / Reward (TP1 · TP2)
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {plan.riskReward1.toFixed(2)}R · {plan.riskReward2.toFixed(2)}R
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Drivers & Risk Warnings */}
              <div className="pt-3 border-t border-slate-200 dark:border-white/[0.07] space-y-2.5 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                    Key Quantitative Drivers
                  </div>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    {analysis.keyDrivers.slice(0, 4).map((d, idx) => (
                      <li key={idx} className="leading-snug">
                        · {d}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06]">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300 mb-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Alpha Risk Notes</span>
                  </div>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    {analysis.riskWarnings.map((w, idx) => (
                      <li key={idx} className="leading-snug">
                        · {w}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          </div>

          {/* 2B. Unified Multi-Timeframe Consensus Setup (Full Parity with Crypto & Stock) */}
          <ConsensusSetupCard
            symbol={analysis.token.symbol}
            assetClass="alpha"
            tokenId={analysis.token.id}
            plan={analysis.consensusPlan}
            longOnlyMode={longOnlyMode}
            onSetupDispatched={onSetupDispatched}
            onQuickPaperTrade={
              onQuickPaperTrade
                ? onQuickPaperTrade
                : () => {
                    handleLogPaperTrial();
                  }
            }
            onOpenAlertModal={
              onOpenAlertModal
                ? () => onOpenAlertModal(analysis.token.symbol, 'configure', 'crypto')
                : undefined
            }
            onExportCsv={() => {
              const csv = formatForecastsAsCsv(analysis.token.symbol, analysis.forecasts);
              downloadCsvFile(
                `qubrix-alpha-${analysis.token.symbol.toLowerCase()}-price-ideas.csv`,
                csv
              );
            }}
            onShareCard={() => setShareCardOpen(true)}
          />

          {/* 3. Multi-Horizon Alpha Price Forecasts Table */}
          <section className="rounded-xl qb-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  {analysis.token.symbol} Multi-Horizon Alpha Price Predictor
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Deterministic ensemble quantitative targets across 15m through 7D derived from live {analysis.token.venue} OHLCV bars
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 font-semibold text-sky-700 dark:text-sky-300">
                  Price TF: {(analysis.timeframe || timeframe).toUpperCase()}
                </span>
                <span>
                  RSI(14):{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {analysis.indicators.momentum.rsi14 !== null
                      ? analysis.indicators.momentum.rsi14.toFixed(1)
                      : '—'}
                  </strong>
                </span>
                <span>
                  Supertrend:{' '}
                  <strong
                    className={
                      analysis.indicators.trend.supertrend.direction === 'bullish'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    {analysis.indicators.trend.supertrend.direction}
                  </strong>
                </span>
                <span>
                  SMC Zone:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {analysis.smc.dealingRange.currentZone}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={handleCopyTelegram}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 font-sans text-[11px] font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap"
                >
                  {copiedTelegram ? <Check className="w-3 h-3 text-emerald-500" /> : <Send className="w-3 h-3" />}
                  <span>{copiedTelegram ? 'Copied!' : 'Copy Telegram'}</span>
                </button>
                <button
                  type="button"
                  disabled={downloadingGraph}
                  onClick={handleDownloadGraph}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 font-sans text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 whitespace-nowrap disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  <span>{downloadingGraph ? 'Saving...' : 'Download Forecast PNG'}</span>
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#070B12]/60 text-slate-700 dark:text-slate-200">
              <AlphaTrajectoryChart
                candles={analysis.candles}
                forecast24h={f24}
                forecast7d={f7d}
                supportLevel={analysis.smc.supportLevels[0] ?? null}
                resistanceLevel={analysis.smc.resistanceLevels[0] ?? null}
                svgRef={chartSvgRef}
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.07] text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Horizon</th>
                    <th className="py-3 px-4 text-right">Target Price</th>
                    <th className="py-3 px-4 text-right">Projected Move</th>
                    <th className="py-3 px-4 text-right">90% Expected Range</th>
                    <th className="py-3 px-4 text-right">Entry Zone</th>
                    <th className="py-3 px-4 text-right">Stop Loss</th>
                    <th className="py-3 px-4 text-right">TP1 · TP2</th>
                    <th className="py-3 px-4 text-right">R:R</th>
                    <th className="py-3 px-4 text-right">Bull / Bear Odds</th>
                    <th className="py-3 px-4 text-right">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] text-xs font-mono tabular-nums">
                  {analysis.forecasts.map((f) => {
                    const isUp = f.expectedChangePct >= 0;
                    const isShortIdea =
                      !isUp || (f.priceIdea?.bias && f.priceIdea.bias.toLowerCase().includes('short'));
                    const suppressed = Boolean(longOnlyMode && isShortIdea);
                    const idea = f.priceIdea;
                    const hasIdea = !suppressed && idea && idea.takeProfit1 > 0 && idea.stopLoss > 0;
                    return (
                      <tr
                        key={f.horizon}
                        className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {f.horizon}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-slate-900 dark:text-slate-100">
                          {suppressed ? '—' : formatPrice(f.predictedPrice)}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold">
                          {suppressed ? (
                            <span className="text-slate-400">Short Off</span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 ${
                                isUp
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {isUp ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowDownRight className="w-3.5 h-3.5" />
                              )}
                              {formatPct(f.expectedChangePct)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatPrice(f.lowerBound)} – {formatPrice(f.upperBound)}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {hasIdea && idea.entryZoneLow > 0
                            ? `${formatPrice(idea.entryZoneLow)} – ${formatPrice(idea.entryZoneHigh)}`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-right text-rose-600 dark:text-rose-400 whitespace-nowrap">
                          {hasIdea ? formatPrice(idea.stopLoss) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {hasIdea
                            ? `${formatPrice(idea.takeProfit1)} · ${formatPrice(idea.takeProfit2)}`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-right text-sky-700 dark:text-sky-300 whitespace-nowrap">
                          {hasIdea && idea.riskRewardRatio > 0 ? `${idea.riskRewardRatio}:1` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <span className="text-emerald-600 dark:text-emerald-400">{f.bullishProb}%</span> /{' '}
                          <span className="text-rose-600 dark:text-rose-400">{f.bearishProb}%</span>
                        </td>
                        <td className="py-3 px-4 text-right text-sky-700 dark:text-sky-300 font-semibold">
                          {f.confidence}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* MTF Confluence Strip */}
            {analysis.multiTimeframeConfluence.length > 0 && (
              <div className="px-5 py-3.5 border-t border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                  <Activity className="w-3.5 h-3.5 text-sky-500" />
                  <span>Multi-Timeframe Alignment:</span>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                  {analysis.multiTimeframeConfluence.map((tf) => (
                    <span key={tf.timeframe} className="inline-flex items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400">{tf.timeframe}</span>
                      <span
                        className={
                          tf.trend === 'Bullish'
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : tf.trend === 'Bearish'
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : 'text-amber-600 dark:text-amber-300'
                        }
                      >
                        {tf.trend}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      ) : null}

      <ShareTradeCardModal
        isOpen={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        data={
          analysis
            ? {
                mode: 'setup',
                cardKind: 'initial_announcement',
                symbol: analysis.token.symbol,
                assetClass: 'alpha',
                side:
                  longOnlyMode && analysis.consensusPlan.action === 'SHORT'
                    ? 'WAIT'
                    : analysis.consensusPlan.action,
                entryPrice: analysis.consensusPlan.entryPrice || getLiveAlphaPrice(analysis.token),
                tp1: analysis.consensusPlan.takeProfit1,
                tp2: analysis.consensusPlan.takeProfit2,
                stopLoss: analysis.consensusPlan.stopLoss,
                marketPrice: getLiveAlphaPrice(analysis.token),
                rr: analysis.consensusPlan.riskReward1,
                alignmentText: `${analysis.token.venue} · ${analysis.consensusPlan.alignedTimeframes}/${analysis.consensusPlan.totalTimeframes} TFs Aligned`,
                headline: analysis.verdictHeadline,
                timeframe: analysis.timeframe || timeframe,
                horizon: f24?.horizon || '24h',
                predictionSource: analysis.token.venue,
                signalLabel: analysis.signal.label,
                signalScore: analysis.signal.score,
                predictions: analysis.forecasts.map((f) => ({
                  horizon: f.horizon,
                  targetPrice: f.predictedPrice,
                  expectedChangePct: f.expectedChangePct,
                  lowerBound: f.lowerBound,
                  upperBound: f.upperBound,
                  confidence: f.confidence,
                  bullishProb: f.bullishProb,
                  bearishProb: f.bearishProb,
                })),
                candles: analysis.candles?.slice(-60),
                announcedAt: new Date().toISOString(),
              }
            : null
        }
      />
    </div>
  );
}
