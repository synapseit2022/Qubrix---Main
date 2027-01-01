import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Target,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { ShareTradeCardData, ShareTradeCardModal } from './ShareTradeCardModal.tsx';
import { DailyPredictionMatrixCard } from './DailyPredictionMatrixCard.tsx';
import { resolveProgressToGoalPct } from '../utils/callReturnMath.ts';
import { meetsMinProfitThreshold } from '../utils/bullBearClassifier.ts';
import {
  BullBearAccuracyReport,
  BullBearDayCohortSummary,
  BullBearGoalStatus,
  BullBearLookbackWindow,
  CallMultiDayCheckpoint,
  CoinSummaryQuant,
  GlobalMarketOverview,
  GoalAccuracyDetailedReportPayload,
  LivePriceTick,
} from '../types/quant.ts';
import {
  buildFallbackGoalAccuracyDetailedPayload,
  DetailedGoalAccuracyExportOptions,
  downloadBullBearAccuracyPdf,
  downloadCsvFile,
  downloadDetailedGoalAccuracyPdf,
  downloadJsonFile,
  downloadMarkdownReport,
  formatBullBearAccuracyAsCsv,
  formatBullBearAccuracyAsMarkdown,
  formatDetailedGoalAccuracyCsv,
  formatDetailedGoalAccuracyMarkdown,
  prepareDetailedGoalAccuracyExport,
  ShortGoalAccuracyExportOptions,
} from '../utils/exportReport.ts';
import { formatPct, formatPrice, formatTimestamp } from '../utils/format.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';

interface BullBearAccuracyViewProps {
  liveTicks?: Record<string, LivePriceTick>;
  summaries?: CoinSummaryQuant[];
  overview?: GlobalMarketOverview | null;
  longOnlyMode?: boolean;
  onSelectCoin: (symbol: string) => void;
}

type DirectionFilter = 'all' | 'bullish' | 'bearish';
type StatusFilter = 'all' | 'hits' | 'goal_only' | 'missed' | 'pending';
type SourceFilter = 'all' | 'radar' | 'forecast';
type HorizonFilter = 'all' | '24h' | '3d' | 'intraday' | 'swing';

function formatAgeLabel(ageDays?: number): string {
  if (ageDays == null || ageDays <= 0) return 'Today';
  if (ageDays === 1) return '1D ago';
  return `${ageDays}D ago`;
}

function renderStatusBadge(status: BullBearGoalStatus) {
  switch (status) {
    case 'STRETCH_GOAL_HIT':
      return (
        <span className="qb-tp2-badge-hit text-[11px]">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 qb-tp-icon-pulse" />
          <span>STRETCH HIT (TP2)</span>
        </span>
      );
    case 'GOAL_HIT':
      return (
        <span className="qb-tp-badge-hit text-[11px]">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 qb-tp-icon-pulse" />
          <span>GOAL HIT (TP1)</span>
        </span>
      );
    case 'DIR_CORRECT':
      return (
        <span className="inline-flex items-center gap-1 text-sky-300 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>DIR CORRECT</span>
        </span>
      );
    case 'STOP_HIT':
      return (
        <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>STOP HIT</span>
        </span>
      );
    case 'MISSED':
      return (
        <span className="inline-flex items-center gap-1 text-rose-300 font-medium">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>MISSED</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>TRACKING LIVE</span>
        </span>
      );
  }
}

function getCheckpointStyle(cp: CallMultiDayCheckpoint): {
  shortText: string;
  classes: string;
} {
  switch (cp.state) {
    case 'STRETCH_HIT':
      return {
        shortText: 'TP2',
        classes: 'qb-tp2-badge-hit !px-1.5 !py-0.5 text-[10px]',
      };
    case 'GOAL_HIT':
      return {
        shortText: 'HIT',
        classes: 'qb-tp-badge-hit !px-1.5 !py-0.5 text-[10px]',
      };
    case 'STOP_HIT':
      return {
        shortText: 'SL',
        classes: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
      };
    case 'AHEAD':
      return {
        shortText: 'AHEAD',
        classes: 'border-sky-500/35 bg-sky-500/12 text-sky-300',
      };
    case 'BEHIND':
      return {
        shortText: 'MISS',
        classes: 'border-rose-400/30 bg-rose-500/10 text-rose-300/90',
      };
    default:
      return {
        shortText: 'LIVE',
        classes: 'border-white/[0.1] bg-white/[0.03] text-slate-400',
      };
  }
}

function renderCheckpointTrail(checkpoints?: CallMultiDayCheckpoint[]) {
  if (!checkpoints || checkpoints.length === 0) {
    return <span className="text-slate-500 font-mono text-[11px]">—</span>;
  }
  return (
    <div className="inline-flex items-center gap-1 font-mono tabular-nums">
      {checkpoints.map((cp) => {
        const { shortText, classes } = getCheckpointStyle(cp);
        const titleParts = [
          `${cp.label} Window: ${cp.state.replace('_', ' ')}`,
          cp.returnPct != null ? `Move: ${formatPct(cp.returnPct)}` : null,
          cp.highPrice != null ? `High: ${formatPrice(cp.highPrice)}` : null,
          cp.lowPrice != null ? `Low: ${formatPrice(cp.lowPrice)}` : null,
          cp.closePrice != null ? `Ref: ${formatPrice(cp.closePrice)}` : null,
        ]
          .filter(Boolean)
          .join(' | ');
        return (
          <span
            key={cp.day}
            title={titleParts}
            className={`px-1.5 py-0.5 rounded border text-[10px] leading-tight whitespace-nowrap ${classes}`}
          >
            <span className="opacity-75 mr-0.5">{cp.label}</span>
            <span className="font-semibold">{shortText}</span>
          </span>
        );
      })}
    </div>
  );
}

