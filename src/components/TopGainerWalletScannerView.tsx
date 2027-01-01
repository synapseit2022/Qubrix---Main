import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  FileSpreadsheet,
  FileText,
  Flame,
  Info,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type {
  BuyerWalletAggregate,
  GainerChainKey,
  GainerScannerResponse,
  GainerSortBy,
  GainerTokenItem,
  GainerWalletDetailResponse,
  GainerWindowDays,
} from '../types/gainerWallet.ts';
import {
  downloadGainerDetailCsv,
  downloadGainerDetailDocx,
  downloadGainerDetailJson,
  downloadGainerDetailPdf,
  downloadGainerDetailXlsx,
  downloadGainerScannerCsv,
  downloadGainerScannerDocx,
  downloadGainerScannerJson,
  downloadGainerScannerPdf,
  downloadGainerScannerXlsx,
} from '../utils/gainerWalletExport.ts';

const WINDOW_OPTIONS: GainerWindowDays[] = [3, 7, 15, 30];

const CHAIN_OPTIONS: Array<{ key: GainerChainKey; label: string }> = [
  { key: 'all', label: 'All Chains' },
  { key: 'solana', label: 'Solana' },
  { key: 'ethereum', label: 'Ethereum' },
  { key: 'base', label: 'Base' },
  { key: 'bsc', label: 'BSC' },
  { key: 'arbitrum', label: 'Arbitrum' },
];

const SORT_OPTIONS: Array<{ key: GainerSortBy; label: string }> = [
  { key: 'gain', label: 'Highest Gain %' },
  { key: 'volume', label: '24H Volume' },
  { key: 'buy_ratio', label: 'Buy Pressure %' },
  { key: 'liquidity', label: 'Liquidity' },
  { key: 'boosts', label: 'DexScreener Boosts' },
];

type WalletTabKey = 'buyers' | 'accumulators' | 'sellers' | 'tape';
type WalletSortKey = 'usd' | 'tokens' | 'net' | 'txs';

