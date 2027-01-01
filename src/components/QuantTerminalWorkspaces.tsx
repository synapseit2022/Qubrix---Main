import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Database,
  ExternalLink,
  FileSearch,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Users,
  Wrench,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { formatCompactUsd, formatTimestamp } from '../utils/format.ts';

// ============================================================================
// TAB 2: HYBRID PGVECTOR + SEC EDGAR & CATALYST RAG DESK
// ============================================================================
interface RagHit {
  id: number;
  sourceKey: string;
  sourceType: string;
  symbol: string;
  title: string;
  docDate: string;
  formType: string;
  sourceUrl: string;
  excerpt: string;
  rrfScore: number;
  vectorScore: number;
  lexicalScore: number;
}

interface CatalystDocRow {
  id: number;
  sourceType: string;
  symbol: string;
  title: string;
  docDate: string;
  formType: string;
  sourceUrl: string;
  content: string;
}

export function HybridRagCatalystWorkspace({ aiEnabled }: { aiEnabled: boolean }) {
  const { getToken } = useAuth();
  const [question, setQuestion] = useState(
    'Summarize recent SEC EDGAR 8-K / 10-Q filings for NVDA & COIN plus upcoming token unlocks.'
  );
  const [symbolFilter, setSymbolFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [docsLoading, setDocsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string>('');
  const [modelUsed, setModelUsed] = useState<string>('');
  const [hits, setHits] = useState<RagHit[]>([]);
  const [docs, setDocs] = useState<CatalystDocRow[]>([]);

  const loadCatalysts = useCallback(async () => {
    setDocsLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/rag/catalysts', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const j = await res.json();
        setDocs(Array.isArray(j.documents) ? j.documents : []);
      }
    } catch {
      // non-fatal
    } finally {
      setDocsLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadCatalysts();
  }, [loadCatalysts]);

  const handleSyncEdgar = async () => {
    setSyncing(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/rag/sync-edgar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ allowAi: aiEnabled }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setDocs(Array.isArray(j.documents) ? j.documents : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SEC EDGAR sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleQueryRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/rag/query', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          question: question.trim(),
          symbol: symbolFilter.trim().toUpperCase() || undefined,
          sourceTypes: sourceFilter === 'all' ? undefined : [sourceFilter],
          allowAi: aiEnabled,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setAnswer(j.answer || '');
      setModelUsed(j.modelUsed || '');
      setHits(Array.isArray(j.hits) ? j.hits : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hybrid RAG query failed.');
    } finally {
      setLoading(false);
    }
  };

  const filteredDocs = docs.filter((d) => {
    if (sourceFilter !== 'all' && d.sourceType !== sourceFilter) return false;
    if (symbolFilter.trim() && !d.symbol.includes(symbolFilter.trim().toUpperCase())) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-sky-400" />
              Hybrid Cloud SQL pgvector + SEC EDGAR &amp; Token Unlock RAG
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Combines PostgreSQL <code className="font-mono">pgvector</code> cosine similarity with <code className="font-mono">tsvector</code> keyword ranking via Reciprocal Rank Fusion (RRF)
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleSyncEdgar()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing EDGAR & Unlocks...' : 'Sync SEC EDGAR & Unlocks'}</span>
          </button>
        </div>

        <form onSubmit={handleQueryRag} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Query SEC 8-K/10-Q filings, ARB/SUI token unlocks, FOMC catalysts, or past trade post-mortems..."
            className="md:col-span-6 px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={symbolFilter}
            onChange={(e) => setSymbolFilter(e.target.value)}
            placeholder="Symbol (e.g. NVDA, BTC)"
            className="md:col-span-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono uppercase text-slate-900 dark:text-slate-100"
          />
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="md:col-span-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Sources</option>
            <option value="sec_edgar">SEC EDGAR (8-K / 10-Q)</option>
            <option value="token_unlock">Token Unlocks</option>
            <option value="macro_catalyst">Macro Catalysts</option>
            <option value="post_mortem">Graded Post-Mortems</option>
          </select>
          <button
            type="submit"
            disabled={loading}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Run RRF Search</span>
          </button>
        </form>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}
      </div>

      {answer && (
        <div className="p-5 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/[0.07]">
            <span className="text-xs font-semibold text-emerald-500 dark:text-emerald-400">
              Grounded Synthesis
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Engine: {modelUsed} · {hits.length} RRF Citations
            </span>
          </div>
          <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
            {answer}
          </div>

          {hits.length > 0 && (
            <div className="pt-2 space-y-2">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Retrieved Hybrid Citations (pgvector + tsvector RRF)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {hits.map((h, idx) => (
                  <div
                    key={h.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-sky-500 dark:text-sky-400 font-semibold">
                        [{idx + 1}] {h.symbol} · {h.formType || h.sourceType}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        RRF {h.rrfScore.toFixed(4)} · Vec {h.vectorScore.toFixed(2)} · FTS {h.lexicalScore.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                      <span className="truncate">{h.title}</span>
                      {h.sourceUrl && (
                        <a
                          href={h.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-400 hover:text-sky-300 shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-3">
                      {h.excerpt}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Indexed Knowledge Feed */}
      <div className="p-5 rounded-xl qb-panel space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
            Indexed Cloud SQL Catalyst &amp; Filing Corpus ({filteredDocs.length})
          </h4>
        </div>

        {docsLoading ? (
          <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            Loading indexed SEC EDGAR &amp; catalyst records...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 space-y-2">
            <p>No SEC EDGAR filings or catalyst documents indexed yet.</p>
            <button
              type="button"
              onClick={() => void handleSyncEdgar()}
              className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold"
            >
              Sync SEC EDGAR &amp; Token Unlocks Now
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] font-mono uppercase text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2 pr-3">Symbol</th>
                  <th className="py-2 pr-3">Form / Type</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Document</th>
                  <th className="py-2 text-right">Filing Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {filteredDocs.slice(0, 18).map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {d.symbol}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-sky-500 dark:text-sky-400">
                      {d.formType || d.sourceType}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500">
                      {d.docDate || '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300 max-w-md truncate">
                      {d.title}
                    </td>
                    <td className="py-2.5 text-right">
                      {d.sourceUrl ? (
                        <a
                          href={d.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-500 hover:underline font-mono"
                        >
                          <span>EDGAR</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-slate-500 font-mono">Internal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// TAB 3: DATA FOUNDATION (WS + L2 + GAPS) & HISTORICAL EXECUTION SIMULATOR
// ============================================================================
export function DataOpsAndSimulatorWorkspace() {
  const { getToken } = useAuth();
  const [status, setStatus] = useState<{
    wsCollector: {
      binanceConnected: boolean;
      bybitConnected: boolean;
      uptimeSec: number;
      binanceTickMsgs: number;
      bybitTickMsgs: number;
      liveSymbolsTracked: number;
      buffered1mTicks: number;
      persisted1mTicksTotal: number;
      persistedBinanceTicks: number;
      persistedBybitTicks: number;
    };
    orderbookStore: {
      totalSnapshots: number;
      recentSnapshots: Array<{
        id: number;
        symbol: string;
        exchange: string;
        midPrice: number;
        spreadBps: number;
        imbalanceTop10: number;
        bidDepthUsd: number;
        askDepthUsd: number;
        capturedAt: string;
      }>;
    };
    qualityGaps: Array<{
      id: number;
      symbol: string;
      assetClass: string;
      exchange: string;
      timeframe: string;
      missingBars: number;
      outlierCount: number;
      coveragePct: number;
      severity: string;
      status: string;
      repairedBars: number;
    }>;
    simulationRuns: Array<{
      id: number;
      symbol: string;
      strategyMode: string;
      feeBps: number;
      latencyMs: number;
      orderSizeUsd: number;
      grossReturnPct: number;
      netReturnPct: number;
      slippageCostPct: number;
      sharpe: number;
      maxDrawdownPct: number;
      fillRatePct: number;
      tradesCount: number;
      createdAt: string;
    }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [simLoading, setSimLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Simulator parameters
  const [simSymbol, setSimSymbol] = useState('BTC');
  const [simAssetClass, setSimAssetClass] = useState<'crypto' | 'stock'>('crypto');
  const [simStrategy, setSimStrategy] = useState<'momentum_breakout' | 'mean_reversion' | 'ema_crossover'>('momentum_breakout');
  const [simFeeBps, setSimFeeBps] = useState(10);
  const [simLatencyMs, setSimLatencyMs] = useState(120);
  const [simOrderUsd, setSimOrderUsd] = useState(25000);
  const [latestSim, setLatestSim] = useState<{
    symbol: string;
    grossReturnPct: number;
    netReturnPct: number;
    slippageCostPct: number;
    fundingCostPct: number;
    grossSharpe: number;
    sharpe: number;
    maxDrawdownPct: number;
    fillRatePct: number;
    tradesCount: number;
    avgDepthUsdUsed: number;
    avgSpreadBpsUsed: number;
    equityCurve: Array<{ ts: number; grossEq: number; netEq: number }>;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/data-ops/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const j = await res.json();
        setStatus(j);
      }
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleGapScan = async () => {
    setScanning(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/data-ops/gap-scan', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Gap scan failed.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gap scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleRepairGaps = async () => {
    setRepairing(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/data-ops/repair-gaps', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('Gap repair failed.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gap repair failed.');
    } finally {
      setRepairing(false);
    }
  };

  const handleRunSim = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/execution-sim/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          symbol: simSymbol.trim().toUpperCase(),
          assetClass: simAssetClass,
          timeframe: simAssetClass === 'stock' ? '1d' : '1h',
          strategyMode: simStrategy,
          feeBps: simFeeBps,
          latencyMs: simLatencyMs,
          orderSizeUsd: simOrderUsd,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setLatestSim(j);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setSimLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Phase 1 Live Data Infrastructure Telemetry */}
      <div className="p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Database className="w-4 h-4 text-sky-400" />
              Persistent Binance + Bybit Collector, L2 Depth &amp; Data Quality Audit
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Aggregated 1m WS ticks, sampled top-10 L2 order-book snapshots, and automated missing-bar detection stored in Cloud SQL
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGapScan()}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#080C14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-400/50 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Auditing Gaps...' : 'Run Gap + L2 Audit'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRepairGaps()}
              disabled={repairing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold disabled:opacity-50"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{repairing ? 'Repairing...' : 'Auto-Repair Gaps'}</span>
            </button>
          </div>
        </div>

        {loading || !status ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 rounded-lg bg-slate-100 dark:bg-white/[0.04]" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[11px] text-slate-500">WS Streams (Binance / Bybit)</div>
              <div className="text-sm font-mono font-bold mt-1 text-slate-900 dark:text-slate-50">
                <span className={status.wsCollector.binanceConnected ? 'text-emerald-400' : 'text-amber-400'}>
                  Binance {status.wsCollector.binanceConnected ? 'LIVE' : 'SYNC'}
                </span>
                {' / '}
                <span className={status.wsCollector.bybitConnected ? 'text-emerald-400' : 'text-amber-400'}>
                  Bybit {status.wsCollector.bybitConnected ? 'LIVE' : 'SYNC'}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                Uptime {status.wsCollector.uptimeSec}s · {status.wsCollector.liveSymbolsTracked} syms
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[11px] text-slate-500">Cloud SQL 1m Tick Rows</div>
              <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
                {status.wsCollector.persisted1mTicksTotal.toLocaleString()}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                Bin {status.wsCollector.persistedBinanceTicks} · Byb {status.wsCollector.persistedBybitTicks}
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[11px] text-slate-500">L2 Order-Book Snapshots</div>
              <div className="text-lg font-mono font-bold text-sky-500 dark:text-sky-400 mt-1 tabular-nums">
                {status.orderbookStore.totalSnapshots.toLocaleString()}
              </div>
              <div className="text-[11px] font-mono text-slate-500">Top-10 compressed depth</div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[11px] text-slate-500">Gap Audit Findings</div>
              <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
                {status.qualityGaps.filter((g) => g.status === 'detected').length} open / {status.qualityGaps.length}
              </div>
              <div className="text-[11px] font-mono text-emerald-400">
                {status.qualityGaps.filter((g) => g.status === 'repaired').length} repaired
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}

        {/* Recent L2 Snapshots & Gap Logs side-by-side */}
        {status && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Recent Sampled L2 Order-Book Depth
              </div>
              {status.orderbookStore.recentSnapshots.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  Run Gap + L2 Audit above to capture live Binance &amp; Bybit L2 depth snapshots.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-[11px] font-mono">
                    <thead className="text-slate-500 border-b border-slate-200 dark:border-white/[0.06]">
                      <tr>
                        <th className="py-1.5 text-left">Pair</th>
                        <th className="py-1.5 text-left">Venue</th>
                        <th className="py-1.5 text-right">Spread</th>
                        <th className="py-1.5 text-right">Imb</th>
                        <th className="py-1.5 text-right">Bid/Ask $</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                      {status.orderbookStore.recentSnapshots.slice(0, 8).map((b) => (
                        <tr key={b.id}>
                          <td className="py-1.5 font-semibold text-slate-900 dark:text-slate-100">{b.symbol}</td>
                          <td className="py-1.5 text-slate-500">{b.exchange}</td>
                          <td className="py-1.5 text-right tabular-nums">{b.spreadBps.toFixed(2)} bps</td>
                          <td className={`py-1.5 text-right tabular-nums ${b.imbalanceTop10 >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {(b.imbalanceTop10 * 100).toFixed(1)}%
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {formatCompactUsd(b.bidDepthUsd)} / {formatCompactUsd(b.askDepthUsd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Market Data Quality &amp; Gap Log
              </div>
              {status.qualityGaps.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  No gap audits logged yet. Click &ldquo;Run Gap + L2 Audit&rdquo; to inspect data integrity.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-[11px] font-mono">
                    <thead className="text-slate-500 border-b border-slate-200 dark:border-white/[0.06]">
                      <tr>
                        <th className="py-1.5 text-left">Asset</th>
                        <th className="py-1.5 text-left">TF</th>
                        <th className="py-1.5 text-right">Cov %</th>
                        <th className="py-1.5 text-right">Missing</th>
                        <th className="py-1.5 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                      {status.qualityGaps.slice(0, 8).map((g) => (
                        <tr key={g.id}>
                          <td className="py-1.5 font-semibold text-slate-900 dark:text-slate-100">
                            {g.symbol} <span className="text-slate-500 font-normal">({g.exchange})</span>
                          </td>
                          <td className="py-1.5 text-slate-500">{g.timeframe}</td>
                          <td className="py-1.5 text-right tabular-nums">{g.coveragePct.toFixed(1)}%</td>
                          <td className="py-1.5 text-right tabular-nums">{g.missingBars}</td>
                          <td className="py-2 text-right">
                            <span className={g.status === 'repaired' ? 'text-emerald-400' : 'text-amber-400'}>
                              {g.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Historical Execution Simulator */}
      <div className="p-5 rounded-xl qb-panel space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            Historical Execution Simulator (L2 Slippage, Latency &amp; Funding Carry)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Measures realistic execution decay between theoretical Gross Sharpe and Net Net-of-Cost Equity using Cloud SQL L2 order-book depth &amp; queue latency
          </p>
        </div>

        <form onSubmit={handleRunSim} className="grid grid-cols-2 md:grid-cols-7 gap-2.5">
          <div>
            <label className="text-[11px] text-slate-500 block mb-1">Symbol</label>
            <input
              type="text"
              value={simSymbol}
              onChange={(e) => setSimSymbol(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono uppercase"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-500 block mb-1">Asset Class</label>
            <select
              value={simAssetClass}
              onChange={(e) => setSimAssetClass(e.target.value as 'crypto' | 'stock')}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs"
            >
              <option value="crypto">Crypto</option>
              <option value="stock">US Equity</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] text-slate-500 block mb-1">Strategy</label>
            <select
              value={simStrategy}
              onChange={(e) => setSimStrategy(e.target.value as typeof simStrategy)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs"
            >
              <option value="momentum_breakout">Momentum Breakout</option>
              <option value="ema_crossover">EMA Crossover</option>
              <option value="mean_reversion">Mean Reversion</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] text-slate-500 block mb-1">Fee (bps/leg)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={simFeeBps}
              onChange={(e) => setSimFeeBps(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-500 block mb-1">Latency (ms)</label>
            <input
              type="number"
              min={0}
              max={3000}
              value={simLatencyMs}
              onChange={(e) => setSimLatencyMs(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-500 block mb-1">Order Size ($)</label>
            <input
              type="number"
              min={500}
              max={5000000}
              step={1000}
              value={simOrderUsd}
              onChange={(e) => setSimOrderUsd(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={simLoading}
              className="w-full py-2 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {simLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>Simulate</span>
            </button>
          </div>
        </form>

        {latestSim && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-white/[0.07]">
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Gross Return</div>
                <div className={`text-sm font-mono font-bold mt-0.5 tabular-nums ${latestSim.grossReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {latestSim.grossReturnPct >= 0 ? '+' : ''}{latestSim.grossReturnPct}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Net Return</div>
                <div className={`text-sm font-mono font-bold mt-0.5 tabular-nums ${latestSim.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {latestSim.netReturnPct >= 0 ? '+' : ''}{latestSim.netReturnPct}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Slippage + Funding</div>
                <div className="text-sm font-mono font-bold text-amber-400 mt-0.5 tabular-nums">
                  -{(latestSim.slippageCostPct + latestSim.fundingCostPct).toFixed(2)}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Net / Gross Sharpe</div>
                <div className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {latestSim.sharpe} / {latestSim.grossSharpe}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Max Drawdown</div>
                <div className="text-sm font-mono font-bold text-rose-400 mt-0.5 tabular-nums">
                  -{latestSim.maxDrawdownPct}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Fill Rate ({latestSim.tradesCount} tr)</div>
                <div className="text-sm font-mono font-bold text-sky-400 mt-0.5 tabular-nums">
                  {latestSim.fillRatePct}%
                </div>
              </div>
            </div>

            {latestSim.equityCurve.length > 1 && (
              <div className="h-56 w-full rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] p-3">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={latestSim.equityCurve.map((p, idx) => ({ idx: idx + 1, Gross: p.grossEq, Net: p.netEq }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="idx" tick={{ fontSize: 10 }} stroke="#64748b" />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} stroke="#64748b" />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line type="monotone" dataKey="Gross" stroke="#38bdf8" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Net" stroke="#10b981" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* Saved Cloud SQL Execution Runs */}
        {status && status.simulationRuns.length > 0 && (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-xs font-mono">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2 text-left">Symbol</th>
                  <th className="py-2 text-left">Strategy</th>
                  <th className="py-2 text-right">Fee / Lat / Size</th>
                  <th className="py-2 text-right">Gross %</th>
                  <th className="py-2 text-right">Net %</th>
                  <th className="py-2 text-right">Net Sharpe</th>
                  <th className="py-2 text-right">Run Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {status.simulationRuns.slice(0, 8).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 font-semibold text-slate-900 dark:text-slate-100">{r.symbol}</td>
                    <td className="py-2 text-slate-500">{r.strategyMode}</td>
                    <td className="py-2 text-right tabular-nums text-slate-500">
                      {r.feeBps}bps / {r.latencyMs}ms / {formatCompactUsd(r.orderSizeUsd)}
                    </td>
                    <td className={`py-2 text-right tabular-nums ${r.grossReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.grossReturnPct}%
                    </td>
                    <td className={`py-2 text-right tabular-nums font-semibold ${r.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.netReturnPct}%
                    </td>
                    <td className="py-2 text-right tabular-nums">{r.sharpe}</td>
                    <td className="py-2 text-right text-slate-500">{formatTimestamp(new Date(r.createdAt).getTime())}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// TAB 4: DYNAMIC RISK-PARITY, HRP & COPULA + EVT TAIL-RISK DESK
// ============================================================================
export function PortfolioRiskCopulaWorkspace() {
  const { getToken } = useAuth();
  const [basketInput, setBasketInput] = useState('BTC:crypto,ETH:crypto,SOL:crypto,NVDA:stock,SPY:stock');
  const [confidence, setConfidence] = useState(0.99);
  const [timeframe, setTimeframe] = useState<'1d' | '1h'>('1d');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    symbols: string[];
    lookbackBars: number;
    confidenceLevel: number;
    shrinkageDelta: number;
    diversificationRatio: number;
    portfolioEvtVarPct: number;
    portfolioEvtEsPct: number;
    avgTailDependence: number;
    maxTailDependence: number;
    correlationHeatAlert: boolean;
    recommendedHeatScale: number;
    correlationMatrix: number[][];
    tailDependenceMatrix: number[][];
    assets: Array<{
      symbol: string;
      assetClass: 'crypto' | 'stock';
      annualizedVolPct: number;
      annualizedReturnPct: number;
      evtVarPct: number;
      evtExpectedShortfallPct: number;
      gpdShapeXi: number;
      equalWeightPct: number;
      riskParityWeightPct: number;
      hrpWeightPct: number;
      constrainedKellyWeightPct: number;
      riskContributionPct: number;
    }>;
    warnings: string[];
  } | null>(null);

  const runAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const assets = basketInput
        .split(',')
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .map((chunk) => {
          const [sym, cls] = chunk.split(':');
          return {
            symbol: (sym || '').trim().toUpperCase(),
            assetClass: cls?.trim().toLowerCase() === 'stock' ? 'stock' : 'crypto',
          };
        })
        .filter((a) => a.symbol.length > 0);

      const token = await getToken();
      const res = await siteFetch('/api/quant/portfolio-risk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ assets, timeframe, confidenceLevel: confidence }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setData(j);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compute portfolio tail risk.');
    } finally {
      setLoading(false);
    }
  }, [basketInput, confidence, getToken, timeframe]);

  useEffect(() => {
    void runAnalysis();
  }, []);

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Dynamic Risk-Parity (ERC), HRP &amp; Student-t Copula + EVT Tail-Risk Engine
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Computes Ledoit-Wolf shrinkage covariance, hierarchical recursive bisection weights, Peaks-Over-Threshold Generalized Pareto tail VaR/ES, and joint crash dependence
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-6">
            <label className="text-[11px] text-slate-500 block mb-1">
              Multi-Asset Basket (SYMBOL:crypto or SYMBOL:stock)
            </label>
            <input
              type="text"
              value={basketInput}
              onChange={(e) => setBasketInput(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-[11px] text-slate-500 block mb-1">EVT Confidence</label>
            <select
              value={confidence}
              onChange={(e) => setConfidence(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono"
            >
              <option value={0.95}>95.0% Tail</option>
              <option value={0.99}>99.0% Tail</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-[11px] text-slate-500 block mb-1">Horizon Bar</label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as '1d' | '1h')}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono"
            >
              <option value="1d">Daily (1d)</option>
              <option value="1h">Intraday (1h)</option>
            </select>
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="button"
              onClick={() => void runAnalysis()}
              disabled={loading}
              className="w-full py-2 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Optimize</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}

        {data?.warnings && data.warnings.length > 0 && (
          <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 space-y-1">
            {data.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl qb-panel">
              <div className="text-[11px] text-slate-500">Portfolio EVT VaR</div>
              <div className="text-lg font-mono font-bold text-amber-400 mt-0.5 tabular-nums">
                -{data.portfolioEvtVarPct}%
              </div>
            </div>
            <div className="p-3.5 rounded-xl qb-panel">
              <div className="text-[11px] text-slate-500">EVT Expected Shortfall</div>
              <div className="text-lg font-mono font-bold text-rose-400 mt-0.5 tabular-nums">
                -{data.portfolioEvtEsPct}%
              </div>
            </div>
            <div className="p-3.5 rounded-xl qb-panel">
              <div className="text-[11px] text-slate-500">Avg Copula Tail Dep</div>
              <div className={`text-lg font-mono font-bold mt-0.5 tabular-nums ${data.correlationHeatAlert ? 'text-rose-400' : 'text-emerald-400'}`}>
                {(data.avgTailDependence * 100).toFixed(1)}%
              </div>
            </div>
            <div className="p-3.5 rounded-xl qb-panel">
              <div className="text-[11px] text-slate-500">HRP Diversification Ratio</div>
              <div className="text-lg font-mono font-bold text-sky-400 mt-0.5 tabular-nums">
                {data.diversificationRatio}x
              </div>
            </div>
            <div className="p-3.5 rounded-xl qb-panel">
              <div className="text-[11px] text-slate-500">Ledoit-Wolf Shrinkage δ</div>
              <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                {data.shrinkageDelta}
              </div>
            </div>
          </div>

          {/* Allocation Comparison Table */}
          <div className="p-5 rounded-xl qb-panel overflow-x-auto">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50 mb-3">
              Portfolio Weights &amp; GPD Tail Risk Breakdown ({data.lookbackBars} aligned bars)
            </h4>
            <table className="w-full text-xs font-mono">
              <thead className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2 text-left">Asset</th>
                  <th className="py-2 text-right">Ann Vol</th>
                  <th className="py-2 text-right">EVT VaR</th>
                  <th className="py-2 text-right">EVT ES</th>
                  <th className="py-2 text-right">GPD ξ</th>
                  <th className="py-2 text-right">Risk-Parity %</th>
                  <th className="py-2 text-right">HRP %</th>
                  <th className="py-2 text-right">Kelly %</th>
                  <th className="py-2 text-right">ERC Risk %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {data.assets.map((a) => (
                  <tr key={a.symbol}>
                    <td className="py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {a.symbol}{' '}
                      <span className="text-[10px] font-normal text-slate-500 uppercase">({a.assetClass})</span>
                    </td>
                    <td className="py-2.5 text-right tabular-nums">{a.annualizedVolPct}%</td>
                    <td className="py-2.5 text-right tabular-nums text-amber-400">-{a.evtVarPct}%</td>
                    <td className="py-2.5 text-right tabular-nums text-rose-400">-{a.evtExpectedShortfallPct}%</td>
                    <td className="py-2.5 text-right tabular-nums">{a.gpdShapeXi}</td>
                    <td className="py-2.5 text-right tabular-nums text-emerald-400 font-semibold">{a.riskParityWeightPct}%</td>
                    <td className="py-2.5 text-right tabular-nums text-sky-400 font-semibold">{a.hrpWeightPct}%</td>
                    <td className="py-2.5 text-right tabular-nums">{a.constrainedKellyWeightPct}%</td>
                    <td className="py-2.5 text-right tabular-nums text-slate-500">{a.riskContributionPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Student-t Copula Lower Tail Dependence Matrix */}
          <div className="p-5 rounded-xl qb-panel overflow-x-auto">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50 mb-3">
              Student-t Copula Lower-Tail Crash Dependence Matrix (λL)
            </h4>
            <table className="w-full text-xs font-mono text-center">
              <thead>
                <tr className="text-[11px] text-slate-500">
                  <th className="py-1.5 text-left">Symbol</th>
                  {data.symbols.map((s) => (
                    <th key={s} className="py-1.5">{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.symbols.map((rowSym, i) => (
                  <tr key={rowSym} className="border-t border-slate-200 dark:border-white/[0.06]">
                    <td className="py-2 text-left font-semibold text-slate-900 dark:text-slate-100">{rowSym}</td>
                    {data.tailDependenceMatrix[i].map((val, j) => (
                      <td
                        key={j}
                        className={`py-2 tabular-nums ${
                          i === j
                            ? 'text-slate-500'
                            : val >= 0.72
                              ? 'text-rose-400 font-bold'
                              : val >= 0.45
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                        }`}
                      >
                        {(val * 100).toFixed(0)}%
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// TAB 5: SMART WALLET COHORT INTELLIGENCE
// ============================================================================
export function SmartWalletCohortWorkspace() {
  const { getToken } = useAuth();
  const [symbol, setSymbol] = useState('BTC');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<{
    symbol: string;
    totalPrintsAnalyzed: number;
    dominantCohort: string;
    smartMoneyScore: number;
    cohorts: Array<{
      cohort: string;
      printsCount: number;
      buyUsd: number;
      sellUsd: number;
      netFlowUsd: number;
      shareOfVolumePct: number;
      behaviorSignal: string;
    }>;
    recentAttributedPrints: Array<{
      exchange: string;
      side: string;
      price: number;
      notionalUsd: number;
      timestamp: number;
      cohort: string;
      confidencePct: number;
    }>;
  } | null>(null);

  const loadCohorts = useCallback(
    async (symArg?: string) => {
      const target = (symArg ?? symbol).trim().toUpperCase() || 'BTC';
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/onchain/wallet-cohorts/${encodeURIComponent(target)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
        setReport(j);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to cluster wallet cohorts.');
      } finally {
        setLoading(false);
      }
    },
    [getToken, symbol]
  );

  useEffect(() => {
    void loadCohorts('BTC');
  }, []);

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-400" />
              Smart Wallet Behavioral Cohort Intelligence
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Clusters live Binance &amp; Bybit institutional block tape prints into Early Accumulator, CEX Market Maker, and Exit Distributor cohorts
            </p>
          </div>
          <div className="flex items-center gap-2">
            {['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSymbol(s);
                  void loadCohorts(s);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
                  symbol === s
                    ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-300 dark:border-white/[0.1] text-slate-500 hover:text-slate-200'
                }`}
              >
                {s}
              </button>
            ))}
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs font-mono uppercase"
            />
            <button
              type="button"
              onClick={() => void loadCohorts()}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
            >
              {loading ? 'Analyzing...' : 'Scan'}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}
      </div>

      {report && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {report.cohorts.map((c) => (
              <div key={c.cohort} className="p-4 rounded-xl qb-panel space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">{c.cohort}</span>
                  <span className="text-xs font-mono text-sky-400 tabular-nums">{c.shareOfVolumePct}% Vol</span>
                </div>
                <div className={`text-lg font-mono font-bold tabular-nums ${c.netFlowUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  Net {c.netFlowUsd >= 0 ? '+' : '-'}{formatCompactUsd(Math.abs(c.netFlowUsd))}
                </div>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {c.printsCount} blocks · Buy {formatCompactUsd(c.buyUsd)} / Sell {formatCompactUsd(c.sellUsd)}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{c.behaviorSignal}</p>
              </div>
            ))}
          </div>

          <div className="p-5 rounded-xl qb-panel overflow-x-auto space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Attributed Block Tape ({report.symbol}) · Smart Money Score{' '}
                <span className={`font-mono ${report.smartMoneyScore >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {report.smartMoneyScore >= 0 ? '+' : ''}{report.smartMoneyScore}
                </span>
              </h4>
              <span className="text-xs font-mono text-slate-500">
                Dominant: {report.dominantCohort}
              </span>
            </div>
            {report.recentAttributedPrints.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No qualifying institutional blocks detected for {report.symbol} in the current window.
              </div>
            ) : (
              <table className="w-full text-xs font-mono">
                <thead className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2 text-left">Cohort</th>
                    <th className="py-2 text-left">Venue</th>
                    <th className="py-2 text-left">Side</th>
                    <th className="py-2 text-right">Notional</th>
                    <th className="py-2 text-right">Price</th>
                    <th className="py-2 text-right">Conf</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                  {report.recentAttributedPrints.slice(0, 14).map((p, idx) => (
                    <tr key={idx}>
                      <td className="py-2 font-semibold text-slate-900 dark:text-slate-100">{p.cohort}</td>
                      <td className="py-2 text-slate-500">{p.exchange}</td>
                      <td className={`py-2 uppercase ${p.side === 'buy' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {p.side}
                      </td>
                      <td className="py-2 text-right tabular-nums">{formatCompactUsd(p.notionalUsd)}</td>
                      <td className="py-2 text-right tabular-nums">${p.price.toLocaleString()}</td>
                      <td className="py-2 text-right tabular-nums text-sky-400">{p.confidencePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
