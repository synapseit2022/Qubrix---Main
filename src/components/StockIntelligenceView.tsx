import React, { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  Check,
  Clock,
  Download,
  Image as ImageIcon,
  Layers,
  Search,
  Send,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type { FullStockAnalysis } from '../../server/quant/stockScanner.ts';
import {
  AlertRule,
  Candle,
  HorizonForecast,
  PaperTradeRecord,
  SmartMoneyAnalysis,
  TechnicalIndicatorsResult,
} from '../types/quant.ts';
import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  formatTimestamp,
  getSignalStyles,
  getTimeframeDurationMs,
} from '../utils/format.ts';
import { getDisplaySignal } from '../utils/signalMode.ts';
import { QuantChartBar, QuantProChart } from './QuantProChart.tsx';
import { ConsensusSetupCard, planToHorizonPriceIdea } from './ConsensusSetupCard.tsx';
import { PositionRiskCalculator } from './PositionRiskCalculator.tsx';
import { ShareTradeCardModal } from './ShareTradeCardModal.tsx';
import type { PaperTradePrefill } from './PaperTradingView.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import {
  buildTelegramPredictionMessage,
  copyTextSafely,
  downloadSvgGraphAsPng,
} from '../utils/exportGraphPng.ts';
import { downloadCsvFile, formatForecastsAsCsv } from '../utils/exportReport.ts';

interface StockIntelligenceViewProps {
  symbol: string;
  onSelectSymbol: (sym: string) => void;
  availableSymbols: string[];
  longOnlyMode?: boolean;
  onOpenAlertModal?: (symbol?: string, tab?: 'configure' | 'manage', assetClass?: 'crypto' | 'stock') => void;
  onQuickPaperTrade?: (prefill: PaperTradePrefill) => void;
  onCreateChartAlert?: (
    symbol: string,
    conditionType: 'price_above' | 'price_below',
    threshold: number,
    timeframe: string
  ) => Promise<boolean>;
  activeAlerts?: AlertRule[];
  onDeleteChartAlert?: (alertId: number) => Promise<void>;
  onSetupDispatched?: () => void;
  openTrades?: PaperTradeRecord[];
  maxPortfolioHeatPct?: number;
}

const FEATURED_STOCKS = ['NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMZN', 'META', 'GOOGL', 'AMD', 'SPY', 'QQQ', 'COIN', 'MSTR'];

function CompositeDial({ score, label }: { score: number; label: string }) {
  const clamped = Math.max(-100, Math.min(100, score));
  const normalized = (clamped + 100) / 200;
  const r = 20;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - normalized);
  const stroke = score >= 30 ? '#10B981' : score <= -30 ? '#F43F5E' : '#F59E0B';

  return (
    <div className="flex items-center gap-3">
      <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle cx="24" cy="24" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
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
        <div className="text-[11px] text-slate-400 font-mono tabular-nums">Equity Score / 100</div>
      </div>
    </div>
  );
}

function StockTrajectoryChart({
  candles,
  forecast24h,
  forecast7d,
  supportLevel,
  resistanceLevel,
  timeframe,
  svgRef,
}: {
  candles: Candle[];
  forecast24h: HorizonForecast | null;
  forecast7d: HorizonForecast | null;
  supportLevel: number | null;
  resistanceLevel: number | null;
  timeframe: string;
  svgRef?: RefObject<SVGSVGElement | null>;
}) {
  const recent = useMemo(() => candles.slice(-52), [candles]);
  if (recent.length < 2) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-400">
        Insufficient equity candles to plot prediction trajectory.
      </div>
    );
  }

  const width = 820;
  const height = 270;
  const padLeft = 14;
  const padRight = 76;
  const padTop = 18;
  const padBottom = 34;
  const projCols = 12;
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

  const midPath = `M${lastX.toFixed(1)},${lastY.toFixed(1)} L${x24h.toFixed(1)},${yFor(target24).toFixed(1)} L${x7d.toFixed(1)},${yFor(target7d).toFixed(1)}`;
  const ticks = [yMax - padSpan, (yMax + yMin) / 2, yMin + padSpan];

  return (
    <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="w-full h-64 sm:h-72 select-none text-slate-300">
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
              strokeOpacity={0.12}
              strokeDasharray="3 3"
            />
            <text
              x={width - padRight + 6}
              y={y + 3}
              fontSize={10}
              fill="currentColor"
              fillOpacity={0.72}
              fontFamily="monospace"
            >
              {formatPrice(t)}
            </text>
          </g>
        );
      })}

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
          <text x={padLeft + 4} y={yFor(supportLevel) - 4} fontSize={9.5} fill="#10B981" fontFamily="monospace">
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
          <text x={padLeft + 4} y={yFor(resistanceLevel) - 4} fontSize={9.5} fill="#F43F5E" fontFamily="monospace">
            RES {formatPrice(resistanceLevel)}
          </text>
        </g>
      )}

      <line
        x1={lastX + stepX * 0.5}
        x2={lastX + stepX * 0.5}
        y1={padTop}
        y2={height - padBottom}
        stroke="currentColor"
        strokeOpacity={0.2}
        strokeDasharray="2 3"
      />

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

      {forecast24h && (
        <g>
          <polygon points={conePoints} fill={projColor} fillOpacity={0.14} />
          <path d={midPath} fill="none" stroke={projColor} strokeWidth={2} strokeDasharray="5 3" />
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

      <text x={padLeft} y={height - 6} fontSize={10} fill="currentColor" fillOpacity={0.62} fontFamily="monospace">
        {new Date(recent[0].timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })} ({timeframe.toUpperCase()})
      </text>
      <text x={lastX} y={height - 6} textAnchor="middle" fontSize={10} fill="currentColor" fillOpacity={0.78} fontFamily="monospace">
        Now
      </text>
      <text x={x7d} y={height - 6} textAnchor="end" fontSize={10} fill={projColor} fontFamily="monospace">
        +24H → +7D Forecast
      </text>
    </svg>
  );
}

