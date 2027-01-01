import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Brain,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode,
  FileSpreadsheet,
  FileText,
  Flame,
  Info,
  RefreshCw,
  Search,
  ShieldAlert,
  Target,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type {
  ForecastDayHorizon,
  GainerForecastCandidate,
  GainerForecastResponse,
  GainerForecastRiskTier,
  GainerForecastSortBy,
} from '../types/gainerForecast.ts';
import {
  downloadForecast7dCsv,
  downloadForecast7dDocx,
  downloadForecast7dJson,
  downloadForecast7dPdf,
  downloadForecast7dXlsx,
} from '../utils/gainerForecastExport.ts';

interface Props {
  onOpenCoin?: (symbol: string) => void;
  onOpenBuyerScanner?: () => void;
}

const DAY_PILLS: Array<ForecastDayHorizon | 'all'> = ['all', 1, 2, 3, 4, 5, 6, 7];

function fmtPrice(val: number | null | undefined): string {
  if (!val || !Number.isFinite(val)) return '—';
  if (val >= 1000) return `$${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (val >= 1) return `$${val.toFixed(4)}`;
  if (val >= 0.001) return `$${val.toFixed(6)}`;
  return `$${val.toExponential(3)}`;
}

function fmtUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function riskBadgeClass(tier: GainerForecastRiskTier): string {
  if (tier === 'low') return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  if (tier === 'moderate') return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
  if (tier === 'elevated') return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
}

export const Next7DaysTopGainersView: React.FC<Props> = ({
  onOpenCoin,
  onOpenBuyerScanner,
}) => {
  const { getToken } = useAuth();
  const [selectedDay, setSelectedDay] = useState<ForecastDayHorizon | 'all'>('all');
  const [minConfidence, setMinConfidence] = useState<number>(0);
  const [riskFilter, setRiskFilter] = useState<GainerForecastRiskTier | 'all'>('all');
  const [sortBy, setSortBy] = useState<GainerForecastSortBy>('projected_gain');
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');

  const [data, setData] = useState<GainerForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);

  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (!exportMenuRef.current?.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [exportOpen]);

  const loadForecast = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) throw new Error('Please sign in to run Next 1–7 Days predictions.');
        const qs = new URLSearchParams({
          day: String(selectedDay),
          minConfidence: String(minConfidence),
          riskFilter,
          sortBy,
        });
        if (activeQuery.trim()) qs.set('q', activeQuery.trim());
        if (forceRefresh) qs.set('refresh', 'true');

        const res = await siteFetch(`/api/gainers/forecast-7d?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json().catch(() => ({}))) as Partial<GainerForecastResponse> & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || `Prediction scan failed (${res.status})`);
        const payload = json as GainerForecastResponse;
        setData(payload);
        if (payload.items.length > 0) {
          setSelectedSymbol((prev) =>
            prev && payload.items.some((i) => i.symbol === prev) ? prev : payload.items[0].symbol
          );
        } else {
          setSelectedSymbol(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to generate 1–7D forecast.');
      } finally {
        setLoading(false);
      }
    },
    [getToken, selectedDay, minConfidence, riskFilter, sortBy, activeQuery]
  );

  useEffect(() => {
    void loadForecast(false);
  }, [loadForecast]);

  const activeCoin: GainerForecastCandidate | null = useMemo(() => {
    if (!data || data.items.length === 0) return null;
    return data.items.find((i) => i.symbol === selectedSymbol) ?? data.items[0];
  }, [data, selectedSymbol]);

  const activeProj = useMemo(() => {
    if (!activeCoin) return null;
    return selectedDay === 'all' ? activeCoin.days[activeCoin.peakDay] : activeCoin.days[selectedDay];
  }, [activeCoin, selectedDay]);

  const chartData = useMemo(() => {
    if (!activeCoin) return [];
    return [
      {
        label: 'Now',
        expectedPct: 0,
        upperPct: 0,
        lowerPct: 0,
        price: activeCoin.currentPrice,
      },
      ...activeCoin.dayList.map((d) => ({
        label: d.shortLabel,
        expectedPct: d.expectedGainPct,
        upperPct: d.upsideStretchPct,
        lowerPct: d.downsideRiskPct,
        price: d.predictedPrice,
      })),
    ];
  }, [activeCoin]);

  const handleExport = async (format: 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json') => {
    if (!data || data.items.length === 0) return;
    setExportOpen(false);
    setExportBusy(format);
    try {
      if (format === 'pdf') downloadForecast7dPdf(data);
      else if (format === 'xlsx') await downloadForecast7dXlsx(data);
      else if (format === 'docx') downloadForecast7dDocx(data);
      else if (format === 'csv') downloadForecast7dCsv(data);
      else downloadForecast7dJson(data);
      const msg = `1–7D Forecast ${format.toUpperCase()} downloaded.`;
      setExportNotice(msg);
      window.setTimeout(() => setExportNotice((cur) => (cur === msg ? null : cur)), 2800);
    } catch (err) {
      const msg = err instanceof Error ? `Export failed: ${err.message}` : 'Export failed.';
      setExportNotice(msg);
    } finally {
      setExportBusy(null);
    }
  };

  const stepDay = (delta: -1 | 1) => {
    setSelectedDay((cur) => {
      if (cur === 'all') return delta > 0 ? 1 : 7;
      const next = cur + delta;
      if (next < 1) return 'all';
      if (next > 7) return 'all';
      return next as ForecastDayHorizon;
    });
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0" />
              Next 1–7 Days Top Gainers Prediction Engine
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-4xl">
              Ranks which coins are projected to lead over the next <strong>1, 2, 3, 4, 5, 6, and 7 days</strong> and by what expected percentage, combining our live quantitative &amp; ML ensemble (calibrated drift, PatchTST / TFT / BiLSTM / BSTS, HMM regime, VPIN breakout toxicity, SMC structure, MTF confluence, derivatives flow, backtest accuracy, and 30D graded ledger feedback). Setups with expected gain ≤ +0.20% are automatically excluded for exchange fees.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exportNotice && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                {exportNotice}
              </span>
            )}
            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                disabled={!data || data.items.length === 0 || Boolean(exportBusy)}
                onClick={() => setExportOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold transition-colors shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                {exportBusy ? 'Exporting...' : 'Download Report'}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1320] shadow-xl py-1.5 z-40">
                  <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-500 border-b border-slate-100 dark:border-white/[0.06] mb-1">
                    1–7D Forecast Report
                  </div>
                  {[
                    { key: 'pdf' as const, label: 'PDF Report', sub: 'Landscape matrix + KPIs', icon: FileText },
                    { key: 'xlsx' as const, label: 'Excel Workbook', sub: '3-sheet .xlsx dataset', icon: FileSpreadsheet },
                    { key: 'docx' as const, label: 'Word Document', sub: '.docx executive brief', icon: FileText },
                    { key: 'csv' as const, label: 'CSV Spreadsheet', sub: 'Formula-safe export', icon: FileSpreadsheet },
                    { key: 'json' as const, label: 'JSON Data', sub: 'Full model payload', icon: FileCode },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => void handleExport(opt.key)}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                      >
                        <Icon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <div>
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-100">{opt.label}</div>
                          <div className="text-[10px] text-slate-500">{opt.sub}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {onOpenBuyerScanner && (
              <button
                type="button"
                onClick={onOpenBuyerScanner}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-700 dark:text-sky-300 transition-colors"
              >
                <Wallet className="w-3.5 h-3.5" />
                Live Buyer Wallets
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadForecast(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Re-Run Models
            </button>
          </div>
        </div>

        {/* Day Selector + Filter Bar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
              Horizon:
            </span>
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] p-0.5">
              <button
                type="button"
                onClick={() => stepDay(-1)}
                className="p-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.08]"
                title="Previous day"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              {DAY_PILLS.map((d) => (
                <button
                  key={String(d)}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold transition-colors ${
                    selectedDay === d
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {d === 'all' ? '1–7D' : `D${d}`}
                </button>
              ))}
              <button
                type="button"
                onClick={() => stepDay(1)}
                className="p-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.08]"
                title="Next day"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setActiveQuery(searchInput.trim());
              }}
              className="relative"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setActiveQuery('');
                }}
                placeholder="Filter symbol..."
                className="w-36 sm:w-44 pl-8 pr-6 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setActiveQuery('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </form>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as GainerForecastSortBy)}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              <option value="projected_gain">Sort: Highest Projected %</option>
              <option value="composite">Sort: Composite Score</option>
              <option value="probability">Sort: Bullish Probability</option>
              <option value="accuracy">Sort: Model Accuracy</option>
              <option value="volume">Sort: 24H Volume</option>
            </select>

            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value as GainerForecastRiskTier | 'all')}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Risk Tiers</option>
              <option value="low">Low Risk</option>
              <option value="moderate">Moderate Risk</option>
              <option value="elevated">Elevated Risk</option>
              <option value="high">High Risk</option>
            </select>

            <select
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              <option value={0}>Any Confidence</option>
              <option value={50}>≥ 50% Conf</option>
              <option value={60}>≥ 60% Conf</option>
              <option value={70}>≥ 70% Conf</option>
            </select>
          </div>
        </div>
      </div>

      {/* Day 1–7 Projected Leaders Strip */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {data.dayLeaders.map((dl) => {
            const active = selectedDay === dl.day;
            return (
              <button
                key={dl.day}
                type="button"
                onClick={() => {
                  setSelectedDay(dl.day);
                  if (dl.topSymbol && dl.topSymbol !== '—') setSelectedSymbol(dl.topSymbol);
                }}
                className={`text-left rounded-xl border p-3 transition-colors ${
                  active
                    ? 'border-emerald-400/70 bg-emerald-500/10'
                    : 'border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] hover:border-emerald-400/40'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-500">
                  <span>Day {dl.day}</span>
                  <span>{dl.day === 1 || dl.day === 3 || dl.day === 7 ? 'DIRECT' : 'BLEND'}</span>
                </div>
                <div className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 mt-1">
                  {dl.topSymbol}
                </div>
                <div
                  className={`text-xs font-mono font-bold tabular-nums ${
                    dl.expectedGainPct >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {fmtPct(dl.expectedGainPct)}
                </div>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                  {dl.bullishProb.toFixed(0)}% bull · {dl.confidence.toFixed(0)}% conf
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              #1 Projected Leader ({selectedDay === 'all' ? `D${data.summary.topDay}` : `D${selectedDay}`})
            </div>
            <div className="text-lg font-display font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {data.summary.topSymbol} {fmtPct(data.summary.topGainPct)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              From {data.deepAnalyzedCount} deep-analyzed coins
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Avg Projected Gain
            </div>
            <div className="text-lg font-mono font-bold text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
              {fmtPct(data.summary.avgProjectedGainPct)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.qualifiedCount} qualified (&gt; +0.20% fee floor)
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Avg Bullish Probability
            </div>
            <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              {data.summary.avgBullishProbPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.highConvictionCount} high-conviction setups
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Universe / Fee-Filtered
            </div>
            <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              {data.totalUniverseScanned} / -{data.excludedLowEdgeCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.modelsUsed.length} model layers ensembled
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-emerald-500 mx-auto" />
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Running multi-horizon quantitative &amp; ML ensemble across top market setups...
          </div>
          <div className="text-xs text-slate-500">
            Evaluating calibrated 24h, 3D, and 7D forecasts, HMM regimes, VPIN, SMC, derivatives &amp; backtest accuracy.
          </div>
        </div>
      )}

      {/* Main Split: Ranked 1-7D Table + Detail Inspector */}
      {data && data.items.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: Ranked Matrix Table */}
          <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-emerald-500" />
                Projected Gain % Matrix ({data.items.length} Qualified Coins)
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                Click any row for full model breakdown
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-100/80 dark:bg-white/[0.03] text-[10px] font-mono uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-white/[0.07]">
                  <tr>
                    <th className="py-2.5 px-3 text-left">Coin</th>
                    <th className="py-2.5 px-2 text-right">D1</th>
                    <th className="py-2.5 px-2 text-right">D2</th>
                    <th className="py-2.5 px-2 text-right">D3</th>
                    <th className="py-2.5 px-2 text-right">D4</th>
                    <th className="py-2.5 px-2 text-right">D5</th>
                    <th className="py-2.5 px-2 text-right">D6</th>
                    <th className="py-2.5 px-2 text-right">D7</th>
                    <th className="py-2.5 px-2 text-right">Prob</th>
                    <th className="py-2.5 px-3 text-center">Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {data.items.map((c) => {
                    const isSel = activeCoin?.symbol === c.symbol;
                    const rowRef = selectedDay === 'all' ? c.days[c.peakDay] : c.days[selectedDay];
                    return (
                      <tr
                        key={c.symbol}
                        onClick={() => setSelectedSymbol(c.symbol)}
                        className={`cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-emerald-500/10'
                            : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {c.imageUrl ? (
                              <img
                                src={c.imageUrl}
                                alt={c.symbol}
                                className="w-5 h-5 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[10px] font-bold shrink-0">
                                {c.symbol.slice(0, 1)}
                              </div>
                            )}
                            <div>
                              <div className="font-bold text-slate-900 dark:text-slate-100">
                                {c.symbol}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500">
                                {fmtPrice(c.currentPrice)}
                              </div>
                            </div>
                          </div>
                        </td>
                        {([1, 2, 3, 4, 5, 6, 7] as ForecastDayHorizon[]).map((d) => {
                          const v = c.days[d].expectedGainPct;
                          const isPeak = c.peakDay === d || selectedDay === d;
                          return (
                            <td
                              key={d}
                              className={`py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${
                                v >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              } ${isPeak ? 'font-bold bg-emerald-500/[0.06]' : ''}`}
                            >
                              {v > 0 ? '+' : ''}
                              {v.toFixed(1)}%
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {rowRef.bullishProb.toFixed(0)}%
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase ${riskBadgeClass(
                              c.riskTier
                            )}`}
                          >
                            {c.riskTier}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Selected Coin Deep Forecast Inspector */}
          {activeCoin && activeProj && (
            <div className="xl:col-span-5 space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50">
                        {activeCoin.symbol} · {activeCoin.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${riskBadgeClass(
                          activeCoin.riskTier
                        )}`}
                      >
                        {activeCoin.riskTier} risk
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Score {activeCoin.compositeScore}/99 · {activeCoin.signalLabel} · {activeCoin.mtfLabel}
                    </div>
                  </div>
                  {onOpenCoin && (
                    <button
                      type="button"
                      onClick={() => onOpenCoin(activeCoin.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/35 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/25"
                    >
                      Deep Chart
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Key Target Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">
                      {activeProj.label} Target
                    </div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                      {fmtPct(activeProj.expectedGainPct)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {fmtPrice(activeProj.predictedPrice)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">
                      Bull / Bear Band
                    </div>
                    <div className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400 mt-0.5 tabular-nums">
                      {fmtPct(activeProj.upsideStretchPct)} / {fmtPct(activeProj.downsideRiskPct)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      Conf {activeProj.confidence.toFixed(0)}%
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">
                      Stop-Loss / R:R
                    </div>
                    <div className="text-xs font-mono font-bold text-rose-600 dark:text-rose-400 mt-0.5 tabular-nums">
                      {fmtPct(activeCoin.stopLossPct)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {fmtPrice(activeCoin.stopLossPrice)}
                      {activeCoin.rewardToRisk ? ` · ${activeCoin.rewardToRisk}:1` : ''}
                    </div>
                  </div>
                </div>

                {/* Day 1-7 Trajectory Fan Chart */}
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData}>
                      <defs>
                        <linearGradient id="fcBandGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10b981" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fill: '#64748b', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={42}
                        tickFormatter={(v) => `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(0)}%`}
                      />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#0A101A',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                        formatter={(val: unknown, name: unknown) => [
                          `${Number(val) > 0 ? '+' : ''}${Number(val).toFixed(2)}%`,
                          name === 'expectedPct'
                            ? 'Expected Gain'
                            : name === 'upperPct'
                            ? 'Bullish Stretch'
                            : 'Downside Floor',
                        ]}
                      />
                      <Area type="monotone" dataKey="upperPct" stroke="#38bdf8" strokeWidth={1} strokeDasharray="3 3" fill="url(#fcBandGrad)" />
                      <Line type="monotone" dataKey="expectedPct" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="lowerPct" stroke="#f43f5e" strokeWidth={1} strokeDasharray="3 3" dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {/* Model Evidence */}
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/[0.07]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Brain className="w-4 h-4 text-emerald-500" />
                    Why Our Models Rank {activeCoin.symbol} To Lead
                  </div>
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {activeCoin.whyLeadHeadline}
                  </p>
                  <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300 list-disc pl-4">
                    {activeCoin.whyLeadBullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeCoin.modelTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-[10px] font-mono text-slate-600 dark:text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Accuracy + Derivatives Mini Stats */}
                <div className="grid grid-cols-3 gap-2 text-[11px] pt-2 border-t border-slate-200 dark:border-white/[0.07]">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-500">Backtest Acc</div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {activeCoin.backtestWinRatePct !== null ? `${activeCoin.backtestWinRatePct.toFixed(1)}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-500">30D Live Win</div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {activeCoin.dbRecentWinRatePct !== null
                        ? `${activeCoin.dbRecentWinRatePct.toFixed(1)}% (${activeCoin.dbRecentCalls})`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-500">24H Volume</div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {fmtUsd(activeCoin.volume24hUsd)}
                    </div>
                  </div>
                </div>

                {activeCoin.riskFlags.length > 0 && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 space-y-1">
                    <div className="text-[10px] font-mono uppercase font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Risk Flags
                    </div>
                    {activeCoin.riskFlags.map((rf, i) => (
                      <div key={i} className="text-[11px] text-rose-700 dark:text-rose-200">
                        • {rf}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {data && data.items.length === 0 && !loading && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-8 text-center text-xs text-slate-500">
          No coins matched your current Day / Confidence / Risk filters above the +0.20% exchange-fee threshold. Try lowering Min Confidence or switching to the full 1–7D view.
        </div>
      )}

      {/* Methodology Transparency Footer */}
      {data && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3.5 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-400">
          <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-emerald-500" />
              Ensemble Methodology &amp; Fee Rule
            </div>
            <p>{data.methodologyNote}</p>
          </div>
        </div>
      )}
    </div>
  );
};
