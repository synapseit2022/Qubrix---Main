import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  RefreshCw,
  ShieldAlert,
  Wallet,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type { ConfluenceEdgeItem, ConfluenceEdgeResponse } from '../types/whaleAlerts.ts';

interface Props {
  onOpenCoin?: (symbol: string) => void;
  onOpenBuyerScanner?: () => void;
  onOpenWhaleAlerts?: () => void;
}

function fmtPrice(v: number | null | undefined): string {
  if (!v || !Number.isFinite(v)) return '—';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(6)}`;
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function tierBadge(tier: ConfluenceEdgeItem['convictionTier']): string {
  if (tier === 'A+ Prime') return 'bg-emerald-500 text-slate-950';
  if (tier === 'A Strong') return 'bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40';
  if (tier === 'B Watch') return 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40';
  return 'bg-slate-500/20 text-slate-600 dark:text-slate-300 border border-slate-500/30';
}

export const HighConvictionConfluenceView: React.FC<Props> = ({
  onOpenCoin,
  onOpenBuyerScanner,
  onOpenWhaleAlerts,
}) => {
  const { getToken } = useAuth();
  const [minLayers, setMinLayers] = useState<number>(0);
  const [data, setData] = useState<ConfluenceEdgeResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) throw new Error('Please sign in to run High-Conviction Confluence.');
        const qs = new URLSearchParams({ minLayers: String(minLayers) });
        if (forceRefresh) qs.set('refresh', 'true');
        const res = await siteFetch(`/api/gainers/confluence?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json().catch(() => ({}))) as Partial<ConfluenceEdgeResponse> & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || `Confluence scan failed (${res.status})`);
        setData(json as ConfluenceEdgeResponse);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to compute confluence.');
      } finally {
        setLoading(false);
      }
    },
    [getToken, minLayers]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-500 dark:text-amber-400 shrink-0" />
              High-Conviction Confluence (Higher-Probability Edge)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-4xl">
              Stacks <strong>4 independent confirmation layers</strong>—(1) Next 1–7D Model Forecast above the +0.20% exchange-fee floor, (2) Whale &amp; Exchange Outflow Accumulation, (3) Multi-Timeframe Technical Alignment, and (4) Backtest / 30D Live Accuracy—so you can focus on setups with the strongest combined odds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={minLayers}
              onChange={(e) => setMinLayers(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100"
            >
              <option value={0}>Show All Candidates</option>
              <option value={2}>≥ 2 / 4 Layers Passed</option>
              <option value={3}>≥ 3 / 4 Layers (Strong)</option>
              <option value={4}>4 / 4 Layers (A+ Prime)</option>
            </select>
            {onOpenWhaleAlerts && (
              <button
                type="button"
                onClick={onOpenWhaleAlerts}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/10 text-xs font-medium text-sky-700 dark:text-sky-300"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Whale Alerts
              </button>
            )}
            {onOpenBuyerScanner && (
              <button
                type="button"
                onClick={onOpenBuyerScanner}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-xs font-medium text-emerald-700 dark:text-emerald-300"
              >
                <Wallet className="w-3.5 h-3.5" />
                Buyer Wallets
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadData(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Confluence
            </button>
          </div>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase text-slate-500">Top Confluence Pick</div>
            <div className="text-lg font-display font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {data.summary.topSymbol} ({data.summary.topScore}/100)
            </div>
            <div className="text-[11px] text-slate-500">Peak upside {fmtPct(data.summary.topPeakGainPct)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase text-slate-500">A+ Prime Setups</div>
            <div className="text-lg font-mono font-bold text-emerald-500 mt-1">{data.summary.primeCount}</div>
            <div className="text-[11px] text-slate-500">{data.summary.strongCount} A Strong setups</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase text-slate-500">Evaluated Setups</div>
            <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">{data.summary.totalEvaluated}</div>
            <div className="text-[11px] text-slate-500">All &gt; +0.20% net fee floor</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-3.5">
            <div className="text-[10px] font-mono uppercase text-slate-500">Macro Flow Regime</div>
            <div className="text-sm font-semibold text-sky-600 dark:text-sky-400 mt-1.5">{data.summary.marketFlowBias}</div>
            <div className="text-[11px] text-slate-500">CoinMetrics + DefiLlama</div>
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
          <RefreshCw className="w-6 h-6 animate-spin text-amber-500 mx-auto" />
          <div className="text-xs text-slate-500">
            Cross-matching 1–7D model forecasts with live exchange outflows, whale tape &amp; historical accuracy...
          </div>
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.items.map((item) => (
            <div
              key={item.symbol}
              className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B101B] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt={item.symbol} className="w-8 h-8 rounded-full object-cover" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                      {item.symbol.slice(0, 2)}
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-slate-900 dark:text-slate-50">
                        {item.symbol}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${tierBadge(item.convictionTier)}`}>
                        {item.convictionTier}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {item.layersPassed}/4 Layers
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {fmtPrice(item.currentPrice)} · Stop {fmtPct(item.stopLossPct)}
                      {item.rewardToRisk ? ` · R:R ${item.rewardToRisk}:1` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {item.probabilityScore}%
                  </div>
                  <div className="text-[10px] font-mono uppercase text-slate-500">Prob Score</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'D1 Target', val: item.d1GainPct },
                  { label: 'D3 Target', val: item.d3GainPct },
                  { label: 'D7 Target', val: item.d7GainPct },
                ].map((t) => (
                  <div
                    key={t.label}
                    className="p-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.06]"
                  >
                    <div className="text-[10px] font-mono uppercase text-slate-500">{t.label}</div>
                    <div
                      className={`text-xs font-mono font-bold tabular-nums ${
                        t.val >= 0 ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {fmtPct(t.val)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                {item.layers.map((layer) => (
                  <div
                    key={layer.key}
                    className="flex items-start justify-between gap-2 text-[11px] p-2 rounded-lg bg-slate-50/70 dark:bg-white/[0.02]"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {layer.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <CircleDashed className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{layer.label}</div>
                        <div className="text-[10px] text-slate-500">{layer.detail}</div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                      {layer.metric}
                    </span>
                  </div>
                ))}
              </div>

              {item.invalidationWarnings.length > 0 && (
                <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-2 text-[10px] text-rose-700 dark:text-rose-200 space-y-0.5">
                  <div className="font-semibold uppercase font-mono flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3" /> Invalidation / Caution
                  </div>
                  {item.invalidationWarnings.slice(0, 3).map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              {onOpenCoin && (
                <button
                  type="button"
                  onClick={() => onOpenCoin(item.symbol)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-700 dark:text-sky-300"
                >
                  Open Full Chart &amp; Predictions
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {data && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
          {data.methodologyNote}
        </div>
      )}
    </div>
  );
};
