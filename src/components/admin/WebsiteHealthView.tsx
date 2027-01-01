import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';

type HealthState = 'healthy' | 'warning' | 'error';
type FilterMode = 'all' | HealthState;
type RefreshIntervalSec = 0 | 15 | 30 | 60;

interface HealthCheckItem {
  id: string;
  category: string;
  name: string;
  status: HealthState;
  latencyMs: number | null;
  summary: string;
  detail: string;
  actionTab?: string;
}

interface HealthSnapshot {
  checkedAt: string;
  durationMs: number;
  overallStatus: HealthState;
  summary: {
    total: number;
    healthy: number;
    warning: number;
    error: number;
  };
  kpis: {
    uptimeSec: number;
    dbLatencyMs: number | null;
    eventLoopLagMs: number;
    heapUsedMb: number;
    heapTotalMb: number;
    heapPct: number;
    rssMb: number;
    externalMb: number;
    wsLive: boolean;
    wsClients: number;
    cacheEntries: number;
    cacheMaxEntries: number;
  };
  runtime: {
    nodeVersion: string;
    platform: string;
    arch: string;
    cpuCount: number;
    loadAvg: number[];
  };
  database: {
    connected: boolean;
    usersCount: number;
    telegramDestinationsTotal: number;
    telegramDestinationsEnabled: number;
    telegramCoinsTotal: number;
    telegramCoinsEnabled: number;
    brandingConfigured: boolean;
    languagePrefsCount: number;
    telegramBotConfigured: boolean;
    telegramBotStatus: string;
    poolTotal: number;
    poolIdle: number;
    poolWaiting: number;
  };
  storage: {
    fileCount: number;
    totalMb: number;
    writable: boolean;
  };
  configReadiness: Array<{
    key: string;
    label: string;
    ready: boolean;
  }>;
  checks: HealthCheckItem[];
}

export interface WebsiteHealthViewProps {
  onOpenSubTab?: (tab: string) => void;
}

function formatUptime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

const STATE_LABEL: Record<HealthState, string> = {
  healthy: 'Healthy',
  warning: 'Warning',
  error: 'Issue',
};

const STATE_TEXT_CLASS: Record<HealthState, string> = {
  healthy: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
  error: 'text-rose-700 dark:text-rose-400',
};

const OVERALL_HEADING: Record<HealthState, string> = {
  healthy: 'All systems operating normally',
  warning: 'Running with minor attention items',
  error: 'One or more services need attention',
};

const StateIcon: React.FC<{ state: HealthState; className?: string }> = ({
  state,
  className = 'w-4 h-4',
}) => {
  if (state === 'healthy') return <CheckCircle2 className={`${className} text-emerald-600 dark:text-emerald-400 shrink-0`} />;
  if (state === 'warning') return <AlertTriangle className={`${className} text-amber-600 dark:text-amber-400 shrink-0`} />;
  return <XCircle className={`${className} text-rose-600 dark:text-rose-400 shrink-0`} />;
};

