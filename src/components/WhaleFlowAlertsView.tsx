import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FileCode,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Waves,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type {
  WhaleAlertCategory,
  WhaleAlertSeverity,
  WhaleAlertsResponse,
} from '../types/whaleAlerts.ts';
import {
  downloadWhaleAlertsCsv,
  downloadWhaleAlertsDocx,
  downloadWhaleAlertsJson,
  downloadWhaleAlertsPdf,
  downloadWhaleAlertsXlsx,
} from '../utils/whaleAlertsExport.ts';

function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function sevClass(sev: WhaleAlertSeverity): string {
  if (sev === 'critical') return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35';
  if (sev === 'high') return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35';
  return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35';
}

function catLabel(cat: WhaleAlertCategory): string {
  if (cat === 'exchange_outflow') return 'CEX Outflow';
  if (cat === 'exchange_inflow') return 'CEX Inflow';
  if (cat === 'dex_whale_swap') return 'DEX Whale Swap';
  if (cat === 'cex_block_trade') return 'CEX Block Trade';
  return 'Stablecoin Flow';
}

function relTime(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86_400)}d ago`;
}

export const WhaleFlowAlertsView: React.FC<{
  onOpenCoin?: (symbol: string) => void;
}> = ({ onOpenCoin }) => {
  const { getToken } = useAuth();
  const [category, setCategory] = useState<WhaleAlertCategory | 'all'>('all');
  const [severity, setSeverity] = useState<WhaleAlertSeverity | 'all'>('all');
  const [minUsd, setMinUsd] = useState<number>(0);
  const [assetInput, setAssetInput] = useState<string>('');
  const [assetQuery, setAssetQuery] = useState<string>('');
  const [autoSec, setAutoSec] = useState<number>(30);

  const [data, setData] = useState<WhaleAlertsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'stream' | 'exchanges' | 'stables'>('stream');

  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [exportBusy, setExportBusy] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!exportRef.current?.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [exportOpen]);

  const loadAlerts = useCallback(
    async (forceRefresh = false, silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) throw new Error('Please sign in to monitor real-time whale & exchange alerts.');
        const qs = new URLSearchParams({
          category,
          severity,
          minUsd: String(minUsd),
        });
        if (assetQuery.trim()) qs.set('asset', assetQuery.trim());
        if (forceRefresh) qs.set('refresh', 'true');

        const res = await siteFetch(`/api/gainers/whale-alerts?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json().catch(() => ({}))) as Partial<WhaleAlertsResponse> & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || `Alert stream failed (${res.status})`);
        setData(json as WhaleAlertsResponse);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load whale alerts.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [getToken, category, severity, minUsd, assetQuery]
  );

  useEffect(() => {
    void loadAlerts(false, false);
  }, [loadAlerts]);

  useEffect(() => {
    if (autoSec <= 0) return;
    const timer = window.setInterval(() => void loadAlerts(false, true), autoSec * 1000);
    return () => window.clearInterval(timer);
  }, [autoSec, loadAlerts]);

  const handleExport = async (fmt: 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json') => {
    if (!data) return;
    setExportOpen(false);
    setExportBusy(true);
    try {
      if (fmt === 'pdf') downloadWhaleAlertsPdf(data);
      else if (fmt === 'xlsx') await downloadWhaleAlertsXlsx(data);
      else if (fmt === 'docx') downloadWhaleAlertsDocx(data);
      else if (fmt === 'csv') downloadWhaleAlertsCsv(data);
      else downloadWhaleAlertsJson(data);
      const msg = `Whale Alerts ${fmt.toUpperCase()} downloaded.`;
      setExportNotice(msg);
      window.setTimeout(() => setExportNotice((cur) => (cur === msg ? null : cur)), 2500);
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-sky-500 dark:text-sky-400 shrink-0" />
              Whale Transfer &amp; Exchange Flow Alerts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-4xl">
              Real-time tracking of large wallet movements, DEX whale swaps across Solana / Ethereum / Base / BSC, institutional Binance &amp; Bybit block prints, CoinMetrics exchange inflows/outflows, and DefiLlama stablecoin mint/burn liquidity. Outflows suggest accumulation; large inflows warn of sell-side supply.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {exportNotice && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <Check className="w-3.5 h-3.5" />
                {exportNotice}
              </span>
            )}
            <select
              value={autoSec}
              onChange={(e) => setAutoSec(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-800 dark:text-slate-200"
              title="Auto-refresh interval"
            >
              <option value={0}>Auto: Off</option>
              <option value={15}>Auto: 15s</option>
              <option value={30}>Auto: 30s</option>
              <option value={60}>Auto: 60s</option>
            </select>
            <div ref={exportRef} className="relative">
              <button
                type="button"
                disabled={!data || exportBusy}
                onClick={() => setExportOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Download Report
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1320] shadow-xl py-1.5 z-40">
                  {[
                    { key: 'pdf' as const, label: 'PDF Report', icon: FileText },
                    { key: 'xlsx' as const, label: 'Excel (.xlsx)', icon: FileSpreadsheet },
                    { key: 'docx' as const, label: 'Word (.docx)', icon: FileText },
                    { key: 'csv' as const, label: 'CSV Export', icon: FileSpreadsheet },
                    { key: 'json' as const, label: 'JSON Data', icon: FileCode },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => void handleExport(opt.key)}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs text-slate-800 dark:text-slate-100"
                      >
                        <Icon className="w-3.5 h-3.5 text-emerald-500" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadAlerts(true, false)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Now
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-white/[0.07] text-xs">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] p-0.5">
            {[
              { id: 'stream' as const, label: 'Alert Feed' },
              { id: 'exchanges' as const, label: 'Exchange In/Out Ledger' },
              { id: 'stables' as const, label: 'Stablecoin Dry Powder' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  activeTab === t.id
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAssetQuery(assetInput.trim());
              }}
              className="relative"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={assetInput}
                onChange={(e) => {
                  setAssetInput(e.target.value);
                  if (!e.target.value.trim()) setAssetQuery('');
                }}
                placeholder="Asset (BTC, SOL...)"
                className="w-36 pl-8 pr-6 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
              />
              {assetInput && (
                <button
                  type="button"
                  onClick={() => {
                    setAssetInput('');
                    setAssetQuery('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </form>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as WhaleAlertCategory | 'all')}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Flow Types</option>
              <option value="exchange_outflow">Exchange Outflows (Bullish)</option>
              <option value="exchange_inflow">Exchange Inflows (Bearish)</option>
              <option value="dex_whale_swap">DEX Whale Swaps</option>
              <option value="cex_block_trade">CEX Block Trades</option>
              <option value="stablecoin_mint_burn">Stablecoin Mint / Burn</option>
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as WhaleAlertSeverity | 'all')}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
            </select>
            <select
              value={minUsd}
              onChange={(e) => setMinUsd(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              <option value={0}>Min: Any</option>
              <option value={50_000}>Min: $50K</option>
              <option value={100_000}>Min: $100K</option>
              <option value={500_000}>Min: $500K</option>
              <option value={1_000_000}>Min: $1M</option>
            </select>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              24H Exchange Netflow
            </div>
            <div
              className={`text-lg font-mono font-bold mt-1 tabular-nums ${
                data.summary.netExchangeFlow24hUsd <= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {fmtUsd(data.summary.netExchangeFlow24hUsd)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{data.summary.marketFlowBias}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Live Alerts Tracked
            </div>
            <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              {data.summary.totalAlerts}
              <span className="text-xs font-medium text-rose-500 ml-2">
                {data.summary.criticalCount} critical
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.bullishCount} bullish · {data.summary.bearishCount} bearish
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Largest Single Alert
            </div>
            <div className="text-lg font-mono font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
              {fmtUsd(data.summary.largestAlertUsd)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{data.summary.largestAlertLabel}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Stablecoin 7D Mint / Burn
            </div>
            <div
              className={`text-lg font-mono font-bold mt-1 tabular-nums ${
                data.summary.stablecoinNetMint7dUsd >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {fmtUsd(data.summary.stablecoinNetMint7dUsd)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">{data.summary.stablecoinRegime}</div>
          </div>
        </div>
      )}

      {/* ML Anomaly Banner */}
      {data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
            <div className="text-[11px]">
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                CEX &amp; Stablecoin Anomaly Check: <span className="font-mono text-sky-500">{data.anomalyNotes.stablecoinCexStatus}</span>
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">{data.anomalyNotes.stablecoinCexSummary}</div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02] p-3 flex items-start gap-2.5">
            <Activity className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="text-[11px]">
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                Whale Tape Wash/Smart Filter: <span className="font-mono text-emerald-500">{data.anomalyNotes.washSmartStatus}</span>
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">{data.anomalyNotes.washSmartSummary}</div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-sky-500 mx-auto" />
          <div className="text-xs text-slate-500">
            Scanning CoinMetrics exchange flows, Binance/Bybit whale tape, DefiLlama stablecoins &amp; DEX pools...
          </div>
        </div>
      )}

      {/* TAB 1: Real-Time Alert Stream */}
      {data && activeTab === 'stream' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Waves className="w-4 h-4 text-sky-500" />
              Real-Time Whale &amp; Exchange Alerts ({data.alerts.length})
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              Updated {relTime(data.lastUpdated)} · Sources: {data.sourcesUsed.join(' · ')}
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.05] max-h-[680px] overflow-y-auto">
            {data.alerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No alerts match your current filters. Try lowering Min USD or switching to All Flow Types.
              </div>
            ) : (
              data.alerts.map((a) => (
                <div
                  key={a.id}
                  className="px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/[0.025] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase ${sevClass(a.severity)}`}>
                        {a.severity}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold uppercase ${
                          a.direction === 'bullish'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : a.direction === 'bearish'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-slate-500/15 text-slate-500'
                        }`}
                      >
                        {a.direction === 'bullish' ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : a.direction === 'bearish' ? (
                          <TrendingDown className="w-3 h-3" />
                        ) : null}
                        {catLabel(a.category)}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {a.headline}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{a.fromLabel}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span className="font-mono">{a.toLabel}</span>
                      <span>· {a.venue}</span>
                      <span>· {relTime(a.timestamp)}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {a.interpretation}
                    </div>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0">
                    <div className="text-sm font-mono font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                      {fmtUsd(a.amountUsd)}
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      {onOpenCoin && !a.asset.includes('USD') && (
                        <button
                          type="button"
                          onClick={() => onOpenCoin(a.asset)}
                          className="text-sky-500 hover:underline font-medium"
                        >
                          Chart
                        </button>
                      )}
                      {a.explorerUrl && (
                        <a
                          href={a.explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-emerald-500 hover:underline"
                        >
                          TX <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Exchange Inflow / Outflow Ledger */}
      {data && activeTab === 'exchanges' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100/80 dark:bg-white/[0.03] text-[10px] font-mono uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-white/[0.07]">
                <tr>
                  <th className="py-2.5 px-3 text-left">Asset</th>
                  <th className="py-2.5 px-3 text-right">CEX Inflow 24H</th>
                  <th className="py-2.5 px-3 text-right">CEX Outflow 24H</th>
                  <th className="py-2.5 px-3 text-right">Netflow 24H</th>
                  <th className="py-2.5 px-3 text-right">Netflow 7D</th>
                  <th className="py-2.5 px-3 text-right">Reserve 7D %</th>
                  <th className="py-2.5 px-3 text-left">Flow Bias</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {data.exchangeFlows.map((r) => (
                  <tr key={r.symbol} className="hover:bg-slate-50 dark:hover:bg-white/[0.025]">
                    <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                      {r.symbol}{' '}
                      <span className="font-normal text-slate-500">{r.name}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-rose-500 tabular-nums">
                      <ArrowDownLeft className="w-3 h-3 inline mr-0.5" />
                      {fmtUsd(r.inflowExUsd24h)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-500 tabular-nums">
                      <ArrowUpRight className="w-3 h-3 inline mr-0.5" />
                      {fmtUsd(r.outflowExUsd24h)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums ${
                        (r.netflowExUsd24h ?? 0) <= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {fmtUsd(r.netflowExUsd24h)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {fmtUsd(r.netflow7dUsd)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {r.exchangeReserveChange7dPct !== null
                        ? `${r.exchangeReserveChange7dPct > 0 ? '+' : ''}${r.exchangeReserveChange7dPct.toFixed(2)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                          r.flowBias === 'Accumulation (Outflow)'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                            : r.flowBias === 'Distribution (Inflow)'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30'
                            : 'bg-slate-500/10 text-slate-500 border-slate-500/25'
                        }`}
                      >
                        {r.flowBias}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Stablecoin Dry Powder */}
      {data && activeTab === 'stables' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.stablecoins.map((sc) => (
            <div
              key={sc.symbol}
              className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                  {sc.symbol}
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {sc.dominancePct.toFixed(1)}% dom
                </span>
              </div>
              <div className="text-base font-mono font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                {fmtUsd(sc.circulatingUsd)}
              </div>
              <div className="text-[11px] font-mono flex items-center justify-between">
                <span className="text-slate-500">24H:</span>
                <span className={sc.change24hUsd >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                  {sc.change24hUsd >= 0 ? '+' : ''}
                  {fmtUsd(sc.change24hUsd)}
                </span>
              </div>
              <div className="text-[11px] font-mono flex items-center justify-between">
                <span className="text-slate-500">7D:</span>
                <span className={sc.change7dUsd >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                  {sc.change7dUsd >= 0 ? '+' : ''}
                  {fmtUsd(sc.change7dUsd)} ({sc.change7dPct > 0 ? '+' : ''}
                  {sc.change7dPct.toFixed(2)}%)
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