function formatUsd(val: number | null | undefined, compact = true): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (compact) {
    if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  }
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: abs < 1 ? 4 : 2,
    maximumFractionDigits: abs < 0.001 ? 8 : abs < 1 ? 6 : 2,
  })}`;
}

function formatTokenPrice(price: number | null | undefined): string {
  if (!price || !Number.isFinite(price)) return '—';
  if (price >= 1000) return `$${price.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toFixed(4)}`;
  if (price >= 0.001) return `$${price.toFixed(6)}`;
  return `$${price.toExponential(3)}`;
}

function formatAmount(amt: number): string {
  if (!Number.isFinite(amt) || amt === 0) return '0';
  const abs = Math.abs(amt);
  if (abs >= 1_000_000_000) return `${(amt / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(amt / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(amt / 1_000).toFixed(2)}K`;
  if (abs >= 1) return amt.toFixed(2);
  return amt.toFixed(4);
}

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

function shortenAddr(addr: string): string {
  if (!addr) return '—';
  if (addr.length <= 13) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function timeAgo(iso: string): string {
  if (!iso) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function getWalletBadgeClass(label: BuyerWalletAggregate['label']): string {
  switch (label) {
    case 'Top Whale Buyer':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
    case 'Whale Accumulator':
      return 'bg-sky-500/20 text-sky-300 border-sky-400/40';
    case 'Repeat Buyer':
      return 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40';
    case 'Active Accumulator':
      return 'bg-emerald-500/10 text-emerald-200 border-emerald-400/25';
    case 'Heavy Seller':
      return 'bg-rose-500/20 text-rose-300 border-rose-400/35';
    default:
      return 'bg-slate-500/15 text-slate-300 border-slate-400/25';
  }
}

export const TopGainerWalletScannerView: React.FC = () => {
  const { getToken } = useAuth();

  // Filter / window / pagination state
  const [windowDays, setWindowDays] = useState<GainerWindowDays>(7);
  const [windowOffset, setWindowOffset] = useState<number>(0);
  const [chainFilter, setChainFilter] = useState<GainerChainKey>('all');
  const [sortBy, setSortBy] = useState<GainerSortBy>('gain');
  const [minLiquidity, setMinLiquidity] = useState<number>(0);
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeQuery, setActiveQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  // Scanner response state
  const [scanner, setScanner] = useState<GainerScannerResponse | null>(null);
  const [scannerLoading, setScannerLoading] = useState<boolean>(true);
  const [scannerError, setScannerError] = useState<string | null>(null);

  // Selected token & wallet detail state
  const [selectedToken, setSelectedToken] = useState<GainerTokenItem | null>(null);
  const [detail, setDetail] = useState<GainerWalletDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Wallet table view controls
  const [walletTab, setWalletTab] = useState<WalletTabKey>('buyers');
  const [walletSort, setWalletSort] = useState<WalletSortKey>('usd');
  const [walletSearch, setWalletSearch] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openExportMenu, setOpenExportMenu] = useState<'scanner' | 'detail' | null>(null);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const scannerMenuRef = useRef<HTMLDivElement | null>(null);
  const detailMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openExportMenu) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        scannerMenuRef.current?.contains(target) ||
        detailMenuRef.current?.contains(target)
      ) {
        return;
      }
      setOpenExportMenu(null);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [openExportMenu]);

  const showExportNotice = useCallback((msg: string) => {
    setExportNotice(msg);
    window.setTimeout(() => setExportNotice((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  const handleScannerExport = useCallback(
    async (format: 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json') => {
      if (!scanner || scanner.items.length === 0) return;
      setOpenExportMenu(null);
      setExportBusy(`scanner:${format}`);
      const meta = {
        chainFilter,
        sortBy,
        minLiquidity,
        searchQuery: activeQuery.trim() || undefined,
      };
      try {
        if (format === 'pdf') downloadGainerScannerPdf(scanner, meta);
        else if (format === 'xlsx') await downloadGainerScannerXlsx(scanner, meta);
        else if (format === 'docx') downloadGainerScannerDocx(scanner, meta);
        else if (format === 'csv') downloadGainerScannerCsv(scanner, meta);
        else downloadGainerScannerJson(scanner, meta);
        showExportNotice(`Scanner ${format.toUpperCase()} report downloaded.`);
      } catch (err) {
        showExportNotice(
          err instanceof Error ? `Export failed: ${err.message}` : 'Report export failed.'
        );
      } finally {
        setExportBusy(null);
      }
    },
    [scanner, chainFilter, sortBy, minLiquidity, activeQuery, showExportNotice]
  );

  const handleDetailExport = useCallback(
    async (format: 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json') => {
      if (!detail) return;
      setOpenExportMenu(null);
      setExportBusy(`detail:${format}`);
      try {
        if (format === 'pdf') downloadGainerDetailPdf(detail, windowDays);
        else if (format === 'xlsx') await downloadGainerDetailXlsx(detail, windowDays);
        else if (format === 'docx') downloadGainerDetailDocx(detail, windowDays);
        else if (format === 'csv') downloadGainerDetailCsv(detail, windowDays);
        else downloadGainerDetailJson(detail, windowDays);
        showExportNotice(`${detail.token.symbol} ${format.toUpperCase()} dossier downloaded.`);
      } catch (err) {
        showExportNotice(
          err instanceof Error ? `Export failed: ${err.message}` : 'Report export failed.'
        );
      } finally {
        setExportBusy(null);
      }
    },
    [detail, windowDays, showExportNotice]
  );

  const handleCopy = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
  };

  const loadScanner = useCallback(async () => {
    setScannerLoading(true);
    setScannerError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Please sign in to scan live DexScreener gainers.');
      const qs = new URLSearchParams({
        windowDays: String(windowDays),
        windowOffset: String(windowOffset),
        chain: chainFilter,
        sortBy,
        minLiquidity: String(minLiquidity),
        page: String(page),
        pageSize: '12',
      });
      if (activeQuery.trim()) qs.set('q', activeQuery.trim());

      const res = await siteFetch(`/api/gainers/scanner?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({}))) as Partial<GainerScannerResponse> & {
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || `Scan failed (${res.status})`);
      const data = json as GainerScannerResponse;
      setScanner(data);
      if (data.items.length > 0) {
        setSelectedToken((prev) =>
          prev && data.items.some((i) => i.id === prev.id) ? prev : data.items[0]
        );
      } else {
        setSelectedToken(null);
        setDetail(null);
      }
    } catch (err) {
      setScannerError(err instanceof Error ? err.message : 'Unable to scan DexScreener.');
    } finally {
      setScannerLoading(false);
    }
  }, [getToken, windowDays, windowOffset, chainFilter, sortBy, minLiquidity, page, activeQuery]);

  useEffect(() => {
    void loadScanner();
  }, [loadScanner]);

  const loadWalletDetail = useCallback(
    async (tok: GainerTokenItem) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const token = await getToken();
        if (!token) throw new Error('Authentication required.');
        const qs = new URLSearchParams({
          chain: tok.chainId || 'solana',
          symbol: tok.symbol,
          windowDays: String(windowDays),
        });
        if (tok.tokenAddress) qs.set('tokenAddress', tok.tokenAddress);
        if (tok.pairAddress) qs.set('pairAddress', tok.pairAddress);

        const res = await siteFetch(`/api/gainers/wallet-detail?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json().catch(() => ({}))) as Partial<GainerWalletDetailResponse> & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || `Wallet lookup failed (${res.status})`);
        setDetail(json as GainerWalletDetailResponse);
      } catch (err) {
        setDetailError(err instanceof Error ? err.message : 'Failed to load buyer wallets.');
      } finally {
        setDetailLoading(false);
      }
    },
    [getToken, windowDays]
  );

  useEffect(() => {
    if (selectedToken) {
      void loadWalletDetail(selectedToken);
    }
  }, [selectedToken, loadWalletDetail]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveQuery(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setActiveQuery('');
    setPage(1);
  };

  const activeWalletRows = useMemo(() => {
    if (!detail) return [];
    let rows: BuyerWalletAggregate[] =
      walletTab === 'accumulators'
        ? detail.topAccumulators
        : walletTab === 'sellers'
          ? detail.topSellers
          : detail.topBuyers;

    const q = walletSearch.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (r) =>
          r.walletAddress.toLowerCase().includes(q) ||
          r.label.toLowerCase().includes(q)
      );
    }

    const sorted = [...rows];
    sorted.sort((a, b) => {
      if (walletTab === 'sellers') return b.totalSoldUsd - a.totalSoldUsd;
      switch (walletSort) {
        case 'tokens':
          return b.totalBoughtTokens - a.totalBoughtTokens;
        case 'net':
          return b.netAccumulatedUsd - a.netAccumulatedUsd;
        case 'txs':
          return b.buyTxCount - a.buyTxCount;
        case 'usd':
        default:
          return b.totalBoughtUsd - a.totalBoughtUsd;
      }
    });
    return sorted;
  }, [detail, walletTab, walletSort, walletSearch]);

  const filteredTrades = useMemo(() => {
    if (!detail) return [];
    const q = walletSearch.trim().toLowerCase();
    if (!q) return detail.recentTrades;
    return detail.recentTrades.filter(
      (t) =>
        t.walletAddress.toLowerCase().includes(q) ||
        t.txHash.toLowerCase().includes(q) ||
        t.kind.includes(q)
    );
  }, [detail, walletSearch]);

  const activeTok = detail?.token ?? selectedToken;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header & Feature Overview */}
      <section className="p-4 sm:p-5 rounded-xl qb-panel border border-white/[0.08] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Flame className="w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0" />
              Top Gainer &amp; Buyer Wallet Scanner
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-4xl">
              Scan DexScreener &amp; on-chain DEX pools across 3, 7, 15, or 30-day windows (with Previous / Next period navigation), see exactly which wallets are buying the most coins by USD and token amount, and read the data-backed reasons why each token is gaining.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exportNotice && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                {exportNotice}
              </span>
            )}
            <div ref={scannerMenuRef} className="relative">
              <button
                type="button"
                disabled={!scanner || scanner.items.length === 0 || Boolean(exportBusy)}
                onClick={() =>
                  setOpenExportMenu((cur) => (cur === 'scanner' ? null : 'scanner'))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold transition-colors shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                {exportBusy?.startsWith('scanner:') ? 'Exporting...' : 'Download Report'}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {openExportMenu === 'scanner' && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1320] shadow-xl py-1.5 z-40">
                  <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-500 border-b border-slate-100 dark:border-white/[0.06] mb-1">
                    Scanner List ({scanner?.items.length ?? 0} coins)
                  </div>
                  {[
                    { key: 'pdf' as const, label: 'PDF Report', sub: 'Styled executive layout', icon: FileText },
                    { key: 'xlsx' as const, label: 'Excel Workbook', sub: '.xlsx multi-sheet', icon: FileSpreadsheet },
                    { key: 'docx' as const, label: 'Word Document', sub: '.docx formatted report', icon: FileText },
                    { key: 'csv' as const, label: 'CSV Spreadsheet', sub: 'Raw tabular export', icon: FileSpreadsheet },
                    { key: 'json' as const, label: 'JSON Data', sub: 'Structured snapshot', icon: FileCode },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => void handleScannerExport(opt.key)}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                      >
                        <Icon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                            {opt.label}
                          </div>
                          <div className="text-[10px] text-slate-500">{opt.sub}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadScanner()}
              disabled={scannerLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scannerLoading ? 'animate-spin' : ''}`} />
              Rescan Live
            </button>
          </div>
        </div>

        {/* Window Selector + Previous / Next Window Navigation */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1 border-t border-slate-200 dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
              Timeframe:
            </span>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] p-0.5">
              {WINDOW_OPTIONS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setWindowDays(w);
                    setWindowOffset(0);
                    setPage(1);
                    setActiveQuery('');
                    setSearchInput('');
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-mono font-semibold transition-colors ${
                    windowDays === w
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {w}D
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] p-0.5">
              <button
                type="button"
                disabled={scanner ? !scanner.hasPrevWindow : false}
                onClick={() => {
                  setWindowOffset((o) => o + 1);
                  setPage(1);
                  setActiveQuery('');
                  setSearchInput('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.08] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev {windowDays}D
              </button>
              <span className="px-2.5 py-1 text-[11px] font-mono text-sky-600 dark:text-sky-300 whitespace-nowrap">
                {scanner?.windowLabel || 'Loading...'}
                {windowOffset === 0 ? ' · LIVE' : ` · -${windowOffset}`}
              </span>
              <button
                type="button"
                disabled={windowOffset === 0}
                onClick={() => {
                  setWindowOffset((o) => Math.max(0, o - 1));
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.08] disabled:opacity-40"
              >
                Next {windowDays}D
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Search DexScreener + Chain + Sort + Min Liq */}
          <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 sm:flex-initial min-w-[210px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search DexScreener symbol / CA..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
              />
              {(searchInput || activeQuery) && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold transition-colors"
            >
              Search
            </button>
            <select
              value={chainFilter}
              onChange={(e) => {
                setChainFilter(e.target.value as GainerChainKey);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              {CHAIN_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                  {scanner?.chainCounts?.[c.key] !== undefined ? ` (${scanner.chainCounts[c.key]})` : ''}
                </option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as GainerSortBy);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              {SORT_OPTIONS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <select
              value={minLiquidity}
              onChange={(e) => {
                setMinLiquidity(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              <option value={0}>Any Liquidity</option>
              <option value={10000}>Liq ≥ $10K</option>
              <option value={50000}>Liq ≥ $50K</option>
              <option value={100000}>Liq ≥ $100K</option>
              <option value={500000}>Liq ≥ $500K</option>
            </select>
          </form>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          <div className="p-3 rounded-lg bg-slate-50/80 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
            <div className="text-[10px] font-mono uppercase text-slate-500">Top {windowDays}D Gainer</div>
            <div className="text-sm sm:text-base font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5 truncate">
              {scanner ? `${scanner.summary.topSymbol} ${formatPct(scanner.summary.topGainPct)}` : '—'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50/80 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
            <div className="text-[10px] font-mono uppercase text-slate-500">Window Avg Gain</div>
            <div className="text-sm sm:text-base font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {scanner ? formatPct(scanner.summary.avgGainPct) : '—'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50/80 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
            <div className="text-[10px] font-mono uppercase text-slate-500">24H Tracked Volume</div>
            <div className="text-sm sm:text-base font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
              {scanner ? formatUsd(scanner.summary.totalVolume24hUsd) : '—'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50/80 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
            <div className="text-[10px] font-mono uppercase text-slate-500">Avg Buy Ratio</div>
            <div className="text-sm sm:text-base font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-300 mt-0.5">
              {scanner ? `${scanner.summary.avgBuyRatioPct.toFixed(1)}%` : '—'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50/80 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07] col-span-2 md:col-span-1">
            <div className="text-[10px] font-mono uppercase text-slate-500">Matched Coins</div>
            <div className="text-sm sm:text-base font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {scanner ? `${scanner.totalMatched} coins` : '—'}
            </div>
          </div>
        </div>

        {scanner?.dataSourceNote && (
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>{scanner.dataSourceNote}</span>
          </div>
        )}
      </section>

      {scannerError && (
        <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-400/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{scannerError}</span>
        </div>
      )}

      {/* Main Split Grid: Gainer List + Buyer Wallet Intelligence */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* LEFT: Top Gainers Coin List with Prev / Next pagination */}
        <section className="xl:col-span-4 rounded-xl qb-panel border border-white/[0.08] overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-mono uppercase tracking-wider font-semibold text-slate-700 dark:text-slate-200">
                Top {windowDays}D Gainers
              </h3>
              <p className="text-[10px] text-slate-500">
                Click any coin to inspect top buyer wallets &amp; drivers
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              Page {scanner?.page ?? 1}/{scanner?.totalPages ?? 1}
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[720px] overflow-y-auto">
            {scannerLoading ? (
              <div className="p-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
                <span>Scanning DexScreener &amp; on-chain pools...</span>
              </div>
            ) : !scanner || scanner.items.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No matching top-gainer tokens found for this filter/window. Try clearing filters or stepping to the next period.
              </div>
            ) : (
              scanner.items.map((item, idx) => {
                const isSelected = selectedToken?.id === item.id;
                const rank = ((scanner.page - 1) * scanner.pageSize) + idx + 1;
                const positive = item.windowGainPct >= 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedToken(item)}
                    className={`w-full text-left p-3.5 transition-colors space-y-2 ${
                      isSelected
                        ? 'bg-sky-500/12 border-l-2 border-l-sky-400'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-[11px] font-mono text-slate-500 w-5 shrink-0">
                          #{rank}
                        </span>
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.symbol}
                            className="w-7 h-7 rounded-full object-cover border border-white/[0.1] shrink-0"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-sky-500/15 border border-sky-400/30 text-[10px] font-mono font-bold text-sky-300 flex items-center justify-center shrink-0">
                            {item.symbol.slice(0, 2)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-50 truncate">
                              {item.symbol}
                            </span>
                            <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300">
                              {item.chainLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{item.name}</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-mono font-bold tabular-nums ${
                            positive
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatPct(item.windowGainPct)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {formatTokenPrice(item.priceUsd)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400 pl-7">
                      <div>
                        Vol: <span className="text-slate-700 dark:text-slate-200">{formatUsd(item.volume24hUsd)}</span>
                      </div>
                      <div>
                        Liq: <span className="text-slate-700 dark:text-slate-200">{formatUsd(item.liquidityUsd)}</span>
                      </div>
                      <div className="text-right">
                        Buy:{' '}
                        <span
                          className={
                            item.buyRatioPct >= 55
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-slate-600 dark:text-slate-300'
                          }
                        >
                          {item.buyRatioPct.toFixed(0)}%
                        </span>
                      </div>
                    </div>

                    <div className="pl-7 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span className="truncate">{item.quickReason}</span>
                      {item.boostCount > 0 && (
                        <span className="font-mono text-amber-500 shrink-0">
                          ⚡{item.boostCount}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* List Pagination Prev / Next */}
          <div className="px-3 py-2.5 border-t border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={!scanner || scanner.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.08] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="font-mono text-[11px] text-slate-500">
              {scanner ? `${scanner.items.length} of ${scanner.totalMatched}` : '—'}
            </span>
            <button
              type="button"
              disabled={!scanner || scanner.page >= scanner.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.08] disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* RIGHT: Selected Token Deep Analysis & Top Buyer Wallets */}
        <section className="xl:col-span-8 space-y-4">
          {!activeTok ? (
            <div className="p-12 rounded-xl qb-panel border border-white/[0.08] text-center text-xs text-slate-500">
              Select a top-gaining coin on the left to inspect why it is gaining and who is buying the most.
            </div>
          ) : (
            <>
              {/* Token Detail Header + Metrics + Sparkline */}
              <div className="p-4 sm:p-5 rounded-xl qb-panel border border-white/[0.08] space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {activeTok.imageUrl ? (
                      <img
                        src={activeTok.imageUrl}
                        alt={activeTok.symbol}
                        className="w-11 h-11 rounded-full object-cover border border-white/[0.14] shrink-0"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-sm font-mono font-bold text-emerald-300 flex items-center justify-center shrink-0">
                        {activeTok.symbol.slice(0, 3)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-50">
                          {activeTok.symbol}
                        </h3>
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {activeTok.name}
                        </span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-400/30">
                          {activeTok.chainLabel} · {activeTok.dexId}
                        </span>
                      </div>
                      {activeTok.tokenAddress && (
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-mono text-slate-500">
                          <span>CA: {shortenAddr(activeTok.tokenAddress)}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy('ca', activeTok.tokenAddress)}
                            className="inline-flex items-center gap-1 text-sky-500 hover:text-sky-300"
                          >
                            {copiedKey === 'ca' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedKey === 'ca' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div ref={detailMenuRef} className="relative">
                      <button
                        type="button"
                        disabled={!detail || detailLoading || Boolean(exportBusy)}
                        onClick={() =>
                          setOpenExportMenu((cur) => (cur === 'detail' ? null : 'detail'))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/35 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 disabled:opacity-45 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {exportBusy?.startsWith('detail:') ? 'Exporting...' : 'Token Report'}
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      {openExportMenu === 'detail' && (
                        <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1320] shadow-xl py-1.5 z-40">
                          <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-500 border-b border-slate-100 dark:border-white/[0.06] mb-1">
                            {activeTok.symbol} Buyer Wallet Dossier
                          </div>
                          {[
                            { key: 'pdf' as const, label: 'PDF Dossier', sub: 'Drivers, wallets & tape', icon: FileText },
                            { key: 'xlsx' as const, label: 'Excel Workbook', sub: '6-sheet full dataset', icon: FileSpreadsheet },
                            { key: 'docx' as const, label: 'Word Document', sub: '.docx research brief', icon: FileText },
                            { key: 'csv' as const, label: 'CSV Export', sub: 'Buyers + swap tape', icon: FileSpreadsheet },
                            { key: 'json' as const, label: 'JSON Export', sub: 'Full raw wallet JSON', icon: FileCode },
                          ].map((opt) => {
                            const Icon = opt.icon;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => void handleDetailExport(opt.key)}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                              >
                                <Icon className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                                    {opt.label}
                                  </div>
                                  <div className="text-[10px] text-slate-500">{opt.sub}</div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <a
                      href={activeTok.dexScreenerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25"
                    >
                      DexScreener
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={activeTok.explorerTokenUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-100 dark:bg-white/[0.04] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/[0.08]"
                    >
                      Explorer
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={detailLoading}
                      onClick={() => selectedToken && void loadWalletDetail(selectedToken)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs text-slate-600 dark:text-slate-300 hover:text-white"
                      title="Refresh wallet scan"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${detailLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Live Price Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">Live Price</div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-slate-50 mt-0.5 tabular-nums">
                      {formatTokenPrice(activeTok.priceUsd)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">{windowDays}D Gain</div>
                    <div
                      className={`text-xs sm:text-sm font-mono font-bold mt-0.5 tabular-nums ${
                        activeTok.windowGainPct >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatPct(activeTok.windowGainPct)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">24H Volume</div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-sky-600 dark:text-sky-400 mt-0.5 tabular-nums">
                      {formatUsd(activeTok.volume24hUsd)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">Liquidity</div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                      {formatUsd(activeTok.liquidityUsd)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">FDV / MCap</div>
                    <div className="text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                      {formatUsd(activeTok.marketCapUsd ?? activeTok.fdvUsd)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.07]">
                    <div className="text-[10px] font-mono uppercase text-slate-500">24H Buys/Sells</div>
                    <div className="text-xs sm:text-sm font-mono font-bold mt-0.5 tabular-nums">
                      <span className="text-emerald-500">{activeTok.buys24h}</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-rose-500">{activeTok.sells24h}</span>
                    </div>
                  </div>
                </div>

                {/* OHLCV Price Chart (when available) */}
                {detail && detail.priceHistory.length >= 2 && (
                  <div className="h-44 w-full pt-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={detail.priceHistory}>
                        <defs>
                          <linearGradient id="gainerPriceGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop
                              offset="0%"
                              stopColor={activeTok.windowGainPct >= 0 ? '#10b981' : '#f43f5e'}
                              stopOpacity={0.35}
                            />
                            <stop
                              offset="100%"
                              stopColor={activeTok.windowGainPct >= 0 ? '#10b981' : '#f43f5e'}
                              stopOpacity={0.0}
                            />
                          </linearGradient>
                        </defs>
                        <XAxis
                          dataKey="dateLabel"
                          tick={{ fill: '#64748b', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={['auto', 'auto']}
                          tick={{ fill: '#64748b', fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={58}
                          tickFormatter={(v) => formatTokenPrice(Number(v))}
                        />
                        <RechartsTooltip
                          contentStyle={{
                            backgroundColor: '#0A101A',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: '8px',
                            fontSize: '11px',
                          }}
                          formatter={(value: unknown) => [formatTokenPrice(Number(value)), 'Close']}
                        />
                        <Area
                          type="monotone"
                          dataKey="close"
                          stroke={activeTok.windowGainPct >= 0 ? '#10b981' : '#f43f5e'}
                          strokeWidth={2}
                          fill="url(#gainerPriceGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {activeTok.socials.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                    <span className="text-slate-500 font-mono uppercase">Project Links:</span>
                    {activeTok.socials.map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.1] text-sky-600 dark:text-sky-300 hover:underline"
                      >
                        {s.label}
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {detailError && (
                <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-400/35 text-xs text-rose-200">
                  {detailError}
                </div>
              )}

              {/* WHY IS THIS COIN GAINING? */}
              <div className="p-4 sm:p-5 rounded-xl qb-panel border border-white/[0.08] space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                    Why Is {activeTok.symbol} Gaining?
                  </h3>
                  {detail?.tradeSummary.timeframeCovered && (
                    <span className="text-[11px] font-mono text-slate-500">
                      {detail.tradeSummary.timeframeCovered}
                    </span>
                  )}
                </div>

                {detailLoading && !detail ? (
                  <div className="py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
                    Analyzing on-chain buys, wallets &amp; momentum drivers...
                  </div>
                ) : detail ? (
                  <>
                    <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-400/25 text-xs font-medium text-emerald-800 dark:text-emerald-100">
                      {detail.whyGainingHeadline}
                    </div>

                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {detail.whyGainingBullets.map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-emerald-500 mt-0.5">•</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                      {detail.gainDrivers.map((d) => (
                        <div
                          key={d.factor}
                          className={`p-3 rounded-lg border space-y-1 ${
                            d.status === 'bullish'
                              ? 'bg-emerald-500/[0.06] border-emerald-400/25'
                              : d.status === 'risk'
                                ? 'bg-rose-500/[0.06] border-rose-400/25'
                                : 'bg-amber-500/[0.06] border-amber-400/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {d.factor}
                            </span>
                            <span
                              className={`font-mono font-bold ${
                                d.status === 'bullish'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : d.status === 'risk'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-amber-600 dark:text-amber-300'
                              }`}
                            >
                              {d.metricLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                            {d.explanation}
                          </p>
                        </div>
                      ))}
                    </div>

                    {detail.riskFlags.length > 0 && (
                      <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/30 space-y-1">
                        <div className="text-[11px] font-mono uppercase font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Risk &amp; Concentration Checks
                        </div>
                        {detail.riskFlags.map((flag, i) => (
                          <p key={i} className="text-[11px] text-amber-800 dark:text-amber-100">
                            • {flag}
                          </p>
                        ))}
                      </div>
                    )}
                  </>
                ) : null}
              </div>

              {/* TOP BUYER WALLETS & LIVE SWAP TAPE */}
              <div className="rounded-xl qb-panel border border-white/[0.08] overflow-hidden">
                <div className="p-4 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                        <Wallet className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                        Who Buys The Most — Buyer Wallets ({activeTok.symbol})
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {detail?.dataCoverageNote ||
                          'Verified on-chain buyer wallets ranked by USD & token amount purchased.'}
                      </p>
                    </div>
                    {detail?.tradeSummary.topBuyerWallet && (
                      <div className="text-right text-[11px] font-mono">
                        <div className="text-slate-500 uppercase text-[10px]">#1 Largest Buyer</div>
                        <div className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {shortenAddr(detail.tradeSummary.topBuyerWallet)} ·{' '}
                          {formatUsd(detail.tradeSummary.topBuyerUsd)}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Mini Flow Summary */}
                  {detail && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                      <div className="px-2.5 py-1.5 rounded bg-white dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.07]">
                        <span className="text-slate-500">Tracked Buy Vol: </span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {formatUsd(detail.tradeSummary.totalBuyVolumeUsd)}
                        </span>
                      </div>
                      <div className="px-2.5 py-1.5 rounded bg-white dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.07]">
                        <span className="text-slate-500">Tracked Sell Vol: </span>
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          {formatUsd(detail.tradeSummary.totalSellVolumeUsd)}
                        </span>
                      </div>
                      <div className="px-2.5 py-1.5 rounded bg-white dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.07]">
                        <span className="text-slate-500">Unique Buyers: </span>
                        <span className="text-sky-600 dark:text-sky-400 font-bold">
                          {detail.tradeSummary.uniqueBuyers}
                        </span>
                      </div>
                      <div className="px-2.5 py-1.5 rounded bg-white dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.07]">
                        <span className="text-slate-500">Top 3 Share: </span>
                        <span className="text-amber-600 dark:text-amber-300 font-bold">
                          {detail.tradeSummary.top3BuyerSharePct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Tabs + Sort + Search */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex flex-wrap gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.08] text-xs">
                      {(
                        [
                          { id: 'buyers', label: `Top Buyers (${detail?.topBuyers.length ?? 0})` },
                          { id: 'accumulators', label: `Net Accumulators (${detail?.topAccumulators.length ?? 0})` },
                          { id: 'sellers', label: `Top Sellers (${detail?.topSellers.length ?? 0})` },
                          { id: 'tape', label: `Live Swap Tape (${detail?.recentTrades.length ?? 0})` },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setWalletTab(t.id)}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                            walletTab === t.id
                              ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {(walletTab === 'buyers' || walletTab === 'accumulators') && (
                        <select
                          value={walletSort}
                          onChange={(e) => setWalletSort(e.target.value as WalletSortKey)}
                          className="px-2 py-1 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                        >
                          <option value="usd">Sort: USD Bought</option>
                          <option value="tokens">Sort: Coin Amount</option>
                          <option value="net">Sort: Net Held USD</option>
                          <option value="txs">Sort: Buy TX Count</option>
                        </select>
                      )}
                      <input
                        type="text"
                        value={walletSearch}
                        onChange={(e) => setWalletSearch(e.target.value)}
                        placeholder="Filter wallet / tx..."
                        className="w-40 px-2.5 py-1 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100 placeholder:text-slate-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Table Body */}
                <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                  {detailLoading && !detail ? (
                    <div className="p-10 text-center text-xs text-slate-400">
                      Fetching verified on-chain swap transactions...
                    </div>
                  ) : walletTab === 'tape' ? (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-slate-100 dark:bg-[#080C14] border-b border-slate-200 dark:border-white/[0.08] text-[10px] font-mono uppercase text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3">Time</th>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3">Wallet</th>
                          <th className="py-2.5 px-3 text-right">Coin Amount</th>
                          <th className="py-2.5 px-3 text-right">USD Value</th>
                          <th className="py-2.5 px-3 text-right">Exec Price</th>
                          <th className="py-2.5 px-3 text-right">TX</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                        {filteredTrades.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-500">
                              No live swaps returned for this filter. Use DexScreener link above to inspect full historical traders.
                            </td>
                          </tr>
                        ) : (
                          filteredTrades.map((t) => (
                            <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                              <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                                {timeAgo(t.blockTimestamp)}
                              </td>
                              <td className="py-2 px-3">
                                <span
                                  className={`font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                    t.kind === 'buy'
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {t.kind}
                                </span>
                                {t.isAnomalous && (
                                  <span className="ml-1 text-[9px] font-mono text-amber-500" title="Anomalous trade flagged">
                                    ⚠
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                {shortenAddr(t.walletAddress)}
                              </td>
                              <td className="py-2 px-3 font-mono text-right tabular-nums text-slate-800 dark:text-slate-100">
                                {formatAmount(t.tokenAmount)}
                              </td>
                              <td className="py-2 px-3 font-mono text-right tabular-nums font-semibold text-slate-900 dark:text-slate-50">
                                {formatUsd(t.usdValue, false)}
                              </td>
                              <td className="py-2 px-3 font-mono text-right tabular-nums text-slate-500">
                                {formatTokenPrice(t.priceUsd)}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <a
                                  href={t.explorerTxUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-sky-500 hover:underline font-mono text-[11px]"
                                >
                                  View
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-slate-100 dark:bg-[#080C14] border-b border-slate-200 dark:border-white/[0.08] text-[10px] font-mono uppercase text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3">#</th>
                          <th className="py-2.5 px-3">Buyer Wallet</th>
                          <th className="py-2.5 px-3">Label</th>
                          <th className="py-2.5 px-3 text-right">Coins Bought</th>
                          <th className="py-2.5 px-3 text-right">USD Bought</th>
                          <th className="py-2.5 px-3 text-right">Sold USD</th>
                          <th className="py-2.5 px-3 text-right">Net Held</th>
                          <th className="py-2.5 px-3 text-right">Share</th>
                          <th className="py-2.5 px-3 text-right">Buys / Sells</th>
                          <th className="py-2.5 px-3 text-right">Links</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                        {activeWalletRows.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="py-10 text-center text-slate-500 space-y-2">
                              <Activity className="w-5 h-5 mx-auto text-slate-400" />
                              <div>
                                No live on-chain buyer wallets returned for this pool right now.
                              </div>
                              <a
                                href={activeTok.dexScreenerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-sky-500 hover:underline font-medium"
                              >
                                Open Top Traders directly on DexScreener
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </td>
                          </tr>
                        ) : (
                          activeWalletRows.map((w, i) => (
                            <tr
                              key={w.walletAddress}
                              className="hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                            >
                              <td className="py-2.5 px-3 font-mono text-slate-500">{i + 1}</td>
                              <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-slate-900 dark:text-slate-100 font-medium">
                                    {shortenAddr(w.walletAddress)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(w.walletAddress, w.walletAddress)}
                                    className="text-slate-400 hover:text-sky-400"
                                    title="Copy full wallet address"
                                  >
                                    {copiedKey === w.walletAddress ? (
                                      <Check className="w-3 h-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                  </button>
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Last {timeAgo(w.lastSeenAt)}
                                  {w.avgBuyPriceUsd ? ` · Avg ${formatTokenPrice(w.avgBuyPriceUsd)}` : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className={`text-[10px] font-mono px-2 py-0.5 rounded border ${getWalletBadgeClass(w.label)}`}
                                >
                                  {w.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-right tabular-nums text-slate-800 dark:text-slate-100">
                                {formatAmount(w.totalBoughtTokens)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                                {formatUsd(w.totalBoughtUsd, false)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-right tabular-nums text-rose-600 dark:text-rose-400">
                                {w.totalSoldUsd > 0 ? formatUsd(w.totalSoldUsd, false) : '—'}
                              </td>
                              <td
                                className={`py-2.5 px-3 font-mono text-right tabular-nums font-semibold ${
                                  w.netAccumulatedUsd >= 0
                                    ? 'text-emerald-600 dark:text-emerald-300'
                                    : 'text-rose-600 dark:text-rose-300'
                                }`}
                              >
                                {formatUsd(w.netAccumulatedUsd, false)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-right tabular-nums text-slate-600 dark:text-slate-300">
                                <div>{w.shareOfBuysPct.toFixed(1)}%</div>
                                <div className="w-12 h-1 rounded bg-slate-200 dark:bg-white/[0.08] overflow-hidden ml-auto mt-0.5">
                                  <div
                                    className="h-full bg-emerald-500"
                                    style={{ width: `${Math.min(100, w.shareOfBuysPct)}%` }}
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-right tabular-nums whitespace-nowrap">
                                <span className="text-emerald-500">{w.buyTxCount}</span>
                                <span className="text-slate-500">/</span>
                                <span className="text-rose-500">{w.sellTxCount}</span>
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2 text-[11px] font-mono">
                                  <a
                                    href={w.dexScreenerMakerUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-emerald-500 hover:underline"
                                    title="Filter this wallet's trades on DexScreener"
                                  >
                                    DEX
                                  </a>
                                  <a
                                    href={w.explorerUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sky-500 hover:underline inline-flex items-center gap-0.5"
                                    title="Open wallet on block explorer"
                                  >
                                    Scan
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