export function BullBearAccuracyView({
  liveTicks = {},
  summaries = [],
  overview = null,
  longOnlyMode = false,
  onSelectCoin,
}: BullBearAccuracyViewProps) {
  const { getToken } = useAuth();
  const { hasFeature } = useAccessControl();
  const canExportReports = hasFeature('report_exports');
  const [report, setReport] = useState<BullBearAccuracyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [grading, setGrading] = useState(false);
  const [snapshotting, setSnapshotting] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<
    | null
    | 'details-pdf'
    | 'details-csv'
    | 'details-md'
    | 'details-json'
    | 'short-pdf'
    | 'short-csv'
    | 'short-md'
    | 'short-json'
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [lookbackWindow, setLookbackWindow] = useState<BullBearLookbackWindow>('all');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [horizonFilter, setHorizonFilter] = useState<HorizonFilter>('all');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [shareCallCard, setShareCallCard] = useState<ShareTradeCardData | null>(null);

  const detailedCacheRef = useRef<{
    key: string;
    payload: GoalAccuracyDetailedReportPayload;
    cachedAt: number;
  } | null>(null);

  const buildFilterQuery = useCallback(
    (win = lookbackWindow, dt = selectedDate, hz = horizonFilter) => {
      const params = new URLSearchParams();
      params.set('window', win);
      params.set('tzOffsetMin', String(new Date().getTimezoneOffset()));
      if (win === 'date' && dt) params.set('date', dt);
      if (hz !== 'all') params.set('horizon', hz);
      return params.toString();
    },
    [lookbackWindow, selectedDate, horizonFilter]
  );

  const fetchReport = useCallback(
    async (win = lookbackWindow, dt = selectedDate, hz = horizonFilter) => {
      setError(null);
      try {
        const token = await getToken();
        const qs = buildFilterQuery(win, dt, hz);
        const res = await siteFetch(`/api/quant/bull-bear-accuracy?${qs}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as BullBearAccuracyReport;
        setReport(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load accuracy history.');
      } finally {
        setLoading(false);
      }
    },
    [buildFilterQuery, getToken, lookbackWindow, selectedDate, horizonFilter]
  );

  useEffect(() => {
    fetchReport(lookbackWindow, selectedDate, horizonFilter);
  }, [fetchReport, lookbackWindow, selectedDate, horizonFilter]);

  const handleSelectWindow = (win: BullBearLookbackWindow) => {
    setLookbackWindow(win);
    if (win !== 'date') setSelectedDate('');
  };

  const handleSelectCalendarDate = (dateVal: string) => {
    setSelectedDate(dateVal);
    setLookbackWindow(dateVal ? 'date' : 'all');
  };

  const handleGradeNow = async () => {
    setGrading(true);
    setStatusMessage(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/quant/bull-bear-accuracy/grade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          window: lookbackWindow,
          date: lookbackWindow === 'date' ? selectedDate : undefined,
          horizon: horizonFilter !== 'all' ? horizonFilter : undefined,
          tzOffsetMin: new Date().getTimezoneOffset(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setReport(json.report);
      setStatusMessage(
        `Checked ${json.checkedRadarCalls} active Radar calls · Graded ${json.gradedRadarCalls} Radar + ${json.gradedForecastSnapshots} Horizon calls.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Grading run failed.');
    } finally {
      setGrading(false);
    }
  };

  const handleSnapshotNow = async () => {
    setSnapshotting(true);
    setStatusMessage(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/quant/bull-bear-accuracy/snapshot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          window: lookbackWindow,
          date: lookbackWindow === 'date' ? selectedDate : undefined,
          horizon: horizonFilter !== 'all' ? horizonFilter : undefined,
          tzOffsetMin: new Date().getTimezoneOffset(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setReport(json.report);
      setStatusMessage(
        json.inserted > 0
          ? `Logged ${json.inserted} new Bull/Bear Radar calls for live goal tracking.`
          : 'All current Bull/Bear Radar leaders are already being tracked live.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log current Radar calls.');
    } finally {
      setSnapshotting(false);
    }
  };

  const handleDownloadShortReport = (format: 'pdf' | 'csv' | 'md' | 'json') => {
    if (!report) return;
    if (!canExportReports) {
      setError('Report Exports (PDF/CSV/MD/JSON) are locked on your current package or disabled by Admin.');
      return;
    }
    setDownloadingFormat(`short-${format}`);
    setStatusMessage(null);
    setError(null);

    try {
      const q = searchQuery.trim().toLowerCase();
      const shortCalls = filteredCalls.filter((c) => {
        if (longOnlyMode && c.direction !== 'bullish') return false;
        if (q && !c.symbol.toLowerCase().includes(q) && !c.pair.toLowerCase().includes(q)) return false;
        return true;
      });
      const shortOpts: ShortGoalAccuracyExportOptions = {
        longOnlyMode,
        searchQuery,
        filterSummaryLabel: `Calls: ${shortCalls.length} (${statusFilter})`,
      };
      const dateTag = new Date().toISOString().slice(0, 10);

      if (format === 'pdf') {
        downloadBullBearAccuracyPdf(report, shortCalls, shortOpts);
      } else if (format === 'csv') {
        downloadCsvFile(
          `qubrix-goal-accuracy-short-report-${dateTag}.csv`,
          formatBullBearAccuracyAsCsv(shortCalls)
        );
      } else if (format === 'md') {
        downloadMarkdownReport(
          `qubrix-goal-accuracy-short-report-${dateTag}.md`,
          formatBullBearAccuracyAsMarkdown(report, shortCalls, shortOpts)
        );
      } else {
        downloadJsonFile(`qubrix-goal-accuracy-short-report-${dateTag}.json`, {
          reportType: 'short',
          exportedAt: new Date().toISOString(),
          longOnlyMode,
          appliedWindow: report.appliedWindow ?? lookbackWindow,
          appliedHorizon: report.appliedHorizon ?? horizonFilter,
          summary: report.summary,
          topCoins: report.bySymbol.filter((r) => !q || r.symbol.toLowerCase().includes(q)).slice(0, 20),
          calls: shortCalls,
        });
      }

      setStatusMessage(
        `Downloaded Goal Accuracy Short Report (${format.toUpperCase()}) · Summary KPIs, Top Coins Snapshot & ${shortCalls.length} verified calls.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compile Short Report.');
    } finally {
      setDownloadingFormat(null);
    }
  };

  const handleDownloadDetailedReport = async (format: 'pdf' | 'csv' | 'md' | 'json') => {
    if (!report) return;
    if (!canExportReports) {
      setError('Report Exports (PDF/CSV/MD/JSON) are locked on your current package or disabled by Admin.');
      return;
    }
    setDownloadingFormat(`details-${format}`);
    setStatusMessage(null);
    setError(null);

    try {
      const qs = buildFilterQuery(lookbackWindow, selectedDate, horizonFilter);
      const cacheKey = `${qs}:${report.generatedAt}`;
      let payload: GoalAccuracyDetailedReportPayload | null = null;

      if (
        detailedCacheRef.current &&
        detailedCacheRef.current.key === cacheKey &&
        Date.now() - detailedCacheRef.current.cachedAt < 45_000
      ) {
        payload = detailedCacheRef.current.payload;
      } else {
        try {
          const token = await getToken();
          const res = await siteFetch(`/api/quant/bull-bear-accuracy/details?${qs}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (res.ok) {
            payload = (await res.json()) as GoalAccuracyDetailedReportPayload;
            detailedCacheRef.current = { key: cacheKey, payload, cachedAt: Date.now() };
          }
        } catch {
          // Graceful local fallback below if offline or transient error
        }
      }

      if (!payload) {
        payload = buildFallbackGoalAccuracyDetailedPayload(report, summaries, overview);
      }

      const exportOpts: DetailedGoalAccuracyExportOptions = {
        filteredCalls,
        longOnlyMode,
        searchQuery,
        filterSummaryLabel: `Calls: ${filteredCalls.length} (${statusFilter})`,
      };

      const dateTag = new Date().toISOString().slice(0, 10);
      const prepared = prepareDetailedGoalAccuracyExport(payload, exportOpts);

      if (format === 'pdf') {
        downloadDetailedGoalAccuracyPdf(payload, exportOpts);
      } else if (format === 'csv') {
        downloadCsvFile(
          `qubrix-goal-accuracy-details-predictions-${dateTag}.csv`,
          formatDetailedGoalAccuracyCsv(payload, exportOpts)
        );
      } else if (format === 'md') {
        downloadMarkdownReport(
          `qubrix-goal-accuracy-details-predictions-${dateTag}.md`,
          formatDetailedGoalAccuracyMarkdown(payload, exportOpts)
        );
      } else {
        downloadJsonFile(
          `qubrix-goal-accuracy-details-predictions-${dateTag}.json`,
          {
            reportType: 'details',
            exportedAt: new Date().toISOString(),
            longOnlyMode,
            report: prepared.report,
            overview: prepared.overview,
            calls: prepared.calls,
            coinDetails: prepared.coins,
          }
        );
      }

      const predCoinsCount = prepared.coins.filter((c) => c.predictions.length > 0).length;
      setStatusMessage(
        `Downloaded Goal Accuracy Details Report (${format.toUpperCase()}) · 01 Scorecard (${prepared.coins.length} coins), 02 Predictions (${predCoinsCount} coins), 03 Call Outcomes (${prepared.calls.length} calls) & 04 Dossiers.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compile Goal Accuracy details download.');
    } finally {
      setDownloadingFormat(null);
    }
  };

  const sparklineBySymbol = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const s of summaries) {
      if (s.asset.sparkline24h && s.asset.sparkline24h.length >= 4) {
        map.set(s.asset.symbol.toUpperCase(), s.asset.sparkline24h);
      }
    }
    return map;
  }, [summaries]);

  const enrichedCalls = useMemo(() => {
    if (!report) return [];
    return report.calls
      .filter((c) =>
        meetsMinProfitThreshold({
          entryPrice: c.entryPrice,
          tp1: c.goalPrice,
          expectedChangePct: c.expectedChangePct,
          direction: c.direction,
        })
      )
      .map((c) => {
        const tickPrice = liveTicks[c.symbol]?.price;
        const livePrice = tickPrice && tickPrice > 0 ? tickPrice : c.livePrice;
        const progressToGoalPct =
          c.status === 'PENDING'
            ? resolveProgressToGoalPct(c.entryPrice, c.goalPrice, livePrice, c.direction, c.status) ??
              c.progressToGoalPct
            : c.progressToGoalPct;

        return {
          ...c,
          livePrice,
          progressToGoalPct,
          // Never display or compute a live fluctuating Call Return % while TP1/TP2/SL is still Pending
          returnPct: c.status === 'PENDING' ? null : c.returnPct,
        };
      });
  }, [report, liveTicks]);

  const effectiveDirectionFilter: DirectionFilter = longOnlyMode ? 'bullish' : directionFilter;

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedCalls.filter((c) => {
      if (effectiveDirectionFilter !== 'all' && c.direction !== effectiveDirectionFilter) return false;
      if (sourceFilter !== 'all' && c.source !== sourceFilter) return false;
      if (statusFilter === 'goal_only') {
        if (c.status !== 'GOAL_HIT' && c.status !== 'STRETCH_GOAL_HIT') return false;
      } else if (statusFilter === 'hits') {
        if (
          c.status !== 'GOAL_HIT' &&
          c.status !== 'STRETCH_GOAL_HIT' &&
          c.status !== 'DIR_CORRECT'
        ) {
          return false;
        }
      } else if (statusFilter === 'missed') {
        if (c.status !== 'STOP_HIT' && c.status !== 'MISSED') return false;
      } else if (statusFilter === 'pending') {
        if (c.status !== 'PENDING') return false;
      }
      if (q && !c.symbol.toLowerCase().includes(q) && !c.pair.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [enrichedCalls, effectiveDirectionFilter, sourceFilter, statusFilter, searchQuery]);

  const pendingCalls = useMemo(
    () =>
      enrichedCalls
        .filter((c) => c.status === 'PENDING' && (!longOnlyMode || c.direction === 'bullish'))
        .slice(0, 12),
    [enrichedCalls, longOnlyMode]
  );

  if (loading && !report) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-28 rounded-xl qb-panel" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl qb-panel" />
          ))}
        </div>
        <div className="h-96 rounded-xl qb-panel" />
      </div>
    );
  }

  if (error && !report) {
    return (
      <div className="p-10 rounded-xl qb-panel text-center space-y-3">
        <div className="text-sm font-semibold text-rose-400">Unable to load Bull/Bear Accuracy Ledger</div>
        <p className="text-xs text-slate-400">{error}</p>
        <button
          onClick={() => fetchReport()}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!report) return null;

  const s = report.summary;
  const cohorts = report.dayCohorts ?? [];
  const followUp = report.multiDayFollowUp;

  const mapCohortWindowToLookback = (w: BullBearDayCohortSummary['window']): BullBearLookbackWindow => {
    if (w === '4_to_7d_ago') return 'last_7d';
    return w;
  };

  const activeRangeLabel = (() => {
    switch (lookbackWindow) {
      case 'last_1d':
        return '1-Day Date Range (Last 24h)';
      case 'last_3d':
        return '3-Day Date Range (Last 72h)';
      case 'last_7d':
        return '7-Day Date Range (Last 7 Days)';
      case 'today':
        return 'Today Only';
      case '1d_ago':
        return 'Yesterday (1D Ago)';
      case '2d_ago':
        return '2 Days Ago';
      case '3d_ago':
        return '3 Days Ago';
      case 'date':
        return selectedDate ? `Date: ${selectedDate}` : 'Custom Date';
      default:
        return 'All Recorded History';
    }
  })();

  const handleRangeChange = (win: BullBearLookbackWindow) => {
    setLoading(true);
    handleSelectWindow(win);
  };

  const handleDateInputChange = (val: string) => {
    setLoading(true);
    handleSelectCalendarDate(val);
  };

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="p-5 rounded-xl qb-panel-elevated space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-50 flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-400 shrink-0" />
                {longOnlyMode
                  ? 'Long Goal Verification & Website Accuracy Proof'
                  : 'Bull / Bear Goal Verification & Website Accuracy Proof'}
              </h2>
              {longOnlyMode && (
                <span className="px-2 py-0.5 text-[11px] font-mono rounded border border-emerald-400/35 bg-emerald-500/10 text-emerald-300">
                  Short Signals OFF · Longs Only
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {longOnlyMode
                ? `Audits Binance & Bybit Long (Bullish) calls across 1-Day, 3-Day & 7-Day ranges · Updated ${formatTimestamp(report.generatedAt)}`
                : `Audits Binance & Bybit Bullish/Bearish calls across 1-Day, 3-Day & 7-Day ranges with live 1D/2D/3D exchange candle verification · Updated ${formatTimestamp(report.generatedAt)}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleSnapshotNow}
              disabled={snapshotting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-100 hover:bg-white/[0.08] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              title="Log current Bull/Bear Radar top picks right now to track their goals"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              <span>{snapshotting ? 'Logging...' : 'Snapshot Current Radar'}</span>
            </button>

            <button
              onClick={handleGradeNow}
              disabled={grading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
              title="Check live 15m/1h exchange candles for any active Bull/Bear calls that hit Goal or Stop"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${grading ? 'animate-spin' : ''}`} />
              <span>{grading ? 'Grading Live...' : 'Check & Grade Live Goals'}</span>
            </button>
          </div>
        </div>

        {/* Report Download Center: Short Report & Full Details Report */}
        {!canExportReports && (
          <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>
              Report Exports (Short &amp; Details PDF/CSV/MD/JSON) are currently locked by your Subscription Package or Admin settings.
            </span>
          </div>
        )}
        <div className={`grid grid-cols-1 xl:grid-cols-2 gap-3 ${!canExportReports ? 'opacity-60 pointer-events-none select-none' : ''}`}>
          {/* Short Report */}
          <div className="p-3 rounded-lg bg-[#070B12] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Short Report (Executive Summary)</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Quick KPIs, calibration bar, top coins accuracy snapshot & recent call outcomes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                onClick={() => handleDownloadShortReport('pdf')}
                disabled={downloadingFormat !== null}
                title="Download concise Short Report PDF (Executive Summary + Top Coins + Call Outcomes)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {downloadingFormat === 'short-pdf' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                <span>Short PDF</span>
              </button>
              <button
                onClick={() => handleDownloadShortReport('csv')}
                disabled={downloadingFormat !== null}
                title="Download Short Report CSV (Call Outcomes)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>CSV</span>
              </button>
              <button
                onClick={() => handleDownloadShortReport('md')}
                disabled={downloadingFormat !== null}
                title="Download Short Report Markdown (.md)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>.MD</span>
              </button>
              <button
                onClick={() => handleDownloadShortReport('json')}
                disabled={downloadingFormat !== null}
                title="Download Short Report JSON"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {/* Full Details Report */}
          <div className="p-3 rounded-lg bg-[#070B12] border border-emerald-500/20 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Details Report (All Coins & Full Predictions)</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                01 All Coins Goal Accuracy & Live Scorecard · 02 Market Predictions & Trade Plans · 03 Call Outcomes Ledger · 04 Coin Dossiers
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                onClick={() => handleDownloadDetailedReport('pdf')}
                disabled={downloadingFormat !== null}
                title="Download full Details Report PDF (01 Scorecard + 02 Market Predictions + 03 Call Outcomes Ledger + 04 Coin Dossiers)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {downloadingFormat === 'details-pdf' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                <span>{downloadingFormat === 'details-pdf' ? 'Compiling...' : 'Details PDF'}</span>
              </button>
              <button
                onClick={() => handleDownloadDetailedReport('csv')}
                disabled={downloadingFormat !== null}
                title="Download Details Report CSV (01 Scorecard + 02 Predictions Matrix + 03 Call Outcomes Ledger)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>CSV</span>
              </button>
              <button
                onClick={() => handleDownloadDetailedReport('md')}
                disabled={downloadingFormat !== null}
                title="Download Details Report Markdown (.md)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>.MD</span>
              </button>
              <button
                onClick={() => handleDownloadDetailedReport('json')}
                disabled={downloadingFormat !== null}
                title="Download Details Report JSON"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>JSON</span>
              </button>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
            {statusMessage}
          </div>
        )}

        {/* Date Range & Historical Cohort Filter Bar */}
        <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                <History className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Date Range:</span>
              </span>
              <div className="inline-flex items-center gap-0.5 p-1 bg-[#0B1019] border border-white/[0.1] rounded-lg text-xs">
                {(
                  [
                    ['last_1d', '1-Day'],
                    ['last_3d', '3-Day'],
                    ['last_7d', '7-Day'],
                    ['all', 'All History'],
                  ] as const
                ).map(([winKey, label]) => (
                  <button
                    key={winKey}
                    onClick={() => handleRangeChange(winKey)}
                    className={`px-3 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      lookbackWindow === winKey
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-slate-50 hover:bg-white/[0.05]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {loading && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-300">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Fetching timeframe...
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  ['today', 'Today'],
                  ['1d_ago', 'Yesterday'],
                  ['2d_ago', '2D Ago'],
                  ['3d_ago', '3D Ago'],
                ] as const
              ).map(([winKey, label]) => (
                <button
                  key={winKey}
                  onClick={() => handleRangeChange(winKey)}
                  className={`px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    lookbackWindow === winKey
                      ? 'bg-white/[0.14] text-slate-50 border-sky-400/50 font-semibold'
                      : 'bg-white/[0.03] text-slate-400 border-white/[0.08] hover:text-slate-100 hover:bg-white/[0.07]'
                  }`}
                >
                  {label}
                </button>
              ))}

              <div className="inline-flex items-center gap-1.5 pl-1.5 ml-1 border-l border-white/[0.08]">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => handleDateInputChange(e.target.value)}
                  aria-label="Filter by specific call date"
                  className="px-2 py-1 text-xs bg-[#0B1019] border border-white/[0.12] rounded-md text-slate-200 font-mono focus:outline-none focus:border-sky-400/60"
                />
                {lookbackWindow === 'date' && selectedDate && (
                  <button
                    onClick={() => handleRangeChange('all')}
                    className="px-2 py-1 text-[11px] rounded border border-white/[0.1] text-slate-400 hover:text-slate-100"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400 pt-1 border-t border-white/[0.05]">
            <span>
              Active Window: <strong className="text-sky-300">{activeRangeLabel}</strong> · {report.bySymbol.length} Binance/Bybit Coins · {s.totalCalls} Recorded Calls
            </span>
            <span>Feeds: Binance + Bybit Only</span>
          </div>

          {cohorts.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px bg-white/[0.06] rounded-md overflow-hidden border border-white/[0.06]">
              {cohorts.map((cohort) => {
                const targetWin = mapCohortWindowToLookback(cohort.window);
                const isSelected = lookbackWindow === targetWin;
                return (
                  <button
                    key={cohort.window}
                    onClick={() => handleRangeChange(isSelected ? 'all' : targetWin)}
                    className={`p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-sky-500/15 ring-1 ring-inset ring-sky-400/50'
                        : 'bg-[#090E18] hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-semibold text-slate-100 truncate">{cohort.label}</span>
                      <span className="font-mono text-slate-500 shrink-0">{cohort.dateLabel}</span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
                      <span className="text-sm font-bold text-emerald-400">
                        {cohort.goalHitRatePct != null ? `${cohort.goalHitRatePct}% HIT` : cohort.totalCalls > 0 ? `${cohort.pendingCalls} LIVE` : '0 CALLS'}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {cohort.totalCalls} calls
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-500">
                      {cohort.gradedCalls > 0
                        ? `Acc ${cohort.accuracyPct ?? '—'}% · ${cohort.goalHits} hit · ${cohort.missedOrStopCount} miss`
                        : cohort.pendingCalls > 0
                        ? `${cohort.pendingCalls} tracking live`
                        : 'No snapshots recorded'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Headline Accuracy Proof Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.07] text-xs">
          <div className="p-4 bg-[#080C14]">
            <div className="text-slate-400">Overall Accuracy</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-400">
              {s.overallAccuracyPct != null ? `${s.overallAccuracyPct}%` : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              {s.goalHitCount + s.dirCorrectCount} / {s.gradedCalls} graded
            </div>
          </div>

          <div className="p-4 bg-[#080C14]">
            <div className="text-slate-400">Goal Hit Rate (TP1)</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-bold text-sky-300">
              {s.goalHitRatePct != null ? `${s.goalHitRatePct}%` : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              {s.goalHitCount} hit target goal
            </div>
          </div>

          <div className="p-4 bg-[#080C14]">
            <div className="text-slate-400 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              Bullish Accuracy
            </div>
            <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-300">
              {s.bullishAccuracyPct != null ? `${s.bullishAccuracyPct}%` : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              Goal Hit: {s.bullishGoalHitRatePct ?? '—'}% ({s.bullishGraded})
            </div>
          </div>

          <div className="p-4 bg-[#080C14]">
            <div className="text-slate-400 flex items-center gap-1">
              <TrendingDown className={`w-3.5 h-3.5 ${longOnlyMode ? 'text-slate-500' : 'text-rose-400'}`} />
              {longOnlyMode ? 'Short / Bearish Calls' : 'Bearish Accuracy'}
            </div>
            {longOnlyMode ? (
              <>
                <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-500">
                  OFF
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                  Hidden (Longs-Only Mode)
                </div>
              </>
            ) : (
              <>
                <div className="mt-1 font-mono tabular-nums text-xl font-bold text-rose-300">
                  {s.bearishAccuracyPct != null ? `${s.bearishAccuracyPct}%` : '—'}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                  Goal Hit: {s.bearishGoalHitRatePct ?? '—'}% ({s.bearishGraded})
                </div>
              </>
            )}
          </div>

          <div className="p-4 bg-[#080C14]">
            <div className="text-slate-400">Avg Call Return</div>
            <div
              className={`mt-1 font-mono tabular-nums text-xl font-bold ${
                (s.avgDirectionalReturnPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {s.avgDirectionalReturnPct != null ? formatPct(s.avgDirectionalReturnPct) : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              Mean Err: {s.avgAbsErrorPct != null ? `${s.avgAbsErrorPct}%` : '—'}
            </div>
          </div>

          <div className="p-4 bg-[#080C14]">
            <div className="text-slate-400">Live Tracking</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-bold text-amber-300">
              {s.pendingCalls} Active
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              {s.stopHitCount} stop · {s.missedCount} missed
            </div>
          </div>
        </div>

        {/* 1-3 Day Cumulative Goal Hit Strip */}
        {followUp && followUp.evaluatedCalls > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.07] text-xs">
            <div className="px-4 py-2.5 bg-[#070B12] flex items-center justify-between gap-2">
              <span className="text-slate-400">Goal Hit Within 1 Day (1D)</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-300">
                {followUp.day1GoalHitRatePct != null ? `${followUp.day1GoalHitRatePct}%` : '—'}
              </span>
            </div>
            <div className="px-4 py-2.5 bg-[#070B12] flex items-center justify-between gap-2">
              <span className="text-slate-400">Cumulative Hit Within 2 Days (2D)</span>
              <span className="font-mono tabular-nums font-semibold text-sky-300">
                {followUp.day2GoalHitRatePct != null ? `${followUp.day2GoalHitRatePct}%` : '—'}
              </span>
            </div>
            <div className="px-4 py-2.5 bg-[#070B12] flex items-center justify-between gap-2">
              <span className="text-slate-400">Cumulative Hit Within 3 Days (3D)</span>
              <span className="font-mono tabular-nums font-semibold text-indigo-300">
                {followUp.day3GoalHitRatePct != null ? `${followUp.day3GoalHitRatePct}%` : '—'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Live Active Bull/Bear Radar Calls Progress */}
      {pendingCalls.length > 0 && (
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Active Bull / Bear Calls Moving Live Toward Goal ({pendingCalls.length})
              </h3>
              <p className="text-xs text-slate-400">
                Live Binance/Bybit spot price vs entry & target goal — tracks 1D, 2D & 3D candle checkpoints and marks Goal Hit as soon as TP1 is touched
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-white/[0.06]">
            {pendingCalls.map((c) => {
              const isBull = c.direction === 'bullish';
              const prog = c.progressToGoalPct ?? 0;
              const barPct = Math.max(0, Math.min(100, prog));
              return (
                <div key={c.id} className="p-4 bg-[#0B1019] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => onSelectCoin(c.symbol)}
                      className="flex items-center gap-2 text-left hover:text-sky-300 transition-colors"
                    >
                      <span className="font-semibold text-sm text-slate-50">{c.symbol}/USDT</span>
                      <span
                        className={`inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold ${
                          isBull ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isBull ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {isBull ? 'BULLISH' : 'BEARISH'}
                      </span>
                    </button>
                    <span className="font-mono tabular-nums text-[11px] text-slate-300">
                      {c.probabilityScore}% prob · {c.horizon} ·{' '}
                      <span className="text-sky-300">{formatAgeLabel(c.ageDays)}</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                    <div>
                      <div className="text-slate-500">Entry</div>
                      <div className="text-slate-200">{formatPrice(c.entryPrice)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Live Now</div>
                      <div className="text-sky-300 font-semibold">
                        {formatPrice(c.livePrice ?? c.entryPrice)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-500">Goal (TP1)</div>
                      <div className={isBull ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                        {formatPrice(c.goalPrice)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">Progress to Goal</span>
                      <span className={prog >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {prog >= 0 ? `${prog}%` : `${prog}% (drawdown)`}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          prog >= 80 ? 'bg-emerald-400' : prog >= 0 ? 'bg-sky-400' : 'bg-rose-400'
                        }`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>

                  {c.multiDayCheckpoints && c.multiDayCheckpoints.length > 0 && (
                    <div className="pt-1 border-t border-white/[0.05] flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-500">1D–3D Goal Trail</span>
                      {renderCheckpointTrail(c.multiDayCheckpoints)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Verified Previous Calls Table */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Direction Segmented Control */}
            {!longOnlyMode ? (
              <div className="flex items-center gap-0.5 p-1 bg-[#06090F] border border-white/[0.08] rounded-lg text-xs">
                {([
                  ['all', 'All Calls'],
                  ['bullish', 'Bullish'],
                  ['bearish', 'Bearish'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setDirectionFilter(key)}
                    className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      directionFilter === key
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="px-2.5 py-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-xs font-mono text-emerald-300 whitespace-nowrap shrink-0">
                Long (Bullish) Calls Only
              </span>
            )}

            {/* Outcome Filter */}
            <div className="flex items-center gap-0.5 p-1 bg-[#06090F] border border-white/[0.08] rounded-lg text-xs">
              {([
                ['all', 'All Outcomes'],
                ['goal_only', 'Goal Hit'],
                ['hits', 'Accurate'],
                ['missed', 'Stop / Missed'],
                ['pending', 'Live'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === key
                      ? 'bg-white/[0.12] text-slate-50 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Horizon Filter */}
            <select
              value={horizonFilter}
              onChange={(e) => {
                setLoading(true);
                setHorizonFilter(e.target.value as HorizonFilter);
              }}
              aria-label="Filter call horizon"
              className="px-2.5 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200"
            >
              <option value="all">All Horizons</option>
              <option value="24h">24h (1D)</option>
              <option value="3d">3d (3D)</option>
              <option value="intraday">Intraday (15m–12h)</option>
              <option value="swing">Swing (3d–30d)</option>
            </select>

            {/* Source Filter */}
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
              aria-label="Filter signal source"
              className="px-2.5 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200"
            >
              <option value="all">All Sources</option>
              <option value="radar">Bull/Bear Radar</option>
              <option value="forecast">ML Horizon Engine</option>
            </select>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter ticker (e.g. BTC)..."
              aria-label="Filter ticker"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
            />
          </div>
        </div>

        {filteredCalls.length === 0 ? (
          <div className="p-10 text-center space-y-3 text-xs text-slate-400">
            <div>No recorded calls match the selected day window or filter.</div>
            <div className="flex items-center justify-center gap-2">
              {lookbackWindow !== 'all' && (
                <button
                  onClick={() => handleRangeChange('all')}
                  className="px-3.5 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] transition-colors"
                >
                  Show All History
                </button>
              )}
              <button
                onClick={handleSnapshotNow}
                disabled={snapshotting}
                className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400 transition-colors"
              >
                Snapshot Current Bull/Bear Radar
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Called At</th>
                  <th className="py-2.5 px-4">Asset</th>
                  <th className="py-2.5 px-4">Call</th>
                  <th className="py-2.5 px-4">Horizon</th>
                  <th className="py-2.5 px-4 text-right">Entry Spot</th>
                  <th className="py-2.5 px-4 text-right">Goal (TP1)</th>
                  <th className="py-2.5 px-4 text-right">Stop-Loss</th>
                  <th className="py-2.5 px-4 text-right">Actual / Live</th>
                  <th className="py-2.5 px-4 text-right">Call Return</th>
                  <th className="py-2.5 px-4">1D / 2D / 3D Goal Trail</th>
                  <th className="py-2.5 px-4 text-right">Goal Hit Status</th>
                  <th className="py-2.5 px-4 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {filteredCalls.slice(0, 120).map((c) => {
                  const isBull = c.direction === 'bullish';
                  const actualOrLive = c.settledPrice ?? c.livePrice ?? c.entryPrice;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelectCoin(c.symbol)}
                      className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] cursor-pointer transition-colors duration-150"
                    >
                      <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap font-sans">
                        <div className="flex items-center gap-1.5">
                          <span>
                            {new Date(c.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })} · {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-[10px] font-mono text-sky-300">
                            {formatAgeLabel(c.ageDays)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {c.source === 'radar' ? 'Bull/Bear Radar' : 'ML Engine'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-sans font-semibold text-slate-100 whitespace-nowrap">
                        {c.symbol}/USDT
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isBull ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isBull ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                          {isBull ? 'BULL' : 'BEAR'} · {c.probabilityScore}%
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-sky-300">{c.horizon}</td>
                      <td className="py-2.5 px-4 text-right text-slate-300">{formatPrice(c.entryPrice)}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          isBull ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {formatPrice(c.goalPrice)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-400">{formatPrice(c.stopLossPrice)}</td>
                      <td className="py-2.5 px-4 text-right text-slate-100 font-semibold">
                        {formatPrice(actualOrLive)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          c.status === 'PENDING'
                            ? 'text-amber-300'
                            : (c.returnPct ?? 0) >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                        }`}
                      >
                        {c.status === 'PENDING' ? (
                          <div>
                            <div>Pending</div>
                            <div className="text-[10px] font-normal text-slate-400">
                              {c.progressToGoalPct != null ? `${c.progressToGoalPct}% done` : 'Active'}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div>{c.returnPct != null ? formatPct(c.returnPct) : '—'}</div>
                            <div className="text-[10px] font-normal text-slate-500">
                              {c.status === 'STRETCH_GOAL_HIT'
                                ? 'Locked @ TP2'
                                : c.status === 'GOAL_HIT'
                                  ? 'Locked @ TP1'
                                  : c.status === 'STOP_HIT'
                                    ? 'Locked @ SL'
                                    : 'Settled'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {renderCheckpointTrail(c.multiDayCheckpoints)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap font-sans">
                        {renderStatusBadge(c.status)}
                      </td>
                      <td
                        className="py-2.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const isTargetHit =
                              c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT';
                            setShareCallCard({
                              mode: 'accuracy',
                              cardKind: isTargetHit
                                ? 'tp_achievement'
                                : c.status === 'PENDING'
                                  ? 'initial_announcement'
                                  : 'accuracy_proof',
                              symbol: c.symbol,
                              assetClass: 'crypto',
                              side: isBull ? 'LONG' : 'SHORT',
                              entryPrice: c.entryPrice,
                              tp1: c.goalPrice,
                              tp2: c.stretchGoalPrice,
                              stopLoss: c.stopLossPrice,
                              settledPrice: c.status === 'PENDING' ? null : (c.settledPrice ?? actualOrLive),
                              marketPrice: actualOrLive,
                              returnPct: c.status === 'PENDING' ? null : (c.returnPct ?? null),
                              progressToGoalPct: c.progressToGoalPct,
                              horizon: c.horizon,
                              status: c.status.replace(/_/g, ' '),
                              announcementRef: c.announcementRef,
                              announcedAt: c.createdAt,
                              achievedAt: c.achievedAt,
                              sparkline: sparklineBySymbol.get(c.symbol.toUpperCase()),
                            });
                          }}
                          title="Generate Shareable PNG Card"
                          aria-label={`Share ${c.symbol} card`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-400/35 bg-sky-500/10 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>
                            {c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT'
                              ? 'TP Card'
                              : c.status === 'PENDING'
                                ? 'Chart'
                                : 'Proof'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 7-Day Date-Based One-Line Prediction Tabulation Sheet */}
      <DailyPredictionMatrixCard
        assetClass="crypto"
        longOnlyMode={longOnlyMode}
        canExportReports={canExportReports}
        onSelectSymbol={onSelectCoin}
        refreshTrigger={report?.generatedAt}
      />

      {/* Per-Asset & Per-Horizon Accuracy Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Accuracy by Coin ({report.bySymbol.length})
              </h3>
              <p className="text-xs text-slate-400">
                Historical goal accuracy & TP1 hit rates for {activeRangeLabel}
              </p>
            </div>
            <span className="text-[11px] font-mono text-sky-300">{activeRangeLabel}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Asset</th>
                  <th className="py-2.5 px-4 text-right">Graded</th>
                  <th className="py-2.5 px-4 text-right">Goal Hit %</th>
                  <th className="py-2.5 px-4 text-right">Accuracy %</th>
                  <th className="py-2.5 px-4 text-right">Avg Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {report.bySymbol.map((row) => (
                  <tr
                    key={row.symbol}
                    onClick={() => onSelectCoin(row.symbol)}
                    className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] cursor-pointer transition-colors duration-150"
                  >
                    <td className="py-2.5 px-4 font-sans font-semibold text-slate-100">{row.symbol}/USDT</td>
                    <td className="py-2.5 px-4 text-right text-slate-300">
                      {row.gradedCalls} / {row.totalCalls}
                    </td>
                    <td className="py-2.5 px-4 text-right text-sky-300">
                      {row.goalHitRatePct != null ? `${row.goalHitRatePct}%` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-emerald-400 font-semibold">
                      {row.accuracyPct != null ? `${row.accuracyPct}%` : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right ${
                        (row.avgReturnPct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {row.avgReturnPct != null ? formatPct(row.avgReturnPct) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07]">
            <h3 className="text-sm font-semibold text-slate-100">Accuracy by Time Horizon</h3>
            <p className="text-xs text-slate-400">
              Empirical hit rate and mean price error across short-term & swing timeframes
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Horizon</th>
                  <th className="py-2.5 px-4 text-right">Graded Calls</th>
                  <th className="py-2.5 px-4 text-right">Goal Hit %</th>
                  <th className="py-2.5 px-4 text-right">Accuracy %</th>
                  <th className="py-2.5 px-4 text-right">Mean Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {report.byHorizon.map((row) => (
                  <tr key={row.horizon} className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150">
                    <td className="py-2.5 px-4 font-semibold text-sky-300">{row.horizon}</td>
                    <td className="py-2.5 px-4 text-right text-slate-300">{row.gradedCalls}</td>
                    <td className="py-2.5 px-4 text-right text-sky-300">
                      {row.goalHitRatePct != null ? `${row.goalHitRatePct}%` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-emerald-400 font-semibold">
                      {row.accuracyPct != null ? `${row.accuracyPct}%` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-300">
                      {row.avgAbsErrorPct != null ? `${row.avgAbsErrorPct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ShareTradeCardModal
        isOpen={Boolean(shareCallCard)}
        onClose={() => setShareCallCard(null)}
        data={shareCallCard}
      />
    </div>
  );
}
