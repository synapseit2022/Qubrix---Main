import { FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Bell, Bookmark, Compass, Download, ExternalLink, Flame, LayoutGrid, LayoutList, RefreshCw, Search, Sparkles, Star, ArrowUpDown, ChevronLeft, ChevronRight, SlidersHorizontal, RotateCcw, Trash2 } from 'lucide-react';
import { AlphaMarketOverview, AlphaTokenRecord, CoinSummaryQuant, ScreenerPresetFilters, ScreenerPresetRecord } from '../types/quant.ts';
import { formatCompactUsd, formatPct, formatPrice, getSignalStyles } from '../utils/format.ts';
import { getDisplaySignal } from '../utils/signalMode.ts';
import { meetsMinProfitThreshold } from '../utils/bullBearClassifier.ts';
import { ALPHA_TOP_N_PRESETS, clampAlphaCustomTopN, selectTopAlphaTokens } from '../utils/alphaTopFilter.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { LivePriceValue } from './LivePriceValue.tsx';

interface ExplorerViewProps {
  summaries: CoinSummaryQuant[];
  alphaOverview?: AlphaMarketOverview | null;
  alphaLoading?: boolean;
  initialMarketMode?: 'spot' | 'alpha';
  loading: boolean;
  longOnlyMode?: boolean;
  watchlistSymbols: Set<string>;
  activeAlertSymbols?: Set<string>;
  activeAlertCount?: number;
  onSelectCoin: (symbol: string) => void;
  onToggleWatchlist: (symbol: string, pair: string, exchange: string) => void;
  onOpenAlertModal?: (symbol?: string, tab?: 'configure' | 'manage') => void;
  onRefreshSpot?: () => void;
  onRefreshAlpha?: () => void;
  onPredictAlpha?: (token: AlphaTokenRecord) => void;
  onOpenAlphaPredictor?: () => void;
  onOpenAlphaRadar?: () => void;
  onSwitchMarketMode?: (mode: 'spot' | 'alpha') => void;
}

type SortField = 'marketCap' | 'price' | 'change24h' | 'volume' | 'rsi' | 'forecast' | 'signalScore';
type AlphaSortField = 'volume' | 'change24h' | 'marketCap' | 'liquidity' | 'score' | 'price';

