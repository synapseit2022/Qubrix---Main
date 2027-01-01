import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  History,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AlertRule,
  DerivativesAnalysis,
  HorizonPriceIdea,
  PaperTradeRecord,
  SmartMoneyAnalysis,
} from '../types/quant.ts';
import {
  formatCandleAxisTick,
  formatCountdownMs,
  formatPct,
  formatPrice,
  formatShortDate,
  getTimeframeDurationMs,
} from '../utils/format.ts';
import { downloadQuantChartSnapshot } from '../utils/quantChartExport.ts';
import {
  computeBarSqueezeSeries,
  computeReplaySnapshot,
  getMinReplayIndex,
  ReplaySnapshot,
} from '../utils/quantReplayEngine.ts';
import { getDisplaySignal } from '../utils/signalMode.ts';
import { useTheme } from '../context/ThemeContext.tsx';

export interface QuantChartBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isBull: boolean;
  ema20: number | null;
  ema50: number | null;
  bbUpper: number | null;
  bbLower: number | null;
  supertrend: number | null;
  vwap: number | null;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHist: number | null;
}

export type ChartStyleMode = 'candles' | 'hollow' | 'heikin_ashi' | 'line';
export type PriceScaleMode = 'linear' | 'log' | 'percent';
export type DrawingTool = 'cursor' | 'trendline' | 'hline' | 'fib' | 'measure' | 'rr_box';

export interface DrawingAnchor {
  timestamp: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  tool: Exclude<DrawingTool, 'cursor'>;
  p1: DrawingAnchor;
  p2?: DrawingAnchor;
  color: string;
}

interface QuantProChartProps {
  symbol: string;
  timeframe: '15m' | '30m' | '1h' | '2h' | '4h' | '6h' | '12h' | '1d';
  bars: QuantChartBar[];
  liveSpotPrice: number;
  smc?: SmartMoneyAnalysis | null;
  tradePlan?: HorizonPriceIdea | null;
  derivatives?: DerivativesAnalysis | null;
  longOnlyMode?: boolean;
  wsLive?: boolean;
  liveSync: boolean;
  onToggleLiveSync: () => void;
  chartLoading?: boolean;
  chartError?: string | null;
  onRetryChart?: () => void;
  candleCloseRemainingMs: number;
  candleSource?: string;
  onReplayStateChange?: (snapshot: ReplaySnapshot | null, replayActive: boolean) => void;
  externalReplayJump?: { barIndex: number; nonce: number } | null;
  onCreatePriceAlert?: (
    conditionType: 'price_above' | 'price_below',
    threshold: number
  ) => Promise<boolean>;
  activeAlerts?: AlertRule[];
  onDeletePriceAlert?: (alertId: number) => Promise<void>;
  onOpenAlertModal?: () => void;
  openPositions?: PaperTradeRecord[];
  assetClass?: 'crypto' | 'stock' | 'alpha';
  snapshotTriggerNonce?: number;
}