export function StockIntelligenceView({
  symbol,
  onSelectSymbol,
  availableSymbols,
  longOnlyMode = false,
  onOpenAlertModal,
  onQuickPaperTrade,
  onCreateChartAlert,
  activeAlerts = [],
  onDeleteChartAlert,
  onSetupDispatched,
  openTrades = [],
  maxPortfolioHeatPct = 6,
}: StockIntelligenceViewProps) {
  const { getToken } = useAuth();
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [copiedTelegram, setCopiedTelegram] = useState(false);
  const [downloadingGraph, setDownloadingGraph] = useState(false);
  const [stockSnapshotNonce, setStockSnapshotNonce] = useState(0);
  const stockGraphSvgRef = useRef<SVGSVGElement | null>(null);
  const [timeframe, setTimeframe] = useState<'15m' | '30m' | '1h' | '4h' | '1d'>('1h');
  const [data, setData] = useState<FullStockAnalysis | null>(null);
  const [chartOverride, setChartOverride] = useState<{
    symbol: string;
    timeframe: string;
    candleSource: string;
    candles: Candle[];
    indicators: TechnicalIndicatorsResult;
    smc: SmartMoneyAnalysis;
    lastUpdated: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tickerInput, setTickerInput] = useState('');
  const [liveSync, setLiveSync] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadFullStock = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const res = await siteFetch(
          `/api/stocks/coin/${encodeURIComponent(symbol)}?timeframe=${timeframe}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal,
          }
        );
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as FullStockAnalysis;
        if (!signal?.aborted) {
          setData(json);
          setChartOverride(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to load equity intelligence');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [symbol, timeframe, getToken]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    loadFullStock(ctrl.signal);
    return () => ctrl.abort();
  }, [loadFullStock]);

  const fetchTimeframeChart = useCallback(
    async (tf: string, signal?: AbortSignal) => {
      setChartLoading(true);
      setChartError(null);
      try {
        const token = await getToken();
        const res = await siteFetch(
          `/api/stocks/chart/${encodeURIComponent(symbol)}?timeframe=${tf}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal,
          }
        );
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `Chart HTTP ${res.status}`);
        }
        const json = await res.json();
        if (!signal?.aborted) {
          setChartOverride(json);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!signal?.aborted) {
          setChartError(err instanceof Error ? err.message : 'Chart feed error');
        }
      } finally {
        if (!signal?.aborted) setChartLoading(false);
      }
    },
    [symbol, getToken]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    fetchTimeframeChart(timeframe, ctrl.signal);
    return () => ctrl.abort();
  }, [fetchTimeframeChart, timeframe]);

  useEffect(() => {
    if (!liveSync) return;
    const id = setInterval(() => {
      fetchTimeframeChart(timeframe);
    }, 30_000);
    return () => clearInterval(id);
  }, [liveSync, fetchTimeframeChart, timeframe]);

  const activeChartCandles =
    chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
      ? chartOverride.candles
      : data?.candles ?? [];
  const activeIndicators =
    chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
      ? chartOverride.indicators
      : data?.indicators;
  const activeSmc =
    chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
      ? chartOverride.smc
      : data?.smc;
  const activeCandleSource =
    chartOverride?.symbol === symbol && chartOverride.timeframe === timeframe
      ? chartOverride.candleSource
      : data?.candleSource ?? 'Yahoo Finance';

  const chartData = useMemo<QuantChartBar[]>(() => {
    if (!activeChartCandles || activeChartCandles.length === 0 || !activeIndicators) return [];
    const seriesMap = new Map(activeIndicators.series.map((s) => [s.timestamp, s]));
    return activeChartCandles.map((c) => {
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
  }, [activeChartCandles, activeIndicators]);

  const tfDurationMs = getTimeframeDurationMs(timeframe);
  const candleCloseRemainingMs = tfDurationMs - (nowMs % tfDurationMs);

  const handleJumpTicker = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tickerInput.trim().toUpperCase().replace(/[^A-Z0-9.\-^]/g, '');
    if (cleaned) {
      onSelectSymbol(cleaned);
      setTickerInput('');
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-28 rounded-xl qb-panel" />
        <div className="h-[460px] rounded-xl qb-panel" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 rounded-xl qb-panel text-center space-y-3">
        <div className="text-base font-semibold text-rose-400">
          Unable to load {symbol} equity intelligence
        </div>
        <p className="text-xs text-slate-400">{error || 'Insufficient historical candles for ticker'}</p>
        <div className="flex justify-center gap-2">
          <button
            type="button"
            onClick={() => loadFullStock()}
            className="px-3.5 py-1.5 rounded-lg border border-sky-400/30 bg-sky-500/15 text-xs text-sky-200 hover:bg-sky-500/25"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => onSelectSymbol('NVDA')}
            className="px-3.5 py-1.5 rounded-lg border border-white/[0.1] text-xs text-slate-300 hover:bg-white/[0.05]"
          >
            Switch to NVDA
          </button>
        </div>
      </div>
    );
  }

  const dispSig = getDisplaySignal(data.signal, longOnlyMode);
  const sigStyle = getSignalStyles(dispSig.label);
  const f24 = data.forecasts.find((f) => f.horizon === '24h') ?? data.forecasts[0] ?? null;
  const f7d = data.forecasts.find((f) => f.horizon === '7d') ?? f24;
  const fund = data.fundamentals;
  const opt = data.optionsFlow;

  const handleCopyTelegram = async () => {
    const cp = data.consensusPlan;
    const activeAction: 'LONG' | 'SHORT' | 'WAIT' = cp
      ? longOnlyMode && cp.action === 'SHORT'
        ? 'WAIT'
        : cp.action
      : dispSig.score > 15
        ? 'LONG'
        : !longOnlyMode && dispSig.score < -15
          ? 'SHORT'
          : 'WAIT';
    const msg = buildTelegramPredictionMessage({
      symbol,
      assetClass: 'stock',
      venueOrExchange: data.exchange || activeCandleSource,
      timeframe,
      horizon: f24?.horizon || '24h',
      action: activeAction,
      signalLabel: dispSig.displayLabel,
      signalScore: dispSig.score,
      confidencePct: cp?.confidencePct ?? f24?.confidence ?? null,
      currentPrice: data.currentPrice,
      entryPrice: cp?.entryPrice ?? data.currentPrice,
      entryZoneLow: cp?.entryZoneLow ?? f24?.priceIdea?.entryZoneLow ?? null,
      entryZoneHigh: cp?.entryZoneHigh ?? f24?.priceIdea?.entryZoneHigh ?? null,
      tp1: cp?.takeProfit1 ?? f24?.priceIdea?.takeProfit1 ?? null,
      tp2: cp?.takeProfit2 ?? f24?.priceIdea?.takeProfit2 ?? null,
      stopLoss: cp?.stopLoss ?? f24?.priceIdea?.stopLoss ?? null,
      rr1: cp?.riskReward1 ?? f24?.priceIdea?.riskRewardRatio ?? null,
      rr2: cp?.riskReward2 ?? null,
      headline: cp?.headline ?? `${dispSig.displayLabel} Equity Setup`,
      alignmentText: cp ? `${cp.alignedTimeframes}/${cp.totalTimeframes} TFs Aligned` : undefined,
      forecasts: data.forecasts.map((f) => ({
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
    }
  };

  const handleDownloadGraph = async () => {
    if (!stockGraphSvgRef.current) return;
    setDownloadingGraph(true);
    try {
      await downloadSvgGraphAsPng(
        stockGraphSvgRef.current,
        `stock-${symbol}-${timeframe}-graph.png`,
        {
          title: `${symbol}/USD · Price Timeframe ${timeframe.toUpperCase()} · ${data.exchange || activeCandleSource}`,
          subtitle: `Live ${formatPrice(data.currentPrice)} · ${dispSig.displayLabel} (${dispSig.score > 0 ? '+' : ''}${dispSig.score})${f24 ? ` · 24H Target ${formatPrice(f24.predictedPrice)} (${formatPct(f24.expectedChangePct)})` : ''}`,
        }
      );
    } finally {
      setDownloadingGraph(false);
    }
  };

  const handleDownloadPriceIdeasCsv = () => {
    const csv = formatForecastsAsCsv(symbol, data.forecasts);
    downloadCsvFile(`qubrix-stock-${symbol.toLowerCase()}-price-ideas.csv`, csv);
  };

  const quickTickers = Array.from(new Set([...FEATURED_STOCKS, ...availableSymbols.slice(0, 14)]));

  const rangePct52W =
    fund?.fiftyTwoWeekHigh != null &&
    fund?.fiftyTwoWeekLow != null &&
    fund.fiftyTwoWeekHigh > fund.fiftyTwoWeekLow
      ? Math.max(
          0,
          Math.min(
            100,
            ((data.currentPrice - fund.fiftyTwoWeekLow) /
              (fund.fiftyTwoWeekHigh - fund.fiftyTwoWeekLow)) *
              100
          )
        )
      : null;

  return (
    <div className="space-y-5">
      {/* Quick Equity Switcher & Global Ticker Jump */}
      <div className="p-3.5 rounded-xl qb-panel flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {quickTickers.slice(0, 12).map((tk) => (
            <button
              key={tk}
              type="button"
              onClick={() => onSelectSymbol(tk)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors ${
                symbol === tk
                  ? 'bg-sky-500 text-slate-950 font-bold'
                  : 'bg-[#070B12] border border-white/[0.08] text-slate-300 hover:text-white hover:border-white/[0.2]'
              }`}
            >
              {tk}
            </button>
          ))}
        </div>

        <form onSubmit={handleJumpTicker} className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tickerInput}
              onChange={(e) => setTickerInput(e.target.value)}
              placeholder="Any US/Global Ticker..."
              className="pl-8 pr-3 py-1.5 w-44 text-xs font-mono bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg border border-sky-400/30 bg-sky-500/15 text-xs font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
          >
            Analyze
          </button>
        </form>
      </div>

      {/* Binary Earnings / Event Risk Banner */}
      {data.eventRiskWarning && (
        <div className="px-4 py-3 rounded-xl border border-amber-500/35 bg-amber-500/10 flex items-center gap-3 text-xs text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{data.eventRiskWarning}</span>
        </div>
      )}

      {/* Equity Header Strip */}
      <div className="p-5 rounded-xl qb-panel flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-2xl font-display font-bold text-slate-50 tracking-tight">
              {data.symbol}
            </h2>
            <span className="text-2xl font-mono tabular-nums font-bold text-slate-100">
              {formatPrice(data.currentPrice)}
            </span>
            <span
              className={`font-mono tabular-nums text-sm font-semibold ${
                data.change1dPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatPct(data.change1dPct)} 1D
            </span>
            {data.change5dPct != null && (
              <span
                className={`font-mono tabular-nums text-xs ${
                  data.change5dPct >= 0 ? 'text-emerald-300/80' : 'text-rose-300/80'
                }`}
              >
                ({formatPct(data.change5dPct, 1)} 5D)
              </span>
            )}
            <span className="text-slate-600">·</span>
            <span className="text-xs font-mono text-sky-300 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {data.session.label}
            </span>
            {data.session.preMarketPrice != null && !data.session.isRegularHours && (
              <span className="text-xs font-mono tabular-nums text-amber-300">
                Pre: {formatPrice(data.session.preMarketPrice)}{' '}
                {data.session.preMarketChangePct != null
                  ? `(${formatPct(data.session.preMarketChangePct, 2)})`
                  : ''}
              </span>
            )}
            {data.session.postMarketPrice != null && !data.session.isRegularHours && (
              <span className="text-xs font-mono tabular-nums text-indigo-300">
                AH: {formatPrice(data.session.postMarketPrice)}{' '}
                {data.session.postMarketChangePct != null
                  ? `(${formatPct(data.session.postMarketChangePct, 2)})`
                  : ''}
              </span>
            )}
          </div>

          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-slate-200 font-medium">{data.name}</span>
            <span className="text-slate-600">·</span>
            <span>
              {data.exchange} · {data.sector} ({data.sectorEtf})
            </span>
            <span className="text-slate-600">·</span>
            <span className="font-mono tabular-nums">
              RVOL {data.relativeVolume != null ? `${data.relativeVolume.toFixed(2)}x` : '—'}
            </span>
            <span className="text-slate-600">·</span>
            <span className="font-mono tabular-nums">
              Gap {data.overnightGapPct != null ? formatPct(data.overnightGapPct, 2) : '—'}
            </span>
            {data.spyPrice != null && (
              <>
                <span className="text-slate-600">·</span>
                <span className="font-mono tabular-nums">
                  SPY {formatPrice(data.spyPrice)}{' '}
                  {data.spyChange1dPct != null ? `(${formatPct(data.spyChange1dPct, 2)})` : ''}
                </span>
              </>
            )}
            {data.vixLevel != null && (
              <>
                <span className="text-slate-600">·</span>
                <span className="font-mono tabular-nums">VIX {data.vixLevel.toFixed(2)}</span>
              </>
            )}
            <span className="text-slate-600">·</span>
            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 font-mono text-[10.5px] font-semibold text-sky-300">
              TF: {timeframe.toUpperCase()}
            </span>
            <span className="text-slate-600">·</span>
            <span className="font-mono tabular-nums">{formatTimestamp(data.lastUpdated)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 xl:justify-end">
          <CompositeDial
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
                : `${data.signal.conviction ?? 'Moderate'} Conviction`}
            </div>
          </div>

          {onOpenAlertModal && (
            <button
              type="button"
              onClick={() => onOpenAlertModal(symbol, 'configure', 'stock')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/30 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5" />
              Set Alert
            </button>
          )}

          {onQuickPaperTrade && (
            <button
              type="button"
              onClick={() => {
                const cp = data.consensusPlan;
                const isShortBias =
                  cp &&
                  (cp.action === 'SHORT' ||
                    (cp.action === 'WAIT' && cp.alignmentStatus === 'bounce_downtrend'));
                onQuickPaperTrade({
                  symbol,
                  assetClass: 'stock',
                  side: longOnlyMode ? 'long' : cp ? (isShortBias ? 'short' : 'long') : dispSig.score >= 0 ? 'long' : 'short',
                  entryPrice: cp?.entryPrice ?? data.currentPrice,
                  stopLoss: cp?.stopLoss ?? f24?.priceIdea?.stopLoss ?? null,
                  takeProfit: cp?.takeProfit1 ?? f24?.priceIdea?.takeProfit1 ?? null,
                  notes: cp
                    ? `Equity ${cp.headline} (${cp.alignedTimeframes}/${cp.totalTimeframes} TFs)`
                    : `Equity ${timeframe} ${dispSig.displayLabel} (${dispSig.score > 0 ? `+${dispSig.score}` : dispSig.score})`,
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 whitespace-nowrap shrink-0"
            >
              <Briefcase className="w-3.5 h-3.5" />
              Paper Trade
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyTelegram}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
          >
            {copiedTelegram ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Send className="w-3.5 h-3.5" />}
            {copiedTelegram ? 'Copied!' : 'Copy Telegram'}
          </button>

          <button
            type="button"
            onClick={() => setStockSnapshotNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-400/35 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Chart PNG
          </button>

          <button
            type="button"
            onClick={() => setShareCardOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.14] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] whitespace-nowrap shrink-0"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Share Card
          </button>

          <div className="flex items-center gap-0.5 p-1 bg-[#06090F] border border-white/[0.08] rounded-lg">
            {(['15m', '30m', '1h', '4h', '1d'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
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

      {/* Main Chart + Signal & 24H Forecast Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8">
          <QuantProChart
            symbol={symbol}
            assetClass="stock"
            timeframe={timeframe}
            snapshotTriggerNonce={stockSnapshotNonce}
            bars={chartData}
            liveSpotPrice={data.currentPrice}
            smc={activeSmc ?? data.smc}
            tradePlan={
              data.consensusPlan
                ? planToHorizonPriceIdea(data.consensusPlan)
                : f24?.priceIdea ?? null
            }
            derivatives={null}
            longOnlyMode={longOnlyMode}
            wsLive={false}
            liveSync={liveSync}
            onToggleLiveSync={() => setLiveSync((v) => !v)}
            chartLoading={chartLoading}
            chartError={chartError}
            onRetryChart={() => fetchTimeframeChart(timeframe)}
            candleCloseRemainingMs={candleCloseRemainingMs}
            candleSource={activeCandleSource}
            onCreatePriceAlert={
              onCreateChartAlert
                ? (cond, threshold) => onCreateChartAlert(symbol, cond, threshold, timeframe)
                : undefined
            }
            activeAlerts={activeAlerts}
            onDeletePriceAlert={onDeleteChartAlert}
            onOpenAlertModal={
              onOpenAlertModal
                ? () => onOpenAlertModal(symbol, 'configure', 'stock')
                : undefined
            }
            openPositions={openTrades}
          />
        </div>

        <div className="xl:col-span-4 space-y-5">
          {/* Deterministic Equity Signal Breakdown */}
          <div className="p-5 rounded-xl qb-panel space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Equity Signal Breakdown</h3>
              <span className="font-mono text-xs text-slate-400">-100 to +100</span>
            </div>
            <div className="space-y-2.5 text-xs">
              {(
                [
                  ['Technical Trend', data.signal.components.technical],
                  ['Market Structure', data.signal.components.structure],
                  ['ML Forecast', data.signal.components.forecast],
                  ['Options & Short Flow', data.signal.components.derivatives],
                  ['RVOL & Gap Flow', data.signal.components.volume],
                  ['VIX, PEAD & Analyst', data.signal.components.sentiment],
                ] as const
              ).map(([label, comp]) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-slate-300">
                    <span>
                      {label} ({comp.weight}%)
                    </span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        comp.raw >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {comp.raw > 0 ? `+${comp.raw}` : comp.raw}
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
              <div className="text-xs font-medium text-slate-200">Institutional Drivers</div>
              <ul className="space-y-1 text-xs text-slate-400 list-disc pl-4 leading-relaxed">
                {data.signal.reasoning.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* MTF Consensus Equity Trade Setup */}
          {data.consensusPlan && (() => {
            const cp = data.consensusPlan;
            const hideShort =
              longOnlyMode &&
              (cp.action === 'SHORT' ||
                (cp.action === 'WAIT' && cp.alignmentStatus === 'bounce_downtrend'));
            return (
              <div className="p-5 rounded-xl qb-panel space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">MTF Equity Trade Setup</h3>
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
                    Short setup hidden while Longs-Only Mode is active.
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
                    {f24?.edgeGate && (
                      <div
                        className={`px-3 py-2 rounded-lg border text-[11px] font-mono ${
                          f24.edgeGate.allowed
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                        }`}
                      >
                        Edge Gate: {f24.edgeGate.allowed ? 'ACTIVE' : 'SUPPRESSED'} ·{' '}
                        {f24.edgeGate.reason}
                      </div>
                    )}
                    {f24?.advancedMl && (
                      <div className="px-3 py-2 rounded-lg border border-white/[0.07] bg-white/[0.02] space-y-1 text-[11px] font-mono tabular-nums text-slate-300">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sky-300 font-semibold">
                            HMM: {f24.advancedMl.hmmRegimeLabel} ({f24.advancedMl.hmmPersistencePct}%)
                          </span>
                          <span>HAR-GARCH {f24.advancedMl.harRvGarchVolPct}%</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-400">
                          {f24.advancedMl.stockAlphaIdioPct != null && (
                            <span>
                              Idio Alpha:{' '}
                              <strong className={f24.advancedMl.stockAlphaIdioPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {formatPct(f24.advancedMl.stockAlphaIdioPct, 2)}
                              </strong>
                            </span>
                          )}
                          {f24.advancedMl.stockKalmanZScore != null && (
                            <span>
                              Kalman Z: <strong className="text-slate-200">{f24.advancedMl.stockKalmanZScore}</strong>
                              {f24.advancedMl.stockOuHalfLifeHours != null
                                ? ` · OU HL ${f24.advancedMl.stockOuHalfLifeHours}h`
                                : ''}
                            </span>
                          )}
                          {f24.advancedMl.optionsExpectedMovePct != null && (
                            <span>
                              Opt Exp Move: <strong className="text-amber-300">±{f24.advancedMl.optionsExpectedMovePct}%</strong>
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400">
                          Q10–Q90:{' '}
                          <span className="text-slate-200">
                            {formatPrice(f24.advancedMl.quantileQ10Price)} – {formatPrice(f24.advancedMl.quantileQ90Price)}
                          </span>
                        </div>
                      </div>
                    )}
                    <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300">
                      <span>HTF: {cp.htfBias} · LTF: {cp.ltfBias}</span>
                      <span className="text-sky-300">TP1 Odds {cp.tp1HitProbPct}%</span>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Options Flow & Corporate Fundamentals Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Options Chain & Implied Volatility Card */}
        <section className="lg:col-span-5 p-5 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Options Flow, ATM IV &amp; Gamma Walls
            </h3>
            {opt.nearestExpiration && (
              <span className="text-[11px] font-mono text-slate-400">
                Exp {opt.nearestExpiration}
              </span>
            )}
          </div>

          {!opt.available ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Options chain telemetry is unavailable for this ticker / venue.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
                  <div className="text-[11px] font-sans text-slate-400">Put / Call Vol</div>
                  <div className="mt-1 text-sm font-semibold text-slate-100">
                    {opt.putCallVolumeRatio != null ? opt.putCallVolumeRatio.toFixed(2) : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{opt.optionsBias}</div>
                </div>

                <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
                  <div className="text-[11px] font-sans text-slate-400">ATM Implied Vol</div>
                  <div className="mt-1 text-sm font-semibold text-sky-300">
                    {opt.atmImpliedVolPct != null ? `${opt.atmImpliedVolPct.toFixed(1)}%` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Annualized</div>
                </div>

                <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
                  <div className="text-[11px] font-sans text-slate-400">Expected Move (1D)</div>
                  <div className="mt-1 text-sm font-semibold text-amber-300">
                    {opt.expectedMove1dPct != null ? `±${opt.expectedMove1dPct.toFixed(2)}%` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    7D {opt.expectedMove7dPct != null ? `±${opt.expectedMove7dPct.toFixed(1)}%` : '—'}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
                  <div className="text-[11px] font-sans text-slate-400">Put Wall Support</div>
                  <div className="mt-1 text-sm font-semibold text-emerald-400">
                    {opt.putWallStrike != null ? formatPrice(opt.putWallStrike) : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {opt.totalPutOi.toLocaleString()} Put OI
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
                  <div className="text-[11px] font-sans text-slate-400">Max Pain Strike</div>
                  <div className="mt-1 text-sm font-semibold text-slate-100">
                    {opt.maxPainStrike != null ? formatPrice(opt.maxPainStrike) : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Expiry Pin</div>
                </div>

                <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
                  <div className="text-[11px] font-sans text-slate-400">Call Wall Ceiling</div>
                  <div className="mt-1 text-sm font-semibold text-rose-400">
                    {opt.callWallStrike != null ? formatPrice(opt.callWallStrike) : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {opt.totalCallOi.toLocaleString()} Call OI
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Corporate Fundamentals, Earnings & Wall Street Consensus */}
        <section className="lg:col-span-7 p-5 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-400" />
              Fundamentals, Valuation &amp; Earnings Catalyst
            </h3>
            {fund?.nextEarningsDate && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-300">
                <Calendar className="w-3.5 h-3.5" />
                Earnings: {fund.nextEarningsDate}
                {fund.daysToEarnings != null ? ` (${fund.daysToEarnings}d)` : ''}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
            <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
              <div className="text-[11px] font-sans text-slate-400">Market Cap</div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {fund?.marketCap ? formatCompactUsd(fund.marketCap) : '—'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Beta {fund?.beta != null ? fund.beta.toFixed(2) : '—'}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
              <div className="text-[11px] font-sans text-slate-400">Trailing / Fwd P/E</div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {fund?.peRatio != null ? `${fund.peRatio.toFixed(1)}x` : '—'} /{' '}
                {fund?.forwardPe != null ? `${fund.forwardPe.toFixed(1)}x` : '—'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                EV/EBITDA {fund?.evToEbitda != null ? `${fund.evToEbitda.toFixed(1)}x` : '—'}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
              <div className="text-[11px] font-sans text-slate-400">Rev / EPS Growth</div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  (fund?.revenueGrowthPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {fund?.revenueGrowthPct != null ? formatPct(fund.revenueGrowthPct, 1) : '—'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Last EPS Surprise:{' '}
                {fund?.lastEpsSurprisePct != null ? formatPct(fund.lastEpsSurprisePct, 1) : '—'}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
              <div className="text-[11px] font-sans text-slate-400">Short Float %</div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  (fund?.shortPercentOfFloat ?? 0) >= 12 ? 'text-amber-300' : 'text-slate-100'
                }`}
              >
                {fund?.shortPercentOfFloat != null ? `${fund.shortPercentOfFloat.toFixed(2)}%` : '—'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {fund?.shortRatioDays != null ? `${fund.shortRatioDays.toFixed(1)}d to cover` : 'DTC —'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">52-Week Range</span>
                {fund?.fiftyTwoWeekLow != null && fund?.fiftyTwoWeekHigh != null && (
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatPrice(fund.fiftyTwoWeekLow)} — {formatPrice(fund.fiftyTwoWeekHigh)}
                  </span>
                )}
              </div>
              {rangePct52W !== null && (
                <div className="h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 to-emerald-400"
                    style={{ width: `${rangePct52W}%` }}
                  />
                </div>
              )}
              <div className="text-[11px] text-slate-500 font-mono tabular-nums flex justify-between">
                <span>Margin: {fund?.profitMarginPct != null ? `${fund.profitMarginPct.toFixed(1)}%` : '—'}</span>
                <span>Div Yield: {fund?.dividendYieldPct != null ? `${fund.dividendYieldPct.toFixed(2)}%` : '—'}</span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Wall Street Consensus</span>
                <span className="font-mono uppercase text-sky-300 font-semibold">
                  {fund?.analystRecommendation ?? '—'}
                  {fund?.analystCount ? ` (${fund.analystCount})` : ''}
                </span>
              </div>
              <div className="font-mono tabular-nums text-sm font-semibold text-slate-100 flex items-baseline gap-2">
                <span>
                  Target {fund?.analystTargetMean != null ? formatPrice(fund.analystTargetMean) : '—'}
                </span>
                {fund?.analystUpsidePct != null && (
                  <span className={fund.analystUpsidePct >= 0 ? 'text-emerald-400 text-xs' : 'text-rose-400 text-xs'}>
                    ({formatPct(fund.analystUpsidePct, 1)})
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                Low {fund?.analystTargetLow != null ? formatPrice(fund.analystTargetLow) : '—'} · High{' '}
                {fund?.analystTargetHigh != null ? formatPrice(fund.analystTargetHigh) : '—'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Unified Multi-Timeframe Consensus Setup (Full Width Parity with Crypto & Alpha) */}
      <ConsensusSetupCard
        symbol={symbol}
        assetClass="stock"
        plan={data.consensusPlan}
        longOnlyMode={longOnlyMode}
        onSetupDispatched={onSetupDispatched}
        onQuickPaperTrade={onQuickPaperTrade}
        onOpenAlertModal={
          onOpenAlertModal ? () => onOpenAlertModal(symbol, 'configure', 'stock') : undefined
        }
        onExportCsv={handleDownloadPriceIdeasCsv}
        onShareCard={() => setShareCardOpen(true)}
      />

      {/* Multi-Timeframe Confluence Strip */}
      <section className="p-5 rounded-xl qb-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Multi-Timeframe Confluence — {symbol}
          </h3>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Verdict Locked
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {data.multiTimeframeConfluence.map((m) => (
            <div
              key={m.timeframe}
              className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07] space-y-1 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 uppercase">
                  {m.timeframe}
                </span>
                <span
                  className={`font-mono font-semibold ${
                    m.trend === 'Bullish'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : m.trend === 'Bearish'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {m.trend}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 capitalize">
                {m.smcBias} · EMA {m.emaAlignment}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                RSI {m.rsi14 != null ? m.rsi14.toFixed(0) : '—'}
              </div>
            </div>
          ))}
        </div>
        {data.scannerFlags.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-white/[0.07] space-y-1">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">Active Scanner Flags</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {data.scannerFlags.join(' · ')}
            </div>
          </div>
        )}
      </section>

      {/* Multi-Horizon Stock Price Prediction System & Exportable Forecast Graph */}
      <section className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-semibold text-slate-50 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-sky-400" />
              <span>{symbol} Multi-Horizon Equity Price Prediction System</span>
            </h3>
            <p className="text-xs text-slate-400">
              Live quantitative trajectory cone &amp; target table computed on <strong className="text-slate-200">{timeframe.toUpperCase()}</strong> bars via {activeCandleSource}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="px-2 py-1 rounded bg-sky-500/15 border border-sky-400/30 font-semibold text-sky-300">
              Price TF: {timeframe.toUpperCase()}
            </span>
            <button
              type="button"
              onClick={handleCopyTelegram}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 font-sans font-semibold text-sky-200 whitespace-nowrap"
            >
              {copiedTelegram ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Send className="w-3.5 h-3.5" />}
              <span>{copiedTelegram ? 'Copied Telegram!' : 'Copy Telegram'}</span>
            </button>
            <button
              type="button"
              disabled={downloadingGraph}
              onClick={handleDownloadGraph}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-400/35 bg-indigo-500/15 hover:bg-indigo-500/25 font-sans font-semibold text-indigo-200 whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingGraph ? 'Exporting...' : 'Download Forecast PNG'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShareCardOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.14] bg-white/[0.04] hover:bg-white/[0.08] font-sans font-semibold text-slate-200 whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Share Card</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 border-b border-white/[0.07] bg-[#070B12]/60">
          <StockTrajectoryChart
            candles={activeChartCandles}
            forecast24h={f24}
            forecast7d={f7d}
            supportLevel={(activeSmc ?? data.smc)?.supportLevels?.[0] ?? null}
            resistanceLevel={(activeSmc ?? data.smc)?.resistanceLevels?.[0] ?? null}
            timeframe={timeframe}
            svgRef={stockGraphSvgRef}
          />
        </div>

        {data.forecasts.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.07] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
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
              <tbody className="divide-y divide-white/[0.05] text-xs font-mono tabular-nums">
                {data.forecasts.map((f) => {
                  const isUp = f.expectedChangePct >= 0;
                  const isShortIdea =
                    !isUp || (f.priceIdea?.bias && f.priceIdea.bias.toLowerCase().includes('short'));
                  const suppressed = Boolean(longOnlyMode && isShortIdea);
                  const idea = f.priceIdea;
                  const hasIdea = !suppressed && idea && idea.takeProfit1 > 0 && idea.stopLoss > 0;
                  return (
                    <tr key={f.horizon} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-100">{f.horizon}</td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-100">
                        {suppressed ? '—' : formatPrice(f.predictedPrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold">
                        {suppressed ? (
                          <span className="text-slate-500">Short Off</span>
                        ) : (
                          <span className={`inline-flex items-center gap-1 ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {isUp ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                            {formatPct(f.expectedChangePct)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-300 whitespace-nowrap">
                        {formatPrice(f.lowerBound)} – {formatPrice(f.upperBound)}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-200 whitespace-nowrap">
                        {hasIdea && idea.entryZoneLow > 0
                          ? `${formatPrice(idea.entryZoneLow)} – ${formatPrice(idea.entryZoneHigh)}`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right text-rose-400 whitespace-nowrap">
                        {hasIdea ? formatPrice(idea.stopLoss) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-400 whitespace-nowrap">
                        {hasIdea ? `${formatPrice(idea.takeProfit1)} · ${formatPrice(idea.takeProfit2)}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right text-sky-300 whitespace-nowrap">
                        {hasIdea && idea.riskRewardRatio > 0 ? `${idea.riskRewardRatio}:1` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-300 whitespace-nowrap">
                        <span className="text-emerald-400">{f.bullishProb}%</span> /{' '}
                        <span className="text-rose-400">{f.bearishProb}%</span>
                      </td>
                      <td className="py-3 px-4 text-right text-sky-300 font-semibold">{f.confidence}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Equity Position Risk & Portfolio Heat Guard */}
      <PositionRiskCalculator
        symbol={symbol}
        assetClass="stock"
        spotPrice={data.currentPrice}
        suggestedSide={data.consensusPlan?.action === 'SHORT' && !longOnlyMode ? 'Short' : 'Long'}
        suggestedEntry={data.consensusPlan?.entryPrice ?? data.currentPrice}
        suggestedStopLoss={data.consensusPlan?.stopLoss ?? null}
        suggestedTp1={data.consensusPlan?.takeProfit1 ?? null}
        suggestedTp2={data.consensusPlan?.takeProfit2 ?? null}
        longOnlyMode={longOnlyMode}
        openTrades={openTrades}
        maxPortfolioHeatPct={maxPortfolioHeatPct}
        onLaunchPaperTrade={onQuickPaperTrade}
      />

      <ShareTradeCardModal
        isOpen={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        data={
          data.consensusPlan
            ? {
                mode: 'setup',
                cardKind: 'initial_announcement',
                symbol,
                assetClass: 'stock',
                side:
                  longOnlyMode && data.consensusPlan.action === 'SHORT'
                    ? 'WAIT'
                    : data.consensusPlan.action,
                entryPrice: data.consensusPlan.entryPrice,
                tp1: data.consensusPlan.takeProfit1,
                tp2: data.consensusPlan.takeProfit2,
                stopLoss: data.consensusPlan.stopLoss,
                marketPrice: data.currentPrice,
                rr: data.consensusPlan.riskReward1,
                alignmentText: `${data.consensusPlan.alignedTimeframes}/${data.consensusPlan.totalTimeframes} TFs Aligned (${Math.round((data.consensusPlan.alignedTimeframes / Math.max(1, data.consensusPlan.totalTimeframes)) * 100)}%)`,
                headline: data.consensusPlan.headline,
                timeframe,
                horizon: f24?.horizon || '24h',
                predictionSource: data.exchange || activeCandleSource,
                signalLabel: dispSig.displayLabel,
                signalScore: dispSig.score,
                predictions: data.forecasts.map((f) => ({
                  horizon: f.horizon,
                  targetPrice: f.predictedPrice,
                  expectedChangePct: f.expectedChangePct,
                  lowerBound: f.lowerBound,
                  upperBound: f.upperBound,
                  confidence: f.confidence,
                  bullishProb: f.bullishProb,
                  bearishProb: f.bearishProb,
                })),
                candles: activeChartCandles?.slice(-60),
                announcedAt: new Date().toISOString(),
              }
            : null
        }
      />
    </div>
  );
}