function MiniSparkline({
  prices,
  change24hPct,
  symbol,
}: {
  prices?: number[];
  change24hPct: number;
  symbol: string;
}) {
  const uid = useId().replace(/:/g, '');
  const clean = useMemo(
    () => (Array.isArray(prices) ? prices.filter((p) => Number.isFinite(p) && p > 0) : []),
    [prices]
  );

  if (clean.length < 2) {
    return (
      <div
        className="w-24 h-7 flex items-center justify-end text-[11px] font-mono text-slate-600"
        title={`${symbol} 24H hourly trajectory unavailable`}
      >
        <svg viewBox="0 0 96 28" className="w-24 h-7" aria-hidden="true">
          <line
            x1="2"
            y1="14"
            x2="94"
            y2="14"
            stroke="rgba(148,163,184,0.22)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
        </svg>
      </div>
    );
  }

  const width = 96;
  const height = 28;
  const padX = 3;
  const padY = 4;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min;
  const first = clean[0];
  const last = clean[clean.length - 1];
  const isUp = clean.length >= 2 ? last >= first : change24hPct >= 0;
  const strokeColor = isUp ? '#34D399' : '#FB7185';
  const gradId = `sp-${uid}`;

  const toX = (i: number) => padX + (i / (clean.length - 1)) * plotW;
  const toY = (val: number) =>
    span <= 0 ? height / 2 : padY + (1 - (val - min) / span) * plotH;

  const coords = clean.map((val, i) => ({ x: toX(i), y: toY(val) }));
  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${height - 1} L${coords[0].x.toFixed(1)},${height - 1} Z`;
  const openY = toY(first);
  const lastPt = coords[coords.length - 1];

  return (
    <div
      className="inline-flex items-center justify-end"
      title={`${symbol} 24H Range: ${formatPrice(min)} – ${formatPrice(max)}`}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-24 h-7 overflow-visible"
        role="img"
        aria-label={`${symbol} 24-hour price trajectory (${isUp ? 'up' : 'down'})`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          y1={openY}
          x2={width - padX}
          y2={openY}
          stroke="rgba(148,163,184,0.22)"
          strokeWidth="0.9"
          strokeDasharray="2 2"
        />
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={lastPt.x} cy={lastPt.y} r="2" fill={strokeColor} />
      </svg>
    </div>
  );
}

export function ExplorerView({
  summaries,
  alphaOverview = null,
  alphaLoading = false,
  initialMarketMode = 'spot',
  loading,
  longOnlyMode = false,
  watchlistSymbols,
  activeAlertSymbols,
  activeAlertCount = 0,
  onSelectCoin,
  onToggleWatchlist,
  onOpenAlertModal,
  onRefreshSpot,
  onRefreshAlpha,
  onPredictAlpha,
  onOpenAlphaPredictor,
  onOpenAlphaRadar,
  onSwitchMarketMode,
}: ExplorerViewProps) {
  const [marketMode, setMarketMode] = useState<'spot' | 'alpha'>(initialMarketMode);
  const [alphaVenueFilter, setAlphaVenueFilter] = useState<'ALL' | 'Binance Alpha' | 'Bybit Alpha'>('ALL');
  const [alphaChainFilter, setAlphaChainFilter] = useState<string>('ALL');
  const [alphaTagFilter, setAlphaTagFilter] = useState<'ALL' | 'HOT' | 'AIRDROP' | 'TGE' | 'INNOVATION' | 'NEW' | 'CEX'>('ALL');
  const [alphaChangeFilter, setAlphaChangeFilter] = useState<'ALL' | 'POSITIVE' | 'GAINERS_5' | 'NEGATIVE'>('ALL');
  const [alphaMinVol, setAlphaMinVol] = useState('0');
  const [alphaSearch, setAlphaSearch] = useState('');
  const [alphaSortBy, setAlphaSortBy] = useState<AlphaSortField>('volume');
  const [alphaSortDir, setAlphaSortDir] = useState<'asc' | 'desc'>('desc');
  const [alphaTopLimit, setAlphaTopLimit] = useState<number | 'ALL'>('ALL');
  const [alphaCustomLimitInput, setAlphaCustomLimitInput] = useState<string>('10');
  const [alphaPage, setAlphaPage] = useState(1);

  const [search, setSearch] = useState('');
  const [exchangeFilter, setExchangeFilter] = useState('ALL');
  const [signalFilter, setSignalFilter] = useState('ALL');
  const [priceTier, setPriceTier] = useState<'ALL' | 'UNDER_1' | '1_10' | '10_100' | '100_1000' | 'OVER_1000' | 'CUSTOM'>('ALL');
  const [minPriceInput, setMinPriceInput] = useState('');
  const [maxPriceInput, setMaxPriceInput] = useState('');
  const [changeFilter, setChangeFilter] = useState<'ALL' | 'POSITIVE' | 'GAINERS_2' | 'GAINERS_5' | 'NEGATIVE' | 'PULLBACK_3' | 'VOLATILE_5'>('ALL');
  const [rsiFilter, setRsiFilter] = useState<'ALL' | 'OVERSOLD' | 'MID' | 'OVERBOUGHT'>('ALL');
  const [trendFilter, setTrendFilter] = useState<'ALL' | 'Bullish' | 'Neutral' | 'Bearish'>('ALL');
  const [forecastFilter, setForecastFilter] = useState<'ALL' | 'UPSIDE' | 'STRONG_UP' | 'DOWNSIDE'>('ALL');
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [minMcap, setMinMcap] = useState('0');
  const [minVol, setMinVol] = useState('0');
  const [sortBy, setSortBy] = useState<SortField>('marketCap');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const { user, getToken } = useAuth();
  const { hasFeature } = useAccessControl();
  const canExportReports = hasFeature('report_exports');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [presets, setPresets] = useState<ScreenerPresetRecord[]>([]);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [togglingPresetId, setTogglingPresetId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [spotViewMode, setSpotViewMode] = useState<'table' | 'grid'>('table');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pageSize = 18;

  useEffect(() => {
    setMarketMode(initialMarketMode);
  }, [initialMarketMode]);

  useEffect(() => {
    if (!user) {
      setPresets([]);
      return;
    }
    let cancelled = false;
    getToken()
      .then(async (token) => {
        if (!token || cancelled) return;
        const res = await siteFetch('/api/screener-presets', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && !cancelled) {
          const json = (await res.json()) as { presets?: ScreenerPresetRecord[] };
          setPresets(Array.isArray(json.presets) ? json.presets : []);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, getToken]);

  const handleSavePreset = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = presetNameInput.trim();
    if (!cleanName || !user) return;
    setSavingPreset(true);
    try {
      const token = await getToken();
      if (!token) return;
      const filters: ScreenerPresetFilters = {
        search,
        exchangeFilter,
        signalFilter,
        priceTier,
        minPriceInput,
        maxPriceInput,
        changeFilter,
        rsiFilter,
        trendFilter,
        forecastFilter,
        watchlistOnly,
        alertsOnly,
        minMcap,
        minVol,
        sortBy,
        sortDir,
      };
      const res = await siteFetch('/api/screener-presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: cleanName, filters }),
      });
      if (res.ok) {
        const created = (await res.json()) as ScreenerPresetRecord;
        setPresets((prev) => [created, ...prev]);
        setPresetNameInput('');
      }
    } finally {
      setSavingPreset(false);
    }
  };

  const applyPreset = (preset: ScreenerPresetRecord) => {
    const f = preset.filters || {};
    setSearch(f.search ?? '');
    setExchangeFilter(f.exchangeFilter ?? 'ALL');
    setSignalFilter(f.signalFilter ?? 'ALL');
    setPriceTier(f.priceTier ?? 'ALL');
    setMinPriceInput(f.minPriceInput ?? '');
    setMaxPriceInput(f.maxPriceInput ?? '');
    setChangeFilter(f.changeFilter ?? 'ALL');
    setRsiFilter(f.rsiFilter ?? 'ALL');
    setTrendFilter(f.trendFilter ?? 'ALL');
    setForecastFilter(f.forecastFilter ?? 'ALL');
    setWatchlistOnly(Boolean(f.watchlistOnly));
    setAlertsOnly(Boolean(f.alertsOnly));
    setMinMcap(f.minMcap ?? '0');
    setMinVol(f.minVol ?? '0');
    if (f.sortBy) setSortBy(f.sortBy);
    if (f.sortDir) setSortDir(f.sortDir);
    setPage(1);
  };

  const handleDeletePreset = async (id: number) => {
    const token = await getToken();
    if (!token) return;
    const res = await siteFetch(`/api/screener-presets/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setPresets((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const handleTogglePresetAlert = async (preset: ScreenerPresetRecord) => {
    setTogglingPresetId(preset.id);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch(`/api/screener-presets/${preset.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ alertEnabled: !preset.alertEnabled }),
      });
      if (res.ok) {
        const updated = (await res.json()) as ScreenerPresetRecord;
        setPresets((prev) => prev.map((p) => (p.id === preset.id ? updated : p)));
      }
    } finally {
      setTogglingPresetId(null);
    }
  };

  const handlePriceTierChange = (tier: typeof priceTier) => {
    setPriceTier(tier);
    setPage(1);
    if (tier === 'ALL') {
      setMinPriceInput('');
      setMaxPriceInput('');
    } else if (tier === 'UNDER_1') {
      setMinPriceInput('');
      setMaxPriceInput('1');
    } else if (tier === '1_10') {
      setMinPriceInput('1');
      setMaxPriceInput('10');
    } else if (tier === '10_100') {
      setMinPriceInput('10');
      setMaxPriceInput('100');
    } else if (tier === '100_1000') {
      setMinPriceInput('100');
      setMaxPriceInput('1000');
    } else if (tier === 'OVER_1000') {
      setMinPriceInput('1000');
      setMaxPriceInput('');
    } else {
      setFiltersExpanded(true);
    }
  };

  const resetAllFilters = () => {
    setSearch('');
    setExchangeFilter('ALL');
    setSignalFilter('ALL');
    setPriceTier('ALL');
    setMinPriceInput('');
    setMaxPriceInput('');
    setChangeFilter('ALL');
    setRsiFilter('ALL');
    setTrendFilter('ALL');
    setForecastFilter('ALL');
    setWatchlistOnly(false);
    setAlertsOnly(false);
    setMinMcap('0');
    setMinVol('0');
    setPage(1);
  };

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (exchangeFilter !== 'ALL' ? 1 : 0) +
    (signalFilter !== 'ALL' ? 1 : 0) +
    (priceTier !== 'ALL' || minPriceInput.trim() !== '' || maxPriceInput.trim() !== '' ? 1 : 0) +
    (changeFilter !== 'ALL' ? 1 : 0) +
    (rsiFilter !== 'ALL' ? 1 : 0) +
    (trendFilter !== 'ALL' ? 1 : 0) +
    (forecastFilter !== 'ALL' ? 1 : 0) +
    (minMcap !== '0' ? 1 : 0) +
    (minVol !== '0' ? 1 : 0) +
    (watchlistOnly ? 1 : 0) +
    (alertsOnly ? 1 : 0);

  const handleExportCsv = async () => {
    if (!canExportReports) {
      setExportError('Report Exports are locked on your current package or disabled by Admin.');
      return;
    }
    setExportingCsv(true);
    setExportError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/market/export.csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Export failed (HTTP ${res.status})`);
      }
      const csv = await res.text();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qubrix-market-explorer-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  useEffect(() => {
    if (longOnlyMode && signalFilter === 'BEARISH') {
      setSignalFilter('ALL');
    }
    if (longOnlyMode && trendFilter === 'Bearish') {
      setTrendFilter('ALL');
    }
    if (longOnlyMode && forecastFilter === 'DOWNSIDE') {
      setForecastFilter('ALL');
    }
  }, [longOnlyMode, signalFilter, trendFilter, forecastFilter]);

  // Keyboard "/" shortcut to focus asset search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minMcVal = Number(minMcap) || 0;
    const minVolVal = Number(minVol) || 0;
    const parsedMinPrice = minPriceInput.trim() !== '' ? Number(minPriceInput) : null;
    const parsedMaxPrice = maxPriceInput.trim() !== '' ? Number(maxPriceInput) : null;
    const minPriceVal = parsedMinPrice !== null && Number.isFinite(parsedMinPrice) ? parsedMinPrice : null;
    const maxPriceVal = parsedMaxPrice !== null && Number.isFinite(parsedMaxPrice) ? parsedMaxPrice : null;

    return summaries
      .filter((s) => {
        if (
          q &&
          !s.asset.symbol.toLowerCase().includes(q) &&
          !s.asset.name.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (exchangeFilter !== 'ALL' && !s.asset.exchanges.includes(exchangeFilter)) {
          return false;
        }
        if (signalFilter === 'BULLISH' && !['Buy', 'Strong Buy'].includes(s.signal.label)) {
          return false;
        }
        if (!longOnlyMode && signalFilter === 'BEARISH' && !['Sell', 'Strong Sell'].includes(s.signal.label)) {
          return false;
        }
        if (signalFilter === 'NEUTRAL') {
          const eff = getDisplaySignal(s.signal, longOnlyMode);
          if (eff.label !== 'Neutral') return false;
        }
        if (minPriceVal !== null && s.asset.currentPrice < minPriceVal) return false;
        if (maxPriceVal !== null && s.asset.currentPrice > maxPriceVal) return false;
        if (changeFilter === 'POSITIVE' && s.asset.change24hPct <= 0) return false;
        if (changeFilter === 'GAINERS_2' && s.asset.change24hPct < 2) return false;
        if (changeFilter === 'GAINERS_5' && s.asset.change24hPct < 5) return false;
        if (changeFilter === 'NEGATIVE' && s.asset.change24hPct >= 0) return false;
        if (changeFilter === 'PULLBACK_3' && s.asset.change24hPct > -3) return false;
        if (changeFilter === 'VOLATILE_5' && Math.abs(s.asset.change24hPct) < 5) return false;
        if (rsiFilter === 'OVERSOLD' && (s.rsi14 === null || s.rsi14 > 35)) return false;
        if (rsiFilter === 'MID' && (s.rsi14 === null || s.rsi14 < 35 || s.rsi14 > 65)) return false;
        if (rsiFilter === 'OVERBOUGHT' && (s.rsi14 === null || s.rsi14 < 65)) return false;
        if (trendFilter !== 'ALL' && s.trend !== trendFilter) return false;
        if (forecastFilter === 'UPSIDE' && (s.forecast24h?.expectedChangePct ?? -999) <= 0) return false;
        if (forecastFilter === 'STRONG_UP' && (s.forecast24h?.expectedChangePct ?? -999) < 2) return false;
        if (!longOnlyMode && forecastFilter === 'DOWNSIDE' && (s.forecast24h?.expectedChangePct ?? 999) >= 0) return false;
        if (watchlistOnly && !watchlistSymbols.has(s.asset.symbol)) return false;
        if (alertsOnly && !(activeAlertSymbols?.has(s.asset.symbol) ?? false)) return false;
        if (minMcVal > 0 && (s.asset.marketCap ?? 0) < minMcVal) return false;
        if (minVolVal > 0 && s.asset.volume24h < minVolVal) return false;
        return true;
      })
      .sort((a, b) => {
        const getVal = (item: CoinSummaryQuant): number => {
          switch (sortBy) {
            case 'price':
              return item.asset.currentPrice;
            case 'change24h':
              return item.asset.change24hPct;
            case 'volume':
              return item.asset.volume24h;
            case 'rsi':
              return item.rsi14 ?? -999;
            case 'forecast':
              return item.forecast24h?.expectedChangePct ?? -999;
            case 'signalScore':
              return getDisplaySignal(item.signal, longOnlyMode).score;
            default:
              return item.asset.marketCap ?? item.asset.volume24h;
          }
        };
        const diff = getVal(a) - getVal(b);
        return sortDir === 'asc' ? diff : -diff;
      });
  }, [
    summaries,
    search,
    exchangeFilter,
    signalFilter,
    minPriceInput,
    maxPriceInput,
    changeFilter,
    rsiFilter,
    trendFilter,
    forecastFilter,
    watchlistOnly,
    alertsOnly,
    watchlistSymbols,
    activeAlertSymbols,
    minMcap,
    minVol,
    sortBy,
    sortDir,
    longOnlyMode,
  ]);

  const [extraSparklines, setExtraSparklines] = useState<Record<string, number[]>>({});
  const requestedSparklinesRef = useRef<Set<string>>(new Set());

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  // Lazily hydrate 24h hourly sparklines for visible rows that didn't arrive with one
  useEffect(() => {
    const missing = pageRows
      .filter(
        (r) =>
          (!r.asset.sparkline24h || r.asset.sparkline24h.length < 4) &&
          !extraSparklines[r.asset.symbol] &&
          !requestedSparklinesRef.current.has(r.asset.symbol)
      )
      .map((r) => r.asset.symbol);

    if (missing.length === 0) return;
    missing.forEach((sym) => requestedSparklinesRef.current.add(sym));

    let cancelled = false;
    getToken()
      .then((token) =>
        siteFetch(`/api/market/sparklines?symbols=${encodeURIComponent(missing.join(','))}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
      )
      .then((res) => (res.ok ? res.json() : {}))
      .then((map: Record<string, number[]>) => {
        if (!cancelled && map && typeof map === 'object' && Object.keys(map).length > 0) {
          setExtraSparklines((prev) => ({ ...prev, ...map }));
        }
      })
      .catch(() => {
        // non-critical chart hydration
      });

    return () => {
      cancelled = true;
    };
  }, [pageRows, extraSparklines, getToken]);

  const toggleSort = (field: SortField) => {
    if (sortBy === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const trackedSymbolsSet = useMemo(() => new Set(summaries.map((s) => s.asset.symbol)), [summaries]);

  const cohortTelemetry = useMemo(() => {
    if (filtered.length === 0) return null;
    let advancing = 0;
    let chgSum = 0;
    let squeezes = 0;
    let oversold = 0;
    let volTotal = 0;
    for (const s of filtered) {
      if (s.asset.change24hPct > 0) advancing += 1;
      chgSum += s.asset.change24hPct;
      if (s.scannerFlags.includes('TTM Volatility Squeeze')) squeezes += 1;
      if (s.rsi14 !== null && s.rsi14 <= 35) oversold += 1;
      volTotal += s.asset.volume24h;
    }
    return {
      count: filtered.length,
      advancingPct: Math.round((advancing / filtered.length) * 100),
      meanChangePct: chgSum / filtered.length,
      squeezes,
      oversold,
      volTotal,
    };
  }, [filtered]);

  const matchingAlpha = useMemo(() => {
    const tokens = alphaOverview?.tokens ?? [];
    const q = alphaSearch.trim().toLowerCase();
    const minVolNum = Number(alphaMinVol) || 0;
    return tokens.filter((t) => {
      if (
        q &&
        !t.symbol.toLowerCase().includes(q) &&
        !t.name.toLowerCase().includes(q) &&
        !t.chainName.toLowerCase().includes(q) &&
        !(t.contractAddress && t.contractAddress.toLowerCase().includes(q))
      ) {
        return false;
      }
      if (alphaVenueFilter !== 'ALL' && t.venue !== alphaVenueFilter) return false;
      if (alphaChainFilter !== 'ALL' && t.chainName !== alphaChainFilter) return false;
      if (alphaTagFilter === 'HOT' && !t.hotTag) return false;
      if (alphaTagFilter === 'AIRDROP' && !t.onlineAirdrop) return false;
      if (alphaTagFilter === 'TGE' && !(t.onlineTge || t.bnExclusive)) return false;
      if (alphaTagFilter === 'INNOVATION' && !(t.innovationTag || t.stTag)) return false;
      if (alphaTagFilter === 'NEW' && !(t.annUrl || t.listingTime)) return false;
      if (alphaTagFilter === 'CEX' && !t.listingCex) return false;
      if (alphaChangeFilter === 'POSITIVE' && t.change24hPct <= 0) return false;
      if (alphaChangeFilter === 'GAINERS_5' && t.change24hPct < 5) return false;
      if (alphaChangeFilter === 'NEGATIVE' && t.change24hPct >= 0) return false;
      if (minVolNum > 0 && t.volume24hUsd < minVolNum) return false;
      return true;
    });
  }, [
    alphaOverview,
    alphaSearch,
    alphaVenueFilter,
    alphaChainFilter,
    alphaTagFilter,
    alphaChangeFilter,
    alphaMinVol,
  ]);

  const filteredAlpha = useMemo(
    () =>
      selectTopAlphaTokens(matchingAlpha, {
        limit: alphaTopLimit,
        sortBy: alphaSortBy,
        sortDir: alphaSortDir,
      }),
    [matchingAlpha, alphaTopLimit, alphaSortBy, alphaSortDir]
  );

  const alphaTotalPages = Math.max(1, Math.ceil(filteredAlpha.length / 20));
  const safeAlphaPage = Math.min(alphaPage, alphaTotalPages);
  const alphaPageRows = useMemo(
    () => filteredAlpha.slice((safeAlphaPage - 1) * 20, safeAlphaPage * 20),
    [filteredAlpha, safeAlphaPage]
  );

  const toggleAlphaSort = (field: AlphaSortField) => {
    if (alphaSortBy === field) setAlphaSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setAlphaSortBy(field);
      setAlphaSortDir('desc');
    }
  };

  return (
    <div className="space-y-4">
      {/* Market Universe Switcher: Spot/Perp vs Binance Alpha & Bybit Alpha */}
      <div className="p-2 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (onSwitchMarketMode) onSwitchMarketMode('spot');
              else setMarketMode('spot');
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              marketMode === 'spot'
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-700 dark:text-sky-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Crypto Spot ({summaries.length})
          </button>
          <button
            type="button"
            onClick={() => {
              if (onSwitchMarketMode) onSwitchMarketMode('alpha');
              else setMarketMode('alpha');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              marketMode === 'alpha'
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-700 dark:text-amber-200'
                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Binance Alpha &amp; Bybit Alpha ({alphaOverview?.totalCount ?? 0})</span>
          </button>
        </div>

        {alphaOverview && (
          <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-400 px-2">
            <span>Binance Alpha: {alphaOverview.binanceAlphaCount}</span>
            <span>·</span>
            <span>Bybit Alpha: {alphaOverview.bybitAlphaCount}</span>
            {onOpenAlphaPredictor && marketMode === 'alpha' && (
              <button
                type="button"
                onClick={onOpenAlphaPredictor}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 font-medium whitespace-nowrap"
              >
                <Compass className="w-3 h-3" />
                Alpha Market Update &amp; Predictor
              </button>
            )}
            {onOpenAlphaRadar && marketMode === 'alpha' && (
              <button
                type="button"
                onClick={onOpenAlphaRadar}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 font-medium whitespace-nowrap"
              >
                <Flame className="w-3 h-3" />
                Alpha Long Radar
              </button>
            )}
            {onRefreshAlpha && marketMode === 'alpha' && (
              <button
                type="button"
                onClick={onRefreshAlpha}
                disabled={alphaLoading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.1] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${alphaLoading ? 'animate-spin' : ''}`} />
                Sync Alpha
              </button>
            )}
          </div>
        )}
      </div>

      {marketMode === 'alpha' ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl qb-panel flex flex-wrap items-center gap-2.5 text-xs">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={alphaSearch}
                onChange={(e) => {
                  setAlphaSearch(e.target.value);
                  setAlphaPage(1);
                }}
                placeholder="Search symbol, token, chain, contract..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
              />
            </div>

            <select
              value={alphaVenueFilter}
              onChange={(e) => {
                setAlphaVenueFilter(e.target.value as typeof alphaVenueFilter);
                setAlphaPage(1);
              }}
              aria-label="Filter Alpha venue"
              className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-amber-400/60"
            >
              <option value="ALL">All Venues (Binance + Bybit Alpha)</option>
              <option value="Binance Alpha">Binance Alpha</option>
              <option value="Bybit Alpha">Bybit Alpha</option>
            </select>

            <select
              value={alphaChainFilter}
              onChange={(e) => {
                setAlphaChainFilter(e.target.value);
                setAlphaPage(1);
              }}
              aria-label="Filter Alpha chain"
              className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-amber-400/60"
            >
              <option value="ALL">All Chains</option>
              {(alphaOverview?.chainBreakdown ?? []).map((cb) => (
                <option key={cb.chain} value={cb.chain}>
                  {cb.chain} ({cb.count})
                </option>
              ))}
            </select>

            <select
              value={alphaTagFilter}
              onChange={(e) => {
                setAlphaTagFilter(e.target.value as typeof alphaTagFilter);
                setAlphaPage(1);
              }}
              aria-label="Filter Alpha badge"
              className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-amber-400/60"
            >
              <option value="ALL">All Alpha Badges</option>
              <option value="HOT">Hot / Trending</option>
              <option value="TGE">TGE / Exclusive</option>
              <option value="AIRDROP">Airdrop Active</option>
              <option value="INNOVATION">Bybit Innovation / ST</option>
              <option value="NEW">New Listing</option>
              <option value="CEX">Spot Listed</option>
            </select>

            <select
              value={alphaChangeFilter}
              onChange={(e) => {
                setAlphaChangeFilter(e.target.value as typeof alphaChangeFilter);
                setAlphaPage(1);
              }}
              aria-label="Filter Alpha 24H performance"
              className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-amber-400/60"
            >
              <option value="ALL">All 24H Moves</option>
              <option value="POSITIVE">Positive (&gt; 0%)</option>
              <option value="GAINERS_5">Strong Rally (+5%+)</option>
              <option value="NEGATIVE">Pullbacks (&lt; 0%)</option>
            </select>

            <select
              value={alphaMinVol}
              onChange={(e) => {
                setAlphaMinVol(e.target.value);
                setAlphaPage(1);
              }}
              aria-label="Filter Alpha minimum volume"
              className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 font-mono focus:outline-none focus:border-amber-400/60"
            >
              <option value="0">Any 24H Vol</option>
              <option value="100000">$100K+ Vol</option>
              <option value="1000000">$1M+ Vol</option>
              <option value="10000000">$10M+ Vol</option>
            </select>

            <select
              value={alphaSortBy}
              onChange={(e) => {
                setAlphaSortBy(e.target.value as AlphaSortField);
                setAlphaSortDir('desc');
                setAlphaPage(1);
              }}
              aria-label="Rank Alpha tokens by metric"
              className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-amber-400/60"
            >
              <option value="volume">Rank: Top 24H Volume</option>
              <option value="change24h">Rank: Top 24H %</option>
              <option value="liquidity">Rank: Top Liquidity</option>
              <option value="marketCap">Rank: Top Market Cap</option>
              <option value="score">Rank: Top Alpha Score</option>
              <option value="price">Rank: Highest Price</option>
            </select>

            <div className="inline-flex items-center rounded-lg border border-white/[0.1] bg-[#06090F] overflow-hidden">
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
                  setAlphaPage(1);
                }}
                aria-label="Show top N Alpha tokens"
                className="px-2.5 py-1.5 text-xs bg-transparent text-amber-200 font-mono focus:outline-none"
              >
                <option value="ALL">Show All ({matchingAlpha.length})</option>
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
              <div className="w-px h-5 bg-white/[0.1]" />
              <input
                type="number"
                min={1}
                max={250}
                value={alphaTopLimit === 'ALL' ? '' : alphaCustomLimitInput}
                placeholder="N"
                onChange={(e) => {
                  const val = e.target.value;
                  setAlphaCustomLimitInput(val);
                  setAlphaPage(1);
                  if (!val.trim()) {
                    setAlphaTopLimit('ALL');
                    return;
                  }
                  const clamped = clampAlphaCustomTopN(val, 1, 250);
                  if (clamped !== null) setAlphaTopLimit(clamped);
                }}
                aria-label="Custom Top N Alpha count"
                title="Enter custom number of top Alpha coins to show (1–250)"
                className="w-12 px-1.5 py-1.5 text-xs text-center font-mono tabular-nums bg-transparent text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl qb-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#080C14] text-xs font-medium text-slate-400">
                    <th className="py-3 px-4">Alpha Token</th>
                    <th className="py-3 px-3">Venue</th>
                    <th className="py-3 px-3">Chain / Badges</th>
                    <th className="py-3 px-4 text-right">
                      <button onClick={() => toggleAlphaSort('price')} className="inline-flex items-center gap-1 hover:text-slate-100">
                        Price <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button onClick={() => toggleAlphaSort('change24h')} className="inline-flex items-center gap-1 hover:text-slate-100">
                        24H % <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button onClick={() => toggleAlphaSort('volume')} className="inline-flex items-center gap-1 hover:text-slate-100">
                        24H Volume <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button onClick={() => toggleAlphaSort('liquidity')} className="inline-flex items-center gap-1 hover:text-slate-100">
                        Liquidity / MCap <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button onClick={() => toggleAlphaSort('score')} className="inline-flex items-center gap-1 hover:text-slate-100">
                        Score / Action <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-sm">
                  {alphaLoading && alphaPageRows.length === 0 ? (
                    Array.from({ length: 8 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td colSpan={8} className="py-3 px-4">
                          <div className="h-4 bg-white/[0.05] rounded w-full" />
                        </td>
                      </tr>
                    ))
                  ) : alphaPageRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-14 text-center text-sm text-slate-400">
                        No Binance Alpha or Bybit Alpha tokens match your current filters.
                      </td>
                    </tr>
                  ) : (
                    alphaPageRows.map((tok) => {
                      const isBinance = tok.venue === 'Binance Alpha';
                      const isUp = tok.change24hPct >= 0;
                      const isTrackedMain = trackedSymbolsSet.has(tok.symbol);
                      const livePrice =
                        tok.verifiedPrice && tok.verifiedPrice > 0 ? tok.verifiedPrice : tok.price;
                      return (
                        <tr
                          key={tok.id}
                          className="hover:bg-white/[0.03] transition-colors"
                        >
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2.5">
                              {tok.iconUrl ? (
                                <img
                                  src={tok.iconUrl}
                                  alt={tok.symbol}
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-md bg-white/[0.04] shrink-0 object-cover"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-md bg-white/[0.06] flex items-center justify-center text-[11px] font-mono text-slate-200 shrink-0">
                                  {tok.symbol.slice(0, 2)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                                  <span>{tok.symbol}</span>
                                  {tok.alphaId && (
                                    <span className="text-[10px] font-mono text-slate-500">{tok.alphaId}</span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate max-w-[180px]">
                                  {tok.name}
                                  {tok.contractAddress ? ` · ${tok.contractAddress.slice(0, 6)}…${tok.contractAddress.slice(-4)}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 text-[11px] font-mono rounded border whitespace-nowrap ${
                                isBinance
                                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                                  : 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                              }`}
                            >
                              {tok.venue}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap items-center gap-1 text-[11px]">
                              <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-slate-300 font-mono">
                                {tok.chainName}
                              </span>
                              {tok.hotTag && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-amber-500/35 bg-amber-500/10 text-amber-300 font-mono">
                                  <Flame className="w-2.5 h-2.5" /> Hot
                                </span>
                              )}
                              {(tok.onlineTge || tok.bnExclusive) && (
                                <span className="px-1.5 py-0.5 rounded border border-indigo-500/35 bg-indigo-500/10 text-indigo-300 font-mono">
                                  TGE
                                </span>
                              )}
                              {tok.onlineAirdrop && (
                                <span className="px-1.5 py-0.5 rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 font-mono">
                                  Airdrop
                                </span>
                              )}
                              {(tok.innovationTag || tok.stTag) && (
                                <span className="px-1.5 py-0.5 rounded border border-sky-500/35 bg-sky-500/10 text-sky-300 font-mono">
                                  Innovation
                                </span>
                              )}
                              {Boolean(tok.annUrl || tok.listingTime) && (
                                <span className="px-1.5 py-0.5 rounded border border-purple-500/35 bg-purple-500/10 text-purple-300 font-mono">
                                  New
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-100">
                            <div>{formatPrice(livePrice)}</div>
                            {tok.priceSourceTag && (
                              <div className="text-[10px] font-normal text-slate-400">
                                {tok.priceSourceTag}
                              </div>
                            )}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                              isUp ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(tok.change24hPct)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-200">
                            {formatCompactUsd(tok.volume24hUsd)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-300">
                            <div>Liq: {tok.liquidityUsd ? formatCompactUsd(tok.liquidityUsd) : '—'}</div>
                            <div className="text-[11px] text-slate-500">
                              MC: {tok.marketCapUsd ? formatCompactUsd(tok.marketCapUsd) : tok.fdvUsd ? `FDV ${formatCompactUsd(tok.fdvUsd)}` : '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              {tok.score !== null && tok.score !== undefined && (
                                <span className="font-mono tabular-nums text-xs text-amber-300">
                                  {tok.score.toFixed(0)}pts
                                </span>
                              )}
                              {onPredictAlpha && (
                                <button
                                  type="button"
                                  onClick={() => onPredictAlpha({ ...tok, price: livePrice })}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-400/35 bg-emerald-500/15 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap"
                                >
                                  <Compass className="w-3 h-3" />
                                  Predict
                                </button>
                              )}
                              {isTrackedMain && (
                                <button
                                  type="button"
                                  onClick={() => onSelectCoin(tok.symbol)}
                                  className="px-2 py-1 rounded border border-sky-400/35 bg-sky-500/15 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
                                >
                                  Deep Quant
                                </button>
                              )}
                              <a
                                href={
                                  tok.annUrl ||
                                  (isBinance
                                    ? 'https://www.binance.com/en/alpha'
                                    : `https://www.bybit.com/en/trade/spot/${encodeURIComponent(tok.symbol)}/USDT`)
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${tok.symbol} on ${tok.venue}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/[0.1] bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-white/[0.07] bg-[#080C14] flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono tabular-nums">
                Showing {filteredAlpha.length === 0 ? 0 : (safeAlphaPage - 1) * 20 + 1}–
                {Math.min(safeAlphaPage * 20, filteredAlpha.length)} of {filteredAlpha.length}
                {alphaTopLimit !== 'ALL' && matchingAlpha.length > filteredAlpha.length
                  ? ` (Top ${alphaTopLimit} of ${matchingAlpha.length} matching)`
                  : ' Alpha tokens'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={safeAlphaPage <= 1}
                  onClick={() => setAlphaPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-md border border-white/[0.1] text-slate-300 disabled:opacity-35 hover:bg-white/[0.05]"
                  aria-label="Previous Alpha page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono tabular-nums text-slate-200 px-1">
                  {safeAlphaPage} / {alphaTotalPages}
                </span>
                <button
                  disabled={safeAlphaPage >= alphaTotalPages}
                  onClick={() => setAlphaPage((p) => Math.min(alphaTotalPages, p + 1))}
                  className="p-1.5 rounded-md border border-white/[0.1] text-slate-300 disabled:opacity-35 hover:bg-white/[0.05]"
                  aria-label="Next Alpha page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
      {/* Unified Filter & Search Bar */}
      <div data-tour="explorer-toolbar" className="p-4 rounded-xl qb-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search symbol or coin..."
                className="w-full pl-9 pr-8 py-1.5 text-sm bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
              <span className="hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono text-slate-500 border border-white/[0.08] rounded absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                /
              </span>
            </div>

            <select
              value={priceTier}
              onChange={(e) => handlePriceTierChange(e.target.value as typeof priceTier)}
              aria-label="Filter by asset price bracket"
              className="px-3 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-sky-400/60"
            >
              <option value="ALL">Price: Any ($)</option>
              <option value="UNDER_1">Under $1</option>
              <option value="1_10">$1 – $10</option>
              <option value="10_100">$10 – $100</option>
              <option value="100_1000">$100 – $1,000</option>
              <option value="OVER_1000">$1,000+</option>
              <option value="CUSTOM">Custom Price Range...</option>
            </select>

            <select
              value={exchangeFilter}
              onChange={(e) => {
                setExchangeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by exchange"
              className="px-3 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-sky-400/60"
            >
              <option value="ALL">All Platforms (Binance + Bybit)</option>
              <option value="Binance">Binance</option>
              <option value="Bybit">Bybit</option>
            </select>

            <div className="flex items-center gap-0.5 p-1 bg-[#06090F] border border-white/[0.08] rounded-lg">
              {(longOnlyMode
                ? (['ALL', 'BULLISH', 'NEUTRAL'] as const)
                : (['ALL', 'BULLISH', 'NEUTRAL', 'BEARISH'] as const)
              ).map((sig) => (
                <button
                  key={sig}
                  onClick={() => {
                    setSignalFilter(sig);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    signalFilter === sig
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-400/25'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {sig === 'ALL'
                    ? 'All Signals'
                    : sig === 'BULLISH' && longOnlyMode
                      ? 'Longs Only'
                      : sig.charAt(0) + sig.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                filtersExpanded || activeFilterCount > 0
                  ? 'border-sky-400/35 bg-sky-500/15 text-sky-200'
                  : 'border-white/[0.1] bg-[#06090F] text-slate-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#06090F] border border-white/[0.1]">
              <button
                type="button"
                onClick={() => setSpotViewMode('table')}
                aria-label="Table view"
                title="Precision Data Table"
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors ${
                  spotViewMode === 'table'
                    ? 'bg-sky-500/20 text-sky-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Table</span>
              </button>
              <button
                type="button"
                onClick={() => setSpotViewMode('grid')}
                aria-label="Visual card grid view"
                title="Visual Cards Grid"
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors ${
                  spotViewMode === 'grid'
                    ? 'bg-sky-500/20 text-sky-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cards</span>
              </button>
            </div>
            {onOpenAlertModal && (
              <button
                onClick={() => onOpenAlertModal(undefined, 'configure')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Price Alerts</span>
                {activeAlertCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] text-sky-300">
                    ({activeAlertCount})
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exportingCsv || !canExportReports}
              title={canExportReports ? 'Download authenticated CSV snapshot' : 'Report Exports locked by package or Admin'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                canExportReports
                  ? 'border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-50'
                  : 'border-amber-500/25 bg-amber-500/5 text-amber-300/75 cursor-not-allowed'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              {exportingCsv ? 'Exporting...' : canExportReports ? 'Export CSV' : 'Export Locked'}
            </button>
          </div>
        </div>

        {/* Expanded Price & Quantitative Attribute Filter Matrix */}
        {filtersExpanded && (
          <div className="pt-3 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 block">Price Range ($ USD)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={minPriceInput}
                  onChange={(e) => {
                    setMinPriceInput(e.target.value);
                    setPriceTier('CUSTOM');
                    setPage(1);
                  }}
                  placeholder="Min $"
                  aria-label="Minimum price in USD"
                  className="w-full px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-100 font-mono tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
                />
                <span className="text-slate-500">–</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={maxPriceInput}
                  onChange={(e) => {
                    setMaxPriceInput(e.target.value);
                    setPriceTier('CUSTOM');
                    setPage(1);
                  }}
                  placeholder="Max $"
                  aria-label="Maximum price in USD"
                  className="w-full px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-100 font-mono tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 block">24H Price Move</label>
              <select
                value={changeFilter}
                onChange={(e) => {
                  setChangeFilter(e.target.value as typeof changeFilter);
                  setPage(1);
                }}
                aria-label="Filter by 24-hour price change"
                className="w-full px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-sky-400/60"
              >
                <option value="ALL">Any 24H Move</option>
                <option value="POSITIVE">Positive (&gt; 0%)</option>
                <option value="GAINERS_2">Gainers (≥ +2%)</option>
                <option value="GAINERS_5">Strong Rally (≥ +5%)</option>
                <option value="NEGATIVE">Negative (&lt; 0%)</option>
                <option value="PULLBACK_3">Pullback (≤ -3%)</option>
                <option value="VOLATILE_5">High Volatility (|Δ| ≥ 5%)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 block">Market Cap &amp; Liquidity</label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={minMcap}
                  onChange={(e) => {
                    setMinMcap(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by market cap"
                  className="w-full px-2 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-sky-400/60"
                >
                  <option value="0">Any MCap</option>
                  <option value="100000000">$100M+</option>
                  <option value="1000000000">$1B+</option>
                  <option value="10000000000">$10B+</option>
                </select>
                <select
                  value={minVol}
                  onChange={(e) => {
                    setMinVol(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by 24H volume"
                  className="w-full px-2 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-sky-400/60"
                >
                  <option value="0">Any Vol</option>
                  <option value="10000000">$10M+</option>
                  <option value="50000000">$50M+</option>
                  <option value="500000000">$500M+</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 block">RSI (14) Zone</label>
              <select
                value={rsiFilter}
                onChange={(e) => {
                  setRsiFilter(e.target.value as typeof rsiFilter);
                  setPage(1);
                }}
                aria-label="Filter by RSI zone"
                className="w-full px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-sky-400/60"
              >
                <option value="ALL">Any RSI (14)</option>
                <option value="OVERSOLD">Oversold (≤ 35)</option>
                <option value="MID">Balanced (35 – 65)</option>
                <option value="OVERBOUGHT">Overbought (≥ 65)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 block">Trend &amp; 24H Forecast</label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={trendFilter}
                  onChange={(e) => {
                    setTrendFilter(e.target.value as typeof trendFilter);
                    setPage(1);
                  }}
                  aria-label="Filter by trend"
                  className="w-full px-2 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-sky-400/60"
                >
                  <option value="ALL">All Trends</option>
                  <option value="Bullish">Bullish</option>
                  <option value="Neutral">Neutral</option>
                  {!longOnlyMode && <option value="Bearish">Bearish</option>}
                </select>
                <select
                  value={forecastFilter}
                  onChange={(e) => {
                    setForecastFilter(e.target.value as typeof forecastFilter);
                    setPage(1);
                  }}
                  aria-label="Filter by 24H forecast"
                  className="w-full px-2 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-sky-400/60"
                >
                  <option value="ALL">Any ML 24H</option>
                  <option value="UPSIDE">Upside (&gt;0%)</option>
                  <option value="STRONG_UP">Strong (+2%+)</option>
                  {!longOnlyMode && <option value="DOWNSIDE">Downside (&lt;0%)</option>}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 block">Personal Scope</label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setWatchlistOnly((v) => !v);
                    setPage(1);
                  }}
                  className={`flex-1 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                    watchlistOnly
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                      : 'border-white/[0.1] bg-[#06090F] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Starred ({watchlistSymbols.size})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAlertsOnly((v) => !v);
                    setPage(1);
                  }}
                  className={`flex-1 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                    alertsOnly
                      ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                      : 'border-white/[0.1] bg-[#06090F] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Alerted ({activeAlertSymbols?.size ?? 0})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Saved Screener Presets Strip */}
        {user && (
          <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 mr-1">
                <Bookmark className="w-3 h-3 text-sky-400" />
                Saved Presets:
              </span>
              {presets.length === 0 ? (
                <span className="text-[11px] text-slate-500">None yet — save your current filter stack</span>
              ) : (
                presets.map((preset) => (
                  <div
                    key={preset.id}
                    className={`inline-flex items-center rounded-md border overflow-hidden ${
                      preset.alertEnabled
                        ? 'border-sky-500/45 bg-sky-500/10'
                        : 'border-white/[0.1] bg-[#06090F]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="px-2 py-1 text-[11px] font-medium text-slate-200 hover:text-sky-300 hover:bg-white/[0.04] whitespace-nowrap"
                    >
                      {preset.name}
                    </button>
                    <button
                      type="button"
                      disabled={togglingPresetId === preset.id}
                      onClick={() => handleTogglePresetAlert(preset)}
                      title={
                        preset.alertEnabled
                          ? `Background auto-alerts ON${
                              preset.lastMatchedSymbols?.length
                                ? ` · Last matched: ${preset.lastMatchedSymbols.join(', ')}`
                                : ''
                            }`
                          : 'Enable background screener auto-alerts for new matches'
                      }
                      aria-label={`Toggle background alert for preset ${preset.name}`}
                      className={`px-1.5 py-1 border-l border-white/[0.08] transition-colors ${
                        preset.alertEnabled
                          ? 'text-sky-300 bg-sky-500/15 hover:bg-sky-500/25'
                          : 'text-slate-500 hover:text-sky-300'
                      }`}
                    >
                      <Bell className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(preset.id)}
                      aria-label={`Delete preset ${preset.name}`}
                      className="px-1.5 py-1 text-slate-500 hover:text-rose-400 border-l border-white/[0.08]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSavePreset} className="flex items-center gap-1.5">
              <input
                type="text"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="Preset name..."
                maxLength={60}
                className="w-36 sm:w-44 px-2.5 py-1 text-[11px] bg-[#06090F] border border-white/[0.1] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
              <button
                type="submit"
                disabled={savingPreset || !presetNameInput.trim()}
                className="px-2.5 py-1 rounded-md border border-sky-400/35 bg-sky-500/15 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40 whitespace-nowrap"
              >
                {savingPreset ? 'Saving...' : 'Save Preset'}
              </button>
            </form>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono tabular-nums pt-1">
          <span>
            Showing {filtered.length} of {summaries.length} tracked assets
            {longOnlyMode ? ' · Longs-Only active' : ''}
          </span>
          {(minPriceInput || maxPriceInput) && (
            <span className="text-sky-300">
              Price Filter: {minPriceInput ? `$${minPriceInput}` : '$0'} – {maxPriceInput ? `$${maxPriceInput}` : '∞'}
            </span>
          )}
        </div>
      </div>

      {exportError && (
        <div className="px-3.5 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
          {exportError}
        </div>
      )}

      {cohortTelemetry && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-white/[0.06] rounded-xl overflow-hidden border border-white/[0.07] text-xs">
          <div className="px-3.5 py-2.5 bg-[#0B1019]">
            <div className="text-[11px] text-slate-400">Filtered Cohort</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
              {cohortTelemetry.count} Assets
            </div>
          </div>
          <div className="px-3.5 py-2.5 bg-[#0B1019]">
            <div className="text-[11px] text-slate-400">Cohort Advancing</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-emerald-400">
              {cohortTelemetry.advancingPct}%
            </div>
          </div>
          <div className="px-3.5 py-2.5 bg-[#0B1019]">
            <div className="text-[11px] text-slate-400">Mean 24H Return</div>
            <div
              className={`mt-0.5 font-mono tabular-nums font-semibold ${
                cohortTelemetry.meanChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatPct(cohortTelemetry.meanChangePct)}
            </div>
          </div>
          <div className="px-3.5 py-2.5 bg-[#0B1019]">
            <div className="text-[11px] text-slate-400">Coiled / Oversold</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-amber-300">
              {cohortTelemetry.squeezes} TTM · {cohortTelemetry.oversold} RSI≤35
            </div>
          </div>
          <div className="px-3.5 py-2.5 bg-[#0B1019] col-span-2 sm:col-span-1">
            <div className="text-[11px] text-slate-400">Cohort 24H Vol</div>
            <div className="mt-0.5 font-mono tabular-nums font-semibold text-sky-300">
              {formatCompactUsd(cohortTelemetry.volTotal)}
            </div>
          </div>
        </div>
      )}

      {/* High-Density Hairline Data Table or Visual Heat Cards Grid */}
      <div className="rounded-xl qb-panel overflow-hidden">
        {spotViewMode === 'grid' ? (
          <div className="p-4">
            {loading && summaries.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-52 rounded-xl bg-white/[0.03] border border-white/[0.06] animate-pulse"
                  />
                ))}
              </div>
            ) : pageRows.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-400 space-y-3">
                {summaries.length === 0 ? (
                  <div className="space-y-3">
                    <div>Live crypto feed is currently syncing or empty.</div>
                    {onRefreshSpot && (
                      <button
                        type="button"
                        onClick={onRefreshSpot}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-400/35 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Refresh Market Feed
                      </button>
                    )}
                  </div>
                ) : (
                  'No assets match your active filters. Try clearing search or volume constraints.'
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {pageRows.map((row) => {
                  const dispSig = getDisplaySignal(row.signal, longOnlyMode);
                  const sigStyle = getSignalStyles(dispSig.label);
                  const isStarred = watchlistSymbols.has(row.asset.symbol);
                  const hasAlert = activeAlertSymbols?.has(row.asset.symbol) ?? false;
                  const f24 = row.forecast24h;
                  const cp = row.consensusPlan;
                  const pi = f24?.priceIdea;
                  const tp1 = cp?.takeProfit1 ?? pi?.takeProfit1 ?? null;
                  const tp2 = cp?.takeProfit2 ?? pi?.takeProfit2 ?? null;
                  const sl = cp?.stopLoss ?? pi?.stopLoss ?? null;
                  const isShortPlan =
                    cp?.action === 'SHORT' ||
                    (cp?.action === 'WAIT' && cp?.alignmentStatus === 'bounce_downtrend') ||
                    (!cp && pi?.bias === 'Short');
                  const entryRef = cp?.entryPrice ?? row.asset.currentPrice;
                  const clearsFeeFloor =
                    tp1 != null &&
                    meetsMinProfitThreshold({
                      entryPrice: entryRef,
                      tp1,
                      direction: isShortPlan ? 'short' : 'long',
                    });
                  const up = row.asset.change24hPct >= 0;
                  const signalPct = Math.min(100, Math.max(6, Math.round(((dispSig.score + 100) / 200) * 100)));

                  return (
                    <div
                      key={row.asset.symbol}
                      onClick={() => onSelectCoin(row.asset.symbol)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectCoin(row.asset.symbol);
                        }
                      }}
                      className="qb-card-interactive group relative rounded-xl border border-white/[0.08] bg-[#080C14]/85 p-4 text-left cursor-pointer hover:border-sky-400/35 hover:bg-sky-400/[0.03] transition-all flex flex-col justify-between gap-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {row.asset.image ? (
                            <img
                              src={row.asset.image}
                              alt={row.asset.symbol}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full bg-white/[0.04] shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-xs font-mono text-slate-300 shrink-0">
                              {row.asset.symbol.slice(0, 2)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display font-semibold text-sm text-slate-100 group-hover:text-sky-300 transition-colors">
                                {row.asset.symbol}
                              </span>
                              <span className="text-[11px] font-mono text-slate-500 truncate">
                                {row.asset.primaryPair}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400 truncate">
                              {row.asset.name} · Vol {formatCompactUsd(row.asset.volume24h)}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onToggleWatchlist(
                                row.asset.symbol,
                                row.asset.primaryPair,
                                row.asset.exchanges[0] || 'Binance'
                              )
                            }
                            aria-label={`Toggle ${row.asset.symbol} watchlist`}
                            className="p-1.5 rounded-md hover:bg-white/[0.06] text-slate-500 hover:text-amber-300 transition-colors"
                          >
                            <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
                          </button>
                          {onOpenAlertModal && (
                            <button
                              type="button"
                              onClick={() => onOpenAlertModal(row.asset.symbol, 'configure')}
                              aria-label={`Configure price alert for ${row.asset.symbol}`}
                              className={`p-1.5 rounded-md hover:bg-white/[0.06] transition-colors ${
                                hasAlert ? 'text-sky-400' : 'text-slate-500 hover:text-sky-300'
                              }`}
                            >
                              <Bell className={`w-3.5 h-3.5 ${hasAlert ? 'fill-sky-400/20' : ''}`} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <LivePriceValue
                            price={row.asset.currentPrice}
                            className="text-lg font-mono font-semibold tabular-nums text-slate-50 block"
                          />
                          <div
                            className={`text-xs font-mono tabular-nums font-medium mt-0.5 ${
                              up ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(row.asset.change24hPct)} (24H)
                          </div>
                        </div>
                        <MiniSparkline
                          prices={row.asset.sparkline24h ?? extraSparklines[row.asset.symbol]}
                          change24hPct={row.asset.change24hPct}
                          symbol={`${row.asset.symbol}-grid`}
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/[0.06] text-[11px] font-mono tabular-nums">
                        <div>
                          <div className="text-slate-500 font-sans">24H ML</div>
                          {f24 ? (
                            <div className={f24.expectedChangePct >= 0 ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'}>
                              {formatPct(f24.expectedChangePct)}
                            </div>
                          ) : (
                            <div className="text-slate-500">Click</div>
                          )}
                        </div>
                        <div>
                          <div className="text-slate-500 font-sans">RSI (14)</div>
                          <div
                            className={
                              row.rsi14 === null
                                ? 'text-slate-500'
                                : row.rsi14 <= 32
                                  ? 'text-emerald-400 font-medium'
                                  : row.rsi14 >= 68
                                    ? 'text-rose-400 font-medium'
                                    : 'text-slate-200 font-medium'
                            }
                          >
                            {row.rsi14 !== null ? row.rsi14.toFixed(1) : '—'} · {row.trend}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-slate-500 font-sans">TP1 · SL</div>
                          {longOnlyMode && isShortPlan ? (
                            <div className="text-slate-500">Short Off</div>
                          ) : !clearsFeeFloor ? (
                            <div className="text-slate-500">—</div>
                          ) : tp1 != null && sl != null ? (
                            <div className="truncate">
                              <span className="text-emerald-400">{formatPrice(tp1)}</span>
                              <span className="text-slate-500"> / </span>
                              <span className="text-rose-400">{formatPrice(sl)}</span>
                            </div>
                          ) : (
                            <div className="text-slate-500">—</div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className={`w-1.5 h-1.5 rounded-full ${sigStyle.dot}`} />
                            <span className={`font-medium ${sigStyle.text}`}>
                              {dispSig.suppressedShort ? 'Short Off' : dispSig.displayLabel}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {dispSig.suppressedShort
                              ? '—'
                              : `${dispSig.score > 0 ? '+' : ''}${dispSig.score}${tp2 != null ? ` · TP2 ${formatPrice(tp2)}` : ''}`}
                          </span>
                        </div>
                        <div className="w-full h-1 rounded-full bg-white/[0.07] overflow-hidden">
                          <div
                            style={{ width: `${signalPct}%` }}
                            className={`h-full rounded-full transition-all duration-500 ${
                              dispSig.score >= 15
                                ? 'bg-emerald-400'
                                : dispSig.score <= -15
                                  ? 'bg-rose-400'
                                  : 'bg-sky-400'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#080C14] text-xs font-medium text-slate-400">
                <th className="py-3 px-3 w-20">Track</th>
                <th className="py-3 px-4">Asset</th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('price')}
                    className={`inline-flex items-center gap-1 hover:text-slate-100 ${sortBy === 'price' ? 'text-sky-300' : ''}`}
                  >
                    Price <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('change24h')}
                    className={`inline-flex items-center gap-1 hover:text-slate-100 ${sortBy === 'change24h' ? 'text-sky-300' : ''}`}
                  >
                    24H Change <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">24H Chart</th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('volume')}
                    className={`inline-flex items-center gap-1 hover:text-slate-100 ${sortBy === 'volume' ? 'text-sky-300' : ''}`}
                  >
                    24H Volume <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('rsi')}
                    className={`inline-flex items-center gap-1 hover:text-slate-100 ${sortBy === 'rsi' ? 'text-sky-300' : ''}`}
                  >
                    RSI (14) <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Trend</th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('forecast')}
                    className={`inline-flex items-center gap-1 hover:text-slate-100 ${sortBy === 'forecast' ? 'text-sky-300' : ''}`}
                  >
                    AI Forecast (24H) <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">TP1 / TP2 · SL</th>
                <th className="py-3 px-4 text-right">
                  <button
                    onClick={() => toggleSort('signalScore')}
                    className={`inline-flex items-center gap-1 hover:text-slate-100 ${sortBy === 'signalScore' ? 'text-sky-300' : ''}`}
                  >
                    Signal <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-sm">
              {loading && summaries.length === 0 ? (
                Array.from({ length: 10 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={11} className="py-3 px-4">
                      <div className="h-4 bg-white/[0.05] rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-14 text-center text-sm text-slate-400 space-y-3">
                    {summaries.length === 0 ? (
                      <div className="space-y-3">
                        <div>Live crypto feed is currently syncing or empty.</div>
                        {onRefreshSpot && (
                          <button
                            type="button"
                            onClick={onRefreshSpot}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-400/35 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Refresh Market Feed
                          </button>
                        )}
                      </div>
                    ) : (
                      'No assets match your active filters. Try clearing search or volume constraints.'
                    )}
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => {
                  const dispSig = getDisplaySignal(row.signal, longOnlyMode);
                  const sigStyle = getSignalStyles(dispSig.label);
                  const isStarred = watchlistSymbols.has(row.asset.symbol);
                  const hasAlert = activeAlertSymbols?.has(row.asset.symbol) ?? false;
                  const f24 = row.forecast24h;
                  return (
                    <tr
                      key={row.asset.symbol}
                      onClick={() => onSelectCoin(row.asset.symbol)}
                      className="group even:bg-white/[0.022] hover:bg-sky-400/[0.06] cursor-pointer transition-colors duration-150"
                    >
                      <td
                        className="py-2.5 px-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() =>
                              onToggleWatchlist(
                                row.asset.symbol,
                                row.asset.primaryPair,
                                row.asset.exchanges[0] || 'Binance'
                              )
                            }
                            aria-label={`Toggle ${row.asset.symbol} watchlist`}
                            className="p-1 rounded hover:bg-white/[0.06] text-slate-500 hover:text-amber-300 transition-colors"
                          >
                            <Star
                              className={`w-4 h-4 ${isStarred ? 'fill-amber-400 text-amber-400' : ''}`}
                            />
                          </button>
                          {onOpenAlertModal && (
                            <button
                              onClick={() => onOpenAlertModal(row.asset.symbol, 'configure')}
                              aria-label={`Configure price alert for ${row.asset.symbol}`}
                              title={`Set price alert for ${row.asset.symbol}`}
                              className={`p-1 rounded hover:bg-white/[0.06] transition-colors ${
                                hasAlert ? 'text-sky-400' : 'text-slate-500 hover:text-sky-300'
                              }`}
                            >
                              <Bell className={`w-4 h-4 ${hasAlert ? 'fill-sky-400/20' : ''}`} />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3">
                          {row.asset.image ? (
                            <img
                              src={row.asset.image}
                              alt={row.asset.symbol}
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded-full bg-white/[0.04] shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-white/[0.06] flex items-center justify-center text-[10px] font-mono text-slate-300 shrink-0">
                              {row.asset.symbol.slice(0, 2)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-display font-semibold text-slate-100 group-hover:text-sky-300 transition-colors leading-tight">
                              {row.asset.symbol}
                            </div>
                            <div className="text-xs text-slate-400 truncate max-w-[240px]">
                              {row.asset.name} · {row.asset.exchanges.slice(0, 3).join('/')}
                              {row.asset.exchanges.length > 3 ? ` +${row.asset.exchanges.length - 3}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-100">
                        <LivePriceValue price={row.asset.currentPrice} />
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                          row.asset.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(row.asset.change24hPct)}
                      </td>
                      <td className="py-2 px-4 text-right">
                        <MiniSparkline
                          prices={row.asset.sparkline24h ?? extraSparklines[row.asset.symbol]}
                          change24hPct={row.asset.change24hPct}
                          symbol={row.asset.symbol}
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {formatCompactUsd(row.asset.volume24h)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {row.rsi14 !== null ? (
                          <div className="inline-flex flex-col items-end gap-1">
                            <span
                              className={
                                row.rsi14 <= 32
                                  ? 'text-emerald-400'
                                  : row.rsi14 >= 68
                                    ? 'text-rose-400'
                                    : 'text-slate-200'
                              }
                            >
                              {row.rsi14.toFixed(1)}
                            </span>
                            <div className="w-12 h-1 rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                style={{ width: `${Math.max(4, Math.min(100, row.rsi14))}%` }}
                                className={`h-full rounded-full ${
                                  row.rsi14 <= 32
                                    ? 'bg-emerald-400'
                                    : row.rsi14 >= 68
                                      ? 'bg-rose-400'
                                      : 'bg-sky-400/75'
                                }`}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium">
                        <span
                          className={
                            row.trend === 'Bullish'
                              ? 'text-emerald-400'
                              : row.trend === 'Bearish'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }
                        >
                          {row.trend}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {f24 ? (
                          <div>
                            <div
                              className={
                                f24.expectedChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }
                            >
                              {formatPct(f24.expectedChangePct)}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatPrice(f24.predictedPrice)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">Click for ML</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {(() => {
                          const cp = row.consensusPlan;
                          const pi = f24?.priceIdea;
                          const tp1 = cp?.takeProfit1 ?? pi?.takeProfit1 ?? null;
                          const tp2 = cp?.takeProfit2 ?? pi?.takeProfit2 ?? null;
                          const sl = cp?.stopLoss ?? pi?.stopLoss ?? null;
                          const isShortPlan =
                            cp?.action === 'SHORT' ||
                            (cp?.action === 'WAIT' && cp?.alignmentStatus === 'bounce_downtrend') ||
                            (!cp && pi?.bias === 'Short');
                          if (longOnlyMode && isShortPlan) {
                            return <span className="text-[11px] text-slate-500 font-sans">Short Off</span>;
                          }
                          const entryRef = cp?.entryPrice ?? row.asset.currentPrice;
                          const rowClearsFee =
                            tp1 != null &&
                            meetsMinProfitThreshold({
                              entryPrice: entryRef,
                              tp1,
                              direction: isShortPlan ? 'short' : 'long',
                            });
                          if (!rowClearsFee) {
                            return <span className="text-xs text-slate-500">—</span>;
                          }
                          if (tp1 != null && sl != null) {
                            return (
                              <div className="text-[11px] leading-tight">
                                <div className="text-emerald-400 font-medium">
                                  {formatPrice(tp1)}
                                  {tp2 != null ? ` · ${formatPrice(tp2)}` : ''}
                                </div>
                                <div className="text-rose-400">SL {formatPrice(sl)}</div>
                              </div>
                            );
                          }
                          return <span className="text-xs text-slate-500">—</span>;
                        })()}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {dispSig.suppressedShort ? (
                          <span className="inline-flex items-center justify-end gap-1.5 text-[11px] font-mono text-slate-500 whitespace-nowrap">
                            Short Off
                          </span>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                            <span className={`w-1.5 h-1.5 rounded-full ${sigStyle.dot}`} />
                            <span className={`text-xs font-medium ${sigStyle.text}`}>
                              {dispSig.displayLabel}
                            </span>
                            <span className="font-mono tabular-nums text-xs text-slate-400">
                              {dispSig.score > 0 ? '+' : ''}
                              {dispSig.score}
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        )}

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-white/[0.07] bg-[#080C14] flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono tabular-nums">
            Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filtered.length)} of {filtered.length} assets
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-md border border-white/[0.1] text-slate-300 disabled:opacity-35 hover:bg-white/[0.05] transition-colors"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums text-slate-200 px-1">
              {safePage} / {totalPages}
            </span>
            <button
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-md border border-white/[0.1] text-slate-300 disabled:opacity-35 hover:bg-white/[0.05] transition-colors"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
