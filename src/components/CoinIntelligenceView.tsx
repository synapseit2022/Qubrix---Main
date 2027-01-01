import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bell,
  Brain,
  Briefcase,
  Download,
  FileText,
  History,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  Waves,
} from 'lucide-react';
import { FastCoinChartPayload, FullCoinAnalysis } from '../../server/quant/scanner.ts';
import {
  AlertRule,
  LivePriceTick,
  OnChainAssetFlow,
  OnChainWhaleOverview,
  PaperTradeRecord,
  StructuredAiReport,
  WhaleTapeSummary,
} from '../types/quant.ts';
import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  formatShortDate,
  formatTimestamp,
  getSignalStyles,
  getTimeframeDurationMs,
} from '../utils/format.ts';
import { QuantChartBar, QuantProChart } from './QuantProChart.tsx';
import { PositionRiskCalculator } from './PositionRiskCalculator.tsx';
import { ConsensusSetupCard, planToHorizonPriceIdea } from './ConsensusSetupCard.tsx';
import { ShareTradeCardModal } from './ShareTradeCardModal.tsx';
import {
  findHistoricalAnalogs,
  ReplaySnapshot,
} from '../utils/quantReplayEngine.ts';
import {
  downloadCoinReportPdf,
  downloadCsvFile,
  downloadJsonFile,
  downloadMarkdownReport,
  formatCoinReportAsMarkdown,
  formatForecastsAsCsv,
} from '../utils/exportReport.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';

import { getDisplaySignal } from '../utils/signalMode.ts';
import type { PaperTradePrefill } from './PaperTradingView.tsx';

interface CoinIntelligenceViewProps {
  symbol: string;
  onSelectSymbol: (sym: string) => void;
  availableSymbols: string[];
  liveTick?: LivePriceTick | null;
  wsLive?: boolean;
  longOnlyMode?: boolean;
  onOpenAlertModal?: (symbol: string) => void;
  onQuickPaperTrade?: (prefill: PaperTradePrefill) => void;
  onCreateChartAlert?: (
    symbol: string,
    conditionType: 'price_above' | 'price_below',
    threshold: number,
    timeframe: string
  ) => Promise<boolean>;
  activeAlerts?: AlertRule[];
  onDeleteChartAlert?: (alertId: number) => Promise<void>;
  onOpenOnChain?: () => void;
  onSetupDispatched?: () => void;
  aiEnabled?: boolean;
  onToggleAiEnabled?: () => void;
  openTrades?: PaperTradeRecord[];
  maxPortfolioHeatPct?: number;
  pricePredictionsEnabled?: boolean;
  initialFocusSection?: 'predictions' | 'chart';
}

function CompositeSignalDial({ score, label }: { score: number; label: string }) {
  const clamped = Math.max(-100, Math.min(100, score));
  const normalized = (clamped + 100) / 200; // 0..1
  const r = 20;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - normalized);
  const stroke =
    score >= 30 ? '#10B981' : score <= -30 ? '#F43F5E' : '#F59E0B';

  return (
    <div className="flex items-center gap-3">
      <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="4"
          />
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 500ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        </svg>
        <span className="absolute font-mono tabular-nums text-[11px] font-bold text-slate-100">
          {score > 0 ? `+${score}` : score}
        </span>
      </div>
      <div>
        <div className="text-xs font-semibold" style={{ color: stroke }}>
          {label}
        </div>
        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
          Composite / 100
        </div>
      </div>
    </div>
  );
}

