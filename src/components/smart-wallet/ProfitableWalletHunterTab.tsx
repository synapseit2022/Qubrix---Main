import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  BellOff,
  ExternalLink,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type {
  ProfitableHunterResponse,
  ScoringConfigDto,
} from '../../types/smartWalletPro.ts';

interface Props {
  onOpenProfile: (address: string, chain: string) => void;
}

function fmtUsd(val: number): string {
  const v = Number(val || 0);
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function shortAddr(addr: string): string {
  return addr.length > 16 ? `${addr.slice(0, 6)}…${addr.slice(-5)}` : addr;
}

function confidenceBadgeClass(conf: string): string {
  if (conf === 'High') return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  if (conf === 'Medium') return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
  if (conf === 'Low') return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
  return 'border-slate-600/40 bg-slate-700/30 text-slate-300';
}

export const ProfitableWalletHunterTab: React.FC<Props> = ({ onOpenProfile }) => {
  const { getToken, user } = useAuth();
  const isAdmin = (user as { role?: string } | null)?.role === 'admin';

  const [windowDays, setWindowDays] = useState<number>(7);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [exchange, setExchange] = useState<string>('all');
  const [chain, setChain] = useState<string>('');
  const [confidence, setConfidence] = useState<string>('all');
  const [classification, setClassification] = useState<string>('all');
  const [minScore, setMinScore] = useState<number>(0);
  const [minBuyUsd, setMinBuyUsd] = useState<number>(0);
  const [sortBy, setSortBy] = useState<string>('score');
  const [search, setSearch] = useState<string>('');

  const [data, setData] = useState<ProfitableHunterResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [rebuilding, setRebuilding] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [showConfig, setShowConfig] = useState(false);
  const [cfgDraft, setCfgDraft] = useState<ScoringConfigDto | null>(null);
  const [savingCfg, setSavingCfg] = useState(false);

  const authHeaders = useCallback(async () => {
    const token = await getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [getToken]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        windowDays: String(windowDays),
        exchange,
        sortBy,
        minScore: String(minScore),
        minBuyUsd: String(minBuyUsd),
      });
      if (chain) qs.set('chain', chain);
      if (confidence !== 'all') qs.set('confidence', confidence);
      if (classification !== 'all') qs.set('classification', classification);
      if (search.trim()) qs.set('search', search.trim());
      if (dateFrom && dateTo) {
        qs.set('dateFrom', dateFrom);
        qs.set('dateTo', dateTo);
      }
      const res = await siteFetch(`/api/smart-wallet/profitable-hunter?${qs.toString()}`, {
        headers: await authHeaders(),
      });
      if (!res.ok) throw new Error('Failed to load Profitable Wallet Hunter.');
      const json = (await res.json()) as ProfitableHunterResponse;
      setData(json);
      if (!cfgDraft) setCfgDraft(json.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load hunter data.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, cfgDraft, chain, classification, confidence, dateFrom, dateTo, exchange, minBuyUsd, minScore, search, sortBy, windowDays]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRebuild = async () => {
    setRebuilding(true);
    setBanner(null);
    setError(null);
    try {
      const res = await siteFetch('/api/smart-wallet/rebuild-intelligence', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Rebuild failed.');
      setBanner(
        `Evaluated ${json.walletsEvaluated} wallets · ${json.positionsSaved} FIFO positions · ${json.edgesSaved} graph edges · ${json.eventsSaved} monitor events.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to recompute.');
    } finally {
      setRebuilding(false);
    }
  };

  const handleToggleMonitor = async (addr: string, wChain: string, currentlyMonitored: boolean) => {
    try {
      const method = currentlyMonitored ? 'DELETE' : 'POST';
      const url = currentlyMonitored
        ? `/api/smart-wallet/wallets/${encodeURIComponent(addr)}/monitor?chain=${encodeURIComponent(wChain)}`
        : `/api/smart-wallet/wallets/${encodeURIComponent(addr)}/monitor`;
      const res = await siteFetch(url, {
        method,
        headers: await authHeaders(),
        ...(method === 'POST' ? { body: JSON.stringify({ chain: wChain }) } : {}),
      });
      if (!res.ok) throw new Error('Failed to update monitoring status.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Monitoring toggle failed.');
    }
  };

  const handleSaveConfig = async () => {
    if (!cfgDraft) return;
    setSavingCfg(true);
    setError(null);
    try {
      const res = await siteFetch('/api/smart-wallet/scoring-config', {
        method: 'PUT',
        headers: await authHeaders(),
        body: JSON.stringify(cfgDraft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save scoring config.');
      setCfgDraft(json);
      setBanner('Scoring weights & discovery thresholds saved and recomputed across all wallets.');
      setShowConfig(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Config save failed.');
    } finally {
      setSavingCfg(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Target className="h-4 w-4 text-emerald-400" />
            Module 07 · Profitable Wallet Hunter
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Ranks repeat early buyers & profitable wallets across Binance/Bybit CMC gainers using deterministic FIFO PnL and a weighted 6-factor score.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              onClick={() => {
                setCfgDraft(data?.config || cfgDraft);
                setShowConfig((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Settings2 className="h-3.5 w-3.5 text-sky-400" />
              Scoring Model
            </button>
          )}
          <button
            onClick={handleRebuild}
            disabled={rebuilding}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
            {rebuilding ? 'Computing FIFO...' : 'Recompute FIFO & Scores'}
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {banner}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {showConfig && cfgDraft && (
        <div className="rounded-xl border border-sky-500/30 bg-slate-900/90 p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-sky-300">
            Admin Scoring Weights & Discovery Thresholds (Normalized Automatically)
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {([
              ['weightRepeatEarlyEntries', 'Repeat Early %'],
              ['weightEarlyEntryTiming', 'Entry Timing %'],
              ['weightRealizedProfit', 'Realized Profit %'],
              ['weightRiskAdjusted', 'Risk-Adjusted %'],
              ['weightConsistency', 'Consistency %'],
              ['weightDataTransparency', 'Transparency %'],
            ] as const).map(([key, label]) => (
              <label key={key} className="block text-[11px] text-slate-400">
                {label}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={cfgDraft[key]}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, [key]: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
                />
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-[11px] text-slate-400">
              Min Gain %
              <input
                type="number"
                value={cfgDraft.minGainThresholdPct}
                onChange={(e) => setCfgDraft({ ...cfgDraft, minGainThresholdPct: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              />
            </label>
            <label className="block text-[11px] text-slate-400">
              Min Trades (High Conf)
              <input
                type="number"
                value={cfgDraft.minTradesForHighConfidence}
                onChange={(e) => setCfgDraft({ ...cfgDraft, minTradesForHighConfidence: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              />
            </label>
            <label className="block text-[11px] text-slate-400">
              Default Alert USD
              <input
                type="number"
                value={cfgDraft.defaultAlertThresholdUsd}
                onChange={(e) => setCfgDraft({ ...cfgDraft, defaultAlertThresholdUsd: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              />
            </label>
            <label className="block text-[11px] text-slate-400">
              Whale Alert USD
              <input
                type="number"
                value={cfgDraft.whaleAlertThresholdUsd}
                onChange={(e) => setCfgDraft({ ...cfgDraft, whaleAlertThresholdUsd: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setShowConfig(false)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveConfig}
              disabled={savingCfg}
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {savingCfg ? 'Saving...' : 'Save & Recompute'}
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3 md:grid-cols-6">
        <div className="flex flex-wrap items-center gap-1 md:col-span-2">
          {[1, 3, 7, 15, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setWindowDays(d);
              }}
              className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                !dateFrom && windowDays === d
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {d}D
            </button>
          ))}
        </div>
        <select
          value={exchange}
          onChange={(e) => setExchange(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Exchanges</option>
          <option value="binance">Binance Listed</option>
          <option value="bybit">Bybit Listed</option>
          <option value="both">Both BIN+BYB</option>
        </select>
        <select
          value={confidence}
          onChange={(e) => setConfidence(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Confidence</option>
          <option value="High">High Confidence</option>
          <option value="Medium">Medium Confidence</option>
          <option value="Low">Low Confidence</option>
          <option value="Insufficient Evidence">Insufficient Evidence</option>
        </select>
        <select
          value={classification}
          onChange={(e) => setClassification(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Classifications</option>
          <option value="Smart Money">Smart Money Wallet</option>
          <option value="Whale">Whale Wallet</option>
          <option value="Profitable">Profitable Trader</option>
          <option value="Early Buyer">Early Buyer</option>
          <option value="High-Activity">High-Activity</option>
          <option value="Dormant">Dormant</option>
          <option value="Newly Discovered">Newly Discovered</option>
          <option value="High-Risk">High-Risk</option>
          <option value="Insufficient">Insufficient Evidence</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
        >
          <option value="score">Sort: Intel Score</option>
          <option value="pnl">Sort: Total PnL</option>
          <option value="realized">Sort: Realized PnL</option>
          <option value="buy">Sort: Buy Volume</option>
          <option value="tokens">Sort: Tokens Seen</option>
          <option value="early">Sort: Early Entries</option>
        </select>

        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="search"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter wallet address, token, or chain..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2 text-xs text-white placeholder-slate-500"
          />
        </div>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
        />
        <input
          type="number"
          min={0}
          max={100}
          value={minScore || ''}
          onChange={(e) => setMinScore(Number(e.target.value || 0))}
          placeholder="Min Score"
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white placeholder-slate-500"
        />
        <input
          type="number"
          min={0}
          value={minBuyUsd || ''}
          onChange={(e) => setMinBuyUsd(Number(e.target.value || 0))}
          placeholder="Min Buy USD"
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white placeholder-slate-500"
        />
      </div>

      {/* KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="text-[11px] text-slate-400">Ranked Wallets</div>
            <div className="mt-1 text-lg font-bold text-white">{data.stats.totalCandidates}</div>
            <div className="text-[11px] text-slate-500">{data.stats.repeatEarlyBuyers} multi-token repeat buyers</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="text-[11px] text-slate-400">Avg Intelligence Score</div>
            <div className="mt-1 text-lg font-bold text-sky-400">{data.stats.avgIntelligenceScore.toFixed(1)} / 100</div>
            <div className="text-[11px] text-slate-500">{data.stats.highConfidenceCount} high confidence</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="text-[11px] text-slate-400">FIFO Realized PnL</div>
            <div className={`mt-1 text-lg font-bold ${data.stats.totalRealizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {fmtUsd(data.stats.totalRealizedPnlUsd)}
            </div>
            <div className="text-[11px] text-slate-500">Closed/partial lots only</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="text-[11px] text-slate-400">Unrealized Inventory PnL</div>
            <div className="mt-1 text-lg font-bold text-indigo-300">{fmtUsd(data.stats.totalUnrealizedPnlUsd)}</div>
            <div className="text-[11px] text-slate-500">{data.stats.monitoredCount} actively monitored</div>
          </div>
        </div>
      )}

      {/* Ranked Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Wallet</th>
                <th className="px-3 py-2.5">Classification</th>
                <th className="px-3 py-2.5 text-right">Score</th>
                <th className="px-3 py-2.5">Confidence</th>
                <th className="px-3 py-2.5 text-right">Buy Vol</th>
                <th className="px-3 py-2.5 text-right">FIFO Realized</th>
                <th className="px-3 py-2.5 text-right">Unrealized</th>
                <th className="px-3 py-2.5">Tokens / Early</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading && !data ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Evaluating FIFO positions and weighted scores...
                  </td>
                </tr>
              ) : (data?.wallets || []).length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No wallets match the active filters.
                  </td>
                </tr>
              ) : (
                (data?.wallets || []).map((w) => (
                  <tr key={`${w.walletAddress}-${w.chain}`} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2.5">
                      <button
                        onClick={() => onOpenProfile(w.walletAddress, w.chain)}
                        className="font-mono text-sky-300 hover:underline"
                      >
                        {shortAddr(w.walletAddress)}
                      </button>
                      <div className="text-[10px] uppercase text-slate-500">{w.chain} · {w.dataCompleteness}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-200">
                        <Award className="h-3 w-3 text-amber-400" />
                        {w.primaryClassification}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-white" title={w.rationale}>
                      {w.intelligenceScore.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-medium ${confidenceBadgeClass(w.confidenceLevel)}`}>
                        {w.confidenceLevel}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-200">{fmtUsd(w.totalBuyUsd)}</td>
                    <td className={`px-3 py-2.5 text-right font-mono ${w.realizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {fmtUsd(w.realizedPnlUsd)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono ${w.unrealizedPnlUsd >= 0 ? 'text-indigo-300' : 'text-rose-300'}`}>
                      {fmtUsd(w.unrealizedPnlUsd)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {w.earlyEntryTokens.slice(0, 3).map((t) => (
                          <span key={t} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            {t}
                          </span>
                        ))}
                        {w.earlyEntryTokens.length === 0 && (
                          <span className="text-[10px] text-slate-500">{w.tokensEvaluated} seen</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleToggleMonitor(w.walletAddress, w.chain, w.isMonitored)}
                          title={w.isMonitored ? 'Pause monitoring' : 'Enable monitoring'}
                          className={`rounded border p-1 ${
                            w.isMonitored
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-700 bg-slate-800 text-slate-400'
                          }`}
                        >
                          {w.isMonitored ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          onClick={() => onOpenProfile(w.walletAddress, w.chain)}
                          className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25"
                        >
                          Profile
                        </button>
                        <a
                          href={w.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-slate-700 p-1 text-slate-400 hover:text-white"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Repeat Buyer Matrix */}
      {data && data.repeatBuyerMatrix.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Cross-Token Repeat Buyer Matrix ({data.repeatBuyerMatrix.length} wallets active in 2+ tokens)
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {data.repeatBuyerMatrix.slice(0, 9).map((m) => (
              <div
                key={`${m.walletAddress}-${m.chain}`}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => onOpenProfile(m.walletAddress, m.chain)}
                    className="font-mono text-xs text-sky-300 hover:underline"
                  >
                    {shortAddr(m.walletAddress)}
                  </button>
                  <span className="text-[10px] uppercase text-slate-400">{m.tokenCount} tokens · {fmtUsd(m.totalBuyUsd)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.tokens.map((t) => (
                    <span
                      key={t.symbol}
                      className={`rounded border px-1.5 py-0.5 text-[10px] ${
                        t.early
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-slate-700 bg-slate-800 text-slate-300'
                      }`}
                    >
                      {t.symbol} {t.gainPct > 0 ? `+${t.gainPct.toFixed(0)}%` : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {data && (
        <p className="text-[11px] text-slate-500">{data.coverageNote}</p>
      )}
    </div>
  );
};
