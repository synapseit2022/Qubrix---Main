import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  Clock,
  Globe2,
  RefreshCw,
  Search,
  Star,
  TrendingUp,
} from 'lucide-react';
import {
  StockAssetSummary,
  StockMarketOverview,
} from '../types/quant.ts';
import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  getSignalStyles,
} from '../utils/format.ts';
import { getDisplaySignal } from '../utils/signalMode.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { CatalystCalendarBanner } from './CatalystCalendarBanner.tsx';

interface StockExplorerViewProps {
  overview: StockMarketOverview | null;
  summaries: StockAssetSummary[];
  loading: boolean;
  longOnlyMode?: boolean;
  watchlistSymbols: Set<string>;
  activeAlertSymbols?: Set<string>;
  onRefresh: () => void;
  onSelectStock: (symbol: string) => void;
  onToggleWatchlist: (symbol: string, pair: string, exchange: string, assetClass?: 'crypto' | 'stock') => void;
  onOpenAlertModal?: (symbol?: string, tab?: 'configure' | 'manage', assetClass?: 'crypto' | 'stock') => void;
}

type SortKey =
  | 'marketCap'
  | 'currentPrice'
  | 'change1dPct'
  | 'change5dPct'
  | 'relativeVolume'
  | 'rsi14'
  | 'forecast24h'
  | 'signalScore';

type QuickFilter =
  | 'ALL'
  | 'TECH'
  | 'SEMIS'
  | 'FINANCE'
  | 'HEALTH'
  | 'ENERGY_DEFENSE'
  | 'CONSUMER'
  | 'ETFS'
  | 'EARNINGS_SOON'
  | 'HIGH_RVOL'
  | 'GAP_MOVERS'
  | 'HIGH_SHORT';

function MiniSparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (!data || data.length < 2) {
    return <span className="text-slate-600 text-xs font-mono">—</span>;
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const w = 72;
  const h = 24;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} className="overflow-visible shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke={positive ? '#10B981' : '#F43F5E'}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function StockExplorerView({
  overview,
  summaries,
  loading,
  longOnlyMode = false,
  watchlistSymbols,
  activeAlertSymbols = new Set(),
  onRefresh,
  onSelectStock,
  onToggleWatchlist,
  onOpenAlertModal,
}: StockExplorerViewProps) {
  const { getToken } = useAuth();
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('ALL');
  const [selectedSectorEtf, setSelectedSectorEtf] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('marketCap');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [globalResults, setGlobalResults] = useState<
    Array<{ symbol: string; name: string; exchange: string; type: string }>
  >([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);

  // Debounced live Yahoo Finance ticker search for ANY global stock / ETF
  useEffect(() => {
    const q = search.trim();
    if (q.length < 1) {
      setGlobalResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSearchingGlobal(true);
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/stocks/search?q=${encodeURIComponent(q)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: ctrl.signal,
        });
        if (res.ok) {
          const json = await res.json();
          if (!ctrl.signal.aborted) {
            setGlobalResults(Array.isArray(json.results) ? json.results.slice(0, 8) : []);
          }
        }
      } catch {
        // ignore abort/network error
      } finally {
        if (!ctrl.signal.aborted) setSearchingGlobal(false);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [search, getToken]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 text-slate-600" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-sky-400" />
    ) : (
      <ArrowUp className="w-3 h-3 text-sky-400" />
    );
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries
      .filter((s) => {
        if (q) {
          const match =
            s.symbol.toLowerCase().includes(q) ||
            s.name.toLowerCase().includes(q) ||
            s.sector.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (selectedSectorEtf && s.sectorEtf !== selectedSectorEtf) return false;
        switch (quickFilter) {
          case 'TECH':
            return s.sector === 'Technology';
          case 'SEMIS':
            return s.sector === 'Semiconductors' || s.sectorEtf === 'SMH';
          case 'FINANCE':
            return s.sector === 'Financials' || s.sector === 'Digital Finance';
          case 'HEALTH':
            return s.sector === 'Healthcare';
          case 'ENERGY_DEFENSE':
            return s.sector === 'Energy' || s.sector === 'Industrials & Defense';
          case 'CONSUMER':
            return s.sector === 'Consumer Cyclical' || s.sector === 'Consumer Defensive';
          case 'ETFS':
            return s.instrumentType === 'ETF';
          case 'EARNINGS_SOON':
            return s.daysToEarnings != null && s.daysToEarnings >= 0 && s.daysToEarnings <= 7;
          case 'HIGH_RVOL':
            return (s.relativeVolume ?? 0) >= 1.4;
          case 'GAP_MOVERS':
            return Math.abs(s.overnightGapPct ?? 0) >= 1.2;
          case 'HIGH_SHORT':
            return (s.shortFloatPct ?? 0) >= 8;
          default:
            return true;
        }
      })
      .sort((a, b) => {
        const mult = sortDir === 'desc' ? -1 : 1;
        let av = 0;
        let bv = 0;
        switch (sortKey) {
          case 'marketCap':
            av = a.marketCap ?? 0;
            bv = b.marketCap ?? 0;
            break;
          case 'currentPrice':
            av = a.currentPrice;
            bv = b.currentPrice;
            break;
          case 'change1dPct':
            av = a.change1dPct;
            bv = b.change1dPct;
            break;
          case 'change5dPct':
            av = a.change5dPct ?? 0;
            bv = b.change5dPct ?? 0;
            break;
          case 'relativeVolume':
            av = a.relativeVolume ?? 0;
            bv = b.relativeVolume ?? 0;
            break;
          case 'rsi14':
            av = a.rsi14 ?? 50;
            bv = b.rsi14 ?? 50;
            break;
          case 'forecast24h':
            av = a.forecast24h?.expectedChangePct ?? 0;
            bv = b.forecast24h?.expectedChangePct ?? 0;
            break;
          case 'signalScore':
            av = getDisplaySignal(a.signal, longOnlyMode).score;
            bv = getDisplaySignal(b.signal, longOnlyMode).score;
            break;
        }
        return (av - bv) * mult;
      });
  }, [summaries, search, quickFilter, selectedSectorEtf, sortKey, sortDir, longOnlyMode]);

  const unusualStats = useMemo(() => {
    const gapMovers = [...summaries]
      .filter((s) => Math.abs(s.overnightGapPct ?? 0) >= 1.2)
      .sort((a, b) => Math.abs(b.overnightGapPct ?? 0) - Math.abs(a.overnightGapPct ?? 0))
      .slice(0, 4);
    const highRvol = summaries.filter((s) => (s.relativeVolume ?? 0) >= 1.4).length;
    const unusualOptions = [...summaries]
      .filter(
        (s) =>
          (s.relativeVolume ?? 0) >= 1.25 &&
          s.putCallRatio != null &&
          (s.putCallRatio <= 0.65 || s.putCallRatio >= 1.25)
      )
      .slice(0, 4);
    return { gapMovers, highRvol, unusualOptions };
  }, [summaries]);

  const sessionTone =
    overview?.sessionState === 'REGULAR_OPEN'
      ? 'text-emerald-600 dark:text-emerald-300'
      : overview?.sessionState === 'PRE_MARKET' || overview?.sessionState === 'AFTER_HOURS'
      ? 'text-amber-600 dark:text-amber-300'
      : 'text-slate-600 dark:text-slate-300';

  return (
    <div className="space-y-5">
      <CatalystCalendarBanner scope="STOCK" />
      {/* US Market Session & Macro Pulse Header */}
      <section className="p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-display font-bold text-slate-50">
                US Equities, ETFs & Macro Terminal
              </h2>
              <span className="text-slate-600">·</span>
              <span className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold ${sessionTone}`}>
                <Clock className="w-3.5 h-3.5" />
                {overview?.sessionLabel ?? 'US Market Feed'}
              </span>
              {overview?.vixLevel != null && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-xs font-mono tabular-nums text-slate-300">
                    VIX {overview.vixLevel.toFixed(2)} ({overview.vixRegime})
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Split-adjusted equities scored on SPY &amp; Sector ETF beta, Overnight Gap × RVOL, ATM Options IV / Put-Call, PEAD earnings drift &amp; Short Float squeeze pressure.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {overview && (
              <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#070B12] text-xs font-mono tabular-nums">
                <span className="text-emerald-400">Bull {overview.bullishCount}</span>
                <span className="text-slate-600">/</span>
                <span className="text-slate-400">Neutral {overview.neutralCount}</span>
                {!longOnlyMode && (
                  <>
                    <span className="text-slate-600">/</span>
                    <span className="text-rose-400">Bear {overview.bearishCount}</span>
                  </>
                )}
                <span className="text-slate-600">·</span>
                <span className={overview.breadthScore >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                  Breadth {overview.breadthScore > 0 ? `+${overview.breadthScore}` : overview.breadthScore}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Stocks
            </button>
          </div>
        </div>

        {/* Macro Benchmarks Strip */}
        {overview?.macroTickers && overview.macroTickers.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {overview.macroTickers.map((m) => (
              <button
                key={m.symbol}
                type="button"
                onClick={() => {
                  if (!m.symbol.startsWith('^') && m.symbol !== 'DX-Y.NYB') {
                    onSelectStock(m.symbol);
                  }
                }}
                className={`p-3 rounded-lg border border-white/[0.08] bg-[#070B12] text-left transition-colors ${
                  !m.symbol.startsWith('^') && m.symbol !== 'DX-Y.NYB'
                    ? 'hover:border-sky-400/35 hover:bg-[#090E18]'
                    : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-semibold text-slate-300">{m.symbol}</span>
                  <span className="text-slate-500 capitalize">{m.role}</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <span className="text-sm font-semibold text-slate-50">
                    {m.role === 'rates' ? `${m.price.toFixed(2)}%` : formatPrice(m.price)}
                  </span>
                  <span className={`text-xs ${m.change1dPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatPct(m.change1dPct)}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5">{m.name}</div>
              </button>
            ))}
          </div>
        )}

        {/* 11-Sector ETF Rotation Bar */}
        {overview?.sectors && overview.sectors.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-sky-400" />
                Sector ETF Rotation (Click sector to filter equity universe)
              </span>
              {selectedSectorEtf && (
                <button
                  type="button"
                  onClick={() => setSelectedSectorEtf(null)}
                  className="text-[11px] font-mono text-sky-300 hover:text-sky-200"
                >
                  Clear Sector Filter ({selectedSectorEtf})
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-11 gap-2">
              {overview.sectors.map((sec) => {
                const active = selectedSectorEtf === sec.symbol;
                const pos = sec.change1dPct >= 0;
                return (
                  <button
                    key={sec.symbol}
                    type="button"
                    onClick={() =>
                      setSelectedSectorEtf((prev) => (prev === sec.symbol ? null : sec.symbol))
                    }
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-sky-400/50 bg-sky-500/15'
                        : pos
                        ? 'border-emerald-500/20 bg-emerald-500/[0.04] hover:border-emerald-400/40'
                        : 'border-rose-500/20 bg-rose-500/[0.04] hover:border-rose-400/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px] font-mono">
                      <span className="font-semibold text-slate-100">{sec.symbol}</span>
                      <span className={pos ? 'text-emerald-400' : 'text-rose-400'}>
                        {formatPct(sec.change1dPct, 1)}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{sec.sector}</div>
                    {sec.change5dPct != null && (
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                        5D {formatPct(sec.change5dPct, 1)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Pre-Market Gap & Unusual Options Flow Strip */}
      {(unusualStats.gapMovers.length > 0 || unusualStats.unusualOptions.length > 0) && (
        <section className="p-4 rounded-xl qb-panel grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Pre-Market / Overnight Gap Movers &amp; RVOL ({unusualStats.highRvol} &ge;1.4x)
              </span>
              <button
                type="button"
                onClick={() => setQuickFilter('GAP_MOVERS')}
                className="text-[11px] font-mono text-sky-600 dark:text-sky-300 hover:underline"
              >
                Filter Gaps &ge;1.2%
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {unusualStats.gapMovers.length === 0 ? (
                <span className="text-slate-500">No gaps &ge;1.2% right now.</span>
              ) : (
                unusualStats.gapMovers.map((g) => (
                  <button
                    key={`gap-${g.symbol}`}
                    type="button"
                    onClick={() => onSelectStock(g.symbol)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] hover:border-sky-400/40 font-mono"
                  >
                    <span className="font-bold text-slate-900 dark:text-slate-100">{g.symbol}</span>{' '}
                    <span
                      className={
                        (g.overnightGapPct ?? 0) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }
                    >
                      Gap {formatPct(g.overnightGapPct ?? 0, 1)}
                    </span>
                    {g.relativeVolume != null && (
                      <span className="ml-1.5 text-slate-500">
                        · {g.relativeVolume.toFixed(1)}x RVOL
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Unusual Options Skew &amp; Volume Confluence
              </span>
              <button
                type="button"
                onClick={() => setQuickFilter('HIGH_RVOL')}
                className="text-[11px] font-mono text-sky-600 dark:text-sky-300 hover:underline"
              >
                Filter RVOL &ge;1.4x
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {unusualStats.unusualOptions.length === 0 ? (
                <span className="text-slate-500">Balanced Call/Put volume skew across tracked stocks.</span>
              ) : (
                unusualStats.unusualOptions.map((o) => (
                  <button
                    key={`opt-${o.symbol}`}
                    type="button"
                    onClick={() => onSelectStock(o.symbol)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] hover:border-sky-400/40 font-mono"
                  >
                    <span className="font-bold text-slate-900 dark:text-slate-100">{o.symbol}</span>{' '}
                    <span
                      className={
                        (o.putCallRatio ?? 1) <= 0.65
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }
                    >
                      P/C {o.putCallRatio?.toFixed(2)} ({(o.putCallRatio ?? 1) <= 0.65 ? 'Call Skew' : 'Put Hedge'})
                    </span>
                    {o.optionsAtmIvPct != null && (
                      <span className="ml-1.5 text-slate-500">IV {o.optionsAtmIvPct.toFixed(0)}%</span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* Search Bar & Filter Controls */}
      <section className="p-4 rounded-xl qb-panel space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-xl">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracked equities or ANY global stock/ETF ticker (e.g. NVDA, ASML, BRK-B, PLTR, TSMC)..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['ALL', 'All Equities'],
                ['TECH', 'Tech'],
                ['SEMIS', 'Semis'],
                ['FINANCE', 'Finance'],
                ['HEALTH', 'Healthcare'],
                ['ENERGY_DEFENSE', 'Energy / Defense'],
                ['CONSUMER', 'Consumer'],
                ['ETFS', 'ETFs'],
                ['EARNINGS_SOON', 'Earnings ≤7d'],
                ['HIGH_RVOL', 'RVOL ≥1.4x'],
                ['GAP_MOVERS', 'Gap ≥1.2%'],
                ['HIGH_SHORT', 'Short Float ≥8%'],
              ] as Array<[QuickFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setQuickFilter(key)}
                className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  quickFilter === key
                    ? 'border-sky-400/45 bg-sky-500/15 text-sky-200'
                    : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200 hover:bg-white/[0.05]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Global Ticker Lookup Suggestions (Opens Any Yahoo Finance Symbol Directly) */}
        {search.trim().length > 0 && (globalResults.length > 0 || searchingGlobal) && (
          <div className="p-2.5 rounded-lg bg-[#070B12] border border-white/[0.08] flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium mr-1">
              <Globe2 className="w-3.5 h-3.5 text-sky-400" />
              {searchingGlobal ? 'Searching global exchanges...' : 'Global Ticker Jump:'}
            </span>
            {globalResults.map((r) => (
              <button
                key={r.symbol}
                type="button"
                onClick={() => onSelectStock(r.symbol)}
                className="px-2.5 py-1 rounded-md border border-sky-400/25 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 text-[11px] font-mono transition-colors"
              >
                <span className="font-semibold">{r.symbol}</span>
                <span className="text-slate-400 font-sans ml-1.5">{r.name.slice(0, 26)}</span>
                <span className="text-slate-500 ml-1">({r.exchange})</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Flagship Equities & ETFs Screener Table */}
      <section className="rounded-xl qb-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                <th className="py-3 px-4 font-medium">Ticker / Sector</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('currentPrice')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Price / Gap {renderSortIcon('currentPrice')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('change1dPct')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    1D / 5D {renderSortIcon('change1dPct')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('relativeVolume')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    RVOL / RSI {renderSortIcon('relativeVolume')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('marketCap')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    MCap / P/E {renderSortIcon('marketCap')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">IV / P/C / Short</th>
                <th className="py-3 px-3 font-medium text-center">Trend</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('forecast24h')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    24H Forecast {renderSortIcon('forecast24h')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('signalScore')}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Signal {renderSortIcon('signalScore')}
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] tabular-nums">
              {loading && summaries.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    Fetching live US equities, macro benchmarks, fundamentals &amp; options chains...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400 space-y-2">
                    <div>No equities matched your active filters.</div>
                    {search.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectStock(search.trim().toUpperCase())}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-200 text-xs font-medium hover:bg-sky-500/25"
                      >
                        <TrendingUp className="w-3.5 h-3.5" />
                        Analyze {search.trim().toUpperCase()} Directly
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const dispSig = getDisplaySignal(item.signal, longOnlyMode);
                  const sig = getSignalStyles(dispSig.label);
                  const starred = watchlistSymbols.has(item.symbol);
                  const hasAlert = activeAlertSymbols.has(item.symbol);
                  const fc24 = item.forecast24h;
                  const fcDelta = fc24?.expectedChangePct ?? 0;

                  return (
                    <tr
                      key={item.symbol}
                      onClick={() => onSelectStock(item.symbol)}
                      className="even:bg-white/[0.02] hover:bg-sky-400/[0.06] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-50 text-sm">
                            {item.symbol}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {item.sectorEtf} · {item.exchange}
                          </span>
                          {item.daysToEarnings != null && item.daysToEarnings <= 2 && (
                            <span
                              title={item.eventRiskWarning || 'Upcoming earnings event'}
                              className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-300"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              ER {item.daysToEarnings}d
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                          {item.name} · {item.sector}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono">
                        <div className="text-slate-100 font-semibold">
                          {formatPrice(item.currentPrice)}
                        </div>
                        <div
                          className={`text-[10px] ${
                            (item.overnightGapPct ?? 0) >= 0 ? 'text-emerald-400/90' : 'text-rose-400/90'
                          }`}
                        >
                          {item.overnightGapPct != null
                            ? `Gap ${formatPct(item.overnightGapPct, 1)}`
                            : 'Gap —'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono">
                        <div
                          className={`font-semibold ${
                            item.change1dPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatPct(item.change1dPct)}
                        </div>
                        <div
                          className={`text-[10px] ${
                            (item.change5dPct ?? 0) >= 0 ? 'text-slate-400' : 'text-rose-300/80'
                          }`}
                        >
                          5D {item.change5dPct != null ? formatPct(item.change5dPct, 1) : '—'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono">
                        <div
                          className={
                            (item.relativeVolume ?? 1) >= 1.5
                              ? 'text-sky-300 font-semibold'
                              : 'text-slate-200'
                          }
                        >
                          {item.relativeVolume != null ? `${item.relativeVolume.toFixed(2)}x` : '—'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          RSI {item.rsi14 != null ? item.rsi14.toFixed(0) : '—'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono">
                        <div className="text-slate-200">
                          {item.marketCap ? formatCompactUsd(item.marketCap) : 'ETF'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {item.forwardPe
                            ? `Fwd ${item.forwardPe.toFixed(1)}x`
                            : item.peRatio
                            ? `P/E ${item.peRatio.toFixed(1)}x`
                            : 'P/E —'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono text-[11px]">
                        <div className="text-slate-200">
                          {item.optionsAtmIvPct != null ? `IV ${item.optionsAtmIvPct.toFixed(1)}%` : 'IV —'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {item.putCallRatio != null ? `P/C ${item.putCallRatio.toFixed(2)}` : 'P/C —'}
                          {item.shortFloatPct != null ? ` · SF ${item.shortFloatPct.toFixed(1)}%` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex justify-center">
                          <MiniSparkline data={item.sparkline} positive={item.change1dPct >= 0} />
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono">
                        {fc24 ? (
                          <div>
                            <div
                              className={`font-semibold ${
                                fcDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatPct(fcDelta)}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {formatPrice(fc24.predictedPrice)}
                              {fc24.edgeGate && !fc24.edgeGate.allowed ? ' · Held' : ''}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="py-3 px-3 text-right">
                        {dispSig.suppressedShort ? (
                          <span className="text-[11px] font-mono text-slate-500">Short Off</span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium ${sig.bg} ${sig.text}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${sig.dot}`} />
                            {dispSig.displayLabel} ({dispSig.score})
                          </span>
                        )}
                      </td>

                      <td
                        className="py-3 px-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onToggleWatchlist(
                                item.symbol,
                                `${item.symbol}/USD`,
                                item.exchange,
                                'stock'
                              )
                            }
                            aria-label={`Watchlist ${item.symbol}`}
                            className={`p-1.5 rounded-md border transition-colors ${
                              starred
                                ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                                : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-amber-300'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${starred ? 'fill-amber-300' : ''}`} />
                          </button>
                          {onOpenAlertModal && (
                            <button
                              type="button"
                              onClick={() => onOpenAlertModal(item.symbol, 'configure', 'stock')}
                              aria-label={`Alert for ${item.symbol}`}
                              className={`p-1.5 rounded-md border transition-colors ${
                                hasAlert
                                  ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                                  : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-sky-300'
                              }`}
                            >
                              <Bell className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
