import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  ChevronDown,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GitBranch,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type {
  DiscoveryRunResponse,
  DiscoveryWindowDays,
  ExchangeFilter,
  MonitorRunResponse,
  SmartWalletOverviewResponse,
} from '../types/smartWallet.ts';
import {
  downloadSmartWalletCsv,
  downloadSmartWalletDocx,
  downloadSmartWalletJson,
  downloadSmartWalletPdf,
  downloadSmartWalletXlsx,
} from '../utils/smartWalletExport.ts';
import { ProfitableWalletHunterTab } from './smart-wallet/ProfitableWalletHunterTab.tsx';
import { WalletIntelligenceProfileModal } from './smart-wallet/WalletIntelligenceProfileModal.tsx';
import { WalletRelationshipGraphTab } from './smart-wallet/WalletRelationshipGraphTab.tsx';
import { LiveSmartMoneyMonitorTab } from './smart-wallet/LiveSmartMoneyMonitorTab.tsx';
import { WalletNotificationCenterTab } from './smart-wallet/WalletNotificationCenterTab.tsx';
import { WalletResearchReportCenterTab } from './smart-wallet/WalletResearchReportCenterTab.tsx';
import { NextHigherGainersTab } from './smart-wallet/NextHigherGainersTab.tsx';
import type { SmartWalletModuleId } from '../types/smartWalletPro.ts';

type ModuleTab = SmartWalletModuleId;

interface Props {
  initialModule?: ModuleTab;
  hideInternalTabs?: boolean;
  onSelectModule?: (mod: ModuleTab) => void;
  onOpenCoin?: (symbol: string) => void;
  onNavigateTab?: (
    tab: 'gainer_wallets' | 'gainer_forecast_7d' | 'whale_flow_alerts' | 'gainer_confluence'
  ) => void;
}

const MODULE_TABS: Array<{ id: ModuleTab; num: string; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'discovery', num: '01', label: 'Early Buyer Discovery', icon: Search },
  { id: 'whales', num: '02', label: 'Whale Wallet Tracker', icon: Wallet },
  { id: 'radar', num: '03', label: 'Smart Money Radar', icon: Radar },
  { id: 'monitor', num: '04', label: 'Transaction Monitor', icon: ArrowLeftRight },
  { id: 'performance', num: '05', label: 'Wallet Performance Lab', icon: BarChart3 },
  { id: 'gainers_dex', num: '06', label: 'Exchange Gainers → DEX', icon: TrendingUp },
  { id: 'hunter', num: '07', label: 'Profitable Hunter', icon: Target },
  { id: 'profiles', num: '08', label: 'Wallet Dossiers', icon: Eye },
  { id: 'graph', num: '09', label: 'Relationship Graph', icon: GitBranch },
  { id: 'live_monitor', num: '10', label: 'Live Monitor', icon: Activity },
  { id: 'notifications', num: '11', label: 'Alerts & Webhooks', icon: Bell },
  { id: 'research_reports', num: '12', label: 'Research Reports', icon: FileText },
  { id: 'next_gainers', num: '★', label: 'Next Higher Gainers', icon: Sparkles },
];

const WINDOWS: DiscoveryWindowDays[] = [1, 3, 7, 30, 90];

const WALLET_CATEGORIES = [
  'All Categories',
  'Whale Wallet',
  'Smart Money Wallet',
  'Early Buyer Wallet',
  'Profitable Trader Wallet',
  'High-Activity Wallet',
  'Dormant Wallet',
];