export function CoinIntelligenceView({
  symbol,
  onSelectSymbol,
  availableSymbols,
  liveTick,
  wsLive = false,
  longOnlyMode = false,
  onOpenAlertModal,
  onQuickPaperTrade,
  onCreateChartAlert,
  activeAlerts = [],
  onDeleteChartAlert,
  onOpenOnChain,
  onSetupDispatched,
  aiEnabled = false,
  onToggleAiEnabled,
  openTrades = [],
  maxPortfolioHeatPct = 6,
  pricePredictionsEnabled = true,
  initialFocusSection,
}: CoinIntelligenceViewProps) {
  const { getToken } = useAuth();
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [timeframe, setTimeframe] = useState<'15m' | '30m' | '1h' | '2h' | '4h' | '6h' | '12h' | '1d'>('1h');
  const [data, setData] = useState<FullCoinAnalysis | null>(null);
  const [chartOverride, setChartOverride] = useState<FastCoinChartPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jumpTicker, setJumpTicker] = useState('');
  const [liveSync, setLiveSync] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const loadedSymbolRef = useRef<string | null>(null);
  const predictionsSectionRef = useRef<HTMLDivElement | null>(null);
  const [predictionHorizonScope, setPredictionHorizonScope] = useState<'all' | 'intraday' | 'swing'>('all');
  const [forecastHistorySnapshots, setForecastHistorySnapshots] = useState<
    Array<{
      id: number;
      timeframe: string;
      horizon?: string;
      currentPrice: number;
      predictedPrice: number;
      actualPrice?: number | null;
      absErrorPct?: number | null;
      directionCorrect?: boolean | null;
      tp1Hit?: boolean | null;
      slHit?: boolean | null;
      expectedChangePct: number;
      confidence: number;
      createdAt: string;
    }>
  >([]);

  // Time-Travel Replay Sync + Historical Analog Jump State
  const [replayModeActive, setReplayModeActive] = useState(false);
  const [replaySnapshot, setReplaySnapshot] = useState<ReplaySnapshot | null>(null);
  const [externalReplayJump, setExternalReplayJump] = useState<{
    barIndex: number;
    nonce: number;
  } | null>(null);

  const handleReplayStateChange = useCallback(
    (snap: ReplaySnapshot | null, active: boolean) => {
      setReplayModeActive(active);
      setReplaySnapshot(snap);
    },
    []
  );

  // AI Report state
  const [aiReport, setAiReport] = useState<StructuredAiReport | null>(null);
  const [aiMeta, setAiMeta] = useState<{
    provider: string;
    modelName: string;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [includeAiInDownload, setIncludeAiInDownload] = useState(Boolean(aiEnabled));
  const [localQuantSummaryOpen, setLocalQuantSummaryOpen] = useState(false);

  useEffect(() => {
    setIncludeAiInDownload(Boolean(aiEnabled));
    if (!aiEnabled) {
      setLocalQuantSummaryOpen(false);
    }
  }, [aiEnabled]);

  // 1-second live candle countdown & live clock
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Non-blocking On-Chain & Live Whale Tape telemetry for active coin
  const [coinOnChainFlow, setCoinOnChainFlow] = useState<OnChainAssetFlow | null>(null);
  const [coinWhaleTape, setCoinWhaleTape] = useState<WhaleTapeSummary | null>(null);

  // Load full quantitative analysis when symbol changes (with AbortController for smooth fast coin switching)
  useEffect(() => {
    const controller = new AbortController();
    loadedSymbolRef.current = symbol;
    setChartOverride(null);
    setChartError(null);
    setCoinOnChainFlow(null);
    setCoinWhaleTape(null);

    async function loadFull() {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/quant/coin/${symbol}?timeframe=${timeframe}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as FullCoinAnalysis;
        if (!controller.signal.aborted) {
          setData(json);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to load coin intelligence');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadFull();

    getToken()
      .then((token) =>
        siteFetch(`/api/onchain/overview?symbol=${encodeURIComponent(symbol)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        })
      )
      .then((r) => (r.ok ? (r.json() as Promise<OnChainWhaleOverview>) : null))
      .then((oc) => {
        if (controller.signal.aborted || !oc) return;
        setCoinWhaleTape(oc.whaleTape ?? null);
        const matched = oc.assetFlows.find((a) => a.symbol === symbol.toUpperCase()) ?? null;
        setCoinOnChainFlow(matched);
      })
      .catch(() => {});

    getToken()
      .then((token) =>
        siteFetch(`/api/ai/reports/${symbol}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        })
      )
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!controller.signal.aborted && Array.isArray(rows) && rows[0]) {
          setAiReport(rows[0].reportJson as StructuredAiReport);
          setAiMeta({
            provider: rows[0].provider,
            modelName: rows[0].modelName,
            promptTokens: rows[0].promptTokens,
            completionTokens: rows[0].completionTokens,
            estimatedCostUsd: rows[0].estimatedCostUsd,
          });
        } else if (!controller.signal.aborted) {
          setAiReport(null);
          setAiMeta(null);
        }
      })
      .catch(() => {});

    getToken()
      .then((token) =>
        siteFetch(`/api/quant/forecasts/history/${symbol}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        })
      )
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!controller.signal.aborted) {
          setForecastHistorySnapshots(Array.isArray(rows) ? rows : []);
        }
      })
      .catch(() => {});

    return () => {
      controller.abort();
    };
  }, [symbol, getToken]);

  useEffect(() => {
    if (initialFocusSection === 'predictions' && data && predictionsSectionRef.current) {
      predictionsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [initialFocusSection, data]);

  // Fast Graph Timeframe Switcher (<350ms via /api/quant/chart/:symbol)
  const fetchTimeframeChart = useCallback(
    async (tf: string, signal?: AbortSignal) => {
      setChartLoading(true);
      setChartError(null);
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/quant/chart/${symbol}?timeframe=${tf}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal,
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `Chart feed HTTP ${res.status}`);
        }
        const json = (await res.json()) as FastCoinChartPayload;
        if (!signal?.aborted) {
          setChartOverride(json);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!signal?.aborted) {
          setChartError(err instanceof Error ? err.message : 'Unable to switch timeframe chart');
        }
      } finally {
        if (!signal?.aborted) setChartLoading(false);
      }
    },
    [symbol, getToken]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchTimeframeChart(timeframe, controller.signal);
    return () => controller.abort();
  }, [fetchTimeframeChart, timeframe]);

  // Live Auto-Refresh of active chart timeframe every 20s when Live Sync is active
  useEffect(() => {
    if (!liveSync) return;
    const id = setInterval(() => {
      fetchTimeframeChart(timeframe);
    }, 20_000);
    return () => clearInterval(id);
  }, [liveSync, fetchTimeframeChart, timeframe]);

  const handleGenerateAiReport = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/ai/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ symbol, timeframe, allowAi: aiEnabled }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const json = await res.json();
      setAiReport(json.report);
      setAiMeta({
        provider: json.provider,
        modelName: json.modelName,
        promptTokens: json.promptTokens,
        completionTokens: json.completionTokens,
        estimatedCostUsd: json.estimatedCostUsd,
      });
      setLocalQuantSummaryOpen(true);
      setIncludeAiInDownload(true);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI report generation failed');
    } finally {
      setAiLoading(false);
    }
  };

  // Prefer the fast timeframe chart payload whenever loaded for the active symbol
  const activeChartCandles = chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
    ? chartOverride.candles
    : data?.candles ?? [];
  const activeIndicators = chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
    ? chartOverride.indicators
    : data?.indicators;
  const activeSmc = chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
    ? chartOverride.smc
    : data?.smc;
  const activeCandleSource = chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
    ? chartOverride.candleSource
    : data?.candleSource ?? 'Exchange';
  const activeChartUpdated = chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
    ? chartOverride.lastUpdated
    : data?.lastUpdated ?? Date.now();

  const liveSpotPrice = liveTick?.price ?? data?.asset.currentPrice ?? 0;
  const liveChange24hPct = liveTick?.change24hPct ?? data?.asset.change24hPct ?? 0;

  const chartData = useMemo<QuantChartBar[]>(() => {
    if (!activeChartCandles || activeChartCandles.length === 0 || !activeIndicators) return [];
    const candlesCopy = activeChartCandles.map((c) => ({ ...c }));

    // Patch latest forming candle with live WebSocket price tick for real-time candle movement
    if (candlesCopy.length > 0 && liveTick && liveTick.price > 0) {
      const last = candlesCopy[candlesCopy.length - 1];
      last.close = liveTick.price;
      if (liveTick.price > last.high) last.high = liveTick.price;
      if (liveTick.price < last.low) last.low = liveTick.price;
    }

    const seriesMap = new Map(activeIndicators.series.map((s) => [s.timestamp, s]));
    return candlesCopy.map((c) => {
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
  }, [activeChartCandles, activeIndicators, liveTick]);

  const tfDurationMs = getTimeframeDurationMs(timeframe);
  const candleCloseRemainingMs = tfDurationMs - (nowMs % tfDurationMs);

  // Setup "Fingerprint" Historical Analog Matcher (tracks active Replay bar when replaying, or live bar)
  const analogAnalysis = useMemo(() => {
    if (!activeChartCandles || activeChartCandles.length < 60) return null;
    const targetIdx =
      replayModeActive && replaySnapshot
        ? replaySnapshot.replayIndex
        : activeChartCandles.length - 1;
    return findHistoricalAnalogs(activeChartCandles, targetIdx, 5);
  }, [activeChartCandles, replayModeActive, replaySnapshot]);

  const predictionPriceChartData = useMemo(() => {
    if (!data?.candles) return [];
    const slice = data.candles.slice(-40).map((c) => ({
      label: formatShortDate(c.timestamp),
      close: c.close,
    }));
    if (slice.length > 0 && liveSpotPrice > 0) {
      slice[slice.length - 1] = {
        ...slice[slice.length - 1],
        close: liveSpotPrice,
      };
    }
    return slice;
  }, [data?.candles, liveSpotPrice]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-28 rounded-xl qb-panel" />
        <div className="h-[440px] rounded-xl qb-panel" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-10 rounded-xl qb-panel text-center space-y-3">
        <div className="text-base font-semibold text-rose-400">Unable to load {symbol} analysis</div>
        <p className="text-sm text-slate-400">{error || 'Insufficient historical market feed'}</p>
      </div>
    );
  }

  const dispSig = getDisplaySignal(data.signal, longOnlyMode);
  const sigStyle = getSignalStyles(dispSig.label);
  const f24 = data.forecasts.find((f) => f.horizon === '24h');

  const bidDepth = data.derivatives.orderBook?.bidDepthUsd ?? 0;
  const askDepth = data.derivatives.orderBook?.askDepthUsd ?? 0;
  const totalBookDepth = bidDepth + askDepth;
  const bidDepthPct = totalBookDepth > 0 ? Math.round((bidDepth / totalBookDepth) * 100) : 50;

  const exportAiReport = includeAiInDownload && aiReport ? aiReport : null;
  const exportAiMeta = includeAiInDownload && aiReport ? aiMeta : null;
  const showAiPanel = Boolean(aiReport && (aiEnabled || localQuantSummaryOpen));

  const handleDownloadPdf = () => {
    downloadCoinReportPdf(data, exportAiReport, exportAiMeta);
  };

  const handleDownloadMarkdown = () => {
    const md = formatCoinReportAsMarkdown(data, exportAiReport, exportAiMeta);
    downloadMarkdownReport(`qubrix-${symbol.toLowerCase()}-${timeframe}-report.md`, md);
  };

  const handleDownloadJson = () => {
    downloadJsonFile(`qubrix-${symbol.toLowerCase()}-${timeframe}-report.json`, {
      company: 'Qubrix by Zorted Labs',
      generatedAt: new Date().toISOString(),
      symbol: data.asset.symbol,
      pair: data.asset.primaryPair,
      timeframe: data.timeframe,
      spotPrice: data.asset.currentPrice,
      signal: data.signal,
      multiTimeframeConfluence: data.multiTimeframeConfluence,
      forecasts: data.forecasts,
      smc: data.smc,
      derivatives: data.derivatives,
      aiIncluded: Boolean(exportAiReport),
      aiReport: exportAiReport,
      aiMeta: exportAiMeta,
    });
  };

  const handleDownloadPriceIdeasCsv = () => {
    const csv = formatForecastsAsCsv(data.asset.symbol, data.forecasts);
    downloadCsvFile(`qubrix-${symbol.toLowerCase()}-price-ideas.csv`, csv);
  };

  const activeSidebarSignal =
    replayModeActive && replaySnapshot ? replaySnapshot.signal : data.signal;
  const activeSidebarForecast24h =
    replayModeActive && replaySnapshot ? replaySnapshot.forecast24h : f24;
  const consensusIdea = data.consensusPlan
    ? planToHorizonPriceIdea(data.consensusPlan)
    : f24?.priceIdea ?? null;
  const activePlanBias = data.consensusPlan
    ? data.consensusPlan.action === 'SHORT' ||
      (data.consensusPlan.action === 'WAIT' && data.consensusPlan.alignmentStatus === 'bounce_downtrend')
      ? 'short'
      : 'long'
    : dispSig.score >= 0
      ? 'long'
      : 'short';

  return (
    <div className="space-y-6">
      {/* Institutional Asset Command Header */}
      <div className="p-5 sm:p-6 rounded-xl qb-panel-elevated flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <div className="flex items-center gap-2.5">
            {data.asset.image ? (
              <img
                src={data.asset.image}
                alt={data.asset.symbol}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full bg-white/[0.04] shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-xs font-mono text-slate-200 shrink-0">
                {data.asset.symbol.slice(0, 2)}
              </div>
            )}
            <select
              value={symbol}
              onChange={(e) => onSelectSymbol(e.target.value)}
              aria-label="Select asset"
              className="px-3 py-2 text-sm font-display font-bold bg-[#06090F] border border-white/[0.12] rounded-lg text-slate-50 focus:outline-none focus:border-sky-400/60"
            >
              {Array.from(new Set([symbol, ...availableSymbols])).map((sym) => (
                <option key={sym} value={sym}>
                  {sym}/USDT
                </option>
              ))}
            </select>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = jumpTicker.trim().toUpperCase().replace('/USDT', '').replace(/[^A-Z0-9]/g, '');
              if (clean) {
                onSelectSymbol(clean);
                setJumpTicker('');
              }
            }}
            className="flex items-center"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={jumpTicker}
                onChange={(e) => setJumpTicker(e.target.value)}
                placeholder="Any ticker (e.g. KAS)..."
                aria-label="Jump to any exchange ticker"
                className="w-36 sm:w-44 pl-8 pr-2 py-2 text-xs bg-[#06090F] border border-white/[0.1] rounded-l-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 text-xs font-medium bg-white/[0.04] border border-l-0 border-white/[0.1] rounded-r-lg text-slate-200 hover:bg-white/[0.08] transition-colors"
            >
              Go
            </button>
          </form>

          <div>
            <div className="flex items-baseline gap-3">
              <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-50">
                {formatPrice(liveSpotPrice)}
              </span>
              <span
                className={`text-sm font-mono tabular-nums font-semibold ${
                  liveChange24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatPct(liveChange24hPct)} (24H)
              </span>
              {wsLive && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  LIVE
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-slate-200 font-medium">{data.asset.name}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono tabular-nums">MCap {formatCompactUsd(data.asset.marketCap)}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono tabular-nums">Vol {formatCompactUsd(data.asset.volume24h)}</span>
              <span className="text-slate-600">·</span>
              <span>Source: {activeCandleSource}</span>
              <span className="text-slate-600">·</span>
              <span>{data.asset.exchanges.length} Venues</span>
              {data.asset.priceDispersionPct != null && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono tabular-nums" title="Cross-exchange VWAP price dispersion after ±1.5% outlier filter">
                    Disp {data.asset.priceDispersionPct}%
                  </span>
                </>
              )}
              {data.asset.markIndexSpreadBps != null && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono tabular-nums">
                    Mark/Idx {data.asset.markIndexSpreadBps > 0 ? '+' : ''}{data.asset.markIndexSpreadBps} bps
                  </span>
                </>
              )}
              <span className="text-slate-600">·</span>
              <span className="font-mono tabular-nums">Updated {formatTimestamp(liveTick?.updatedAt ?? activeChartUpdated)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 xl:justify-end">
          <CompositeSignalDial
            score={dispSig.score}
            label={dispSig.suppressedShort ? 'Short Signal OFF' : dispSig.displayLabel}
          />
          <div className="hidden sm:block h-8 w-px bg-white/[0.08]" />
          <div className="text-xs">
            <div className={`font-medium ${sigStyle.text}`}>
              {activeIndicators?.regime ?? data.signal.regime ?? data.indicators.regime}
            </div>
            <div className="text-slate-400 font-mono mt-0.5">
              {dispSig.suppressedShort
                ? 'Longs-Only Mode'
                : data.signal.conviction
                  ? `${data.signal.conviction} Conviction`
                  : 'Quant Regime'}
            </div>
          </div>
          {onOpenAlertModal && (
            <button
              onClick={() => onOpenAlertModal(symbol)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/30 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5" />
              Set Alert
            </button>
          )}
          {pricePredictionsEnabled && (
            <button
              type="button"
              onClick={() =>
                predictionsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-400/30 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              All Predictions
            </button>
          )}
          {onQuickPaperTrade && (
            <button
              onClick={() =>
                onQuickPaperTrade({
                  symbol,
                  side: longOnlyMode ? 'long' : activePlanBias,
                  entryPrice: data.consensusPlan?.entryPrice ?? liveSpotPrice,
                  stopLoss: data.consensusPlan?.stopLoss ?? f24?.priceIdea?.stopLoss ?? null,
                  takeProfit: data.consensusPlan?.takeProfit1 ?? f24?.priceIdea?.takeProfit1 ?? null,
                  notes: data.consensusPlan
                    ? `${data.consensusPlan.headline} (${data.consensusPlan.alignedTimeframes}/${data.consensusPlan.totalTimeframes} TFs)`
                    : `${timeframe} ${dispSig.displayLabel} (${dispSig.score > 0 ? `+${dispSig.score}` : dispSig.score})`,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <Briefcase className="w-3.5 h-3.5" />
              Paper Trade
            </button>
          )}
          <div className="flex flex-wrap items-center gap-0.5 p-1 bg-[#06090F] border border-white/[0.08] rounded-lg">
            {(['15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d'] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-1 text-xs font-mono rounded-md transition-colors ${
                  timeframe === tf
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Chart + Deterministic Signal Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8">
          <QuantProChart
            symbol={symbol}
            assetClass="crypto"
            timeframe={timeframe}
            bars={chartData}
            liveSpotPrice={liveSpotPrice}
            smc={activeSmc ?? data.smc}
            tradePlan={consensusIdea}
            derivatives={data.derivatives}
            longOnlyMode={longOnlyMode}
            wsLive={wsLive}
            liveSync={liveSync}
            onToggleLiveSync={() => setLiveSync((v) => !v)}
            chartLoading={chartLoading}
            chartError={chartError}
            onRetryChart={() => fetchTimeframeChart(timeframe)}
            candleCloseRemainingMs={candleCloseRemainingMs}
            candleSource={activeCandleSource}
            onReplayStateChange={handleReplayStateChange}
            externalReplayJump={externalReplayJump}
            onCreatePriceAlert={
              onCreateChartAlert
                ? (cond, threshold) => onCreateChartAlert(symbol, cond, threshold, timeframe)
                : undefined
            }
            activeAlerts={activeAlerts}
            onDeletePriceAlert={onDeleteChartAlert}
            onOpenAlertModal={onOpenAlertModal ? () => onOpenAlertModal(symbol) : undefined}
            openPositions={openTrades}
          />
        </div>

        {/* Deterministic Signal Engine & 24H Forecast (Syncs automatically with Time-Travel Replay!) */}
        <div className="xl:col-span-4 space-y-5">
          <div className={`p-5 rounded-xl qb-panel space-y-4 ${replayModeActive ? 'ring-1 ring-amber-400/35' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">
                {replayModeActive ? 'Replay Signal Breakdown' : 'Deterministic Signal Breakdown'}
              </h3>
              <span className={`font-mono text-xs ${replayModeActive ? 'text-amber-300' : 'text-slate-400'}`}>
                {replayModeActive && replaySnapshot
                  ? formatShortDate(replaySnapshot.timestamp)
                  : '-100 to +100'}
              </span>
            </div>
            <div className="space-y-2.5 text-xs">
              {Object.entries(activeSidebarSignal.components).map(([key, comp]) => (
                <div key={key} className="space-y-1">
                  <div className="flex justify-between text-slate-300">
                    <span className="capitalize">{key} ({comp.weight}%)</span>
                    <span className={`font-mono tabular-nums font-medium ${comp.raw >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {comp.raw > 0 ? '+' : ''}
                      {comp.raw}
                    </span>
                  </div>
                  <div className="h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, Math.abs(comp.raw))}%` }}
                      className={comp.raw >= 0 ? 'h-full bg-emerald-400' : 'h-full bg-rose-400'}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-white/[0.07] space-y-1.5">
              <div className="text-xs font-medium text-slate-200">Signal Drivers</div>
              <ul className="space-y-1 text-xs text-slate-400 list-disc pl-4 leading-relaxed">
                {activeSidebarSignal.reasoning.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>

          {replayModeActive && activeSidebarForecast24h ? (
            <div className="p-5 rounded-xl qb-panel space-y-3.5 ring-1 ring-amber-400/35">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">Replay Bar Snapshot</h3>
                <span className="text-xs font-mono tabular-nums text-sky-300">
                  Conf {activeSidebarForecast24h.confidence}%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <div className="font-sans text-slate-400">Entry Ref</div>
                  <div className="text-sm font-semibold text-slate-50 mt-0.5">
                    {formatPrice(activeSidebarForecast24h.currentPrice)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-slate-400">SL Invalid.</div>
                  <div className="text-sm font-semibold text-rose-400 mt-0.5">
                    {formatPrice(activeSidebarForecast24h.priceIdea?.stopLoss ?? activeSidebarForecast24h.bearishTarget)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-slate-400">TP 1</div>
                  <div className="text-emerald-400 mt-0.5">
                    {formatPrice(activeSidebarForecast24h.priceIdea?.takeProfit1 ?? activeSidebarForecast24h.bullishTarget)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-slate-400">TP 2</div>
                  <div className="text-emerald-300 mt-0.5">
                    {formatPrice(activeSidebarForecast24h.priceIdea?.takeProfit2 ?? activeSidebarForecast24h.upperBound)}
                  </div>
                </div>
              </div>
            </div>
          ) : data.consensusPlan ? (
            (() => {
              const cp = data.consensusPlan;
              const hideShort =
                longOnlyMode &&
                (cp.action === 'SHORT' ||
                  (cp.action === 'WAIT' && cp.alignmentStatus === 'bounce_downtrend'));
              return (
                <div className="p-5 rounded-xl qb-panel space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">MTF Consensus Trade Setup</h3>
                    <span
                      className={`text-xs font-mono font-bold ${
                        hideShort
                          ? 'text-slate-400'
                          : cp.action === 'LONG'
                            ? 'text-emerald-400'
                            : cp.action === 'SHORT'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                      }`}
                    >
                      {hideShort ? 'SHORT OFF' : `${cp.action} (${cp.alignedTimeframes}/${cp.totalTimeframes} TFs)`}
                    </span>
                  </div>
                  {hideShort ? (
                    <p className="text-xs text-slate-400">
                      Bearish higher-timeframe bias hidden while Longs-Only Mode is active.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                        <div>
                          <div className="font-sans text-slate-400">Entry</div>
                          <div className="text-base font-semibold text-slate-50 mt-0.5">
                            {formatPrice(cp.entryPrice)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-slate-400">SL (Invalidation)</div>
                          <div className="text-base font-semibold text-rose-400 mt-0.5">
                            {formatPrice(cp.stopLoss)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-slate-400">TP 1 ({cp.riskReward1}:1)</div>
                          <div className="text-emerald-400 font-semibold mt-0.5">
                            {formatPrice(cp.takeProfit1)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-slate-400">TP 2 ({cp.riskReward2}:1)</div>
                          <div className="text-emerald-300 font-semibold mt-0.5">
                            {formatPrice(cp.takeProfit2)}
                          </div>
                        </div>
                      </div>
                      <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300">
                        <span>HTF: {cp.htfBias} · LTF: {cp.ltfBias}</span>
                        <span className="text-sky-300">TP1 Odds {cp.tp1HitProbPct}%</span>
                      </div>
                    </>
                  )}
                </div>
              );
            })()
          ) : null}
        </div>
      </div>

      {/* Setup "Fingerprint" Historical Analog Matcher (Synced with Live Bar or Replay Cursor) */}
      {analogAnalysis && analogAnalysis.matches.length > 0 && (
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <History className="w-4 h-4 text-sky-400" />
                Setup &ldquo;Fingerprint&rdquo; Historical Analog Matcher ({timeframe})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Top {analogAnalysis.matches.length} non-overlapping historical bars matching{' '}
                {replayModeActive ? `Replay @ ${formatShortDate(analogAnalysis.targetTimestamp)}` : 'current live setup'}{' '}
                across RSI, EMA20 extension, BB width, ATR%, momentum &amp; volume ratio
              </p>
            </div>
            <div className="flex items-center gap-4 font-mono tabular-nums text-xs">
              {analogAnalysis.winRatePct != null && (
                <div>
                  <span className="text-slate-400 font-sans">Analog Positive Rate: </span>
                  <span className={analogAnalysis.winRatePct >= 50 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                    {analogAnalysis.winRatePct}%
                  </span>
                </div>
              )}
              {analogAnalysis.avgForwardReturnPct != null && (
                <div>
                  <span className="text-slate-400 font-sans">Avg +24b Move: </span>
                  <span className={analogAnalysis.avgForwardReturnPct >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                    {formatPct(analogAnalysis.avgForwardReturnPct)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Historical Date</th>
                  <th className="py-2.5 px-4 text-right">Fingerprint Match</th>
                  <th className="py-2.5 px-4 text-right">Spot Price</th>
                  <th className="py-2.5 px-4 text-right">RSI (14)</th>
                  <th className="py-2.5 px-4 text-right">+6 Bars</th>
                  <th className="py-2.5 px-4 text-right">+12 Bars</th>
                  <th className="py-2.5 px-4 text-right">+24 Bars</th>
                  <th className="py-2.5 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {analogAnalysis.matches.map((m) => (
                  <tr key={m.barIndex} className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors">
                    <td className="py-2.5 px-4 text-slate-200">{formatShortDate(m.timestamp)}</td>
                    <td className="py-2.5 px-4 text-right font-semibold text-sky-300">{m.similarityPct}%</td>
                    <td className="py-2.5 px-4 text-right text-slate-100">{formatPrice(m.price)}</td>
                    <td className="py-2.5 px-4 text-right text-slate-300">{m.rsi14}</td>
                    <td className={`py-2.5 px-4 text-right ${(m.ret6bPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {m.ret6bPct != null ? formatPct(m.ret6bPct) : '—'}
                    </td>
                    <td className={`py-2.5 px-4 text-right ${(m.ret12bPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {m.ret12bPct != null ? formatPct(m.ret12bPct) : '—'}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-semibold ${(m.ret24bPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {m.ret24bPct != null ? formatPct(m.ret24bPct) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-sans">
                      <button
                        type="button"
                        onClick={() => setExternalReplayJump({ barIndex: m.barIndex, nonce: Date.now() })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 text-[11px] font-medium whitespace-nowrap"
                      >
                        <History className="w-3 h-3" />
                        Jump Replay
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Multi-Timeframe Confluence & Unified MTF Consensus Setup */}
      <div className="space-y-6">
        {data.multiTimeframeConfluence && data.multiTimeframeConfluence.length > 0 && (
          <div className="rounded-xl qb-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Multi-Timeframe Trend & Structure Confluence
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Coin verdict stays locked across all chart timeframes — click any card to inspect that chart candle interval
                </p>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                15m · 1h · 2h · 4h · 6h · 1d Alignment
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-white/[0.06] text-xs">
              {data.multiTimeframeConfluence.map((mtf) => (
                <button
                  type="button"
                  key={mtf.timeframe}
                  onClick={() => setTimeframe(mtf.timeframe)}
                  className={`p-4 text-left transition-colors space-y-2 ${
                    timeframe === mtf.timeframe
                      ? 'bg-sky-500/[0.1] ring-1 ring-inset ring-sky-400/35'
                      : 'bg-[#0B1019] hover:bg-[#0F1623]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-100">{mtf.timeframe}</span>
                    <span
                      className={`font-semibold ${
                        mtf.trend === 'Bullish'
                          ? 'text-emerald-400'
                          : mtf.trend === 'Bearish'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {mtf.trend}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums flex justify-between">
                    <span>RSI(14)</span>
                    <span className="text-slate-200">{mtf.rsi14 ?? '—'}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono flex justify-between">
                    <span>EMA20/50</span>
                    <span className="text-slate-200 capitalize">{mtf.emaAlignment}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono flex justify-between">
                    <span>SMC</span>
                    <span className="text-slate-200 capitalize">{mtf.smcBias}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        <ConsensusSetupCard
          symbol={symbol}
          assetClass="crypto"
          plan={data.consensusPlan}
          longOnlyMode={longOnlyMode}
          replayModeActive={replayModeActive}
          onSetupDispatched={onSetupDispatched}
          onQuickPaperTrade={onQuickPaperTrade}
          onOpenAlertModal={onOpenAlertModal ? () => onOpenAlertModal(symbol) : undefined}
          onExportCsv={handleDownloadPriceIdeasCsv}
          onShareCard={() => setShareCardOpen(true)}
        />
      </div>

      {/* Complete 12-Horizon Price Predictions & Calibration Engine (Inside Coin Details) */}
      {pricePredictionsEnabled && (
        <section id="coin-price-predictions" ref={predictionsSectionRef} className="space-y-5">
          <div className="rounded-xl qb-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-sky-400" />
                  All-Horizon Price Predictions &amp; Calibration — {symbol}/USDT
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  12-horizon ensemble forecasts (15m to 30d), 90% confidence intervals, OOB model accuracy, and logged historical calibration
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-[#06090F] border border-white/[0.08] text-xs">
                  {(
                    [
                      { id: 'all', label: 'All 12 Horizons' },
                      { id: 'intraday', label: 'Intraday (15m–12h)' },
                      { id: 'swing', label: 'Swing (24h–30d)' },
                    ] as const
                  ).map((scope) => (
                    <button
                      key={scope.id}
                      type="button"
                      onClick={() => setPredictionHorizonScope(scope.id)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        predictionHorizonScope === scope.id
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {scope.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleDownloadPriceIdeasCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Forecasts CSV
                </button>
              </div>
            </div>

            {f24?.advancedMl && (
              <div className="px-5 py-2.5 border-b border-white/[0.06] bg-white/[0.02] flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-mono tabular-nums text-slate-300">
                <span
                  className={`font-semibold ${
                    f24.advancedMl.hmmRegime === 'breakout'
                      ? 'text-emerald-300'
                      : f24.advancedMl.hmmRegime === 'flush'
                        ? 'text-rose-300'
                        : f24.advancedMl.hmmRegime === 'chop'
                          ? 'text-amber-300'
                          : 'text-sky-300'
                  }`}
                >
                  HMM: {f24.advancedMl.hmmRegimeLabel} ({f24.advancedMl.hmmPersistencePct}%)
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  HAR-RV+GARCH Vol: <strong className="text-slate-100">{f24.advancedMl.harRvGarchVolPct}%</strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  Q10–Q90 Cone:{' '}
                  <strong className="text-slate-100">
                    {formatPrice(f24.advancedMl.quantileQ10Price)} – {formatPrice(f24.advancedMl.quantileQ90Price)}
                  </strong>{' '}
                  <span className="text-slate-400">({f24.advancedMl.quantileSkewRatio}x skew)</span>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  VPIN Flow:{' '}
                  <strong
                    className={
                      f24.advancedMl.vpinBreakoutVerdict === 'fakeout_risk'
                        ? 'text-rose-400'
                        : f24.advancedMl.vpinBreakoutVerdict === 'clean_breakout' ||
                            f24.advancedMl.vpinBreakoutVerdict === 'squeeze_setup'
                          ? 'text-emerald-400'
                          : 'text-slate-200'
                    }
                  >
                    {f24.advancedMl.vpinBreakoutVerdict.replace(/_/g, ' ')}
                  </strong>{' '}
                  ({f24.advancedMl.vpinToxicityPct}%)
                </span>
                {f24.advancedMl.leadLagRegime && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      VAR-X Lead-Lag:{' '}
                      <strong
                        className={
                          f24.advancedMl.leadLagRegime === 'btc_lead_up' ||
                          f24.advancedMl.leadLagRegime === 'eth_alt_rotation'
                            ? 'text-emerald-300'
                            : f24.advancedMl.leadLagRegime === 'btc_lead_down'
                              ? 'text-rose-300'
                              : 'text-sky-300'
                        }
                      >
                        {f24.advancedMl.leadLagRegime.replace(/_/g, ' ')}
                      </strong>{' '}
                      <span className="text-slate-400">
                        ({(f24.advancedMl.leadLagSpilloverPct ?? 0) >= 0 ? '+' : ''}
                        {f24.advancedMl.leadLagSpilloverPct ?? 0}% · {f24.advancedMl.leadLagLagBars ?? 1}b)
                      </span>
                    </span>
                  </>
                )}
                {f24.advancedMl.termStructureState && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Carry/Liq:{' '}
                      <strong
                        className={
                          f24.advancedMl.termStructureState === 'backwardation_squeeze'
                            ? 'text-emerald-300'
                            : f24.advancedMl.termStructureState === 'steep_contango_flush'
                              ? 'text-rose-300'
                              : 'text-slate-200'
                        }
                      >
                        {f24.advancedMl.termStructureState.replace(/_/g, ' ')}
                      </strong>{' '}
                      <span className="text-slate-400">(Crowd {f24.advancedMl.crowdingIndexPct ?? 0}%)</span>
                    </span>
                  </>
                )}
                {f24.advancedMl.tcnSeqExpectedPct != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      TCN-Seq:{' '}
                      <strong className={f24.advancedMl.tcnSeqExpectedPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                        {f24.advancedMl.tcnSeqExpectedPct >= 0 ? '+' : ''}
                        {f24.advancedMl.tcnSeqExpectedPct}%
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.executionVerdict && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Exec Filter:{' '}
                      <strong
                        className={
                          f24.advancedMl.executionVerdict === 'cost_blocked'
                            ? 'text-rose-400'
                            : f24.advancedMl.executionVerdict === 'tight_margin'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }
                      >
                        {f24.advancedMl.executionVerdict.replace(/_/g, ' ')}
                      </strong>{' '}
                      <span className="text-slate-400">
                        ({f24.advancedMl.netExpectedEdgePct ?? 0}% net · {f24.advancedMl.executionCostBps ?? 0} bps)
                      </span>
                    </span>
                  </>
                )}
                {f24.advancedMl.crossSectionalRankPct != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      BTC-Neutral Rank: <strong className="text-sky-300">{f24.advancedMl.crossSectionalRankPct}th pct</strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.isotonicApplied && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-emerald-300">PAVA Isotonic Calibrated</span>
                  </>
                )}
                {f24.advancedMl.patchTstExpectedPct != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      PatchTST:{' '}
                      <strong className={f24.advancedMl.patchTstExpectedPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                        {f24.advancedMl.patchTstExpectedPct >= 0 ? '+' : ''}
                        {f24.advancedMl.patchTstExpectedPct}%
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.gnnContagionPct != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      GNN Sync:{' '}
                      <strong className="text-sky-300">
                        {f24.advancedMl.gnnContagionPct >= 0 ? '+' : ''}
                        {f24.advancedMl.gnnContagionPct}% ({f24.advancedMl.gnnSyncPct ?? 0}% sync)
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.hawkesImbalancePct != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Hawkes OBI:{' '}
                      <strong className={f24.advancedMl.hawkesImbalancePct >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                        {f24.advancedMl.hawkesImbalancePct >= 0 ? '+' : ''}
                        {f24.advancedMl.hawkesImbalancePct}%
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.bstsReturnPct != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      BSTS Macro:{' '}
                      <strong className={f24.advancedMl.bstsReturnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                        {f24.advancedMl.bstsReturnPct >= 0 ? '+' : ''}
                        {f24.advancedMl.bstsReturnPct}%
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.metaFilterTopDriver && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Meta-Filter: <strong className="text-slate-100">{f24.advancedMl.metaFilterTopDriver}</strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.ppoExitAction && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      PPO Exit:{' '}
                      <strong
                        className={
                          f24.advancedMl.ppoExitAction === 'tighten_stop'
                            ? 'text-rose-300'
                            : f24.advancedMl.ppoExitAction === 'partial_scale_out'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }
                      >
                        {f24.advancedMl.ppoExitAction.replace(/_/g, ' ')}
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.kellySizingMult != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Safe-RL Kelly:{' '}
                      <strong className="text-sky-300">
                        {f24.advancedMl.kellySizingMult.toFixed(2)}x ({f24.advancedMl.recommendedRiskPct ?? 1}% risk)
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.catalystSentimentScore != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Catalyst NLP:{' '}
                      <strong
                        className={
                          (f24.advancedMl.catalystEventRiskPct ?? 0) >= 52
                            ? 'text-amber-300'
                            : f24.advancedMl.catalystSentimentScore >= 0.15
                              ? 'text-emerald-300'
                              : 'text-slate-200'
                        }
                      >
                        {f24.advancedMl.catalystSentimentScore >= 0 ? '+' : ''}
                        {f24.advancedMl.catalystSentimentScore} (shock {f24.advancedMl.catalystEventRiskPct ?? 0}%)
                      </strong>
                    </span>
                  </>
                )}
                {f24.advancedMl.conformalRadiusPct != null && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>
                      Conformal P90: <strong className="text-slate-100">±{f24.advancedMl.conformalRadiusPct}%</strong>
                    </span>
                  </>
                )}
              </div>
            )}

            {/* 12-Horizon Forecast Matrix Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                    <th className="py-2.5 px-3">Horizon</th>
                    <th className="py-2.5 px-3 text-right">Predicted Target</th>
                    <th className="py-2.5 px-3 text-right">Expected Move</th>
                    <th className="py-2.5 px-3 text-right">90% Interval (Low – High)</th>
                    <th className="py-2.5 px-3">Bull / Neut / Bear Odds</th>
                    <th className="py-2.5 px-3 text-right">Confidence</th>
                    <th className="py-2.5 px-3 text-right">OOB Accuracy</th>
                    <th className="py-2.5 px-3 text-right">Entry Zone</th>
                    <th className="py-2.5 px-3 text-right">Stop Loss</th>
                    <th className="py-2.5 px-3 text-right">TP1</th>
                    <th className="py-2.5 px-3 text-right">TP2</th>
                    <th className="py-2.5 px-3 text-right">R:R</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                  {data.forecasts
                    .filter((f) => {
                      if (predictionHorizonScope === 'intraday') {
                        return ['15m', '30m', '1h', '2h', '4h', '6h', '12h'].includes(f.horizon);
                      }
                      if (predictionHorizonScope === 'swing') {
                        return ['24h', '3d', '7d', '14d', '30d'].includes(f.horizon);
                      }
                      return true;
                    })
                    .map((f) => {
                      const idea = f.priceIdea;
                      const isBearishIdea =
                        f.expectedChangePct < 0 ||
                        (idea?.bias && idea.bias.toLowerCase().includes('short'));
                      const suppressShortTarget = Boolean(longOnlyMode && isBearishIdea);
                      const hasIdea = Boolean(
                        !suppressShortTarget && idea && idea.takeProfit1 > 0 && idea.stopLoss > 0
                      );
                      const btEnsemble = data.backtestsByHorizon?.[f.horizon]?.Ensemble;
                      return (
                        <tr
                          key={f.horizon}
                          className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors"
                        >
                          <td className="py-2.5 px-3 font-bold text-slate-100 uppercase">
                            {f.horizon}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-100">
                            {formatPrice(f.predictedPrice)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold ${
                              f.expectedChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(f.expectedChangePct)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-300 whitespace-nowrap">
                            {formatPrice(f.lowerBound)} – {formatPrice(f.upperBound)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <div className="w-24 h-2 rounded-full overflow-hidden flex bg-white/[0.06]">
                                <div style={{ width: `${f.bullishProb}%` }} className="bg-emerald-500" />
                                <div style={{ width: `${f.neutralProb}%` }} className="bg-amber-400" />
                                <div style={{ width: `${f.bearishProb}%` }} className="bg-rose-500" />
                              </div>
                              <span className="text-[11px] text-slate-300">
                                {f.bullishProb}%/{f.bearishProb}%
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-sky-300 font-semibold">
                            {f.confidence}%
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-200">
                            {btEnsemble ? `${btEnsemble.directionalAccuracyPct}%` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-200 whitespace-nowrap">
                            {suppressShortTarget ? (
                              <span className="text-slate-500 font-sans">Short Off</span>
                            ) : hasIdea && idea.entryZoneLow > 0 ? (
                              `${formatPrice(idea.entryZoneLow)} – ${formatPrice(idea.entryZoneHigh)}`
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-rose-400 whitespace-nowrap">
                            {hasIdea ? (
                              formatPrice(idea.stopLoss)
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-emerald-400 font-semibold whitespace-nowrap">
                            {hasIdea ? (
                              formatPrice(idea.takeProfit1)
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-emerald-300 whitespace-nowrap">
                            {hasIdea && idea.takeProfit2 > 0 ? (
                              formatPrice(idea.takeProfit2)
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-sky-300 whitespace-nowrap">
                            {hasIdea && idea.riskRewardRatio > 0 ? (
                              `${idea.riskRewardRatio.toFixed(2)}:1`
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Canonical Target Trajectory Chart + Directional Odds + Cloud SQL History */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-6 p-5 rounded-xl qb-panel space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-100">
                    Canonical Setup Price Bands (40-Bar Close vs Entry / TP1 / TP2 / SL)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Live consensus execution bands anchored on recent exchange closes
                  </p>
                </div>
                {f24 && (
                  <span className="text-xs font-mono tabular-nums text-sky-300">
                    24H Est: {formatPrice(f24.predictedPrice)} ({formatPct(f24.expectedChangePct)})
                  </span>
                )}
              </div>
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={predictionPriceChartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={20} />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fill: '#64748B', fontSize: 10 }}
                      width={74}
                      tickFormatter={(v: number) => (v >= 100 ? `$${v.toFixed(0)}` : `$${v.toFixed(3)}`)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#070B13',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(v: unknown) => [formatPrice(Number(v)), 'Spot Close']}
                    />
                    {data.consensusPlan &&
                      !(
                        longOnlyMode &&
                        (data.consensusPlan.action === 'SHORT' ||
                          (data.consensusPlan.action === 'WAIT' &&
                            data.consensusPlan.alignmentStatus === 'bounce_downtrend'))
                      ) && (
                        <>
                          <ReferenceLine
                            y={data.consensusPlan.entryPrice}
                            stroke="#94A3B8"
                            strokeDasharray="3 3"
                            label={{ value: 'Entry', fill: '#CBD5E1', fontSize: 10, position: 'insideTopLeft' }}
                          />
                          <ReferenceLine
                            y={data.consensusPlan.takeProfit1}
                            stroke="#10B981"
                            strokeDasharray="4 2"
                            label={{ value: 'TP 1', fill: '#34D399', fontSize: 10, position: 'insideTopRight' }}
                          />
                          <ReferenceLine
                            y={data.consensusPlan.takeProfit2}
                            stroke="#34D399"
                            strokeDasharray="2 2"
                            label={{ value: 'TP 2', fill: '#6EE7B7', fontSize: 10, position: 'insideTopRight' }}
                          />
                          <ReferenceLine
                            y={data.consensusPlan.stopLoss}
                            stroke="#F43F5E"
                            strokeDasharray="4 2"
                            label={{ value: 'SL', fill: '#FB7185', fontSize: 10, position: 'insideBottomRight' }}
                          />
                        </>
                      )}
                    <Area
                      type="monotone"
                      dataKey="close"
                      fill="#38BDF8"
                      fillOpacity={0.08}
                      stroke="none"
                    />
                    <Line type="monotone" dataKey="close" stroke="#E2E8F0" strokeWidth={2} dot={false} name="Close" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div
              key={`coin-24h-target-${symbol}-${f24?.predictedPrice ?? 'none'}-${data.lastUpdated}`}
              className="qb-calc-slide-pulse xl:col-span-3 p-5 rounded-xl qb-panel space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-100">24H Probabilities</h4>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  OOB{' '}
                  {data.backtestsByHorizon?.['24h']?.Ensemble
                    ? `${data.backtestsByHorizon['24h'].Ensemble.directionalAccuracyPct}%`
                    : '—'}
                </span>
              </div>
              {f24 && (
                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-emerald-400 font-medium">Bullish Probability</span>
                    <span className="font-mono tabular-nums text-slate-100">{f24.bullishProb}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-amber-300 font-medium">
                      Neutral (±{f24.neutralThresholdPct}%)
                    </span>
                    <span className="font-mono tabular-nums text-slate-100">{f24.neutralProb}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-rose-400 font-medium">Bearish Probability</span>
                    <span className="font-mono tabular-nums text-slate-100">{f24.bearishProb}%</span>
                  </div>
                  <div className="h-2.5 rounded-full overflow-hidden flex bg-white/[0.06] mt-2">
                    <div style={{ width: `${f24.bullishProb}%` }} className="bg-emerald-500" />
                    <div style={{ width: `${f24.neutralProb}%` }} className="bg-amber-400" />
                    <div style={{ width: `${f24.bearishProb}%` }} className="bg-rose-500" />
                  </div>
                  <div className="pt-3 border-t border-white/[0.07] space-y-1.5 font-mono tabular-nums">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400 font-sans">Bullish 24H Target</span>
                      <span className="text-emerald-400">{formatPrice(f24.bullishTarget)}</span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400 font-sans">Base Ensemble 24H</span>
                      <span className="text-slate-100">{formatPrice(f24.predictedPrice)}</span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400 font-sans">Bearish 24H Target</span>
                      <span className="text-rose-400">{formatPrice(f24.bearishTarget)}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="xl:col-span-3 rounded-xl qb-panel overflow-hidden flex flex-col">
              <div className="px-4 py-3.5 border-b border-white/[0.07]">
                <h4 className="text-sm font-semibold text-slate-100">Logged &amp; Graded Predictions</h4>
              </div>
              <div className="divide-y divide-white/[0.05] max-h-[260px] overflow-y-auto text-xs font-mono tabular-nums flex-1">
                {forecastHistorySnapshots.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 font-sans">
                    Prediction snapshots log automatically for live TP1/SL accuracy calibration.
                  </div>
                ) : (
                  forecastHistorySnapshots.map((snap) => (
                    <div key={snap.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-slate-200 truncate">
                          <span className="text-sky-300 mr-1.5">[{snap.horizon ?? '24h'}]</span>
                          {formatPrice(snap.currentPrice)} → {formatPrice(snap.predictedPrice)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(snap.createdAt).toLocaleString()}
                          {snap.actualPrice != null && (
                            <span className="ml-1.5 text-slate-300">
                              · Act: {formatPrice(snap.actualPrice)} ({snap.absErrorPct?.toFixed(2)}% err)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={snap.expectedChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {formatPct(snap.expectedChangePct)}
                        </div>
                        {snap.directionCorrect != null ? (
                          <div className={`text-[10px] ${snap.directionCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {snap.directionCorrect ? 'DIR OK' : 'DIR MISS'}
                            {snap.tp1Hit ? ' · TP1' : snap.slHit ? ' · SL' : ''}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-500">Pending</div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Technical Indicators Matrix + Smart Money Concepts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Technical Indicators Hairline Grid */}
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07]">
            <h3 className="text-sm font-semibold text-slate-100">Technical & Quantitative Indicators</h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-white/[0.06] text-xs">
            {[
              ['Market Regime', data.indicators.regime],
              ['HMA (20) / Slope', `${formatPrice(data.indicators.trend.hma20)} (${formatPct(data.indicators.trend.hmaSlopePct)})`],
              ['Choppiness (14)', `${data.indicators.trend.chop14 !== null ? data.indicators.trend.chop14.toFixed(1) : '—'}${data.indicators.trend.chop14 !== null ? (data.indicators.trend.chop14 > 61.8 ? ' (Chop)' : data.indicators.trend.chop14 < 38.2 ? ' (Trend)' : '') : ''}`],
              ['SMA 20 / 50', `${formatPrice(data.indicators.trend.sma20)} / ${formatPrice(data.indicators.trend.sma50)}`],
              ['SMA 100 / 200', `${formatPrice(data.indicators.trend.sma100)} / ${formatPrice(data.indicators.trend.sma200)}`],
              ['EMA 9 / 20', `${formatPrice(data.indicators.trend.ema9)} / ${formatPrice(data.indicators.trend.ema20)}`],
              ['ADX (14)', `${data.indicators.trend.adx.adx?.toFixed(1) ?? '—'} (+DI ${data.indicators.trend.adx.plusDI?.toFixed(1) ?? '—'})`],
              ['Parabolic SAR', formatPrice(data.indicators.trend.parabolicSar)],
              ['Ichimoku Bias', data.indicators.trend.ichimoku.cloudBias],
              ['RSI 7 / 14 / 21', `${data.indicators.momentum.rsi7?.toFixed(1) ?? '—'} / ${data.indicators.momentum.rsi14?.toFixed(1) ?? '—'} / ${data.indicators.momentum.rsi21?.toFixed(1) ?? '—'}`],
              ['RSI Divergence', data.indicators.momentum.rsiDivergence.toUpperCase()],
              ['Fisher / TRIX(15)', `${data.indicators.momentum.fisherTransform?.toFixed(2) ?? '—'} / ${data.indicators.momentum.trix15 !== null ? `${data.indicators.momentum.trix15.toFixed(3)}%` : '—'}`],
              ['Stoch RSI K/D', `${data.indicators.momentum.stochRsi.k?.toFixed(1) ?? '—'} / ${data.indicators.momentum.stochRsi.d?.toFixed(1) ?? '—'}`],
              ['CCI (20) / Will %R', `${data.indicators.momentum.cci20?.toFixed(1) ?? '—'} / ${data.indicators.momentum.williamsR14?.toFixed(1) ?? '—'}`],
              ['ATR (14)', `${formatPrice(data.indicators.volatility.atr14)} (${data.indicators.volatility.atrPct?.toFixed(2) ?? '—'}%)`],
              ['TTM Squeeze / Z(20)', `${data.indicators.volatility.ttmSqueeze ? 'ACTIVE' : 'Off'} / ${data.indicators.volatility.zScore20?.toFixed(2) ?? '—'}`],
              ['Hist Volatility', `${data.indicators.volatility.historicalVolatilityPct?.toFixed(1) ?? '—'}% ann.`],
              ['VWAP / Dist %', `${formatPrice(data.indicators.volume.vwap)} (${formatPct(data.indicators.volume.vwapDistancePct)})`],
              ['MFI (14) / CMF (20)', `${data.indicators.volume.mfi14?.toFixed(1) ?? '—'} / ${data.indicators.volume.cmf20?.toFixed(3) ?? '—'}`],
              ['Buy Pressure (10b)', data.indicators.volume.buyingPressurePct !== null ? `${data.indicators.volume.buyingPressurePct.toFixed(1)}%` : '—'],
              ['Vol Osc / Keltner', `${formatPct(data.indicators.volume.volumeOscillatorPct)} · ${formatPrice(data.indicators.volatility.keltner.upper)}`],
            ].map(([label, val]) => (
              <div key={label} className="p-3 bg-[#0B1019]">
                <div className="text-slate-400">{label}</div>
                <div className="font-mono tabular-nums text-slate-100 mt-1 truncate">{val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Smart Money Concepts */}
        <div className="rounded-xl qb-panel overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Smart Money Concepts & Market Structure
            </h3>
            <span className="text-xs font-mono text-slate-300 capitalize">
              Bias: {data.smc.currentBias} · {data.smc.dealingRange.currentZone} ({data.smc.dealingRange.positionPct.toFixed(0)}%)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-px bg-white/[0.06] text-xs flex-1">
            <div className="p-4 bg-[#0B1019]">
              <div className="text-slate-400 mb-2">Support & Demand Levels</div>
              <div className="space-y-1.5 font-mono tabular-nums text-emerald-400">
                {data.smc.supportLevels.length > 0
                  ? data.smc.supportLevels.map((l, i) => <div key={i}>S{i + 1}: {formatPrice(l)}</div>)
                  : <div className="text-slate-500">None clustered</div>}
              </div>
            </div>
            <div className="p-4 bg-[#0B1019]">
              <div className="text-slate-400 mb-2">Resistance & Supply Levels</div>
              <div className="space-y-1.5 font-mono tabular-nums text-rose-400">
                {data.smc.resistanceLevels.length > 0
                  ? data.smc.resistanceLevels.map((l, i) => <div key={i}>R{i + 1}: {formatPrice(l)}</div>)
                  : <div className="text-slate-500">None clustered</div>}
              </div>
            </div>
            <div className="p-4 bg-[#0B1019]">
              <div className="text-slate-400 mb-2">Recent Structure (BOS / CHoCH)</div>
              <div className="space-y-1">
                {data.smc.structureEvents.slice(-4).map((ev, i) => (
                  <div key={i} className="font-mono tabular-nums text-slate-200 flex justify-between">
                    <span className={ev.direction === 'bullish' ? 'text-emerald-400' : 'text-rose-400'}>
                      {ev.direction.toUpperCase()} {ev.type}
                    </span>
                    <span>{formatPrice(ev.price)}</span>
                  </div>
                ))}
                {data.smc.structureEvents.length === 0 && <div className="text-slate-500">No recent breaks</div>}
              </div>
            </div>
            <div className="p-4 bg-[#0B1019]">
              <div className="text-slate-400 mb-2">Active FVGs, OBs & VPVR</div>
              <div className="font-mono tabular-nums text-slate-200">
                FVGs: {data.smc.fairValueGaps.length} · OBs: {data.smc.orderBlocks.length} · Sweeps: {data.smc.liquiditySweeps.length}
              </div>
              <div className="text-slate-400 mt-2 font-mono tabular-nums space-y-1">
                <div>Fib 0.618: <span className="text-slate-200">{formatPrice(data.smc.fibonacci.retracements['0.618'])}</span></div>
                <div>Ext 1.618: <span className="text-slate-200">{formatPrice(data.smc.fibonacci.extensions['1.618'])}</span></div>
                {data.smc.vpvr && (
                  <div className="pt-1 border-t border-white/[0.06] text-[11px]">
                    POC <span className="text-sky-300">{formatPrice(data.smc.vpvr.pocPrice)}</span> · VAL{' '}
                    <span className="text-emerald-300">{formatPrice(data.smc.vpvr.valPrice)}</span> · VAH{' '}
                    <span className="text-rose-300">{formatPrice(data.smc.vpvr.vahPrice)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Derivatives, Order Book Depth & Estimated Liquidation Clusters */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Derivatives, Order Book Imbalance & Liquidity Clusters
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Source: {data.derivatives.exchangeSource} · Regimes: {data.derivatives.marketRegimes.join(' · ')}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Updated {formatTimestamp(data.derivatives.lastUpdated)}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-white/[0.06] text-xs">
          <div className="p-4 bg-[#0B1019]">
            <div className="text-slate-400">Open Interest</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-slate-100 mt-1">
              {formatCompactUsd(data.derivatives.openInterestUsd)}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
              24H: {formatPct(data.derivatives.openInterestChange24hPct)}
            </div>
          </div>
          <div className="p-4 bg-[#0B1019]">
            <div className="text-slate-400">Funding Rate</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-slate-100 mt-1">
              {data.derivatives.fundingRatePct !== null
                ? `${data.derivatives.fundingRatePct.toFixed(4)}%`
                : '—'}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
              {data.derivatives.crossExchangeFundingMeanPct != null
                ? `X-Exch Mean: ${data.derivatives.crossExchangeFundingMeanPct.toFixed(4)}%`
                : `Ann: ${formatPct(data.derivatives.fundingAnnualizedPct)}`}
            </div>
          </div>
          <div className="p-4 bg-[#0B1019]">
            <div className="text-slate-400">Long / Short Ratio</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-slate-100 mt-1">
              {data.derivatives.longShortRatio ?? '—'}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
              Taker B/S: {data.derivatives.takerBuySellRatio ?? '—'}
            </div>
          </div>
          <div className="p-4 bg-[#0B1019]">
            <div className="text-slate-400">Perp / Spot Basis</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-slate-100 mt-1">
              {data.derivatives.basisPct !== null ? `${data.derivatives.basisPct}%` : '—'}
              {data.derivatives.basisVelocityPct != null && (
                <span className="ml-1.5 text-[11px] font-normal text-sky-300">
                  ({data.derivatives.basisVelocityPct >= 0 ? '+' : ''}
                  {data.derivatives.basisVelocityPct}% 3h)
                </span>
              )}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
              Lead: {data.derivatives.venueLeadExchange ?? 'Parity'}
              {data.derivatives.venueLeadBps != null ? ` (${data.derivatives.venueLeadBps > 0 ? '+' : ''}${data.derivatives.venueLeadBps} bps)` : ''}
            </div>
          </div>
          <div className="p-4 bg-[#0B1019]">
            <div className="text-slate-400">Bid / Ask Imbalance</div>
            <div
              className={`font-mono tabular-nums text-sm font-semibold mt-1 ${
                (data.derivatives.smoothedOrderBookImbalance ??
                  data.derivatives.orderBook?.bidAskImbalance ??
                  0) >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {data.derivatives.orderBook
                ? `${((data.derivatives.smoothedOrderBookImbalance ?? data.derivatives.orderBook.bidAskImbalance) * 100).toFixed(1)}%`
                : '—'}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
              Spread: {data.derivatives.orderBook?.spreadBps ?? '—'} bps
              {data.derivatives.orderBookSlope != null
                ? ` · Slope: ${data.derivatives.orderBookSlope > 0 ? '+' : ''}${(data.derivatives.orderBookSlope * 100).toFixed(1)}%`
                : ''}
            </div>
            {data.derivatives.microPrice != null && (
              <div className="font-mono tabular-nums text-[10px] text-sky-300/90 mt-0.5">
                Micro: {formatPrice(data.derivatives.microPrice)}
              </div>
            )}
          </div>
          <div className="p-4 bg-[#0B1019]">
            <div className="text-slate-400">Top-12 Book Depth & Live Liqs</div>
            <div className="font-mono tabular-nums text-xs text-emerald-400 mt-1">
              Bids {formatCompactUsd(data.derivatives.orderBook?.bidDepthUsd)}
            </div>
            <div className="font-mono tabular-nums text-xs text-rose-400 mt-0.5">
              Asks {formatCompactUsd(data.derivatives.orderBook?.askDepthUsd)}
            </div>
            {totalBookDepth > 0 && (
              <div className="mt-1.5 h-1.5 w-full rounded-full overflow-hidden bg-rose-500/50 flex">
                <div style={{ width: `${bidDepthPct}%` }} className="bg-emerald-400" />
              </div>
            )}
            {data.derivatives.liveLiquidationFlow &&
              data.derivatives.liveLiquidationFlow.eventCount1h > 0 && (
                <div className="font-mono tabular-nums text-[10px] text-amber-300 mt-1">
                  1H Liqs:{' '}
                  {formatCompactUsd(
                    data.derivatives.liveLiquidationFlow.longLiqUsd1h +
                      data.derivatives.liveLiquidationFlow.shortLiqUsd1h
                  )}{' '}
                  ({(data.derivatives.liveLiquidationFlow.netImbalancePct ?? 0) >= 0
                    ? 'Short Sqz'
                    : 'Long Liq'})
                </div>
              )}
          </div>
        </div>

        {(data.derivatives.liveCvdFlow || data.derivatives.optionsTelemetry) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-white/[0.06] border-t border-white/[0.07] text-xs">
            <div className="p-3.5 bg-[#090D15]">
              <div className="text-[11px] text-slate-400">Live @aggTrade 15m CVD</div>
              {data.derivatives.liveCvdFlow && data.derivatives.liveCvdFlow.tradeCount15m > 0 ? (
                <div className="mt-1 flex items-center justify-between gap-2 font-mono tabular-nums">
                  <span
                    className={`font-semibold ${
                      data.derivatives.liveCvdFlow.cvd15mUsd >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {data.derivatives.liveCvdFlow.cvd15mUsd >= 0 ? '+' : '-'}
                    {formatCompactUsd(Math.abs(data.derivatives.liveCvdFlow.cvd15mUsd))}
                  </span>
                  <span className="text-[11px] text-slate-300">
                    {data.derivatives.liveCvdFlow.cvdImbalance15mPct !== null
                      ? `Imb ${data.derivatives.liveCvdFlow.cvdImbalance15mPct >= 0 ? '+' : ''}${data.derivatives.liveCvdFlow.cvdImbalance15mPct.toFixed(1)}% · `
                      : ''}
                    {data.derivatives.liveCvdFlow.tradeCount15m} trades
                  </span>
                </div>
              ) : (
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  Top-20 futures @aggTrade stream inactive for this pair
                </div>
              )}
            </div>

            <div className="p-3.5 bg-[#090D15]">
              <div className="text-[11px] text-slate-400">CVD Divergence & L2 EMA Filter</div>
              <div className="mt-1 flex items-center justify-between gap-2 font-mono tabular-nums">
                <span
                  className={`font-semibold ${
                    data.derivatives.liveCvdFlow?.cvdDivergence === 'bullish'
                      ? 'text-emerald-400'
                      : data.derivatives.liveCvdFlow?.cvdDivergence === 'bearish'
                        ? 'text-rose-400'
                        : 'text-slate-200'
                  }`}
                >
                  {data.derivatives.liveCvdFlow?.cvdDivergence === 'bullish'
                    ? 'Bullish Limit Absorption'
                    : data.derivatives.liveCvdFlow?.cvdDivergence === 'bearish'
                      ? 'Bearish Ask Distribution'
                      : 'Aligned Flow'}
                </span>
                <span className="text-[11px] text-slate-400">
                  1H CVD{' '}
                  {data.derivatives.liveCvdFlow
                    ? `${data.derivatives.liveCvdFlow.cvd1hUsd >= 0 ? '+' : '-'}${formatCompactUsd(
                        Math.abs(data.derivatives.liveCvdFlow.cvd1hUsd)
                      )}`
                    : '—'}
                </span>
              </div>
            </div>

            <div className="p-3.5 bg-[#090D15]">
              <div className="text-[11px] text-slate-400">
                Binance & Bybit Funding · Sweep Radar
              </div>
              {data.derivatives.crossExchangeFundingMeanPct != null ? (
                <div className="mt-1 space-y-0.5 font-mono tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sky-300">
                      Mean {data.derivatives.crossExchangeFundingMeanPct >= 0 ? '+' : ''}
                      {data.derivatives.crossExchangeFundingMeanPct}%
                    </span>
                    <span className="text-[11px] text-slate-300">
                      Basis {data.derivatives.basisPct != null ? `${data.derivatives.basisPct >= 0 ? '+' : ''}${data.derivatives.basisPct}%` : '—'}
                    </span>
                  </div>
                  {data.derivatives.liquidationSweep && (
                    <div className="text-[10px] text-slate-400 truncate" title={data.derivatives.liquidationSweep.note}>
                      Sweep:{' '}
                      <span
                        className={
                          data.derivatives.liquidationSweep.status === 'sell_side_reclaim' ||
                          data.derivatives.liquidationSweep.status === 'magnet_above'
                            ? 'text-emerald-300'
                            : data.derivatives.liquidationSweep.status === 'buy_side_rejection' ||
                                data.derivatives.liquidationSweep.status === 'magnet_below'
                              ? 'text-rose-300'
                              : 'text-slate-300'
                        }
                      >
                        {data.derivatives.liquidationSweep.status.replace(/_/g, ' ').toUpperCase()}
                      </span>
                      {data.derivatives.liquidationSweep.magnetPrice != null
                        ? ` @ ${formatPrice(data.derivatives.liquidationSweep.magnetPrice)}`
                        : ''}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-1 font-mono text-[11px] text-slate-500">
                  Perp funding feed inactive for pair
                </div>
              )}
            </div>
          </div>
        )}

        {/* Funding & Open Interest History + Estimated Liquidation Levels */}
        <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06] border-t border-white/[0.07]">
          <div className="p-4">
            <div className="text-xs text-slate-400 mb-2">Funding Rate History (%)</div>
            <div className="h-32">
              {data.derivatives.fundingHistory.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.derivatives.fundingHistory}>
                    <ReferenceLine y={0} stroke="rgba(255,255,255,0.12)" />
                    <Bar dataKey="fundingRatePct" fill="#818CF8" isAnimationActive={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#070B13',
                        borderColor: 'rgba(255,255,255,0.12)',
                        fontSize: '11px',
                      }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No perpetual funding feed for this asset
                </div>
              )}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400 mb-2">Open Interest History (USD)</div>
            <div className="h-32">
              {data.derivatives.openInterestHistory.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.derivatives.openInterestHistory}>
                    <Area
                      type="monotone"
                      dataKey="openInterestUsd"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.14}
                      dot={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#070B13',
                        borderColor: 'rgba(255,255,255,0.12)',
                        fontSize: '11px',
                      }}
                      formatter={(v: unknown) => [formatCompactUsd(Number(v)), 'OI']}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No perpetual OI history for this asset
                </div>
              )}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-slate-300 font-medium">Estimated Liquidation Clusters</span>
              <span className="text-[11px] text-amber-300 font-mono">Model-Derived</span>
            </div>
            <div className="space-y-1 max-h-32 overflow-y-auto text-xs font-mono tabular-nums">
              {data.derivatives.estimatedLiquidationClusters.map((c, idx) => (
                <div key={idx} className="flex items-center justify-between py-0.5">
                  <span className={c.side === 'short_liq' ? 'text-rose-400' : 'text-emerald-400'}>
                    {c.side === 'short_liq' ? 'Short Liq' : 'Long Liq'} ({c.leverageTier})
                  </span>
                  <span className="text-slate-200">{formatPrice(c.price)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Cross-Exchange Pairs & Tokenomics Details */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Cross-Exchange Venues & Coin Fundamentals ({data.asset.exchanges.join(' · ')})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Live spot & perpetual pair pricing strictly across Binance & Bybit APIs
            </p>
          </div>
          <span className="text-xs font-mono text-sky-300">
            {data.asset.pairs.length} Active Pairs Tracked
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-white/[0.06] text-xs">
          {[
            ['Composite VWAP', formatPrice(data.asset.compositePrice ?? data.asset.currentPrice)],
            ['Cross-Venue Disp.', data.asset.priceDispersionPct != null ? `${data.asset.priceDispersionPct}% (${data.asset.outliersExcluded ?? 0} excl.)` : '—'],
            ['Mark / Index', data.asset.markPrice ? `${formatPrice(data.asset.markPrice)} / ${formatPrice(data.asset.indexPrice ?? null)}` : '—'],
            ['7D / 30D Change', `${formatPct(data.asset.change7dPct)} / ${formatPct(data.asset.change30dPct)}`],
            [
              'ATH / Drawdown',
              data.asset.ath && liveSpotPrice > 0
                ? `${formatPrice(data.asset.ath)} (${(((liveSpotPrice - data.asset.ath) / data.asset.ath) * 100).toFixed(1)}%)`
                : `${formatPrice(data.asset.ath)} / ${formatPrice(data.asset.atl)}`,
            ],
            [
              'Float / FDV Ratio',
              data.asset.circulatingSupply && data.asset.maxSupply
                ? `${((data.asset.circulatingSupply / data.asset.maxSupply) * 100).toFixed(1)}% · FDV ${formatCompactUsd(data.asset.fdv)}`
                : `${formatCompactUsd(data.asset.fdv)} · ${data.asset.maxSupply ? data.asset.maxSupply.toLocaleString(undefined, { maximumFractionDigits: 0 }) : '∞'}`,
            ],
          ].map(([lbl, val]) => (
            <div key={lbl} className="p-4 bg-[#0B1019]">
              <div className="text-slate-400">{lbl}</div>
              <div className="font-mono tabular-nums text-slate-100 mt-1 truncate">{val}</div>
            </div>
          ))}
        </div>

        {(coinWhaleTape || coinOnChainFlow) && (
          <div className="px-5 py-3.5 border-t border-white/[0.07] bg-[#080C14] flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-sans font-semibold text-sky-300">
                <Waves className="w-3.5 h-3.5" />
                Live Whale &amp; On-Chain Telemetry:
              </span>
              {coinWhaleTape && (
                <>
                  <span className="text-slate-300">
                    Block Buy/Sell:{' '}
                    <span className="text-emerald-400">
                      {formatCompactUsd(coinWhaleTape.buyVolumeUsd)}
                    </span>{' '}
                    /{' '}
                    <span className="text-rose-400">
                      {formatCompactUsd(coinWhaleTape.sellVolumeUsd)}
                    </span>
                  </span>
                  <span
                    className={
                      coinWhaleTape.netWhaleDeltaUsd >= 0
                        ? 'text-emerald-300 font-semibold'
                        : 'text-rose-300 font-semibold'
                    }
                  >
                    Net Whale Delta:{' '}
                    {coinWhaleTape.netWhaleDeltaUsd >= 0 ? '+' : '-'}
                    {formatCompactUsd(Math.abs(coinWhaleTape.netWhaleDeltaUsd))}
                  </span>
                </>
              )}
              {coinOnChainFlow && (
                <>
                  <span
                    className={
                      (coinOnChainFlow.netflowExUsd24h ?? 0) <= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }
                  >
                    24H Exch Netflow:{' '}
                    {(coinOnChainFlow.netflowExUsd24h ?? 0) <= 0 ? '-' : '+'}
                    {formatCompactUsd(
                      Math.abs(coinOnChainFlow.netflowExUsd24h ?? 0)
                    )}{' '}
                    ({coinOnChainFlow.flowBias})
                  </span>
                  <span className="text-slate-300">
                    Active Addr:{' '}
                    {coinOnChainFlow.activeAddresses24h?.toLocaleString() ?? '—'}
                  </span>
                </>
              )}
            </div>
            {onOpenOnChain && (
              <button
                type="button"
                onClick={onOpenOnChain}
                className="text-sky-300 hover:text-sky-200 font-medium underline whitespace-nowrap shrink-0"
              >
                Open Full On-Chain Desk →
              </button>
            )}
          </div>
        )}

        {data.asset.pairs.length > 0 && (
          <div className="overflow-x-auto border-t border-white/[0.07]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Platform</th>
                  <th className="py-2.5 px-4">Pair</th>
                  <th className="py-2.5 px-4 text-right">Last Price</th>
                  <th className="py-2.5 px-4 text-right">24H Change</th>
                  <th className="py-2.5 px-4 text-right">24H Turnover (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {data.asset.pairs.map((p, idx) => (
                  <tr key={`${p.exchange}-${p.symbol}-${idx}`} className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150">
                    <td className="py-2.5 px-4 font-sans font-medium text-slate-200">{p.exchange}</td>
                    <td className="py-2.5 px-4 text-slate-300">{p.symbol}</td>
                    <td className="py-2.5 px-4 text-right text-slate-100">{formatPrice(p.lastPrice)}</td>
                    <td className={`py-2.5 px-4 text-right ${p.priceChange24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatPct(p.priceChange24hPct)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-300">{formatCompactUsd(p.volume24hUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Position Size, Leverage & Liquidation Calculator (Seeded from MTF Consensus Plan) */}
      <PositionRiskCalculator
        symbol={symbol}
        assetClass="crypto"
        spotPrice={liveSpotPrice}
        suggestedSide={activePlanBias === 'short' ? 'Short' : 'Long'}
        suggestedEntry={data.consensusPlan?.entryPrice ?? (liveSpotPrice > 0 ? liveSpotPrice : null)}
        suggestedStopLoss={data.consensusPlan?.stopLoss ?? f24?.priceIdea?.stopLoss ?? null}
        suggestedTp1={data.consensusPlan?.takeProfit1 ?? f24?.priceIdea?.takeProfit1 ?? null}
        suggestedTp2={data.consensusPlan?.takeProfit2 ?? f24?.priceIdea?.takeProfit2 ?? null}
        longOnlyMode={longOnlyMode}
        openTrades={openTrades}
        maxPortfolioHeatPct={maxPortfolioHeatPct}
        onLaunchPaperTrade={onQuickPaperTrade}
      />

      {/* AI Market Intelligence Report */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-base font-semibold text-slate-50 flex items-center gap-2">
                <Brain className="w-4 h-4 text-sky-400" />
                AI Quantitative Market Intelligence Report
              </h3>
              {onToggleAiEnabled && (
                <button
                  onClick={onToggleAiEnabled}
                  className={`px-2 py-0.5 text-[11px] font-mono rounded border transition-colors ${
                    aiEnabled
                      ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  }`}
                  title={
                    aiEnabled
                      ? 'Turn AI Engine OFF to avoid spending AI tokens'
                      : '0-Token Quant Mode active — click to turn AI Engine ON'
                  }
                >
                  {aiEnabled ? 'AI Engine: ON' : 'AI Engine: OFF (0 Tok)'}
                </button>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Price predictions remain 100% deterministic and identical whether AI commentary is ON or OFF
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Explicit Per-Download AI Inclusion Switch */}
            <button
              onClick={() => setIncludeAiInDownload((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                includeAiInDownload
                  ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                  : 'border-white/[0.12] bg-[#06090F] text-slate-300 hover:text-white'
              }`}
              title="Toggle whether downloaded PDF / .MD / .JSON files include the AI narrative section or quant-only numbers"
            >
              <span>Include AI in Download:</span>
              <span className={includeAiInDownload ? 'text-emerald-300 font-semibold' : 'text-slate-400 font-semibold'}>
                {includeAiInDownload ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
              title={includeAiInDownload && aiReport ? 'Download full Quant + AI PDF report' : 'Download pure Quantitative & ML Prediction PDF (0 AI tokens)'}
            >
              <FileText className="w-3.5 h-3.5" />
              {includeAiInDownload && aiReport ? 'PDF (Quant + AI)' : 'Download PDF'}
            </button>
            <button
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
              title="Download report as Markdown"
            >
              <Download className="w-3.5 h-3.5" />
              .MD
            </button>
            <button
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
              title="Download structured data as JSON"
            >
              <Download className="w-3.5 h-3.5" />
              .JSON
            </button>
            <button
              onClick={handleGenerateAiReport}
              disabled={aiLoading}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 disabled:opacity-50 ${
                aiEnabled
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500'
                  : 'border border-white/[0.14] bg-white/[0.05] text-slate-100 hover:bg-white/[0.1]'
              }`}
            >
              {aiLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {aiLoading
                ? 'Synthesizing...'
                : aiEnabled
                  ? aiReport
                    ? 'Regenerate AI Report'
                    : 'Generate AI Report'
                  : 'Generate Quant Summary (0 Tok)'}
            </button>
          </div>
        </div>

        {aiError && (
          <div className="p-4 text-xs text-rose-400 bg-rose-500/10 border-b border-rose-500/20">
            {aiError}
          </div>
        )}

        {showAiPanel && aiReport ? (
          <div className="p-5 sm:p-6 space-y-6">
            {aiMeta && (
              <div className="text-xs text-slate-400 font-mono flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
                <div className="flex flex-wrap gap-3">
                  <span>Provider: {aiMeta.provider}</span>
                  <span>·</span>
                  <span>Model: {aiMeta.modelName}</span>
                  <span>·</span>
                  <span>Tokens: {aiMeta.promptTokens + aiMeta.completionTokens}</span>
                  <span>·</span>
                  <span>Est. Cost: ${aiMeta.estimatedCostUsd.toFixed(5)}</span>
                </div>
                {onToggleAiEnabled && aiEnabled && (
                  <button
                    onClick={onToggleAiEnabled}
                    className="text-[11px] text-slate-400 hover:text-rose-300 underline"
                  >
                    Close AI Mode (0 Tok)
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 text-sm">
              {[
                ['Market Overview', aiReport.marketOverview],
                ['Trend Classification', aiReport.trendClassification],
                ['Technical Analysis', aiReport.technicalAnalysis],
                ['Smart Money Concepts Analysis', aiReport.smartMoneyConceptsAnalysis],
                ['Derivatives Analysis', aiReport.derivativesAnalysis],
                ['Quantitative Forecast', aiReport.quantitativeForecast],
                ['Bullish Scenario', aiReport.bullishScenario],
                ['Bearish Scenario', aiReport.bearishScenario],
                ['Neutral Scenario', aiReport.neutralScenario],
              ].map(([title, body]) => (
                <div key={title} className="border-l-2 border-sky-400/35 pl-4 space-y-1">
                  <div className="text-xs font-semibold text-sky-300">{title}</div>
                  <p className="text-xs text-slate-300 leading-relaxed">{body}</p>
                </div>
              ))}

              <div className="border-l-2 border-emerald-400/40 pl-4 space-y-1.5 text-xs">
                <div className="font-semibold text-emerald-300">Execution Reference Levels</div>
                <div className="text-slate-300">
                  <span className="text-slate-400">Potential Entry Zone:</span> {aiReport.potentialEntryZone}
                </div>
                <div className="text-slate-300">
                  <span className="text-slate-400">Stop-Loss Reference:</span> {aiReport.stopLossReference}
                </div>
                <div className="text-slate-300">
                  <span className="text-slate-400">Take-Profit Targets:</span> {(aiReport.takeProfitTargets || []).join(' · ')}
                </div>
                <div className="text-slate-300">
                  <span className="text-slate-400">Risk/Reward Ratio:</span> {aiReport.riskRewardRatio}
                </div>
              </div>
            </div>

            {aiReport.horizonPriceIdeas && aiReport.horizonPriceIdeas.length > 0 && (
              <div className="rounded-lg border border-white/[0.08] bg-[#070B13] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/[0.07] text-xs font-semibold text-sky-300">
                  AI Multi-Horizon Price Ideas (15m · 30m · 1h · 2h · 4h · 6h · 12h · 24h · 3d · 7d · 14d · 30d)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.07] text-slate-400">
                        <th className="py-2 px-3">Horizon</th>
                        <th className="py-2 px-3">Bias</th>
                        <th className="py-2 px-3">Entry Zone</th>
                        <th className="py-2 px-3">Stop Loss</th>
                        <th className="py-2 px-3">TP1</th>
                        <th className="py-2 px-3">TP2</th>
                        <th className="py-2 px-3">R:R</th>
                        <th className="py-2 px-3">Rationale</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {aiReport.horizonPriceIdeas.map((idea, idx) => {
                        const isShortIdea =
                          idea.bias.toLowerCase().includes('short') ||
                          idea.bias.toLowerCase().includes('bear');
                        const shortSuppressed = longOnlyMode && isShortIdea;
                        return (
                          <tr key={`${idea.horizon}-${idx}`} className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150">
                            <td className="py-2 px-3 font-mono font-semibold text-slate-100">{idea.horizon}</td>
                            <td
                              className={`py-2 px-3 font-semibold ${
                                shortSuppressed
                                  ? 'text-slate-500'
                                  : idea.bias.toLowerCase().includes('long') || idea.bias.toLowerCase().includes('bull')
                                    ? 'text-emerald-400'
                                    : isShortIdea
                                      ? 'text-rose-400'
                                      : 'text-amber-300'
                              }`}
                            >
                              {shortSuppressed ? 'Short Off' : idea.bias}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                              {shortSuppressed ? '—' : idea.entryZone}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-rose-400 whitespace-nowrap">
                              {shortSuppressed ? '—' : idea.stopLoss}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                              {shortSuppressed ? '—' : idea.takeProfit1}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                              {shortSuppressed ? '—' : idea.takeProfit2}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-sky-300 whitespace-nowrap">
                              {shortSuppressed ? '—' : idea.riskReward}
                            </td>
                            <td className="py-2 px-3 text-slate-300">
                              {shortSuppressed ? 'Short signals turned OFF in Settings' : idea.rationale}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/[0.07] text-xs">
              <div className="border-l-2 border-amber-400/40 pl-4 space-y-1.5">
                <div className="font-semibold text-amber-300">Market Risks</div>
                <ul className="list-disc pl-4 space-y-1 text-slate-300 leading-relaxed">
                  {(aiReport.marketRisks || []).map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </div>
              <div className="border-l-2 border-emerald-400/40 pl-4 space-y-1.5">
                <div className="font-semibold text-emerald-300">Final AI Assessment</div>
                <p className="text-slate-300 leading-relaxed">{aiReport.finalAiAssessment}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-8 sm:p-10 text-center space-y-3 text-sm text-slate-400">
            {!aiEnabled ? (
              <>
                <div className="text-slate-200 font-semibold">
                  AI Report Generator is OFF — 0-Token Quant Mode Active
                </div>
                <p className="text-xs max-w-xl mx-auto leading-relaxed">
                  All price predictions, charts, MTF confluence, SMC, and PDF/MD/JSON downloads operate at 100% accuracy without using AI tokens. Click <span className="text-slate-100 font-medium">Download PDF</span> for a clean quantitative report, or <span className="text-slate-100 font-medium">Generate Quant Summary (0 Tok)</span> for an instant local text summary.
                </p>
                {onToggleAiEnabled && (
                  <button
                    onClick={onToggleAiEnabled}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-indigo-400/35 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Turn AI Engine ON
                  </button>
                )}
              </>
            ) : (
              <p className="text-xs max-w-xl mx-auto leading-relaxed">
                Click <span className="text-slate-100 font-medium">Generate AI Report</span> to synthesize an AI-written executive narrative, or keep <span className="text-slate-100 font-medium">Include AI in Download: OFF</span> and click <span className="text-slate-100 font-medium">Download PDF</span> to export pure quantitative telemetry immediately.
              </p>
            )}
          </div>
        )}
      </div>

      <ShareTradeCardModal
        isOpen={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        data={
          data.consensusPlan
            ? {
                mode: 'setup',
                cardKind: 'initial_announcement',
                symbol,
                assetClass: 'crypto',
                side:
                  longOnlyMode && data.consensusPlan.action === 'SHORT'
                    ? 'WAIT'
                    : data.consensusPlan.action,
                entryPrice: data.consensusPlan.entryPrice,
                tp1: data.consensusPlan.takeProfit1,
                tp2: data.consensusPlan.takeProfit2,
                stopLoss: data.consensusPlan.stopLoss,
                marketPrice: data.asset.currentPrice,
                rr: data.consensusPlan.riskReward1,
                alignmentText: `${data.consensusPlan.alignedTimeframes}/${data.consensusPlan.totalTimeframes} TFs Aligned (${Math.round((data.consensusPlan.alignedTimeframes / Math.max(1, data.consensusPlan.totalTimeframes)) * 100)}%)`,
                headline: data.consensusPlan.headline,
                timeframe,
                candles: activeChartCandles?.slice(-60),
                sparkline: data.asset.sparkline24h,
                announcedAt: new Date().toISOString(),
              }
            : null
        }
      />
    </div>
  );
}