const RIGHT_AXIS_W = 84;
const TIME_AXIS_H = 26;
const FIB_LEVELS = [
  { ratio: 0, label: '0.0%', color: '#94A3B8' },
  { ratio: 0.236, label: '23.6%', color: '#38BDF8' },
  { ratio: 0.382, label: '38.2%', color: '#818CF8' },
  { ratio: 0.5, label: '50.0%', color: '#E2E8F0' },
  { ratio: 0.618, label: '61.8%', color: '#F59E0B' },
  { ratio: 0.786, label: '78.6%', color: '#FB7185' },
  { ratio: 1, label: '100.0%', color: '#94A3B8' },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatAxisPrice(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 10000) return `$${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  if (abs >= 1000) return `$${val.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
  if (abs >= 10) return `$${val.toFixed(2)}`;
  if (abs >= 0.1) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(6)}`;
}

function formatCompactVol(v: number): string {
  if (!Number.isFinite(v)) return '0';
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return v.toFixed(0);
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function computeHeikinAshi(bars: QuantChartBar[]): QuantChartBar[] {
  if (bars.length === 0) return [];
  const result: QuantChartBar[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen =
      i === 0 ? (b.open + b.close) / 2 : (result[i - 1].open + result[i - 1].close) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    result.push({
      ...b,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      isBull: haClose >= haOpen,
    });
  }
  return result;
}

export const QuantProChart: React.FC<QuantProChartProps> = ({
  symbol,
  timeframe,
  bars,
  liveSpotPrice,
  smc,
  tradePlan,
  derivatives,
  longOnlyMode = false,
  wsLive = false,
  liveSync,
  onToggleLiveSync,
  chartLoading = false,
  chartError = null,
  onRetryChart,
  candleCloseRemainingMs,
  candleSource = 'Exchange',
  onReplayStateChange,
  externalReplayJump,
  onCreatePriceAlert,
  activeAlerts = [],
  onDeletePriceAlert,
  onOpenAlertModal,
  openPositions = [],
  assetClass = 'crypto',
  snapshotTriggerNonce = 0,
}) => {
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Chart Visual & Scale Controls
  const [chartStyle, setChartStyle] = useState<ChartStyleMode>('candles');
  const [scaleMode, setScaleMode] = useState<PriceScaleMode>('linear');
  const [invertedScale, setInvertedScale] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Overlays & Sub-Panes
  const [showEma, setShowEma] = useState(true);
  const [showBb, setShowBb] = useState(false);
  const [showSupertrend, setShowSupertrend] = useState(true);
  const [showVwap, setShowVwap] = useState(false);
  const [showVpvr, setShowVpvr] = useState(true);
  const [showSmc, setShowSmc] = useState(true);
  const [showSqueeze, setShowSqueeze] = useState(true);
  const [showTradePlan, setShowTradePlan] = useState(false);
  const [showAlerts, setShowAlerts] = useState(true);
  const [showPositions, setShowPositions] = useState(true);

  const symbolOpenPositions = useMemo(
    () =>
      openPositions.filter(
        (p) => p.status === 'open' && p.symbol.toUpperCase() === symbol.toUpperCase()
      ),
    [openPositions, symbol]
  );

  const [showVolPane, setShowVolPane] = useState(true);
  const [showRsiPane, setShowRsiPane] = useState(true);
  const [showMacdPane, setShowMacdPane] = useState(true);

  // Range / Zoom / Vertical Price Scale State
  const [rangePreset, setRangePreset] = useState<30 | 60 | 100 | 160 | 'all'>(100);
  const [viewWindow, setViewWindow] = useState<{ start: number; end: number }>({
    start: 0,
    end: 100,
  });
  const [priceZoomFactor, setPriceZoomFactor] = useState(1);
  const [pricePanFraction, setPricePanFraction] = useState(0);

  // Drawing Tools & Persistence
  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [magnetEnabled, setMagnetEnabled] = useState(true);
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<DrawingAnchor | null>(null);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [alertSubmitting, setAlertSubmitting] = useState(false);
  const [alertConditionMode, setAlertConditionMode] = useState<'auto' | 'price_above' | 'price_below'>('auto');
  const [isDraggingHLine, setIsDraggingHLine] = useState(false);

  // Live Signal Replay & Time-Travel Backtest Player State
  const [replayActive, setReplayActive] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 4>(1);
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [revealFuture, setRevealFuture] = useState(false);
  const [pickBarMode, setPickBarMode] = useState(false);
  const [replayHistoryTrail, setReplayHistoryTrail] = useState<
    Array<{ index: number; timestamp: number; score: number }>
  >([]);
  const replayCacheRef = useRef<Map<number, ReplaySnapshot>>(new Map());

  // Hovered candle index for HUD bar
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 800, h: 480 });

  // Live interaction refs for 60fps canvas updates without re-allocating memos
  const hoverPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    kind: 'pan_x' | 'scale_y' | 'move_hline';
    drawingId?: string;
    startX: number;
    startY: number;
    origStart: number;
    origEnd: number;
    origPriceZoom: number;
    origPricePan: number;
  } | null>(null);

  const storageKey = `qubrix_chart_drawings_${symbol}_${timeframe}`;

  // Load persisted drawings when symbol/timeframe changes
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setDrawings(parsed as ChartDrawing[]);
        } else {
          setDrawings([]);
        }
      } else {
        setDrawings([]);
      }
    } catch {
      setDrawings([]);
    }
    setPendingAnchor(null);
    setSelectedDrawingId(null);
  }, [storageKey]);

  // Save drawings on change
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(drawings));
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, drawings]);

  // Clear replay cache and reset replay mode on symbol / timeframe switch
  useEffect(() => {
    replayCacheRef.current.clear();
    setReplayHistoryTrail([]);
    setReplayPlaying(false);
    setReplayActive(false);
    setPickBarMode(false);
    setRevealFuture(false);
  }, [symbol, timeframe]);

  // Extract raw OHLCV candles for zero-hindsight replay computation & TTM Squeeze series
  const rawCandles = useMemo(
    () =>
      bars.map((b) => ({
        timestamp: b.timestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      })),
    [bars]
  );

  const minReplayIdx = useMemo(() => getMinReplayIndex(rawCandles.length), [rawCandles.length]);

  const squeezeSeries = useMemo(() => computeBarSqueezeSeries(rawCandles), [rawCandles]);

  // Compute or retrieve cached causal Replay Snapshot when Replay Mode is active
  const replaySnapshot = useMemo<ReplaySnapshot | null>(() => {
    if (!replayActive || rawCandles.length < 25) return null;
    const clampedIdx = clamp(replayIndex, minReplayIdx, rawCandles.length - 1);
    const cached = replayCacheRef.current.get(clampedIdx);
    if (cached) return cached;

    const snap = computeReplaySnapshot({
      candles: rawCandles,
      replayIndex: clampedIdx,
      timeframe,
      symbol,
      liveDerivatives: clampedIdx === rawCandles.length - 1 ? derivatives : null,
    });
    if (snap) {
      replayCacheRef.current.set(clampedIdx, snap);
    }
    return snap;
  }, [replayActive, replayIndex, minReplayIdx, rawCandles, timeframe, symbol, derivatives]);

  // Keep parent synced with Replay snapshot & build visited score trail
  useEffect(() => {
    if (!replayActive || !replaySnapshot) {
      onReplayStateChange?.(null, false);
      return;
    }
    onReplayStateChange?.(replaySnapshot, true);
    setReplayHistoryTrail((prev) => {
      const next = prev.filter((p) => p.index !== replaySnapshot.replayIndex);
      next.push({
        index: replaySnapshot.replayIndex,
        timestamp: replaySnapshot.timestamp,
        score: replaySnapshot.signal.score,
      });
      next.sort((a, b) => a.index - b.index);
      return next.slice(-60);
    });
  }, [replayActive, replaySnapshot, onReplayStateChange]);

  // Replay playback timer (1x / 2x / 4x)
  useEffect(() => {
    if (!replayActive || !replayPlaying || rawCandles.length < 25) return;
    const intervalMs = replaySpeed === 4 ? 180 : replaySpeed === 2 ? 360 : 700;
    const id = setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= rawCandles.length - 1) {
          setReplayPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => clearInterval(id);
  }, [replayActive, replayPlaying, replaySpeed, rawCandles.length]);

  // Keep replay cursor comfortably inside the visible chart viewport while playing/stepping
  useEffect(() => {
    if (!replayActive || rawCandles.length === 0) return;
    setViewWindow((prev) => {
      const span = Math.max(20, prev.end - prev.start);
      const bufferRight = Math.max(4, Math.round(span * 0.14));
      if (replayIndex > prev.end - bufferRight || replayIndex < prev.start + 3) {
        const end = replayIndex + Math.max(6, Math.round(span * 0.2));
        const start = Math.max(-4, end - span);
        return { start, end };
      }
      return prev;
    });
  }, [replayActive, replayIndex, rawCandles.length]);

  // Handle external Replay jump requests (e.g. clicking "Jump Replay" on a Historical Analog)
  useEffect(() => {
    if (!externalReplayJump || rawCandles.length < 25) return;
    const target = clamp(externalReplayJump.barIndex, minReplayIdx, rawCandles.length - 1);
    setReplayActive(true);
    setReplayPlaying(false);
    setPickBarMode(false);
    setReplayIndex(target);
    const span = Math.min(80, Math.max(36, Math.round(rawCandles.length * 0.3)));
    const end = target + Math.round(span * 0.25);
    setViewWindow({ start: Math.max(-4, end - span), end });
  }, [externalReplayJump, minReplayIdx, rawCandles.length]);

  // Compute display bars (applying strict causal indicator slice during Replay Mode + Heikin-Ashi option)
  const effectiveBars = useMemo<QuantChartBar[]>(() => {
    if (!replayActive || !replaySnapshot) return bars;
    const cutoff = replaySnapshot.replayIndex;
    const causalSeriesMap = new Map(
      replaySnapshot.indicators.series.map((s) => [s.timestamp, s])
    );
    return bars.map((b, idx) => {
      if (idx > cutoff) {
        // Ghost future bar (only drawn if revealFuture === true)
        return {
          ...b,
          ema20: null,
          ema50: null,
          bbUpper: null,
          bbLower: null,
          supertrend: null,
          vwap: null,
          rsi14: null,
          macdLine: null,
          macdSignal: null,
          macdHist: null,
        };
      }
      const ind = causalSeriesMap.get(b.timestamp);
      return {
        ...b,
        ema20: ind?.ema20 ?? b.ema20,
        ema50: ind?.ema50 ?? b.ema50,
        bbUpper: ind?.bbUpper ?? b.bbUpper,
        bbLower: ind?.bbLower ?? b.bbLower,
        supertrend: ind?.supertrend ?? b.supertrend,
        vwap: ind?.vwap ?? b.vwap,
        rsi14: ind?.rsi14 ?? b.rsi14,
        macdLine: ind?.macdLine ?? b.macdLine,
        macdSignal: ind?.macdSignal ?? b.macdSignal,
        macdHist: ind?.macdHist ?? b.macdHist,
      };
    });
  }, [bars, replayActive, replaySnapshot]);

  const displayBars = useMemo(() => {
    if (chartStyle === 'heikin_ashi') {
      return computeHeikinAshi(effectiveBars);
    }
    return effectiveBars;
  }, [effectiveBars, chartStyle]);

  const visibleCutoffIdx = useMemo(() => {
    if (!replayActive || !replaySnapshot) return displayBars.length - 1;
    return clamp(replaySnapshot.replayIndex, 0, Math.max(0, displayBars.length - 1));
  }, [replayActive, replaySnapshot, displayBars.length]);

  const activeSmc = replayActive && replaySnapshot ? replaySnapshot.smc : smc;
  const activeTradePlan =
    replayActive && replaySnapshot ? replaySnapshot.forecast24h?.priceIdea ?? null : tradePlan;
  const activeSpotPrice =
    replayActive && replaySnapshot ? replaySnapshot.closePrice : liveSpotPrice;

  // Reset viewport when symbol, timeframe, or rangePreset changes
  const applyPresetRange = useCallback(
    (preset: 30 | 60 | 100 | 160 | 'all', totalCount: number) => {
      const n = Math.max(1, totalCount);
      const count = preset === 'all' ? n : Math.min(n, preset);
      const rightPad = Math.max(3, Math.round(count * 0.06));
      const start = Math.max(0, n - count);
      const end = n + rightPad;
      setViewWindow({ start, end });
      setPriceZoomFactor(1);
      setPricePanFraction(0);
    },
    []
  );

  useEffect(() => {
    if (displayBars.length > 0 && !replayActive) {
      applyPresetRange(rangePreset, displayBars.length);
    }
  }, [symbol, timeframe, rangePreset, displayBars.length > 0, applyPresetRange, replayActive]);

  // Escape key cancels active drawing, deselects, or exits fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingAnchor) {
          setPendingAnchor(null);
        } else if (activeTool !== 'cursor') {
          setActiveTool('cursor');
        } else if (selectedDrawingId) {
          setSelectedDrawingId(null);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          setDrawings((prev) => prev.filter((d) => d.id !== selectedDrawingId));
          setSelectedDrawingId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingAnchor, activeTool, selectedDrawingId, isFullscreen]);

  // ResizeObserver for crisp DPR canvas sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen, showVolPane, showRsiPane, showMacdPane]);

  const tfDurationMs = getTimeframeDurationMs(timeframe);

  // Convert timestamp -> floating bar index cleanly
  const timestampToIndex = useCallback(
    (ts: number): number => {
      const n = displayBars.length;
      if (n === 0) return 0;
      if (ts <= displayBars[0].timestamp) {
        return (ts - displayBars[0].timestamp) / tfDurationMs;
      }
      if (ts >= displayBars[n - 1].timestamp) {
        return n - 1 + (ts - displayBars[n - 1].timestamp) / tfDurationMs;
      }
      let lo = 0;
      let hi = n - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const mTs = displayBars[mid].timestamp;
        if (mTs === ts) return mid;
        if (mTs < ts) lo = mid + 1;
        else hi = mid - 1;
      }
      const leftIdx = Math.max(0, hi);
      const rightIdx = Math.min(n - 1, lo);
      const t0 = displayBars[leftIdx].timestamp;
      const t1 = displayBars[rightIdx].timestamp;
      if (t1 === t0) return leftIdx;
      return leftIdx + (ts - t0) / (t1 - t0);
    },
    [displayBars, tfDurationMs]
  );

  const indexToTimestamp = useCallback(
    (idx: number): number => {
      const n = displayBars.length;
      if (n === 0) return Date.now();
      if (idx <= 0) return displayBars[0].timestamp + idx * tfDurationMs;
      if (idx >= n - 1) return displayBars[n - 1].timestamp + (idx - (n - 1)) * tfDurationMs;
      const i0 = Math.floor(idx);
      const frac = idx - i0;
      const t0 = displayBars[i0].timestamp;
      const t1 = displayBars[Math.min(n - 1, i0 + 1)].timestamp;
      return Math.round(t0 + frac * (t1 - t0));
    },
    [displayBars, tfDurationMs]
  );

  // Compute layout metrics & Y-scale bounds
  const layout = useMemo(() => {
    const totalW = canvasSize.w;
    const totalH = canvasSize.h;
    const plotW = Math.max(120, totalW - RIGHT_AXIS_W);
    const subPaneCount =
      (showVolPane ? 1 : 0) + (showRsiPane ? 1 : 0) + (showMacdPane ? 1 : 0);
    const subPaneH = subPaneCount > 0 ? (isFullscreen ? 82 : 68) : 0;
    const totalSubH = subPaneCount * subPaneH;
    const mainTop = 8;
    const mainBottom = Math.max(mainTop + 140, totalH - TIME_AXIS_H - totalSubH);
    const mainH = mainBottom - mainTop;

    let cursorY = mainBottom;
    const volRect = showVolPane ? { top: cursorY, bottom: (cursorY += subPaneH) } : null;
    const rsiRect = showRsiPane ? { top: cursorY, bottom: (cursorY += subPaneH) } : null;
    const macdRect = showMacdPane ? { top: cursorY, bottom: (cursorY += subPaneH) } : null;

    const span = Math.max(10, viewWindow.end - viewWindow.start);
    const barStep = plotW / span;

    const firstVis = clamp(Math.floor(viewWindow.start), 0, Math.max(0, displayBars.length - 1));
    const maxDataVis = replayActive && !revealFuture ? visibleCutoffIdx : Math.max(0, displayBars.length - 1);
    const lastVis = clamp(Math.ceil(viewWindow.end), 0, maxDataVis);

    const pctBase =
      displayBars[firstVis]?.open || displayBars[0]?.open || activeSpotPrice || 1;

    const toScale = (p: number): number => {
      if (scaleMode === 'log') return Math.log(Math.max(p, 1e-12));
      if (scaleMode === 'percent') return ((p - pctBase) / pctBase) * 100;
      return p;
    };

    const fromScale = (s: number): number => {
      if (scaleMode === 'log') return Math.exp(s);
      if (scaleMode === 'percent') return pctBase * (1 + s / 100);
      return s;
    };

    let rawMin = Infinity;
    let rawMax = -Infinity;
    let maxVol = 1;
    let maxAbsMacd = 0.0001;

    for (let i = firstVis; i <= lastVis; i += 1) {
      const b = displayBars[i];
      if (!b) continue;
      if (b.low < rawMin) rawMin = b.low;
      if (b.high > rawMax) rawMax = b.high;
      if (showBb) {
        if (b.bbLower != null && b.bbLower < rawMin) rawMin = b.bbLower;
        if (b.bbUpper != null && b.bbUpper > rawMax) rawMax = b.bbUpper;
      }
      if (showEma) {
        if (b.ema20 != null) {
          if (b.ema20 < rawMin) rawMin = b.ema20;
          if (b.ema20 > rawMax) rawMax = b.ema20;
        }
        if (b.ema50 != null) {
          if (b.ema50 < rawMin) rawMin = b.ema50;
          if (b.ema50 > rawMax) rawMax = b.ema50;
        }
      }
      if (b.volume > maxVol) maxVol = b.volume;
      if (b.macdLine != null) maxAbsMacd = Math.max(maxAbsMacd, Math.abs(b.macdLine));
      if (b.macdSignal != null) maxAbsMacd = Math.max(maxAbsMacd, Math.abs(b.macdSignal));
      if (b.macdHist != null) maxAbsMacd = Math.max(maxAbsMacd, Math.abs(b.macdHist));
    }

    if ((showTradePlan || replayActive) && activeTradePlan && activeTradePlan.bias !== 'Neutral') {
      const levels = [activeTradePlan.stopLoss, activeTradePlan.takeProfit1, activeTradePlan.takeProfit2];
      for (const lv of levels) {
        if (Number.isFinite(lv) && lv > 0) {
          if (lv < rawMin) rawMin = lv;
          if (lv > rawMax) rawMax = lv;
        }
      }
    }
    if (showPositions && symbolOpenPositions.length > 0) {
      for (const pos of symbolOpenPositions) {
        const lvls = [pos.entryPrice, pos.stopLoss, pos.takeProfit, pos.takeProfit2];
        for (const lv of lvls) {
          if (lv != null && Number.isFinite(lv) && lv > 0) {
            if (lv < rawMin) rawMin = lv;
            if (lv > rawMax) rawMax = lv;
          }
        }
      }
    }

    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
      rawMin = Math.max(0.01, (liveSpotPrice || 100) * 0.98);
      rawMax = (liveSpotPrice || 100) * 1.02;
    }

    let sMin = toScale(rawMin);
    let sMax = toScale(rawMax);
    if (Math.abs(sMax - sMin) < 1e-12) {
      const pad = Math.max(Math.abs(sMin) * 0.01, 0.001);
      sMin -= pad;
      sMax += pad;
    } else {
      const pad = (sMax - sMin) * 0.08;
      sMin -= pad;
      sMax += pad;
    }

    const baseCenter = (sMin + sMax) / 2;
    const baseHalf = (sMax - sMin) / 2;
    const effCenter = baseCenter + pricePanFraction * baseHalf;
    const effHalf = baseHalf * clamp(priceZoomFactor, 0.25, 4);
    const effMin = effCenter - effHalf;
    const effMax = effCenter + effHalf;

    const priceToY = (p: number): number => {
      const s = toScale(p);
      const frac = (s - effMin) / Math.max(1e-12, effMax - effMin);
      return invertedScale ? mainTop + frac * mainH : mainBottom - frac * mainH;
    };

    const yToPrice = (y: number): number => {
      const frac = invertedScale ? (y - mainTop) / mainH : (mainBottom - y) / mainH;
      const s = effMin + frac * (effMax - effMin);
      return fromScale(s);
    };

    const xOfIndex = (idx: number): number => (idx - viewWindow.start) * barStep;
    const indexOfX = (x: number): number => viewWindow.start + x / barStep;

    return {
      totalW,
      totalH,
      plotW,
      mainTop,
      mainBottom,
      mainH,
      volRect,
      rsiRect,
      macdRect,
      barStep,
      firstVis,
      lastVis,
      pctBase,
      effMin,
      effMax,
      maxVol,
      maxAbsMacd,
      priceToY,
      yToPrice,
      xOfIndex,
      indexOfX,
      fromScale,
      toScale,
    };
  }, [
    canvasSize,
    viewWindow,
    displayBars,
    activeSpotPrice,
    scaleMode,
    invertedScale,
    priceZoomFactor,
    pricePanFraction,
    isFullscreen,
    showVolPane,
    showRsiPane,
    showMacdPane,
    showBb,
    showEma,
    showTradePlan,
    showPositions,
    symbolOpenPositions,
    activeTradePlan,
    replayActive,
    revealFuture,
    visibleCutoffIdx,
  ]);

  // Snap cursor to nearest OHLC candle point if magnet is ON
  const resolveAnchorAtPointer = useCallback(
    (x: number, y: number): DrawingAnchor => {
      const clampedX = clamp(x, 0, layout.plotW);
      const clampedY = clamp(y, layout.mainTop, layout.mainBottom);
      const idxFloat = layout.indexOfX(clampedX);
      const nearestIdx = Math.round(idxFloat);

      let price = layout.yToPrice(clampedY);
      let ts = indexToTimestamp(magnetEnabled ? nearestIdx : idxFloat);

      if (magnetEnabled && nearestIdx >= 0 && nearestIdx < displayBars.length) {
        const b = displayBars[nearestIdx];
        const candidates = [b.high, b.low, b.open, b.close];
        let bestPrice = candidates[0];
        let bestDist = Math.abs(layout.priceToY(bestPrice) - clampedY);
        for (const c of candidates.slice(1)) {
          const d = Math.abs(layout.priceToY(c) - clampedY);
          if (d < bestDist) {
            bestDist = d;
            bestPrice = c;
          }
        }
        if (bestDist <= 34) {
          price = bestPrice;
          ts = b.timestamp;
        }
      }

      return { timestamp: ts, price };
    },
    [layout, indexToTimestamp, magnetEnabled, displayBars]
  );

  const symbolPriceAlerts = useMemo(
    () =>
      (activeAlerts || []).filter(
        (a) =>
          a.symbol === symbol &&
          a.isActive &&
          (a.conditionType === 'price_above' || a.conditionType === 'price_below')
      ),
    [activeAlerts, symbol]
  );

  const findMatchingAlert = useCallback(
    (price: number, conditionType?: 'price_above' | 'price_below'): AlertRule | null => {
      if (!Number.isFinite(price) || price <= 0) return null;
      return (
        symbolPriceAlerts.find((a) => {
          if (conditionType && a.conditionType !== conditionType) return false;
          return Math.abs(a.threshold - price) / Math.max(1e-9, price) <= 0.0015;
        }) ?? null
      );
    },
    [symbolPriceAlerts]
  );

  useEffect(() => {
    setAlertConditionMode('auto');
  }, [selectedDrawingId]);

  // Canvas draw routine
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const { totalW, totalH, plotW, mainTop, mainBottom, mainH, volRect, rsiRect, macdRect } = layout;

    if (canvas.width !== Math.floor(totalW * dpr) || canvas.height !== Math.floor(totalH * dpr)) {
      canvas.width = Math.floor(totalW * dpr);
      canvas.height = Math.floor(totalH * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, totalW, totalH);

    const chartBg = isDark ? '#06090F' : '#FFFFFF';
    const gridH = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(15,23,42,0.06)';
    const gridV = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.045)';
    const axisLabelCol = isDark ? '#64748B' : '#475569';
    const paneSepCol = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.10)';
    const subLabelCol = isDark ? '#94A3B8' : '#334155';
    const crosshairTagBg = isDark ? '#1E293B' : '#0F172A';

    // Background canvas surface
    ctx.fillStyle = chartBg;
    ctx.fillRect(0, 0, totalW, totalH);

    // Subtle vertical/horizontal grid lines in Main Pane
    const yTickCount = Math.max(4, Math.floor(mainH / 54));
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= yTickCount; i += 1) {
      const y = mainTop + (i / yTickCount) * mainH;
      ctx.strokeStyle = gridH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(plotW, y);
      ctx.stroke();

      const pVal = layout.yToPrice(y);
      const label =
        scaleMode === 'percent'
          ? formatPct(((pVal - layout.pctBase) / layout.pctBase) * 100, 2)
          : formatAxisPrice(pVal);
      ctx.fillStyle = axisLabelCol;
      ctx.textAlign = 'left';
      ctx.fillText(label, plotW + 8, y);
    }

    // Time axis vertical grid lines + labels
    const timeTicks = Math.max(4, Math.floor(plotW / 120));
    const visSpan = viewWindow.end - viewWindow.start;
    for (let i = 0; i <= timeTicks; i += 1) {
      const idx = Math.round(viewWindow.start + (i / timeTicks) * visSpan);
      const x = layout.xOfIndex(idx);
      if (x < 10 || x > plotW - 10) continue;

      ctx.strokeStyle = gridV;
      ctx.beginPath();
      ctx.moveTo(x, mainTop);
      ctx.lineTo(x, totalH - TIME_AXIS_H);
      ctx.stroke();

      const ts =
        idx >= 0 && idx < displayBars.length
          ? displayBars[idx].timestamp
          : indexToTimestamp(idx);
      const lbl = formatCandleAxisTick(ts, timeframe);
      ctx.fillStyle = axisLabelCol;
      ctx.textAlign = 'center';
      ctx.fillText(lbl, x, totalH - TIME_AXIS_H / 2 + 1);
    }

    // Clip main plot area
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, mainTop, plotW, mainH);
    ctx.clip();

    // 1. VPVR Volume-at-Price Background Histogram & POC/VAH/VAL
    if (showVpvr && activeSmc?.vpvr && activeSmc.vpvr.bins.length > 0) {
      const vp = activeSmc.vpvr;
      const maxShare = Math.max(...vp.bins.map((b) => b.sharePct), 1);
      const barMaxW = Math.min(96, plotW * 0.14);
      const binH = Math.max(
        2,
        Math.abs(layout.priceToY(vp.bins[0].priceMid) - layout.priceToY(vp.bins[Math.min(1, vp.bins.length - 1)].priceMid)) * 0.78 || 4
      );
      for (const bin of vp.bins) {
        const y = layout.priceToY(bin.priceMid);
        if (y < mainTop - 10 || y > mainBottom + 10) continue;
        const w = (bin.sharePct / maxShare) * barMaxW;
        ctx.fillStyle = bin.inValueArea ? 'rgba(56, 189, 248, 0.14)' : 'rgba(148, 163, 184, 0.08)';
        ctx.fillRect(plotW - w, y - binH / 2, w, binH);
      }

      // VAH / VAL dashed lines + POC line
      const drawVpLine = (price: number, color: string, label: string, dash: number[]) => {
        const y = layout.priceToY(price);
        if (y < mainTop || y > mainBottom) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.setLineDash(dash);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(label, 8, y - 7);
      };
      drawVpLine(vp.vahPrice, 'rgba(56, 189, 248, 0.55)', 'VAH', [4, 4]);
      drawVpLine(vp.valPrice, 'rgba(56, 189, 248, 0.55)', 'VAL', [4, 4]);
      drawVpLine(vp.pocPrice, '#F59E0B', 'POC', [6, 3]);
    }

    // 2. Smart Money Concepts (Order Blocks, Unmitigated FVGs, Support/Resistance)
    if (showSmc && activeSmc) {
      for (const ob of activeSmc.orderBlocks.slice(-3)) {
        const yTop = layout.priceToY(ob.high);
        const yBot = layout.priceToY(ob.low);
        const top = Math.min(yTop, yBot);
        const h = Math.max(3, Math.abs(yBot - yTop));
        const startX = Math.max(0, layout.xOfIndex(timestampToIndex(ob.timestamp)));
        const endX = replayActive && !revealFuture ? Math.min(plotW, layout.xOfIndex(visibleCutoffIdx) + layout.barStep * 2) : plotW;
        ctx.fillStyle =
          ob.direction === 'bullish' ? 'rgba(16, 185, 129, 0.10)' : 'rgba(244, 63, 94, 0.10)';
        ctx.fillRect(startX, top, Math.max(0, endX - startX), h);
        ctx.strokeStyle =
          ob.direction === 'bullish' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(244, 63, 94, 0.35)';
        ctx.strokeRect(startX, top, Math.max(0, endX - startX), h);
        ctx.fillStyle = ob.direction === 'bullish' ? '#34D399' : '#FB7185';
        ctx.textAlign = 'left';
        ctx.fillText(ob.direction === 'bullish' ? 'Bull OB' : 'Bear OB', startX + 4, top + 8);
      }

      for (const fvg of activeSmc.fairValueGaps.filter((g) => !g.mitigated).slice(-2)) {
        const yTop = layout.priceToY(fvg.top);
        const yBot = layout.priceToY(fvg.bottom);
        const top = Math.min(yTop, yBot);
        const h = Math.max(2, Math.abs(yBot - yTop));
        const startX = Math.max(0, layout.xOfIndex(timestampToIndex(fvg.timestamp)));
        const endX = replayActive && !revealFuture ? Math.min(plotW, layout.xOfIndex(visibleCutoffIdx) + layout.barStep * 2) : plotW;
        ctx.fillStyle =
          fvg.direction === 'bullish' ? 'rgba(56, 189, 248, 0.08)' : 'rgba(251, 146, 60, 0.08)';
        ctx.fillRect(startX, top, Math.max(0, endX - startX), h);
        ctx.fillStyle = fvg.direction === 'bullish' ? '#7DD3FC' : '#FDBA74';
        ctx.textAlign = 'left';
        ctx.fillText('FVG', startX + 4, top + 8);
      }

      for (const sup of activeSmc.supportLevels.slice(0, 2)) {
        const y = layout.priceToY(sup);
        if (y >= mainTop && y <= mainBottom) {
          ctx.save();
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(plotW, y);
          ctx.stroke();
          ctx.restore();
        }
      }
      for (const res of activeSmc.resistanceLevels.slice(0, 2)) {
        const y = layout.priceToY(res);
        if (y >= mainTop && y <= mainBottom) {
          ctx.save();
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(plotW, y);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 3. 24H Trade Plan Overlay (Entry Zone + TP1 + TP2 + SL) — shown automatically in Replay or when toggled
    if ((showTradePlan || replayActive) && activeTradePlan && activeTradePlan.bias !== 'Neutral') {
      const yEntryHi = layout.priceToY(activeTradePlan.entryZoneHigh);
      const yEntryLo = layout.priceToY(activeTradePlan.entryZoneLow);
      const entryTop = Math.min(yEntryHi, yEntryLo);
      const entryH = Math.max(3, Math.abs(yEntryLo - yEntryHi));
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fillRect(0, entryTop, plotW, entryH);

      const drawPlanLine = (price: number, color: string, label: string) => {
        const y = layout.priceToY(price);
        if (y < mainTop || y > mainBottom) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.setLineDash([5, 3]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plotW, y);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = color;
        ctx.textAlign = 'right';
        ctx.fillText(`${label} ${formatAxisPrice(price)}`, plotW - 10, y - 7);
      };
      drawPlanLine(activeTradePlan.takeProfit2, '#34D399', replayActive ? 'Replay TP2' : 'TP2');
      drawPlanLine(activeTradePlan.takeProfit1, '#10B981', replayActive ? 'Replay TP1' : 'TP1');
      drawPlanLine(activeTradePlan.stopLoss, '#F43F5E', replayActive ? 'Replay SL' : 'SL');
    }

    // 3b. Time-Travel Replay 24H ML Forecast Cone + Cutoff Line
    if (replayActive && replaySnapshot) {
      const cutX = layout.xOfIndex(visibleCutoffIdx);
      const barsPer24h = Math.max(1, Math.round((24 * 3_600_000) / tfDurationMs));
      const coneEndX = Math.min(plotW, layout.xOfIndex(visibleCutoffIdx + barsPer24h));

      if (replaySnapshot.forecast24h && cutX < plotW && coneEndX > cutX) {
        const f24 = replaySnapshot.forecast24h;
        const yCur = layout.priceToY(replaySnapshot.closePrice);
        const yBull = layout.priceToY(f24.bullishTarget);
        const yBear = layout.priceToY(f24.bearishTarget);
        const yPred = layout.priceToY(f24.predictedPrice);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cutX, yCur);
        ctx.lineTo(coneEndX, yBull);
        ctx.lineTo(coneEndX, yBear);
        ctx.closePath();
        ctx.fillStyle =
          f24.expectedChangePct >= 0
            ? 'rgba(16, 185, 129, 0.09)'
            : 'rgba(244, 63, 94, 0.09)';
        ctx.fill();

        ctx.strokeStyle = '#38BDF8';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cutX, yCur);
        ctx.lineTo(coneEndX, yPred);
        ctx.stroke();

        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(coneEndX, yPred, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.fillText(
          `24H ML ${formatPct(f24.expectedChangePct, 1)}`,
          Math.min(plotW - 95, coneEndX + 5),
          yPred - 7
        );
        ctx.restore();
      }

      if (cutX >= 0 && cutX <= plotW) {
        ctx.save();
        ctx.strokeStyle = '#F59E0B';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cutX, mainTop);
        ctx.lineTo(cutX, mainBottom);
        ctx.stroke();
        ctx.fillStyle = '#F59E0B';
        ctx.textAlign = 'left';
        ctx.fillText('REPLAY CUTOFF', Math.min(plotW - 92, cutX + 6), mainTop + 12);
        ctx.restore();
      }
    }

    // 4. Bollinger Band Shaded Area + Lines
    if (showBb && displayBars.length > 1) {
      ctx.beginPath();
      let started = false;
      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        const b = displayBars[i];
        if (b?.bbUpper == null) continue;
        const x = layout.xOfIndex(i);
        const y = layout.priceToY(b.bbUpper);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      for (let i = layout.lastVis; i >= layout.firstVis; i -= 1) {
        const b = displayBars[i];
        if (b?.bbLower == null) continue;
        ctx.lineTo(layout.xOfIndex(i), layout.priceToY(b.bbLower));
      }
      if (started) {
        ctx.closePath();
        ctx.fillStyle = 'rgba(245, 158, 11, 0.06)';
        ctx.fill();
      }
    }

    // Helper for smooth line overlays
    const drawOverlayLine = (
      getter: (b: QuantChartBar) => number | null,
      color: string,
      width = 1.3,
      dash: number[] = []
    ) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let active = false;
      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        const b = displayBars[i];
        const v = b ? getter(b) : null;
        if (v == null || !Number.isFinite(v)) {
          active = false;
          continue;
        }
        const x = layout.xOfIndex(i);
        const y = layout.priceToY(v);
        if (!active) {
          ctx.moveTo(x, y);
          active = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    if (showBb) {
      drawOverlayLine((b) => b.bbUpper, 'rgba(245, 158, 11, 0.7)', 1, [3, 3]);
      drawOverlayLine((b) => b.bbLower, 'rgba(245, 158, 11, 0.7)', 1, [3, 3]);
    }

    // 5. Price Series (Candles / Hollow / Heikin-Ashi / Area Line) + Ghost Outcome Bars in Replay
    const candleW = clamp(layout.barStep * 0.66, 2, 16);
    if (chartStyle === 'line') {
      ctx.save();
      ctx.beginPath();
      let firstX = 0;
      let lastX = 0;
      let started = false;
      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        if (replayActive && i > visibleCutoffIdx && !revealFuture) break;
        const b = displayBars[i];
        if (!b) continue;
        const x = layout.xOfIndex(i);
        const y = layout.priceToY(b.close);
        if (!started) {
          ctx.moveTo(x, y);
          firstX = x;
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        lastX = x;
      }
      if (started) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.lineTo(lastX, mainBottom);
        ctx.lineTo(firstX, mainBottom);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, mainTop, 0, mainBottom);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();
    } else {
      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        const isFutureGhost = replayActive && i > visibleCutoffIdx;
        if (isFutureGhost && !revealFuture) continue;
        const b = displayBars[i];
        if (!b) continue;
        const cx = layout.xOfIndex(i);
        const yHigh = layout.priceToY(b.high);
        const yLow = layout.priceToY(b.low);
        const yOpen = layout.priceToY(b.open);
        const yClose = layout.priceToY(b.close);
        const isBull = b.close >= b.open;
        const color = isBull ? '#10B981' : '#F43F5E';

        ctx.save();
        if (isFutureGhost) {
          ctx.globalAlpha = 0.24;
        }

        // Wick
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(cx, yHigh);
        ctx.lineTo(cx, yLow);
        ctx.stroke();

        // Body
        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
        const prevClose = i > 0 ? displayBars[i - 1].close : b.open;
        const hollow = chartStyle === 'hollow' && b.close >= prevClose;

        if (hollow) {
          ctx.fillStyle = chartBg;
          ctx.fillRect(cx - candleW / 2, bodyTop, candleW, bodyH);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          ctx.strokeRect(cx - candleW / 2, bodyTop, candleW, bodyH);
        } else {
          ctx.fillStyle = color;
          ctx.fillRect(cx - candleW / 2, bodyTop, candleW, bodyH);
        }
        ctx.restore();
      }
    }

    // 5b. TTM Squeeze Compression Dots along Main Pane Base (Causal)
    if (showSqueeze && squeezeSeries.length > 0) {
      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        if (replayActive && i > visibleCutoffIdx) break;
        const sq = squeezeSeries[i];
        if (!sq || !sq.squeezed) continue;
        const cx = layout.xOfIndex(i);
        ctx.fillStyle = sq.squeezeMomentum >= 0 ? '#F59E0B' : '#FB7185';
        ctx.beginPath();
        ctx.arc(cx, mainBottom - 7, clamp(candleW * 0.3, 2, 3.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Technical Line Overlays on top of Candles
    if (showEma) {
      drawOverlayLine((b) => b.ema20, '#38BDF8', 1.4);
      drawOverlayLine((b) => b.ema50, '#818CF8', 1.4);
    }
    if (showSupertrend) {
      drawOverlayLine((b) => b.supertrend, '#34D399', 1.35);
    }
    if (showVwap) {
      drawOverlayLine((b) => b.vwap, '#E879F9', 1.35, [2, 2]);
    }

    // 6. Live / Replay Spot Price Horizontal Guide
    if (activeSpotPrice > 0) {
      const ySpot = layout.priceToY(activeSpotPrice);
      if (ySpot >= mainTop && ySpot <= mainBottom) {
        ctx.save();
        ctx.strokeStyle = replayActive ? '#F59E0B' : '#38BDF8';
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, ySpot);
        ctx.lineTo(plotW, ySpot);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6b. Saved Persistent Price Alerts for Active Symbol
    if (showAlerts && symbolPriceAlerts.length > 0) {
      for (const al of symbolPriceAlerts) {
        const yAl = layout.priceToY(al.threshold);
        if (yAl < mainTop || yAl > mainBottom) continue;
        const isAbove = al.conditionType === 'price_above';
        const col = isAbove ? '#10B981' : '#F43F5E';
        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.85;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(0, yAl);
        ctx.lineTo(plotW, yAl);
        ctx.stroke();
        ctx.restore();

        const badgeTxt = `ALERT ${isAbove ? '≥' : '≤'} ${formatAxisPrice(al.threshold)}`;
        ctx.font = 'bold 10px "JetBrains Mono", ui-monospace, monospace';
        const tw = ctx.measureText(badgeTxt).width + 10;
        const bx = Math.max(8, plotW - tw - 8);
        ctx.fillStyle = isAbove ? 'rgba(6, 95, 70, 0.9)' : 'rgba(159, 18, 57, 0.9)';
        ctx.fillRect(bx, yAl - 17, tw, 15);
        ctx.fillStyle = isAbove ? '#D1FAE5' : '#FFE4E6';
        ctx.textAlign = 'left';
        ctx.fillText(badgeTxt, bx + 5, yAl - 9.5);
      }
    }

    // 6c. Live Open Paper Positions (Entry, Trailing BE / SL, TP1, TP2)
    if (showPositions && symbolOpenPositions.length > 0) {
      for (const pos of symbolOpenPositions) {
        const isLong = pos.side !== 'short';
        const drawPosLine = (
          price: number | null | undefined,
          label: string,
          stroke: string,
          bg: string,
          fg: string,
          dashed = false
        ) => {
          if (price == null || !Number.isFinite(price) || price <= 0) return;
          const yPos = layout.priceToY(price);
          if (yPos < mainTop || yPos > mainBottom) return;
          ctx.save();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1.6;
          if (dashed) ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(0, yPos);
          ctx.lineTo(plotW, yPos);
          ctx.stroke();
          ctx.restore();

          ctx.font = 'bold 10px "JetBrains Mono", ui-monospace, monospace';
          const tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = bg;
          ctx.fillRect(8, yPos - 16, tw, 14);
          ctx.fillStyle = fg;
          ctx.textAlign = 'left';
          ctx.fillText(label, 13, yPos - 9);
        };

        drawPosLine(
          pos.entryPrice,
          `POS ${isLong ? 'LONG' : 'SHORT'} ${pos.leverage}x · ${formatAxisPrice(pos.entryPrice)}`,
          '#38BDF8',
          'rgba(3, 105, 161, 0.92)',
          '#E0F2FE',
          false
        );
        drawPosLine(
          pos.stopLoss,
          `${pos.trailingBreakeven ? 'BE SL' : 'POS SL'} · ${formatAxisPrice(pos.stopLoss || 0)}`,
          '#F43F5E',
          'rgba(159, 18, 57, 0.92)',
          '#FFE4E6',
          true
        );
        drawPosLine(
          pos.takeProfit,
          `POS TP1 · ${formatAxisPrice(pos.takeProfit || 0)}`,
          '#10B981',
          'rgba(6, 95, 70, 0.92)',
          '#D1FAE5',
          true
        );
        drawPosLine(
          pos.takeProfit2,
          `POS TP2 · ${formatAxisPrice(pos.takeProfit2 || 0)}`,
          '#34D399',
          'rgba(4, 120, 87, 0.92)',
          '#ECFDF5',
          true
        );
      }
    }

    // 7. User Drawings + Live Preview
    const allToRender: Array<ChartDrawing & { isPreview?: boolean }> = [...drawings];
    if (pendingAnchor && hoverPosRef.current && activeTool !== 'cursor') {
      const hoverAnchor = resolveAnchorAtPointer(hoverPosRef.current.x, hoverPosRef.current.y);
      allToRender.push({
        id: '__preview__',
        tool: activeTool,
        p1: pendingAnchor,
        p2: hoverAnchor,
        color: '#38BDF8',
        isPreview: true,
      });
    }

    for (const d of allToRender) {
      const isSelected = d.id === selectedDrawingId;
      const x1 = layout.xOfIndex(timestampToIndex(d.p1.timestamp));
      const y1 = layout.priceToY(d.p1.price);

      if (d.tool === 'hline') {
        const matchedAlert = findMatchingAlert(d.p1.price);
        const lineColor = isSelected
          ? '#FBBF24'
          : matchedAlert
            ? matchedAlert.conditionType === 'price_above'
              ? '#34D399'
              : '#FB7185'
            : d.color || '#F59E0B';
        ctx.save();
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = isSelected ? 2 : 1.4;
        ctx.setLineDash(matchedAlert ? [8, 3] : [6, 3]);
        ctx.beginPath();
        ctx.moveTo(0, y1);
        ctx.lineTo(plotW, y1);
        ctx.stroke();
        ctx.restore();

        if (matchedAlert) {
          const armedLbl = `ARMED ${matchedAlert.conditionType === 'price_above' ? '≥' : '≤'}`;
          ctx.font = 'bold 9.5px "JetBrains Mono", ui-monospace, monospace';
          const aw = ctx.measureText(armedLbl).width + 10;
          ctx.fillStyle =
            matchedAlert.conditionType === 'price_above'
              ? 'rgba(16, 185, 129, 0.22)'
              : 'rgba(244, 63, 94, 0.22)';
          ctx.fillRect(8, y1 - 16, aw, 14);
          ctx.fillStyle = matchedAlert.conditionType === 'price_above' ? '#6EE7B7' : '#FDA4AF';
          ctx.textAlign = 'left';
          ctx.fillText(armedLbl, 13, y1 - 9);
        }

        if (isSelected) {
          for (const hx of [plotW * 0.28, plotW * 0.72]) {
            ctx.fillStyle = '#06090F';
            ctx.strokeStyle = '#FBBF24';
            ctx.lineWidth = 1.5;
            ctx.fillRect(hx - 4, y1 - 4, 8, 8);
            ctx.strokeRect(hx - 4, y1 - 4, 8, 8);
          }
        }
        continue;
      }

      if (!d.p2) continue;
      const x2 = layout.xOfIndex(timestampToIndex(d.p2.timestamp));
      const y2 = layout.priceToY(d.p2.price);

      if (d.tool === 'trendline') {
        ctx.save();
        ctx.strokeStyle = isSelected ? '#7DD3FC' : d.color || '#38BDF8';
        ctx.lineWidth = isSelected ? 2.2 : 1.6;
        if (d.isPreview) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();

        const pctDiff = ((d.p2.price - d.p1.price) / Math.max(1e-9, d.p1.price)) * 100;
        if (isSelected || d.isPreview) {
          ctx.fillStyle = '#E0F2FE';
          ctx.textAlign = 'left';
          ctx.fillText(formatPct(pctDiff, 2), x2 + 8, y2 - 8);
        }
        if (isSelected || d.isPreview) {
          for (const [ax, ay] of [
            [x1, y1],
            [x2, y2],
          ]) {
            ctx.fillStyle = '#06090F';
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 1.5;
            ctx.fillRect(ax - 4, ay - 4, 8, 8);
            ctx.strokeRect(ax - 4, ay - 4, 8, 8);
          }
        }
      } else if (d.tool === 'fib') {
        const leftX = Math.min(x1, x2);
        const rightX = Math.max(x1, x2);
        const spanW = Math.max(60, rightX - leftX);
        const priceDiff = d.p2.price - d.p1.price;

        // Subtle golden pocket shade between 0.5 and 0.618
        const y50 = layout.priceToY(d.p2.price - priceDiff * 0.5);
        const y618 = layout.priceToY(d.p2.price - priceDiff * 0.618);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
        ctx.fillRect(leftX, Math.min(y50, y618), spanW, Math.abs(y618 - y50));

        for (const lv of FIB_LEVELS) {
          const lvPrice = d.p2.price - priceDiff * lv.ratio;
          const ly = layout.priceToY(lvPrice);
          ctx.save();
          ctx.strokeStyle = lv.color;
          ctx.globalAlpha = isSelected ? 0.95 : 0.72;
          ctx.lineWidth = lv.ratio === 0.618 || lv.ratio === 0.5 ? 1.4 : 1;
          ctx.setLineDash(lv.ratio === 0 || lv.ratio === 1 ? [] : [4, 3]);
          ctx.beginPath();
          ctx.moveTo(leftX, ly);
          ctx.lineTo(leftX + spanW, ly);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = lv.color;
          ctx.textAlign = 'left';
          ctx.fillText(`${lv.label} (${formatAxisPrice(lvPrice)})`, leftX + 4, ly - 7);
        }

        if (isSelected || d.isPreview) {
          for (const [ax, ay] of [
            [x1, y1],
            [x2, y2],
          ]) {
            ctx.fillStyle = '#06090F';
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 1.5;
            ctx.fillRect(ax - 4, ay - 4, 8, 8);
            ctx.strokeRect(ax - 4, ay - 4, 8, 8);
          }
        }
      } else if (d.tool === 'measure') {
        const leftX = Math.min(x1, x2);
        const topY = Math.min(y1, y2);
        const boxW = Math.abs(x2 - x1);
        const boxH = Math.abs(y2 - y1);
        const up = d.p2.price >= d.p1.price;
        ctx.fillStyle = up ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.14)';
        ctx.fillRect(leftX, topY, boxW, boxH);
        ctx.strokeStyle = up ? '#10B981' : '#F43F5E';
        ctx.lineWidth = isSelected ? 1.8 : 1.2;
        ctx.strokeRect(leftX, topY, boxW, boxH);

        const pct = ((d.p2.price - d.p1.price) / Math.max(1e-9, d.p1.price)) * 100;
        const barDelta = Math.abs(
          Math.round(timestampToIndex(d.p2.timestamp) - timestampToIndex(d.p1.timestamp))
        );
        const hrsDelta = Math.abs(d.p2.timestamp - d.p1.timestamp) / 3_600_000;
        const timeTxt = hrsDelta >= 24 ? `${(hrsDelta / 24).toFixed(1)}d` : `${hrsDelta.toFixed(1)}h`;
        const txt = `${formatPct(pct, 2)} (${formatAxisPrice(Math.abs(d.p2.price - d.p1.price))}) · ${barDelta}b · ${timeTxt}`;

        ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
        const tw = ctx.measureText(txt).width + 14;
        const bx = clamp(leftX + boxW / 2 - tw / 2, 4, plotW - tw - 4);
        const by = up ? Math.max(mainTop + 4, topY - 24) : Math.min(mainBottom - 24, topY + boxH + 4);
        ctx.fillStyle = '#0B1220';
        ctx.fillRect(bx, by, tw, 20);
        ctx.strokeStyle = up ? '#10B981' : '#F43F5E';
        ctx.strokeRect(bx, by, tw, 20);
        ctx.fillStyle = up ? '#6EE7B7' : '#FDA4AF';
        ctx.textAlign = 'left';
        ctx.fillText(txt, bx + 7, by + 10);
      } else if (d.tool === 'rr_box') {
        const entry = d.p1.price;
        const target = d.p2.price;
        const isLong = target >= entry;
        const reward = Math.abs(target - entry);
        const risk = Math.max(reward * 0.5, entry * 0.002);
        const stop = isLong ? entry - risk : entry + risk;
        const rr = reward / Math.max(1e-9, risk);

        const leftX = Math.min(x1, x2);
        const boxW = Math.max(70, Math.abs(x2 - x1));
        const yEntry = layout.priceToY(entry);
        const yTarget = layout.priceToY(target);
        const yStop = layout.priceToY(stop);

        // Reward Zone
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.fillRect(leftX, Math.min(yEntry, yTarget), boxW, Math.abs(yTarget - yEntry));
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
        ctx.strokeRect(leftX, Math.min(yEntry, yTarget), boxW, Math.abs(yTarget - yEntry));

        // Risk Zone
        ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
        ctx.fillRect(leftX, Math.min(yEntry, yStop), boxW, Math.abs(yStop - yEntry));
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
        ctx.strokeRect(leftX, Math.min(yEntry, yStop), boxW, Math.abs(yStop - yEntry));

        const tpPct = ((target - entry) / Math.max(1e-9, entry)) * 100;
        const slPct = ((stop - entry) / Math.max(1e-9, entry)) * 100;
        ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#6EE7B7';
        ctx.fillText(`TP ${formatAxisPrice(target)} (${formatPct(tpPct, 2)})`, leftX + 6, yTarget + (isLong ? 11 : -9));
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(`${isLong ? 'LONG' : 'SHORT'} R:R ${rr.toFixed(2)}`, leftX + 6, yEntry - 7);
        ctx.fillStyle = '#FDA4AF';
        ctx.fillText(`SL ${formatAxisPrice(stop)} (${formatPct(slPct, 2)})`, leftX + 6, yStop + (isLong ? -9 : 11));
      }
    }

    ctx.restore(); // end main pane clip

    // 8. Lower Sub-Panes (Volume, RSI, MACD)
    const activeHoverIdx =
      hoverPosRef.current && hoverPosRef.current.x <= plotW
        ? clamp(Math.round(layout.indexOfX(hoverPosRef.current.x)), 0, Math.max(0, displayBars.length - 1))
        : Math.max(0, displayBars.length - 1);
    const activeIndBar = displayBars[activeHoverIdx] ?? null;

    if (volRect) {
      ctx.strokeStyle = paneSepCol;
      ctx.beginPath();
      ctx.moveTo(0, volRect.top);
      ctx.lineTo(totalW, volRect.top);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, volRect.top, plotW, volRect.bottom - volRect.top);
      ctx.clip();

      const vh = volRect.bottom - volRect.top - 16;
      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        const isFutureGhost = replayActive && i > visibleCutoffIdx;
        if (isFutureGhost && !revealFuture) continue;
        const b = displayBars[i];
        if (!b) continue;
        const cx = layout.xOfIndex(i);
        const h = (b.volume / Math.max(1, layout.maxVol)) * vh;
        ctx.fillStyle = b.isBull
          ? isFutureGhost ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.45)'
          : isFutureGhost ? 'rgba(244, 63, 94, 0.14)' : 'rgba(244, 63, 94, 0.45)';
        ctx.fillRect(cx - candleW / 2, volRect.bottom - 2 - h, candleW, h);
      }
      ctx.restore();

      ctx.fillStyle = subLabelCol;
      ctx.textAlign = 'left';
      ctx.fillText(
        `VOL ${activeIndBar ? formatCompactVol(activeIndBar.volume) : '—'}`,
        8,
        volRect.top + 11
      );
      ctx.fillStyle = axisLabelCol;
      ctx.fillText(formatCompactVol(layout.maxVol), plotW + 8, volRect.top + 14);
    }

    if (rsiRect) {
      ctx.strokeStyle = paneSepCol;
      ctx.beginPath();
      ctx.moveTo(0, rsiRect.top);
      ctx.lineTo(totalW, rsiRect.top);
      ctx.stroke();

      const rh = rsiRect.bottom - rsiRect.top - 16;
      const rsiY = (val: number) => rsiRect.bottom - 4 - (clamp(val, 0, 100) / 100) * rh;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, rsiRect.top, plotW, rsiRect.bottom - rsiRect.top);
      ctx.clip();

      // 30-70 subtle band
      ctx.fillStyle = 'rgba(129, 140, 248, 0.06)';
      ctx.fillRect(0, rsiY(70), plotW, rsiY(30) - rsiY(70));

      for (const [lvl, col] of [
        [70, 'rgba(244, 63, 94, 0.45)'],
        [30, 'rgba(16, 185, 129, 0.45)'],
      ] as const) {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(0, rsiY(lvl));
        ctx.lineTo(plotW, rsiY(lvl));
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = '#818CF8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let started = false;
      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        const b = displayBars[i];
        if (b?.rsi14 == null) {
          started = false;
          continue;
        }
        const x = layout.xOfIndex(i);
        const y = rsiY(b.rsi14);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = subLabelCol;
      ctx.textAlign = 'left';
      ctx.fillText(
        `RSI(14) ${activeIndBar?.rsi14 != null ? activeIndBar.rsi14.toFixed(1) : '—'}`,
        8,
        rsiRect.top + 11
      );
      ctx.fillStyle = axisLabelCol;
      ctx.fillText('70', plotW + 8, rsiY(70));
      ctx.fillText('30', plotW + 8, rsiY(30));
    }

    if (macdRect) {
      ctx.strokeStyle = paneSepCol;
      ctx.beginPath();
      ctx.moveTo(0, macdRect.top);
      ctx.lineTo(totalW, macdRect.top);
      ctx.stroke();

      const midY = macdRect.top + (macdRect.bottom - macdRect.top) * 0.56;
      const halfM = (macdRect.bottom - macdRect.top - 18) * 0.45;
      const macdY = (v: number) => midY - (v / Math.max(1e-9, layout.maxAbsMacd)) * halfM;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, macdRect.top, plotW, macdRect.bottom - macdRect.top);
      ctx.clip();

      ctx.strokeStyle = paneSepCol;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(plotW, midY);
      ctx.stroke();

      for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
        const b = displayBars[i];
        if (b?.macdHist == null) continue;
        const cx = layout.xOfIndex(i);
        const y = macdY(b.macdHist);
        ctx.fillStyle = b.macdHist >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(244, 63, 94, 0.55)';
        ctx.fillRect(cx - candleW / 2, Math.min(y, midY), candleW, Math.max(1, Math.abs(y - midY)));
      }

      const drawM = (fn: (b: QuantChartBar) => number | null, col: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        let active = false;
        for (let i = layout.firstVis; i <= layout.lastVis; i += 1) {
          const b = displayBars[i];
          const v = b ? fn(b) : null;
          if (v == null) {
            active = false;
            continue;
          }
          const x = layout.xOfIndex(i);
          const y = macdY(v);
          if (!active) {
            ctx.moveTo(x, y);
            active = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawM((b) => b.macdLine, '#0EA5E9');
      drawM((b) => b.macdSignal, '#F59E0B');
      ctx.restore();

      ctx.fillStyle = subLabelCol;
      ctx.textAlign = 'left';
      ctx.fillText(
        `MACD ${activeIndBar?.macdHist != null ? activeIndBar.macdHist.toFixed(3) : '—'}`,
        8,
        macdRect.top + 11
      );
      ctx.fillStyle = axisLabelCol;
      ctx.fillText('0', plotW + 8, midY);
    }

    // 9. Right Y-Axis Divider + Bottom Time-Axis Divider
    ctx.strokeStyle = paneSepCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotW, 0);
    ctx.lineTo(plotW, totalH);
    ctx.moveTo(0, totalH - TIME_AXIS_H);
    ctx.lineTo(totalW, totalH - TIME_AXIS_H);
    ctx.stroke();

    // Right Price Axis Badges (User Horizontal Lines, Trade Plan, Spot Price)
    const drawAxisTag = (price: number, bg: string, textCol: string) => {
      const y = layout.priceToY(price);
      if (y < mainTop + 8 || y > mainBottom - 8) return;
      const lbl =
        scaleMode === 'percent'
          ? formatPct(((price - layout.pctBase) / layout.pctBase) * 100, 2)
          : formatAxisPrice(price);
      ctx.fillStyle = bg;
      ctx.fillRect(plotW + 2, y - 9, RIGHT_AXIS_W - 4, 18);
      ctx.fillStyle = textCol;
      ctx.textAlign = 'left';
      ctx.font = 'bold 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(lbl, plotW + 7, y + 0.5);
    };

    for (const d of drawings) {
      if (d.tool === 'hline') {
        drawAxisTag(d.p1.price, '#92400E', '#FEF3C7');
      }
    }
    if (showAlerts) {
      for (const al of symbolPriceAlerts) {
        drawAxisTag(
          al.threshold,
          al.conditionType === 'price_above' ? '#065F46' : '#9F1239',
          al.conditionType === 'price_above' ? '#D1FAE5' : '#FFE4E6'
        );
      }
    }
    if ((showTradePlan || replayActive) && activeTradePlan && activeTradePlan.bias !== 'Neutral') {
      drawAxisTag(activeTradePlan.takeProfit1, '#065F46', '#D1FAE5');
      drawAxisTag(activeTradePlan.stopLoss, '#9F1239', '#FFE4E6');
    }
    if (showPositions && symbolOpenPositions.length > 0) {
      for (const pos of symbolOpenPositions) {
        drawAxisTag(pos.entryPrice, '#0369A1', '#E0F2FE');
        if (pos.stopLoss) drawAxisTag(pos.stopLoss, '#9F1239', '#FFE4E6');
        if (pos.takeProfit) drawAxisTag(pos.takeProfit, '#065F46', '#D1FAE5');
      }
    }
    if (activeSpotPrice > 0) {
      const refBar = displayBars[visibleCutoffIdx];
      const spotBg = replayActive
        ? '#B45309'
        : refBar && refBar.close >= refBar.open
          ? '#059669'
          : '#E11D48';
      drawAxisTag(activeSpotPrice, spotBg, '#FFFFFF');
    }

    // 10. Interactive Crosshair + Dynamic Axis Readouts
    const hp = hoverPosRef.current;
    if (hp && hp.x >= 0 && hp.x <= plotW && hp.y >= mainTop && hp.y <= totalH - TIME_AXIS_H) {
      const snapIdx = clamp(Math.round(layout.indexOfX(hp.x)), -4, displayBars.length + 10);
      const cx =
        snapIdx >= 0 && snapIdx < displayBars.length ? layout.xOfIndex(snapIdx) : hp.x;

      ctx.save();
      ctx.strokeStyle = pickBarMode ? 'rgba(245, 158, 11, 0.7)' : 'rgba(148, 163, 184, 0.45)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, mainTop);
      ctx.lineTo(cx, totalH - TIME_AXIS_H);
      ctx.moveTo(0, hp.y);
      ctx.lineTo(plotW, hp.y);
      ctx.stroke();
      ctx.restore();

      // Crosshair Y Price Pill on Right Axis (when hovering inside main pane)
      if (hp.y >= mainTop && hp.y <= mainBottom) {
        const hoverPrice = layout.yToPrice(hp.y);
        const hLabel =
          scaleMode === 'percent'
            ? formatPct(((hoverPrice - layout.pctBase) / layout.pctBase) * 100, 2)
            : formatAxisPrice(hoverPrice);
        ctx.fillStyle = crosshairTagBg;
        ctx.fillRect(plotW + 2, hp.y - 9, RIGHT_AXIS_W - 4, 18);
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'left';
        ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(hLabel, plotW + 7, hp.y + 0.5);
      }

      // Crosshair X Timestamp Tag on Bottom Axis
      const ts =
        snapIdx >= 0 && snapIdx < displayBars.length
          ? displayBars[snapIdx].timestamp
          : indexToTimestamp(snapIdx);
      const tLbl = formatShortDate(ts);
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      const tw = ctx.measureText(tLbl).width + 12;
      const tx = clamp(cx - tw / 2, 2, plotW - tw - 2);
      ctx.fillStyle = crosshairTagBg;
      ctx.fillRect(tx, totalH - TIME_AXIS_H + 3, tw, 19);
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.fillText(tLbl, tx + tw / 2, totalH - TIME_AXIS_H / 2 + 1);
    }
  }, [
    isDark,
    layout,
    displayBars,
    viewWindow,
    timeframe,
    scaleMode,
    chartStyle,
    showEma,
    showBb,
    showSupertrend,
    showVwap,
    showVpvr,
    showSmc,
    showSqueeze,
    showTradePlan,
    showAlerts,
    showPositions,
    symbolOpenPositions,
    symbolPriceAlerts,
    findMatchingAlert,
    activeSmc,
    activeTradePlan,
    activeSpotPrice,
    squeezeSeries,
    replayActive,
    revealFuture,
    visibleCutoffIdx,
    replaySnapshot,
    pickBarMode,
    tfDurationMs,
    drawings,
    pendingAnchor,
    activeTool,
    selectedDrawingId,
    indexToTimestamp,
    timestampToIndex,
    resolveAnchorAtPointer,
  ]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  // Attach non-passive wheel listener for smooth zoom without page scrolling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const plotW = Math.max(120, rect.width - RIGHT_AXIS_W);
      if (x > plotW) {
        // Wheel over right price scale stretches/compresses vertical scale
        const factor = e.deltaY > 0 ? 1.1 : 0.9;
        setPriceZoomFactor((prev) => clamp(prev * factor, 0.25, 4));
        return;
      }

      const curSpan = Math.max(10, viewWindow.end - viewWindow.start);
      const zoomMult = e.deltaY > 0 ? 1.12 : 0.88;
      const maxSpan = Math.max(displayBars.length + 12, 220);
      const nextSpan = clamp(curSpan * zoomMult, 14, maxSpan);
      const fracX = clamp(x / plotW, 0, 1);
      const anchorIdx = viewWindow.start + fracX * curSpan;
      let nextStart = anchorIdx - fracX * nextSpan;
      let nextEnd = nextStart + nextSpan;

      const minStart = -6;
      const maxEnd = displayBars.length + 14;
      if (nextStart < minStart) {
        nextStart = minStart;
        nextEnd = nextStart + nextSpan;
      }
      if (nextEnd > maxEnd) {
        nextEnd = maxEnd;
        nextStart = Math.max(minStart, nextEnd - nextSpan);
      }
      setViewWindow({ start: nextStart, end: nextEnd });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [viewWindow, displayBars.length]);

  const hitTestDrawing = useCallback(
    (x: number, y: number): string | null => {
      for (let i = drawings.length - 1; i >= 0; i -= 1) {
        const d = drawings[i];
        const x1 = layout.xOfIndex(timestampToIndex(d.p1.timestamp));
        const y1 = layout.priceToY(d.p1.price);

        if (d.tool === 'hline') {
          if (Math.abs(y - y1) <= 8) return d.id;
          continue;
        }
        if (!d.p2) continue;
        const x2 = layout.xOfIndex(timestampToIndex(d.p2.timestamp));
        const y2 = layout.priceToY(d.p2.price);

        if (d.tool === 'trendline') {
          if (distToSegment(x, y, x1, y1, x2, y2) <= 8) return d.id;
        } else {
          const left = Math.min(x1, x2) - 6;
          const right = Math.max(x1, x2) + 6;
          const top = Math.min(y1, y2) - 6;
          const bot = Math.max(y1, y2) + 6;
          if (x >= left && x <= right && y >= top && y <= bot) return d.id;
        }
      }
      return null;
    },
    [drawings, layout, timestampToIndex]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (x > layout.plotW && y >= layout.mainTop && y <= layout.mainBottom) {
      dragRef.current = {
        kind: 'scale_y',
        startX: x,
        startY: y,
        origStart: viewWindow.start,
        origEnd: viewWindow.end,
        origPriceZoom: priceZoomFactor,
        origPricePan: pricePanFraction,
      };
      return;
    }

    if (pickBarMode && replayActive && x <= layout.plotW) {
      const picked = clamp(Math.round(layout.indexOfX(x)), minReplayIdx, Math.max(minReplayIdx, rawCandles.length - 1));
      setReplayIndex(picked);
      setReplayPlaying(false);
      setPickBarMode(false);
      return;
    }

    if (activeTool !== 'cursor' && x <= layout.plotW && y >= layout.mainTop && y <= layout.mainBottom) {
      const anchor = resolveAnchorAtPointer(x, y);
      if (activeTool === 'hline') {
        const created: ChartDrawing = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: 'hline',
          p1: anchor,
          color: '#F59E0B',
        };
        setDrawings((prev) => [...prev, created]);
        setSelectedDrawingId(created.id);
        setActiveTool('cursor');
        return;
      }

      if (!pendingAnchor) {
        setPendingAnchor(anchor);
      } else {
        const created: ChartDrawing = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: activeTool,
          p1: pendingAnchor,
          p2: anchor,
          color: activeTool === 'fib' ? '#F59E0B' : '#38BDF8',
        };
        setDrawings((prev) => [...prev, created]);
        setPendingAnchor(null);
        setSelectedDrawingId(created.id);
        setActiveTool('cursor');
      }
      return;
    }

    // Cursor mode: select drawing if hit (and allow vertical drag on H-Line), otherwise pan chart
    const hitId = hitTestDrawing(x, y);
    setSelectedDrawingId(hitId);
    if (hitId) {
      const hitDrawing = drawings.find((d) => d.id === hitId);
      if (hitDrawing?.tool === 'hline' && x <= layout.plotW && y >= layout.mainTop && y <= layout.mainBottom) {
        dragRef.current = {
          kind: 'move_hline',
          drawingId: hitId,
          startX: x,
          startY: y,
          origStart: viewWindow.start,
          origEnd: viewWindow.end,
          origPriceZoom: priceZoomFactor,
          origPricePan: pricePanFraction,
        };
        setIsDraggingHLine(true);
      }
      return;
    }
    if (!hitId && x <= layout.plotW) {
      dragRef.current = {
        kind: 'pan_x',
        startX: x,
        startY: y,
        origStart: viewWindow.start,
        origEnd: viewWindow.end,
        origPriceZoom: priceZoomFactor,
        origPricePan: pricePanFraction,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    hoverPosRef.current = { x, y };

    if (dragRef.current) {
      const d = dragRef.current;
      if (d.kind === 'pan_x') {
        const dxBars = (x - d.startX) / Math.max(1, layout.barStep);
        const span = d.origEnd - d.origStart;
        const nextStart = clamp(d.origStart - dxBars, -6, Math.max(0, displayBars.length - 6));
        setViewWindow({ start: nextStart, end: nextStart + span });
      } else if (d.kind === 'scale_y') {
        const dy = y - d.startY;
        const zoomScale = Math.exp(dy * 0.008);
        setPriceZoomFactor(clamp(d.origPriceZoom * zoomScale, 0.25, 4));
      } else if (d.kind === 'move_hline' && d.drawingId) {
        const clampedY = clamp(y, layout.mainTop, layout.mainBottom);
        const nextPrice = layout.yToPrice(clampedY);
        if (Number.isFinite(nextPrice) && nextPrice > 0) {
          setDrawings((prev) =>
            prev.map((item) =>
              item.id === d.drawingId && item.tool === 'hline'
                ? { ...item, p1: { ...item.p1, price: nextPrice } }
                : item
            )
          );
        }
      }
      return;
    }

    if (x <= layout.plotW) {
      const idx = clamp(Math.round(layout.indexOfX(x)), 0, Math.max(0, displayBars.length - 1));
      if (idx !== hoveredIndex) {
        setHoveredIndex(idx);
      }
    } else if (hoveredIndex !== null) {
      setHoveredIndex(null);
    }

    renderCanvas();
  };

  const handleMouseUp = () => {
    dragRef.current = null;
    setIsDraggingHLine(false);
  };

  const handleMouseLeave = () => {
    dragRef.current = null;
    setIsDraggingHLine(false);
    hoverPosRef.current = null;
    setHoveredIndex(null);
    renderCanvas();
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x > layout.plotW) {
      setPriceZoomFactor(1);
      setPricePanFraction(0);
    } else {
      applyPresetRange(rangePreset, displayBars.length);
    }
  };

  const handleZoomStep = (mult: number) => {
    const curSpan = Math.max(10, viewWindow.end - viewWindow.start);
    const maxSpan = Math.max(displayBars.length + 12, 220);
    const nextSpan = clamp(curSpan * mult, 14, maxSpan);
    const nextStart = Math.max(-6, viewWindow.end - nextSpan);
    setViewWindow({ start: nextStart, end: nextStart + nextSpan });
  };

  const handleDownloadSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    downloadQuantChartSnapshot(canvas, {
      assetClass,
      symbol,
      timeframe,
      liveSpotPrice,
      isDark,
      formatPrice,
    });
  }, [assetClass, isDark, liveSpotPrice, symbol, timeframe]);

  useEffect(() => {
    if (snapshotTriggerNonce > 0) {
      handleDownloadSnapshot();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotTriggerNonce]);

  const activeBarLimit = replayActive && !revealFuture ? visibleCutoffIdx : displayBars.length - 1;
  const hudBarIdx =
    hoveredIndex !== null && hoveredIndex <= activeBarLimit && displayBars[hoveredIndex]
      ? hoveredIndex
      : visibleCutoffIdx;
  const hudBar = displayBars[hudBarIdx] ?? null;
  const hudSqueeze = hudBarIdx >= 0 ? squeezeSeries[hudBarIdx] ?? null : null;

  const hudChangePct =
    hudBar && hudBar.open > 0 ? ((hudBar.close - hudBar.open) / hudBar.open) * 100 : 0;

  const selectedHLineDrawing = useMemo(() => {
    if (!selectedDrawingId) return null;
    const found = drawings.find((d) => d.id === selectedDrawingId);
    return found && found.tool === 'hline' ? found : null;
  }, [drawings, selectedDrawingId]);

  const handleToggleReplayMode = () => {
    if (replayActive) {
      setReplayActive(false);
      setReplayPlaying(false);
      setPickBarMode(false);
      if (displayBars.length > 0) {
        applyPresetRange(rangePreset, displayBars.length);
      }
      return;
    }
    if (rawCandles.length < 30) return;
    const startIdx = clamp(Math.floor(rawCandles.length * 0.72), minReplayIdx, rawCandles.length - 1);
    setReplayActive(true);
    setReplayPlaying(false);
    setPickBarMode(false);
    setRevealFuture(false);
    setReplayIndex(startIdx);
    const span = Math.min(80, Math.max(36, Math.round(rawCandles.length * 0.3)));
    const end = startIdx + Math.round(span * 0.25);
    setViewWindow({ start: Math.max(-4, end - span), end });
  };

  const refSpotForAlert =
    liveSpotPrice > 0 ? liveSpotPrice : bars[bars.length - 1]?.close ?? 0;

  const selectedHLineCondition: 'price_above' | 'price_below' = useMemo(() => {
    if (alertConditionMode !== 'auto') return alertConditionMode;
    if (!selectedHLineDrawing) return 'price_above';
    return selectedHLineDrawing.p1.price >= refSpotForAlert ? 'price_above' : 'price_below';
  }, [alertConditionMode, selectedHLineDrawing, refSpotForAlert]);

  const selectedHLineMatchedAlert = useMemo(() => {
    if (!selectedHLineDrawing) return null;
    return findMatchingAlert(
      selectedHLineDrawing.p1.price,
      alertConditionMode === 'auto' ? undefined : alertConditionMode
    );
  }, [selectedHLineDrawing, findMatchingAlert, alertConditionMode]);

  const handleArmChartAlert = async (
    thresholdPrice: number,
    explicitCondition?: 'price_above' | 'price_below'
  ) => {
    if (!Number.isFinite(thresholdPrice) || thresholdPrice <= 0) return;
    if (!onCreatePriceAlert) {
      onOpenAlertModal?.();
      return;
    }
    const cond: 'price_above' | 'price_below' =
      explicitCondition ?? (thresholdPrice >= refSpotForAlert ? 'price_above' : 'price_below');
    setAlertSubmitting(true);
    setAlertFeedback(null);
    try {
      const ok = await onCreatePriceAlert(cond, Number(thresholdPrice.toPrecision(6)));
      setAlertFeedback(
        ok
          ? `Alert armed (${cond === 'price_above' ? '≥' : '≤'} ${formatPrice(thresholdPrice)})`
          : 'Sign in required to save alerts'
      );
      if (!ok && onOpenAlertModal) {
        onOpenAlertModal();
      }
      setTimeout(() => setAlertFeedback(null), 4000);
    } finally {
      setAlertSubmitting(false);
    }
  };

  const handleDisarmChartAlert = async (alertId: number) => {
    if (!onDeletePriceAlert) return;
    setAlertSubmitting(true);
    setAlertFeedback(null);
    try {
      await onDeletePriceAlert(alertId);
      setAlertFeedback('Chart alert removed');
      setTimeout(() => setAlertFeedback(null), 3500);
    } finally {
      setAlertSubmitting(false);
    }
  };

  const replayDispSig = replaySnapshot
    ? getDisplaySignal(replaySnapshot.signal, longOnlyMode)
    : null;

  const containerClasses = isFullscreen
    ? 'fixed inset-3 z-50 rounded-xl bg-white dark:bg-[#070B13] border border-slate-200 dark:border-white/[0.14] p-4 flex flex-col gap-3 shadow-2xl'
    : 'rounded-xl qb-panel p-4 sm:p-5 space-y-3';

  return (
    <div className={containerClasses}>
      {/* Row 1: Live Feed Telemetry + Scale / Range Presets + Live Sync */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-white/[0.07] text-xs">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-semibold text-sky-600 dark:text-sky-300 whitespace-nowrap">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                wsLive || liveSync ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-amber-500 dark:bg-amber-400'
              }`}
            />
            {symbol}/USDT · {timeframe.toUpperCase()}
          </span>
          <span className="text-slate-600 dark:text-slate-400 whitespace-nowrap">
            Bar closes <span className="text-slate-900 dark:text-slate-100">{formatCountdownMs(candleCloseRemainingMs)}</span>
          </span>
          <span className="text-[11px] text-slate-500 hidden md:inline whitespace-nowrap">
            Feed: {candleSource} · {displayBars.length} bars
          </span>
          {chartLoading && (
            <span className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-300">
              <RefreshCw className="w-3 h-3 animate-spin" />
              Syncing...
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Visible Bar Presets */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-md text-[11px] font-mono">
            {([30, 60, 100, 160, 'all'] as const).map((cnt) => (
              <button
                key={String(cnt)}
                type="button"
                onClick={() => {
                  setRangePreset(cnt);
                  applyPresetRange(cnt, displayBars.length);
                }}
                className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                  rangePreset === cnt
                    ? 'bg-white dark:bg-white/[0.12] text-slate-900 dark:text-slate-100 font-semibold shadow-xs dark:shadow-none'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {cnt === 'all' ? 'All' : `${cnt}b`}
              </button>
            ))}
          </div>

          {/* Price Scale Mode (Linear / Log / %) + Invert + Auto Fit */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-md text-[11px] font-mono">
            {(
              [
                { id: 'linear', label: 'LIN' },
                { id: 'log', label: 'LOG' },
                { id: 'percent', label: '%' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setScaleMode(m.id)}
                title={`Price Scale: ${m.id.toUpperCase()}`}
                className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                  scaleMode === m.id
                    ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setInvertedScale((v) => !v)}
              title="Invert Vertical Price Scale"
              className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                invertedScale ? 'bg-amber-500/20 text-amber-700 dark:text-amber-200' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              INV
            </button>
            <button
              type="button"
              onClick={() => applyPresetRange(rangePreset, displayBars.length)}
              title="Auto-Fit Price & Time Scale"
              className="px-2 py-0.5 rounded text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Auto
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleReplayMode}
            disabled={rawCandles.length < 30}
            title="Live Signal Replay & Time-Travel Backtest Player"
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono rounded border transition-colors whitespace-nowrap disabled:opacity-40 ${
              replayActive
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-200 font-semibold'
                : 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-200 hover:bg-sky-500/20'
            }`}
          >
            <History className="w-3 h-3" />
            {replayActive ? 'Exit Replay' : 'Time-Travel Replay'}
          </button>

          <button
            type="button"
            onClick={onToggleLiveSync}
            className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors whitespace-nowrap ${
              liveSync
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {liveSync ? 'Live ON' : 'Live OFF'}
          </button>

          <button
            type="button"
            onClick={handleDownloadSnapshot}
            title="Save Chart PNG Snapshot"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-[#06090F] text-[11px] font-mono font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:border-sky-400/40 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Expand Fullscreen Chart'}
            className="p-1.5 rounded border border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-[#06090F] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {chartError && (
        <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 flex items-center justify-between">
          <span>{chartError}</span>
          {onRetryChart && (
            <button type="button" onClick={onRetryChart} className="underline">
              Retry
            </button>
          )}
        </div>
      )}

      {/* Row 2: Chart Style + Indicator / SMC / Trade Plan Overlays + Sub-Pane Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Chart Types */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-md">
            {(
              [
                { id: 'candles', label: 'Candles' },
                { id: 'hollow', label: 'Hollow' },
                { id: 'heikin_ashi', label: 'Heikin-Ashi' },
                { id: 'line', label: 'Area' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setChartStyle(st.id)}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  chartStyle === st.id
                    ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {/* Technical & Structure Overlays */}
          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showEma
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            EMA 20/50
          </button>
          <button
            type="button"
            onClick={() => setShowBb((v) => !v)}
            className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showBb
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Bollinger
          </button>
          <button
            type="button"
            onClick={() => setShowSupertrend((v) => !v)}
            className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showSupertrend
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Supertrend
          </button>
          <button
            type="button"
            onClick={() => setShowVwap((v) => !v)}
            className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showVwap
                ? 'bg-fuchsia-500/15 border-fuchsia-500/40 text-fuchsia-700 dark:text-fuchsia-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            VWAP
          </button>
          <button
            type="button"
            onClick={() => setShowVpvr((v) => !v)}
            className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showVpvr
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            VPVR Profile
          </button>
          <button
            type="button"
            onClick={() => setShowSmc((v) => !v)}
            className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showSmc
                ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            SMC / S&amp;R
          </button>
          <button
            type="button"
            onClick={() => setShowSqueeze((v) => !v)}
            title="TTM Volatility Squeeze Compression Dots"
            className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showSqueeze
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Squeeze
          </button>
          {activeTradePlan && activeTradePlan.bias !== 'Neutral' && (
            <button
              type="button"
              onClick={() => setShowTradePlan((v) => !v)}
              className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
                showTradePlan || replayActive
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              24H TP/SL Plan
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAlerts((v) => !v)}
            title="Show/Hide Saved Price Alert Levels"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              showAlerts
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Bell className="w-3 h-3" />
            <span>
              Alerts{symbolPriceAlerts.length > 0 ? ` (${symbolPriceAlerts.length})` : ''}
            </span>
          </button>
          {symbolOpenPositions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPositions((v) => !v)}
              title="Show/Hide Live Open Paper Positions & SL/TP Levels"
              className={`px-2 py-1 rounded border transition-colors whitespace-nowrap ${
                showPositions
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-200'
                  : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Positions ({symbolOpenPositions.length})
            </button>
          )}
        </div>

        {/* Lower Oscillator Sub-Pane Toggles + Zoom Buttons */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-md">
            {[
              { label: 'Vol', active: showVolPane, toggle: () => setShowVolPane((v) => !v) },
              { label: 'RSI', active: showRsiPane, toggle: () => setShowRsiPane((v) => !v) },
              { label: 'MACD', active: showMacdPane, toggle: () => setShowMacdPane((v) => !v) },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={p.toggle}
                className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                  p.active
                    ? 'bg-white dark:bg-white/[0.12] text-slate-900 dark:text-slate-100 font-medium shadow-xs dark:shadow-none'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => handleZoomStep(0.8)}
            title="Zoom In"
            className="p-1 rounded border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#06090F] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep(1.25)}
            title="Zoom Out"
            className="p-1 rounded border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#06090F] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Row 3: Drawing Toolbar + Live Hovered OHLCV & Indicator Details Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07] text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'cursor', label: 'Crosshair', icon: Crosshair },
              { id: 'trendline', label: 'Trendline', icon: TrendingUp },
              { id: 'hline', label: 'H-Line', icon: Minus },
              { id: 'fib', label: 'Fib Retrace', icon: GitCommitHorizontal },
              { id: 'measure', label: 'Measure', icon: Ruler },
              { id: 'rr_box', label: 'R:R Box', icon: SlidersHorizontal },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setPendingAnchor(null);
                  setActiveTool(t.id);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded transition-colors whitespace-nowrap ${
                  activeTool === t.id
                    ? 'bg-sky-500/20 text-sky-200 font-semibold border border-sky-400/35'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{t.label}</span>
              </button>
            );
          })}

          <span className="text-white/10 px-1">|</span>

          <button
            type="button"
            onClick={() => setMagnetEnabled((v) => !v)}
            title="Magnet Snap to OHLC Candles"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border transition-colors whitespace-nowrap ${
              magnetEnabled
                ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Magnet className="w-3 h-3" />
            Snap
          </button>

          {selectedDrawingId && (
            <button
              type="button"
              onClick={() => {
                setDrawings((prev) => prev.filter((d) => d.id !== selectedDrawingId));
                setSelectedDrawingId(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 whitespace-nowrap"
            >
              <Trash2 className="w-3 h-3" />
              Delete Selected
            </button>
          )}

          {selectedHLineDrawing && (
            selectedHLineMatchedAlert && onDeletePriceAlert ? (
              <button
                type="button"
                disabled={alertSubmitting}
                onClick={() => handleDisarmChartAlert(selectedHLineMatchedAlert.id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap disabled:opacity-50"
              >
                <Bell className="w-3 h-3" />
                Disarm ({selectedHLineMatchedAlert.conditionType === 'price_above' ? '≥' : '≤'}{' '}
                {formatAxisPrice(selectedHLineMatchedAlert.threshold)})
              </button>
            ) : (
              <button
                type="button"
                disabled={alertSubmitting}
                onClick={() =>
                  handleArmChartAlert(selectedHLineDrawing.p1.price, selectedHLineCondition)
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 whitespace-nowrap disabled:opacity-50"
              >
                <Bell className="w-3 h-3" />
                Alert {selectedHLineCondition === 'price_above' ? '≥' : '≤'}{' '}
                {formatAxisPrice(selectedHLineDrawing.p1.price)}
              </button>
            )
          )}

          {drawings.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setDrawings((prev) => prev.slice(0, -1))}
                title="Undo Last Drawing"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-slate-400 hover:text-slate-200 whitespace-nowrap"
              >
                <Undo2 className="w-3 h-3" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawings([]);
                  setPendingAnchor(null);
                  setSelectedDrawingId(null);
                }}
                title="Clear All Drawings on this Chart"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-slate-400 hover:text-rose-300 whitespace-nowrap"
              >
                Clear ({drawings.length})
              </button>
            </>
          )}
        </div>

        <div className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
          {alertFeedback ? (
            <span className="text-emerald-300">{alertFeedback}</span>
          ) : pickBarMode ? (
            <span className="text-amber-300">Click any candle on chart to jump Replay cursor there</span>
          ) : activeTool === 'cursor' ? (
            'Drag to pan · Scroll to zoom · Drag price axis to scale · Dbl-click to fit'
          ) : pendingAnchor ? (
            'Click end point to place drawing · Esc to cancel'
          ) : activeTool === 'hline' ? (
            'Click price level to place Horizontal Line (click line to arm 1-click alert)'
          ) : (
            'Click start point on chart · Esc to cancel'
          )}
        </div>
      </div>

      {/* Live Signal Replay & Time-Travel Backtest Player Console */}
      {replayActive && replaySnapshot && (
        <div className="p-3 rounded-lg bg-[#080D18] border border-amber-400/30 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (replayIndex >= rawCandles.length - 1) {
                    setReplayIndex(minReplayIdx);
                  }
                  setReplayPlaying((p) => !p);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                {replayPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {replayPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex((i) => Math.max(minReplayIdx, i - 1));
                }}
                disabled={replayIndex <= minReplayIdx}
                title="Step Back 1 Candle"
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-white/[0.12] bg-[#06090F] text-slate-200 hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap font-mono"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                -1b
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayIndex((i) => Math.min(rawCandles.length - 1, i + 1));
                }}
                disabled={replayIndex >= rawCandles.length - 1}
                title="Step Forward 1 Candle"
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-white/[0.12] bg-[#06090F] text-slate-200 hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap font-mono"
              >
                +1b
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-0.5 p-0.5 bg-[#06090F] border border-white/[0.08] rounded font-mono text-[11px]">
                {([1, 2, 4] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setReplaySpeed(sp)}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      replaySpeed === sp ? 'bg-amber-500/25 text-amber-200 font-semibold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setPickBarMode((v) => !v);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded border transition-colors whitespace-nowrap ${
                  pickBarMode
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-medium'
                    : 'border-white/[0.1] text-slate-300 hover:text-white'
                }`}
              >
                <Crosshair className="w-3 h-3" />
                Pick Bar
              </button>

              <button
                type="button"
                onClick={() => setRevealFuture((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded border transition-colors whitespace-nowrap ${
                  revealFuture
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : 'border-white/[0.1] text-slate-400 hover:text-slate-200'
                }`}
                title="Toggle muted future candles & realized +24H backtest audit"
              >
                {revealFuture ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                {revealFuture ? 'Future Visible' : 'Zero-Hindsight Blind'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
              <span className="text-amber-200 font-semibold">
                {formatShortDate(replaySnapshot.timestamp)}
              </span>
              <span className="text-slate-400">
                Bar {replaySnapshot.replayIndex + 1}/{rawCandles.length}
              </span>
              <span className="text-slate-200 font-semibold">
                {formatPrice(replaySnapshot.closePrice)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReplayPlaying(false);
                  setReplayActive(false);
                  setPickBarMode(false);
                  applyPresetRange(rangePreset, displayBars.length);
                }}
                className="px-2 py-0.5 rounded border border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              >
                Jump Live
              </button>
            </div>
          </div>

          <input
            type="range"
            min={minReplayIdx}
            max={Math.max(minReplayIdx, rawCandles.length - 1)}
            value={replaySnapshot.replayIndex}
            onChange={(e) => {
              setReplayPlaying(false);
              setReplayIndex(Number(e.target.value));
            }}
            aria-label="Time-Travel Replay Candle Scrubber"
            className="w-full accent-amber-400 cursor-pointer h-1.5 bg-white/[0.08] rounded-lg"
          />

          {/* Zero-Hindsight Signal, SMC & 24H Forecast Telemetry at Replay Bar */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-1 font-mono tabular-nums text-[11px]">
            <div className="px-2.5 py-2 rounded bg-[#06090F] border border-white/[0.06]">
              <div className="text-slate-400 font-sans">Causal Signal Score</div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span
                  className={`text-sm font-bold ${
                    replayDispSig && replayDispSig.score > 0
                      ? 'text-emerald-400'
                      : replayDispSig && replayDispSig.score < 0
                        ? 'text-rose-400'
                        : 'text-amber-300'
                  }`}
                >
                  {replayDispSig
                    ? `${replayDispSig.score > 0 ? '+' : ''}${replayDispSig.score}`
                    : '0'}
                </span>
                <span className="text-slate-200 font-sans font-semibold">
                  {replayDispSig?.suppressedShort ? 'Short Off' : replayDispSig?.displayLabel}
                </span>
              </div>
            </div>

            <div className="px-2.5 py-2 rounded bg-[#06090F] border border-white/[0.06]">
              <div className="text-slate-400 font-sans">24H ML Forecast (Causal)</div>
              {replaySnapshot.forecast24h ? (
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span
                    className={`text-sm font-bold ${
                      replaySnapshot.forecast24h.expectedChangePct >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatPct(replaySnapshot.forecast24h.expectedChangePct)}
                  </span>
                  <span className="text-slate-300">
                    {formatPrice(replaySnapshot.forecast24h.predictedPrice)}
                  </span>
                </div>
              ) : (
                <div className="text-slate-500 mt-0.5">Insufficient warmup</div>
              )}
            </div>

            <div className="px-2.5 py-2 rounded bg-[#06090F] border border-white/[0.06]">
              <div className="text-slate-400 font-sans">SMC & Regime at Cutoff</div>
              <div className="mt-0.5 text-slate-200 truncate">
                <span className="capitalize">{replaySnapshot.smc.currentBias}</span> ·{' '}
                {replaySnapshot.smc.orderBlocks.length} OB · {replaySnapshot.smc.fairValueGaps.length} FVG
              </div>
            </div>

            <div className="px-2.5 py-2 rounded bg-[#06090F] border border-white/[0.06]">
              <div className="text-slate-400 font-sans">
                {revealFuture ? 'Realized Forward Audit' : 'Trail & Hindsight Guard'}
              </div>
              {revealFuture && replaySnapshot.realizedOutcome ? (
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <span
                    className={`font-semibold ${
                      replaySnapshot.realizedOutcome.actualChangePct >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatPct(replaySnapshot.realizedOutcome.actualChangePct)} ({replaySnapshot.realizedOutcome.hoursCovered}h)
                  </span>
                  <span
                    className={
                      replaySnapshot.realizedOutcome.directionMatched === true
                        ? 'text-emerald-300 font-semibold'
                        : replaySnapshot.realizedOutcome.directionMatched === false
                          ? 'text-rose-300 font-semibold'
                          : 'text-slate-400'
                    }
                  >
                    {replaySnapshot.realizedOutcome.directionMatched === true
                      ? 'DIR HIT'
                      : replaySnapshot.realizedOutcome.directionMatched === false
                        ? 'DIR MISS'
                        : 'NEUT'}
                  </span>
                </div>
              ) : (
                <div className="mt-0.5 flex items-center justify-between gap-2 text-slate-300">
                  <span>Blind ({replayHistoryTrail.length} pts)</span>
                  {replayHistoryTrail.length >= 2 && (
                    <span className="text-sky-300">
                      Δ Score{' '}
                      {(
                        replayHistoryTrail[replayHistoryTrail.length - 1].score -
                        replayHistoryTrail[0].score
                      ).toFixed(1)}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Live OHLCV + Indicator Detail Strip (Updates dynamically on Crosshair Hover) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 font-mono tabular-nums text-[11px]">
        {hudBar ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-400">
            <span className="text-slate-800 dark:text-slate-300 font-semibold">
              {formatShortDate(hudBar.timestamp)}
            </span>
            <span>
              O <span className="text-slate-900 dark:text-slate-100">{formatPrice(hudBar.open)}</span>
            </span>
            <span>
              H <span className="text-emerald-600 dark:text-emerald-400">{formatPrice(hudBar.high)}</span>
            </span>
            <span>
              L <span className="text-rose-600 dark:text-rose-400">{formatPrice(hudBar.low)}</span>
            </span>
            <span>
              C{' '}
              <span className={hudBar.isBull ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                {formatPrice(hudBar.close)}
              </span>
            </span>
            <span className={hudChangePct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              {formatPct(hudChangePct, 2)}
            </span>
            <span>
              Vol <span className="text-slate-800 dark:text-slate-200">{formatCompactVol(hudBar.volume)}</span>
            </span>
            {showEma && hudBar.ema20 != null && (
              <span>
                EMA20 <span className="text-sky-600 dark:text-sky-300">{formatPrice(hudBar.ema20)}</span>
              </span>
            )}
            {showEma && hudBar.ema50 != null && (
              <span>
                EMA50 <span className="text-indigo-600 dark:text-indigo-300">{formatPrice(hudBar.ema50)}</span>
              </span>
            )}
            {hudBar.rsi14 != null && (
              <span>
                RSI <span className="text-indigo-600 dark:text-indigo-300">{hudBar.rsi14.toFixed(1)}</span>
              </span>
            )}
            {showSqueeze && hudSqueeze?.squeezed && (
              <span className="text-amber-600 dark:text-amber-300 font-semibold">
                Squeeze ({hudSqueeze.coiledCount}b coiled)
              </span>
            )}
          </div>
        ) : (
          <span className="text-slate-500">Waiting for historical OHLCV bars...</span>
        )}

        <div className="flex items-center gap-2 text-slate-500">
          {priceZoomFactor !== 1 && (
            <button
              type="button"
              onClick={() => {
                setPriceZoomFactor(1);
                setPricePanFraction(0);
              }}
              className="text-amber-600 dark:text-amber-300 hover:underline inline-flex items-center gap-1"
            >
              <Eye className="w-3 h-3" />
              Manual Y-Scale · Reset
            </button>
          )}
        </div>
      </div>

      {/* Unified High-DPI Interactive Canvas Container */}
      <div
        ref={containerRef}
        className={`relative w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#06090F] overflow-hidden select-none ${
          isFullscreen
            ? 'flex-1 min-h-[460px]'
            : (showVolPane ? 1 : 0) + (showRsiPane ? 1 : 0) + (showMacdPane ? 1 : 0) >= 2
            ? 'h-[540px]'
            : 'h-[460px]'
        }`}
      >
        {displayBars.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
            No candle history available for {symbol} ({timeframe}).
          </div>
        ) : (
          <>
            <canvas
              ref={canvasRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseLeave}
              onDoubleClick={handleDoubleClick}
              className={`w-full h-full block ${
                activeTool !== 'cursor' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
              }`}
            />

            {selectedHLineDrawing && !isDraggingHLine && (
              <div
                style={{
                  top: `${clamp(
                    layout.priceToY(selectedHLineDrawing.p1.price) - 44,
                    8,
                    Math.max(8, canvasSize.h - 74)
                  )}px`,
                }}
                className="absolute left-3 z-20 flex flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0B1220]/95 backdrop-blur-md px-2.5 py-1.5 shadow-2xl text-[11px]"
              >
                <span className="font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                  H-Line {formatAxisPrice(selectedHLineDrawing.p1.price)}
                </span>
                <span className="text-white/15" aria-hidden="true">
                  |
                </span>
                <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#06090F] border border-white/[0.08] font-mono">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'price_above', label: '≥ Above' },
                      { id: 'price_below', label: '≤ Below' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAlertConditionMode(opt.id)}
                      className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 ${
                        alertConditionMode === opt.id
                          ? 'bg-sky-500/25 text-sky-200 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {selectedHLineMatchedAlert && onDeletePriceAlert ? (
                  <button
                    type="button"
                    disabled={alertSubmitting}
                    onClick={() => handleDisarmChartAlert(selectedHLineMatchedAlert.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-400/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 font-medium whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Bell className="w-3 h-3" />
                    Armed ({selectedHLineMatchedAlert.conditionType === 'price_above' ? '≥' : '≤'}) · Disarm
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={alertSubmitting}
                    onClick={() =>
                      handleArmChartAlert(selectedHLineDrawing.p1.price, selectedHLineCondition)
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-medium whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors ${
                      selectedHLineCondition === 'price_above'
                        ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                        : 'border-rose-400/45 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                    }`}
                  >
                    <Bell className="w-3 h-3" />
                    {alertSubmitting
                      ? 'Saving...'
                      : `Arm Alert (${selectedHLineCondition === 'price_above' ? '≥' : '≤'})`}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setDrawings((prev) => prev.filter((d) => d.id !== selectedHLineDrawing.id));
                    setSelectedDrawingId(null);
                  }}
                  title="Delete Horizontal Line"
                  className="p-1 rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDrawingId(null)}
                  title="Deselect H-Line (Esc)"
                  className="p-1 rounded text-slate-400 hover:text-slate-100 shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