function fmtUsd(val: number | null | undefined): string {
  const v = Number(val || 0);
  if (!Number.isFinite(v)) return '$0';
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtPrice(val: number | null | undefined): string {
  const v = Number(val || 0);
  if (!v || !Number.isFinite(v)) return '-';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(3)}`;
}

function fmtPct(val: number | null | undefined): string {
  const v = Number(val || 0);
  if (!Number.isFinite(v)) return '0.0%';
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function shortAddr(addr: string | null | undefined): string {
  if (!addr) return '-';
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

function exchangeBadge(ex: string): string {
  if (ex === 'both') return 'BIN + BYB';
  if (ex === 'binance') return 'BINANCE';
  if (ex === 'bybit') return 'BYBIT';
  return ex.toUpperCase();
}

export const SmartWalletIntelligenceView: React.FC<Props> = ({
  initialModule = 'discovery',
  hideInternalTabs = false,
  onSelectModule,
  onOpenCoin,
  onNavigateTab,
}) => {
  const { getToken } = useAuth();
  const [moduleTab, setModuleTab] = useState<ModuleTab>(initialModule);
  useEffect(() => {
    setModuleTab(initialModule);
  }, [initialModule]);
  const changeModule = useCallback(
    (next: ModuleTab) => {
      setModuleTab(next);
      onSelectModule?.(next);
    },
    [onSelectModule]
  );
  const activeTabMeta = useMemo(
    () => MODULE_TABS.find((m) => m.id === moduleTab) || MODULE_TABS[0],
    [moduleTab]
  );
  const [windowDays, setWindowDays] = useState<DiscoveryWindowDays>(1);
  const [exchange, setExchange] = useState<ExchangeFilter>('all');
  const [category, setCategory] = useState<string>('All Categories');
  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [reportPeriod, setReportPeriod] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');
  const reqSeqRef = useRef(0);

  const [data, setData] = useState<SmartWalletOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [monitoring, setMonitoring] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  // Manual wallet watch state
  const [watchAddress, setWatchAddress] = useState('');
  const [watchChain, setWatchChain] = useState('ethereum');
  const [watchLabel, setWatchLabel] = useState('Whale Wallet');
  const [watchSaving, setWatchSaving] = useState(false);

  // Module 08 dossier modal & Module 09 graph focus
  const [profileTarget, setProfileTarget] = useState<{ address: string; chain?: string } | null>(null);
  const [graphCenterWallet, setGraphCenterWallet] = useState<string | null>(null);

  const authHeaders = useCallback(async () => {
    const token = await getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [getToken]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => clearTimeout(t);
  }, [search]);

  const loadOverview = useCallback(async (overrideSearch?: string) => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const effectiveSearch = overrideSearch !== undefined ? overrideSearch : debouncedSearch;
      const qs = new URLSearchParams({
        windowDays: String(windowDays),
        exchange,
        ...(category !== 'All Categories' ? { category } : {}),
        ...(effectiveSearch ? { search: effectiveSearch } : {}),
      });
      const res = await siteFetch(`/api/smart-wallet/overview?${qs.toString()}`, { headers });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Failed to load (${res.status})`);
      }
      const json = (await res.json()) as SmartWalletOverviewResponse;
      if (seq === reqSeqRef.current) {
        setData(json);
      }
    } catch (err) {
      if (seq === reqSeqRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to load Smart Wallet Intelligence.');
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [authHeaders, windowDays, exchange, category, debouncedSearch]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleRunDiscovery = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      const headers = await authHeaders();
      const res = await siteFetch('/api/smart-wallet/discover', {
        method: 'POST',
        headers,
        body: JSON.stringify({ windowDays, exchange, maxTokens: 12 }),
      });
      const body = (await res.json().catch(() => ({}))) as DiscoveryRunResponse & { error?: string };
      if (!res.ok) throw new Error(body.error || 'Discovery sync failed.');
      setBanner({ type: 'ok', text: body.message });
      setSearch('');
      setDebouncedSearch('');
      await loadOverview('');
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Sync failed.' });
    } finally {
      setSyncing(false);
    }
  };

  const handleRunMonitor = async () => {
    setMonitoring(true);
    setBanner(null);
    try {
      const headers = await authHeaders();
      const res = await siteFetch('/api/smart-wallet/monitor/run', {
        method: 'POST',
        headers,
      });
      const body = (await res.json().catch(() => ({}))) as MonitorRunResponse & { error?: string };
      if (!res.ok) throw new Error(body.error || 'Monitoring run failed.');
      setBanner({ type: 'ok', text: body.message });
      await loadOverview();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Monitoring failed.' });
    } finally {
      setMonitoring(false);
    }
  };

  const handleAddWatchWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!watchAddress.trim()) return;
    setWatchSaving(true);
    setBanner(null);
    try {
      const headers = await authHeaders();
      const res = await siteFetch('/api/smart-wallet/wallets/track', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          address: watchAddress.trim(),
          chain: watchChain,
          label: watchLabel,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; address?: string };
      if (!res.ok) throw new Error(body.error || 'Could not save wallet.');
      setBanner({ type: 'ok', text: `Saved ${shortAddr(body.address)} to read-only watchlist.` });
      setWatchAddress('');
      await loadOverview();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setWatchSaving(false);
    }
  };

  const openWalletProfile = (address: string, chain: string) => {
    setProfileTarget({ address, chain });
  };

  const filteredReports = useMemo(() => {
    if (!data) return [];
    if (reportPeriod === 'all') return data.reports;
    return data.reports.filter((r) => r.periodType === reportPeriod);
  }, [data, reportPeriod]);

  const handleExport = async (kind: 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json') => {
    if (!data) return;
    setExportOpen(false);
    if (kind === 'pdf') downloadSmartWalletPdf(data);
    else if (kind === 'xlsx') await downloadSmartWalletXlsx(data);
    else if (kind === 'docx') downloadSmartWalletDocx(data);
    else if (kind === 'csv') downloadSmartWalletCsv(data);
    else downloadSmartWalletJson(data);
  };

  return (
    <div className="space-y-5 text-slate-100">
      {/* Header */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-emerald-400">
              <Database className="w-3.5 h-3.5" />
              <span>Qubrix Quantitative Intelligence Workspace</span>
              <span className="text-slate-600">•</span>
              <span className="text-sky-400">CoinMarketCap → Binance &amp; Bybit Only</span>
            </div>
            <h1 className="text-xl font-bold text-slate-50 tracking-tight">
              Smart Wallet Intelligence &amp; Whale Tracking
            </h1>
            <p className="text-xs text-slate-400 max-w-3xl">
              Discover early buyers, whale accumulators, multi-wallet overlap signals, and exchange movements
              exclusively on CoinMarketCap assets listed on Binance and/or Bybit.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunDiscovery}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing CMC → DEX…' : 'Sync CMC → DEX'}
            </button>

            <button
              type="button"
              onClick={handleRunMonitor}
              disabled={monitoring}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 disabled:opacity-50 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Activity className={`w-3.5 h-3.5 ${monitoring ? 'animate-pulse' : ''}`} />
              {monitoring ? 'Evaluating…' : 'Run Daily Monitor'}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((p) => !p)}
                disabled={!data}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-40 text-xs font-medium text-slate-200 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export
                <ChevronDown className="w-3 h-3" />
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-1.5 w-36 rounded-xl border border-white/[0.12] bg-[#0E1624] shadow-2xl py-1 z-30">
                  {(['pdf', 'xlsx', 'docx', 'csv', 'json'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void handleExport(fmt)}
                      className="w-full text-left px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.08] uppercase font-mono"
                    >
                      {fmt} Report
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                void import('../utils/gainerScannerPocketbookPdf.ts').then(
                  ({ downloadGainerScannerPocketbookPdf }) => {
                    const res = downloadGainerScannerPocketbookPdf();
                    setBanner({ type: 'ok', text: `Downloaded ${res.filename} (${res.pageCount} pages).` });
                  }
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Pocketbook PDF
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-white/[0.07]">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Tracked Wallets</div>
              <div className="text-lg font-bold font-mono text-slate-50">{data.stats.trackedWallets}</div>
              <div className="text-[10px] text-emerald-400">{data.stats.whaleWallets} whales</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">CMC Tokens</div>
              <div className="text-lg font-bold font-mono text-slate-50">{data.stats.tokensTracked}</div>
              <div className="text-[10px] text-sky-400">{data.stats.binanceTokens} BIN · {data.stats.bybitTokens} BYB</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Smart / Early</div>
              <div className="text-lg font-bold font-mono text-slate-50">{data.stats.smartMoneyWallets}</div>
              <div className="text-[10px] text-slate-400">{data.stats.earlyBuyers} early buyers</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">High Priority</div>
              <div className="text-lg font-bold font-mono text-amber-300">{data.stats.highPrioritySignals}</div>
              <div className="text-[10px] text-slate-400">{data.stats.connectionsCount} linked pairs</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Avg Win Rate</div>
              <div className="text-lg font-bold font-mono text-emerald-300">{data.stats.avgWinRatePct.toFixed(1)}%</div>
              <div className="text-[10px] text-slate-400">Early {data.stats.avgEarlyEntryRatePct.toFixed(1)}%</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Observed PnL</div>
              <div className={`text-lg font-bold font-mono ${data.stats.totalTrackedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                {fmtUsd(data.stats.totalTrackedPnlUsd)}
              </div>
              <div className="text-[10px] text-slate-400">{data.stats.alertsCount} alerts logged</div>
            </div>
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#06090F] p-0.5">
              {WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindowDays(w)}
                  className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded-md transition-colors ${
                    windowDays === w ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {w === 30 ? '1M' : w === 90 ? '3M' : `${w}D`}
                </button>
              ))}
            </div>

            <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#06090F] p-0.5">
              {(['all', 'binance', 'bybit', 'both'] as ExchangeFilter[]).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setExchange(ex)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors uppercase ${
                    exchange === ex ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {ex === 'all' ? 'BIN + BYB' : ex}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                name="swi_filter_query"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                spellCheck={false}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search token or 0x/Sol address…"
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.1] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {moduleTab === 'whales' && (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.1] text-xs text-slate-200 focus:outline-none"
              >
                {WALLET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Module Navigation: shown in left sidebar submenu when hideInternalTabs is true */}
        {hideInternalTabs ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30">
                {activeTabMeta.num}
              </span>
              <activeTabMeta.icon className="w-3.5 h-3.5 text-sky-300" />
              <span className="font-semibold text-slate-100">{activeTabMeta.label}</span>
            </div>
            <span className="text-[11px] text-slate-500">
              Switch between all 12 modules &amp; predictions from the left sidebar submenu
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1 border-t border-white/[0.07] pt-3 overflow-x-auto">
            {MODULE_TABS.map((t) => {
              const Icon = t.icon;
              const active = moduleTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => changeModule(t.id)}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                    active
                      ? 'bg-sky-500/15 border-sky-400/45 text-sky-200'
                      : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-70">{t.num}</span>
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] p-12 text-center text-xs text-slate-400 space-y-2">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto text-sky-400" />
          <div>Loading CoinMarketCap + Binance/Bybit Smart Wallet Intelligence…</div>
        </div>
      ) : data ? (
        <>
          {/* 01 Early Buyer Discovery */}
          {moduleTab === 'discovery' && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    01 · Early Buyer Discovery ({windowDays === 30 ? '1 Month' : windowDays === 90 ? '3 Months' : `${windowDays}D`} Window)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Wallets discovered buying Binance/Bybit-listed CoinMarketCap gainers before peak price.
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-400">{data.discoveries.length} discoveries</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Token</th>
                      <th className="px-3 py-2.5">Exchange</th>
                      <th className="px-3 py-2.5">Wallet Address</th>
                      <th className="px-3 py-2.5">Chain</th>
                      <th className="px-3 py-2.5 text-right">Buy USD</th>
                      <th className="px-3 py-2.5 text-right">Net Accum</th>
                      <th className="px-3 py-2.5 text-right">Avg Entry</th>
                      <th className="px-3 py-2.5 text-right">Peak Price</th>
                      <th className="px-3 py-2.5 text-right">Est. Realized</th>
                      <th className="px-3 py-2.5">Signal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {data.discoveries.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-8 text-center text-slate-400 space-y-2.5">
                          {(data.stats.discoveriesTotal ?? data.stats.trackedWallets) > 0 &&
                          (search.trim() || exchange !== 'all') ? (
                            <div className="space-y-2">
                              <div>
                                No discoveries match your current filter (
                                <span className="text-slate-200 font-semibold">
                                  {data.stats.discoveriesTotal ?? data.stats.trackedWallets}
                                </span>{' '}
                                saved in database).
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSearch('');
                                  setDebouncedSearch('');
                                  setExchange('all');
                                  setCategory('All Categories');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 text-xs font-semibold"
                              >
                                Reset Filters
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div>
                                {loading
                                  ? 'Loading saved buyer wallet discoveries…'
                                  : 'No discoveries saved yet. Click Sync CMC → DEX to scan Binance/Bybit gainers.'}
                              </div>
                              {!loading && (
                                <button
                                  type="button"
                                  onClick={handleRunDiscovery}
                                  disabled={syncing}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 text-xs font-semibold"
                                >
                                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                                  {syncing ? 'Scanning…' : 'Sync CMC → DEX Now'}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ) : (
                      data.discoveries.slice(0, 100).map((d) => (
                        <tr key={`${d.walletAddress}-${d.tokenSymbol}-${d.windowDays}`} className="hover:bg-white/[0.025]">
                          <td className="px-4 py-2.5 font-semibold text-slate-100">
                            <button
                              type="button"
                              onClick={() => onOpenCoin?.(d.tokenSymbol)}
                              className="hover:text-sky-300 transition-colors"
                            >
                              {d.tokenSymbol}
                            </button>
                            <span className={`ml-1.5 text-[10px] font-mono ${d.tokenGainPctAtDiscovery >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {fmtPct(d.tokenGainPctAtDiscovery)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[10px] text-sky-300">{exchangeBadge(d.exchange)}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-200">
                            <button
                              type="button"
                              onClick={() => void openWalletProfile(d.walletAddress, d.chain)}
                              className="hover:text-emerald-300 underline decoration-white/20"
                            >
                              {shortAddr(d.walletAddress)}
                            </button>
                          </td>
                          <td className="px-3 py-2.5 uppercase text-[10px] text-slate-400">{d.chain}</td>
                          <td className="px-3 py-2.5 text-right font-mono">{fmtUsd(d.buyAmountUsd)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono ${d.netAccumulatedUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {fmtUsd(d.netAccumulatedUsd)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">{fmtPrice(d.avgBuyPriceUsd)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">{fmtPrice(d.peakPriceUsd)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono ${d.estimatedRealizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {fmtUsd(d.estimatedRealizedPnlUsd)}
                          </td>
                          <td className="px-3 py-2.5 text-[11px]">
                            {d.wasEarlyBuyer ? (
                              <span className="text-emerald-300 font-medium">Early Buyer</span>
                            ) : d.wasProfitableSeller ? (
                              <span className="text-amber-300 font-medium">Profit Seller</span>
                            ) : (
                              <span className="text-slate-400">Active</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 02 Whale Wallet Tracker */}
          {moduleTab === 'whales' && (
            <div className="space-y-4">
              <form
                onSubmit={handleAddWatchWallet}
                className="rounded-2xl border border-white/[0.08] bg-[#0B111C] p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3"
              >
                <div className="flex-1">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                    Add Read-Only Wallet to Intelligence DB (Never enter private keys)
                  </label>
                  <input
                    type="text"
                    value={watchAddress}
                    onChange={(e) => setWatchAddress(e.target.value)}
                    placeholder="0x... EVM address or Solana public address"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.1] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/60"
                  />
                </div>
                <div className="w-full md:w-36">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">Chain</label>
                  <select
                    value={watchChain}
                    onChange={(e) => setWatchChain(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.1] text-xs text-slate-200"
                  >
                    {['ethereum', 'bsc', 'solana', 'base', 'arbitrum', 'polygon', 'optimism', 'avalanche'].map((ch) => (
                      <option key={ch} value={ch}>
                        {ch.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-full md:w-48">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">Label</label>
                  <select
                    value={watchLabel}
                    onChange={(e) => setWatchLabel(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.1] text-xs text-slate-200"
                  >
                    {WALLET_CATEGORIES.slice(1).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={watchSaving || !watchAddress.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Track Wallet
                </button>
              </form>

              <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-100">02 · Permanent Wallet Intelligence Database</h2>
                  <span className="text-[11px] font-mono text-slate-400">{data.wallets.length} wallets</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5">Address</th>
                        <th className="px-3 py-2.5">Chain</th>
                        <th className="px-3 py-2.5">Classification</th>
                        <th className="px-3 py-2.5 text-right">Score</th>
                        <th className="px-3 py-2.5 text-right">Est. Value</th>
                        <th className="px-3 py-2.5 text-right">Net Accum</th>
                        <th className="px-3 py-2.5 text-right">Win Rate</th>
                        <th className="px-3 py-2.5 text-right">Realized PnL</th>
                        <th className="px-3 py-2.5">Top Tokens</th>
                        <th className="px-3 py-2.5 text-right">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {data.wallets.slice(0, 80).map((w) => (
                        <tr key={`${w.address}-${w.chain}`} className="hover:bg-white/[0.025]">
                          <td className="px-4 py-2.5 font-mono text-slate-100">
                            {shortAddr(w.address)}
                            {w.exchangeTag && (
                              <span className="ml-1.5 text-[10px] text-amber-300 font-sans">{w.exchangeTag}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 uppercase text-[10px] text-slate-400">{w.chain}</td>
                          <td className="px-3 py-2.5 text-slate-200">{w.primaryCategory}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-sky-300">
                            {Math.round(w.intelligenceScore)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">{fmtUsd(w.estimatedPortfolioUsd)}</td>
                          <td className={`px-3 py-2.5 text-right font-mono ${w.netAccumulatedUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {fmtUsd(w.netAccumulatedUsd)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">{w.winRatePct.toFixed(1)}%</td>
                          <td className={`px-3 py-2.5 text-right font-mono ${w.realizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {fmtUsd(w.realizedPnlUsd)}
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-slate-300">
                            {w.topTokens.slice(0, 3).join(', ') || '-'}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void openWalletProfile(w.address, w.chain)}
                              className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 03 Smart Money Radar */}
          {moduleTab === 'radar' && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">03 · Multi-Wallet Accumulation &amp; Smart Money Radar</h2>
                  <p className="text-[11px] text-slate-400">
                    Binance &amp; Bybit coins receiving overlapping tracked wallet accumulation and next-day candidate scores.
                  </p>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('gainer_confluence')}
                    className="inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-sky-200"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Open High-Conviction Confluence
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Token</th>
                      <th className="px-3 py-2.5">Exchange</th>
                      <th className="px-3 py-2.5 text-right">Tracked Wallets</th>
                      <th className="px-3 py-2.5 text-right">Smart / Early</th>
                      <th className="px-3 py-2.5 text-right">Whales</th>
                      <th className="px-3 py-2.5">Accumulation Trend</th>
                      <th className="px-3 py-2.5">Intelligence Status</th>
                      <th className="px-3 py-2.5 text-right">24h Move</th>
                      <th className="px-3 py-2.5 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {data.radar.map((r) => (
                      <tr key={`${r.tokenSymbol}-${r.chain}`} className="hover:bg-white/[0.025]">
                        <td className="px-4 py-2.5 font-semibold text-slate-100">
                          <button type="button" onClick={() => onOpenCoin?.(r.tokenSymbol)} className="hover:text-sky-300">
                            {r.tokenSymbol}
                          </button>
                          <span className="ml-1.5 text-[10px] uppercase text-slate-500">{r.chain}</span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[10px] text-sky-300">{exchangeBadge(r.exchange)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-100">{r.trackedWalletsHolding}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{r.smartWalletsCount}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-amber-300">{r.whaleWalletsCount}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-medium ${
                              r.accumulationTrend === 'Strong increase'
                                ? 'text-emerald-300'
                                : r.accumulationTrend === 'Increasing'
                                ? 'text-sky-300'
                                : r.accumulationTrend === 'Distributing'
                                ? 'text-rose-300'
                                : 'text-slate-300'
                            }`}
                          >
                            {r.accumulationTrend}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-semibold ${
                              r.intelligenceStatus === 'High priority'
                                ? 'text-amber-300'
                                : r.intelligenceStatus === 'High interest'
                                ? 'text-emerald-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {r.intelligenceStatus}
                          </span>
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono ${r.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtPct(r.change24hPct)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-sky-300">{r.candidateScore}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 04 Transaction Monitor */}
          {moduleTab === 'monitor' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div className="xl:col-span-7 rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">04 · Whale &amp; Exchange Flow Alerts</h2>
                    <p className="text-[11px] text-slate-400">Note: Exchange deposits do not prove a sale occurred.</p>
                  </div>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('whale_flow_alerts')}
                      className="text-xs text-sky-300 hover:text-sky-200 whitespace-nowrap"
                    >
                      Live Exchange Flow →
                    </button>
                  )}
                </div>
                <div className="divide-y divide-white/[0.05] max-h-[520px] overflow-y-auto">
                  {data.alerts.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No whale alerts stored yet. Run Sync CMC → DEX to populate alerts.
                    </div>
                  ) : (
                    data.alerts.map((a) => (
                      <div key={a.alertKey} className="px-4 py-3 hover:bg-white/[0.02] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">{a.title}</span>
                          <span
                            className={`text-[10px] font-mono uppercase ${
                              a.severity === 'critical'
                                ? 'text-rose-300'
                                : a.severity === 'high'
                                ? 'text-amber-300'
                                : 'text-sky-300'
                            }`}
                          >
                            {a.severity} · {fmtUsd(a.usdValue)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">{a.summary}</p>
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span>{a.interpretationNote}</span>
                          {a.explorerUrl && (
                            <a
                              href={a.explorerUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sky-400 hover:underline shrink-0"
                            >
                              Explorer <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="xl:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.07]">
                  <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-400" />
                    Transaction-Linked Addresses
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Co-accumulating / transaction-linked wallets — NOT confirmed common ownership.
                  </p>
                </div>
                <div className="divide-y divide-white/[0.05] max-h-[520px] overflow-y-auto">
                  {data.connections.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">No linked wallet pairs detected yet.</div>
                  ) : (
                    data.connections.slice(0, 40).map((c, idx) => (
                      <div key={`${c.sourceWallet}-${c.targetWallet}-${c.tokenSymbol}-${idx}`} className="px-4 py-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sky-300">{c.tokenSymbol}</span>
                          <span className="font-mono text-[10px] text-emerald-300">{fmtUsd(c.totalUsdMoved)}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-300">
                          {shortAddr(c.sourceWallet)} ↔ {shortAddr(c.targetWallet)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {c.chain.toUpperCase()} · {c.transferCount} shared signal(s)
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 05 Wallet Performance Lab */}
          {moduleTab === 'performance' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">05 · Daily, Weekly &amp; Monthly Intelligence Reports</h2>
                    <p className="text-[11px] text-slate-400">
                      Persisted snapshots evaluating Win Rate, Early Entry Rate, PnL, and Historical Accuracy.
                    </p>
                  </div>
                  <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#06090F] p-0.5">
                    {(['all', 'daily', 'weekly', 'monthly'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setReportPeriod(p)}
                        className={`px-2.5 py-1 text-[11px] capitalize rounded-md ${
                          reportPeriod === p ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5">Report Date</th>
                        <th className="px-3 py-2.5">Period</th>
                        <th className="px-3 py-2.5 text-right">Wallets</th>
                        <th className="px-3 py-2.5 text-right">Tokens (BIN/BYB)</th>
                        <th className="px-3 py-2.5 text-right">High Priority</th>
                        <th className="px-3 py-2.5 text-right">Win Rate</th>
                        <th className="px-3 py-2.5 text-right">Early Entry</th>
                        <th className="px-3 py-2.5 text-right">Hist. Accuracy</th>
                        <th className="px-3 py-2.5 text-right">Total PnL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {filteredReports.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                            Click <span className="text-sky-300 font-semibold">Run Daily Monitor</span> to generate intelligence reports.
                          </td>
                        </tr>
                      ) : (
                        filteredReports.map((r) => (
                          <tr key={`${r.reportDate}-${r.periodType}`} className="hover:bg-white/[0.025]">
                            <td className="px-4 py-2.5 font-mono text-slate-100">{r.reportDate}</td>
                            <td className="px-3 py-2.5 uppercase text-[10px] text-sky-300">{r.periodType}</td>
                            <td className="px-3 py-2.5 text-right font-mono">{r.trackedWalletsCount}</td>
                            <td className="px-3 py-2.5 text-right font-mono">{r.binanceTokensCount}/{r.bybitTokensCount}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-amber-300">{r.highPrioritySignals}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{r.avgWinRatePct.toFixed(1)}%</td>
                            <td className="px-3 py-2.5 text-right font-mono">{r.avgEarlyEntryRatePct.toFixed(1)}%</td>
                            <td className="px-3 py-2.5 text-right font-mono">{r.historicalAccuracyPct.toFixed(1)}%</td>
                            <td className={`px-3 py-2.5 text-right font-mono ${r.totalTrackedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                              {fmtUsd(r.totalTrackedPnlUsd)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 06 Exchange Gainers -> DEX */}
          {moduleTab === 'gainers_dex' && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">06 · CoinMarketCap Binance/Bybit Top Gainers → DEX Mapping</h2>
                  <p className="text-[11px] text-slate-400">
                    Matched contract addresses, liquidity pools, early buyers, and profitable sellers.
                  </p>
                </div>
                {onNavigateTab && (
                  <div className="flex items-center gap-3 text-xs">
                    <button type="button" onClick={() => onNavigateTab('gainer_wallets')} className="text-sky-300 hover:text-sky-200">
                      Deep Buyer Scanner →
                    </button>
                    <button type="button" onClick={() => onNavigateTab('gainer_forecast_7d')} className="text-emerald-300 hover:text-emerald-200">
                      Next 1–7D Forecast →
                    </button>
                  </div>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Token</th>
                      <th className="px-3 py-2.5">Exchanges</th>
                      <th className="px-3 py-2.5">Chain / Contract</th>
                      <th className="px-3 py-2.5 text-right">Price</th>
                      <th className="px-3 py-2.5 text-right">Change</th>
                      <th className="px-3 py-2.5 text-right">24h Vol</th>
                      <th className="px-3 py-2.5 text-right">Liquidity</th>
                      <th className="px-3 py-2.5 text-right">Early / Profit</th>
                      <th className="px-3 py-2.5">Driver Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {data.tokens.map((t) => (
                      <tr key={`${t.symbol}-${t.chain}`} className="hover:bg-white/[0.025]">
                        <td className="px-4 py-2.5 font-semibold text-slate-100">
                          <button type="button" onClick={() => onOpenCoin?.(t.symbol)} className="hover:text-sky-300">
                            {t.symbol}
                          </button>
                          <div className="text-[10px] text-slate-500 font-normal truncate max-w-[120px]">{t.name}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[10px] text-sky-300">{exchangeBadge(t.exchange)}</td>
                        <td className="px-3 py-2.5">
                          <div className="uppercase text-[10px] text-slate-400">{t.chain}</div>
                          {t.contractAddress ? (
                            <a
                              href={t.explorerTokenUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-[10px] text-emerald-300 hover:underline inline-flex items-center gap-1"
                            >
                              {shortAddr(t.contractAddress)} <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ) : (
                            <span className="text-[10px] text-slate-500">Native / Spot</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{fmtPrice(t.priceUsd)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono ${t.changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtPct(t.changePct)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{fmtUsd(t.volume24hUsd)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-300">{t.liquidityUsd > 0 ? fmtUsd(t.liquidityUsd) : '-'}</td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          <span className="text-emerald-300">{t.earlyBuyersCount}</span>
                          <span className="text-slate-600"> / </span>
                          <span className="text-amber-300">{t.profitableSellersCount}</span>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-400 max-w-[260px] truncate">{t.gainDriverSummary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Disclaimers Footer */}
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 flex items-start gap-2.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {data.disclaimers.map((d, i) => (
                <div key={i}>{d}</div>
              ))}
            </div>
          </div>
        </>
      ) : null}

      {/* Module 08 — Wallet Intelligence Dossiers Directory */}
      {moduleTab === 'profiles' && data && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                08 · Wallet Intelligence Dossiers (Full Buy / Sell &amp; Profit History)
              </h2>
              <p className="text-[11px] text-slate-400">
                Click any wallet below to open its full dossier popup with coin-by-coin profit history, buy/sell dates, FIFO positions, and downloadable PDF/Excel/Word/CSV reports.
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">{data.wallets.length} wallets</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Wallet Address</th>
                  <th className="px-3 py-2.5">Chain</th>
                  <th className="px-3 py-2.5">Classification</th>
                  <th className="px-3 py-2.5 text-right">Score</th>
                  <th className="px-3 py-2.5 text-right">Realized PnL</th>
                  <th className="px-3 py-2.5 text-right">Win Rate</th>
                  <th className="px-3 py-2.5">Tokens Traded</th>
                  <th className="px-3 py-2.5 text-right">Open Dossier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {data.wallets.slice(0, 100).map((w) => (
                  <tr key={`${w.address}-${w.chain}`} className="hover:bg-white/[0.025]">
                    <td className="px-4 py-2.5 font-mono text-slate-100">{shortAddr(w.address)}</td>
                    <td className="px-3 py-2.5 uppercase text-[10px] text-slate-400">{w.chain}</td>
                    <td className="px-3 py-2.5 text-slate-200">{w.primaryCategory}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-sky-300">
                      {Math.round(w.intelligenceScore)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono ${w.realizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {fmtUsd(w.realizedPnlUsd)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">{w.winRatePct.toFixed(1)}%</td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-300">
                      {w.topTokens.slice(0, 4).join(', ') || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openWalletProfile(w.address, w.chain)}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open Dossier
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Next Higher Gainer Coin Prediction */}
      {moduleTab === 'next_gainers' && (
        <NextHigherGainersTab
          onOpenCoin={onOpenCoin}
          onOpenForecast7d={onNavigateTab ? () => onNavigateTab('gainer_forecast_7d') : undefined}
        />
      )}

      {/* Modules 07, 09, 10, 11, 12 */}
      {moduleTab === 'hunter' && (
        <ProfitableWalletHunterTab onOpenProfile={(addr, ch) => openWalletProfile(addr, ch)} />
      )}
      {moduleTab === 'graph' && (
        <WalletRelationshipGraphTab
          initialCenterWallet={graphCenterWallet}
          onOpenProfile={(addr, ch) => openWalletProfile(addr, ch)}
        />
      )}
      {moduleTab === 'live_monitor' && (
        <LiveSmartMoneyMonitorTab onOpenProfile={(addr, ch) => openWalletProfile(addr, ch)} />
      )}
      {moduleTab === 'notifications' && <WalletNotificationCenterTab />}
      {moduleTab === 'research_reports' && <WalletResearchReportCenterTab />}

      {/* Module 08 — Upgraded Full Wallet Intelligence Dossier Modal */}
      {profileTarget && (
        <WalletIntelligenceProfileModal
          address={profileTarget.address}
          chain={profileTarget.chain}
          onClose={() => setProfileTarget(null)}
          onOpenGraph={(addr) => {
            setGraphCenterWallet(addr);
            changeModule('graph');
          }}
        />
      )}
    </div>
  );
};