export const WebsiteHealthView: React.FC<WebsiteHealthViewProps> = ({ onOpenSubTab }) => {
  const { getToken } = useAuth();
  const [snapshot, setSnapshot] = useState<HealthSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [autoRefreshSec, setAutoRefreshSec] = useState<RefreshIntervalSec>(30);
  const inFlightRef = useRef(false);

  const loadHealth = useCallback(
    async (silent = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const res = await siteFetch('/api/admin/health/full', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error(`Health check returned HTTP ${res.status}`);
        }
        const data = (await res.json()) as HealthSnapshot;
        setSnapshot(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load website health.');
      } finally {
        setLoading(false);
        setRefreshing(false);
        inFlightRef.current = false;
      }
    },
    [getToken]
  );

  useEffect(() => {
    void loadHealth(false);
  }, [loadHealth]);

  useEffect(() => {
    if (!autoRefreshSec) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadHealth(true);
      }
    }, autoRefreshSec * 1000);
    return () => window.clearInterval(id);
  }, [autoRefreshSec, loadHealth]);

  const handleClearCache = useCallback(async () => {
    setClearingCache(true);
    setNotice(null);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/health/clear-cache', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error('Could not clear server cache.');
      }
      const data = (await res.json()) as { clearedEntries?: number };
      setNotice(`Cleared ${data.clearedEntries ?? 0} cached entries.`);
      await loadHealth(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cache.');
    } finally {
      setClearingCache(false);
    }
  }, [getToken, loadHealth]);

  const handleExportReport = useCallback(() => {
    if (!snapshot) return;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `website-health-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice('Downloaded sanitized health report.');
  }, [snapshot]);

  const categories = useMemo(() => {
    if (!snapshot) return ['All'];
    const set = new Set<string>(['All']);
    for (const c of snapshot.checks) set.add(c.category);
    return Array.from(set);
  }, [snapshot]);

  const filteredChecks = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.checks.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [snapshot, filter, categoryFilter]);

  if (loading && !snapshot) {
    return (
      <div className="space-y-6">
        <div className="h-20 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] animate-pulse" />
      </div>
    );
  }

  const cachePct =
    snapshot && snapshot.kpis.cacheMaxEntries > 0
      ? Math.min(100, Math.round((snapshot.kpis.cacheEntries / snapshot.kpis.cacheMaxEntries) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200 dark:border-white/[0.08] pb-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2.5">
            {snapshot && <StateIcon state={snapshot.overallStatus} className="w-5 h-5" />}
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Website Health
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {snapshot ? OVERALL_HEADING[snapshot.overallStatus] : 'Live status of core services, database, feeds, and storage'}
            {snapshot && (
              <>
                <span className="mx-2 text-slate-300 dark:text-slate-600">·</span>
                <span className="tabular-nums font-mono text-xs">
                  Checked {formatClock(snapshot.checkedAt)}
                </span>
                <span className="mx-2 text-slate-300 dark:text-slate-600">·</span>
                <span className="tabular-nums font-mono text-xs">
                  {snapshot.durationMs} ms scan
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B101B] border border-slate-200 dark:border-white/[0.08]">
            {([0, 15, 30, 60] as RefreshIntervalSec[]).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setAutoRefreshSec(sec)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  autoRefreshSec === sec
                    ? 'bg-white dark:bg-[#162033] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {sec === 0 ? 'Manual' : `${sec}s`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadHealth(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-sky-600 text-white hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Checking...' : 'Run Check'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleClearCache()}
            disabled={clearingCache}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D1320] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141C2E] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{clearingCache ? 'Clearing...' : 'Clear Cache'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportReport}
            disabled={!snapshot}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D1320] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#141C2E] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {error && (
        <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-800 dark:text-rose-200">
          <span className="flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadHealth(true)}
            className="font-medium underline whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}
      {notice && !error && (
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-medium underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {snapshot && (
        <>
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Checks Passing</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
                {snapshot.summary.healthy}/{snapshot.summary.total}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {snapshot.summary.warning} warning · {snapshot.summary.error} issue
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Database Latency</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
                {snapshot.kpis.dbLatencyMs !== null ? `${snapshot.kpis.dbLatencyMs} ms` : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Pool {snapshot.database.poolTotal} total · {snapshot.database.poolIdle} idle
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320]">
              <p className="text-xs text-slate-500 dark:text-slate-400">API Memory (Heap)</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
                {snapshot.kpis.heapPct}%
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {snapshot.kpis.heapUsedMb} / {snapshot.kpis.heapTotalMb} MB
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Server Uptime</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
                {formatUptime(snapshot.kpis.uptimeSec)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Lag {snapshot.kpis.eventLoopLagMs.toFixed(1)} ms
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] col-span-2 lg:col-span-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Live Stream & Cache</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
                {snapshot.kpis.wsClients} {snapshot.kpis.wsClients === 1 ? 'client' : 'clients'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {snapshot.kpis.wsLive ? 'Live feed on' : 'Feed idle'} · {snapshot.kpis.cacheEntries} cached
              </p>
            </div>
          </div>

          {/* All Checks Table */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Service & Subsystem Checks
                </h3>
                <span className="text-xs text-slate-400 tabular-nums">
                  ({filteredChecks.length})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B101B]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'healthy', label: 'Healthy' },
                      { id: 'warning', label: 'Warning' },
                      { id: 'error', label: 'Issue' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        filter === f.id
                          ? 'bg-white dark:bg-[#162033] text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B101B] text-slate-700 dark:text-slate-200"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'All' ? 'All categories' : cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredChecks.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No checks match the current filter.
                <button
                  type="button"
                  onClick={() => {
                    setFilter('all');
                    setCategoryFilter('All');
                  }}
                  className="ml-2 text-sky-600 dark:text-sky-400 font-medium hover:underline"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.06] text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="px-5 py-2.5">Service</th>
                      <th className="px-4 py-2.5">Area</th>
                      <th className="px-4 py-2.5">State</th>
                      <th className="px-4 py-2.5">Summary</th>
                      <th className="px-4 py-2.5 text-right">Latency</th>
                      <th className="px-5 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05] text-xs">
                    {filteredChecks.map((check) => (
                      <tr
                        key={check.id}
                        className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {check.name}
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {check.category}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 font-medium ${STATE_TEXT_CLASS[check.status]}`}>
                            <StateIcon state={check.status} className="w-3.5 h-3.5" />
                            {STATE_LABEL[check.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          <div>{check.summary}</div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">{check.detail}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {check.latencyMs !== null ? `${check.latencyMs} ms` : '—'}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {check.actionTab && onOpenSubTab ? (
                            <button
                              type="button"
                              onClick={() => onOpenSubTab(check.actionTab!)}
                              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-medium"
                            >
                              Open
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Lower Diagnostics Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Runtime & Memory */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] space-y-4">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Server & Memory
                </h3>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-500 dark:text-slate-400">Heap Usage</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {snapshot.kpis.heapUsedMb} / {snapshot.kpis.heapTotalMb} MB ({snapshot.kpis.heapPct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        snapshot.kpis.heapPct > 85
                          ? 'bg-rose-500'
                          : snapshot.kpis.heapPct > 70
                            ? 'bg-amber-500'
                            : 'bg-sky-500'
                      }`}
                      style={{ width: `${snapshot.kpis.heapPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-500 dark:text-slate-400">Speed Cache</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {snapshot.kpis.cacheEntries} / {snapshot.kpis.cacheMaxEntries} ({cachePct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${cachePct}%` }}
                    />
                  </div>
                </div>

                <dl className="divide-y divide-slate-100 dark:divide-white/[0.05] pt-1">
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-500 dark:text-slate-400">Resident Memory (RSS)</dt>
                    <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{snapshot.kpis.rssMb} MB</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-500 dark:text-slate-400">Node / Platform</dt>
                    <dd className="font-mono text-slate-900 dark:text-slate-100">
                      {snapshot.runtime.nodeVersion} · {snapshot.runtime.platform}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-500 dark:text-slate-400">CPUs / Load (1m, 5m, 15m)</dt>
                    <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {snapshot.runtime.cpuCount} · {snapshot.runtime.loadAvg.join(' / ')}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Database & Storage Summary */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] space-y-4">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Data & Storage Counts
                </h3>
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-white/[0.05] text-xs">
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Registered Members</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{snapshot.database.usersCount}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Saved Language Profiles</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{snapshot.database.languagePrefsCount}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Telegram Channels (Enabled / Total)</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {snapshot.database.telegramDestinationsEnabled} / {snapshot.database.telegramDestinationsTotal}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Telegram Coin Rules (On / Total)</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {snapshot.database.telegramCoinsEnabled} / {snapshot.database.telegramCoinsTotal}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Branding Uploads</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {snapshot.storage.fileCount} files · {snapshot.storage.totalMb} MB
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">DB Pool Waiting Queue</dt>
                  <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{snapshot.database.poolWaiting}</dd>
                </div>
              </dl>
            </div>

            {/* Configuration Readiness */}
            <div className="p-5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D1320] space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Configuration Readiness
                </h3>
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-white/[0.05] text-xs">
                {snapshot.configReadiness.map((item) => (
                  <div key={item.key} className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-700 dark:text-slate-300">{item.label}</dt>
                    <dd
                      className={`font-medium ${
                        item.ready
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.ready ? 'Ready' : 'Not set'}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                Secret values stay on the server and are never sent to the browser.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
