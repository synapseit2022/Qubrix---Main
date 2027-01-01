import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type { NextHigherGainersResponse } from '../../types/smartWalletPro.ts';
import {
  downloadNextHigherGainersCsv,
  downloadNextHigherGainersDocx,
  downloadNextHigherGainersJson,
  downloadNextHigherGainersPdf,
  downloadNextHigherGainersXlsx,
} from '../../utils/nextHigherGainersExport.ts';

interface Props {
  onOpenCoin?: (symbol: string) => void;
  onOpenForecast7d?: () => void;
}

function fmtUsd(val: number): string {
  const n = Number(val || 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtPrice(val: number): string {
  const v = Number(val || 0);
  if (!v || !Number.isFinite(v)) return '-';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(3)}`;
}

function exLabel(ex: string): string {
  if (ex === 'both') return 'BIN + BYB';
  return ex.toUpperCase();
}

export const NextHigherGainersTab: React.FC<Props> = ({
  onOpenCoin,
  onOpenForecast7d,
}) => {
  const { getToken } = useAuth();
  const [horizon, setHorizon] = useState<'1d' | '3d' | '7d'>('7d');
  const [exchange, setExchange] = useState<'all' | 'binance' | 'bybit' | 'both'>('all');
  const [minScore, setMinScore] = useState<number>(0);
  const [data, setData] = useState<NextHigherGainersResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const handleExport = async (kind: 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json') => {
    if (!data) return;
    setExportOpen(false);
    setExportNotice(null);
    try {
      if (kind === 'pdf') downloadNextHigherGainersPdf(data);
      else if (kind === 'xlsx') await downloadNextHigherGainersXlsx(data);
      else if (kind === 'docx') downloadNextHigherGainersDocx(data);
      else if (kind === 'csv') downloadNextHigherGainersCsv(data);
      else downloadNextHigherGainersJson(data);
      setExportNotice(`Downloaded ${kind.toUpperCase()} report for Next ${data.horizon.toUpperCase()} (${data.predictions.length} coins).`);
      setTimeout(() => setExportNotice(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report export failed.');
    }
  };

  const loadPredictions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const qs = new URLSearchParams({
        horizon,
        exchange,
        ...(minScore > 0 ? { minScore: String(minScore) } : {}),
      });
      const res = await siteFetch(`/api/smart-wallet/next-gainers?${qs.toString()}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not load predictions.');
      }
      setData((await res.json()) as NextHigherGainersResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load error.');
    } finally {
      setLoading(false);
    }
  }, [exchange, getToken, horizon, minScore]);

  useEffect(() => {
    void loadPredictions();
  }, [loadPredictions]);

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Next Higher Gainer Coin Prediction</span>
              <span className="text-slate-600">•</span>
              <span className="text-sky-400">CMC → Binance &amp; Bybit Spot</span>
            </div>
            <h2 className="text-lg font-bold text-slate-50">
              Multi-Factor Next Higher Gainer Candidates
            </h2>
            <p className="text-xs text-slate-400 max-w-3xl">
              Ranks CoinMarketCap coins listed on Binance and/or Bybit by smart-money &amp; whale
              accumulation, repeat buyer overlap, liquidity-normalized net flow, volume/liquidity
              strength, and 24h momentum.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                disabled={!data || data.predictions.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Download Report
                <ChevronDown className="w-3 h-3" />
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-1.5 w-44 overflow-hidden rounded-xl border border-white/[0.12] bg-[#0E1624] py-1 shadow-2xl z-30">
                  {([
                    ['pdf', 'PDF Report (.pdf)'],
                    ['xlsx', 'Excel Workbook (.xlsx)'],
                    ['docx', 'Word Document (.docx)'],
                    ['csv', 'CSV Data (.csv)'],
                    ['json', 'JSON Snapshot (.json)'],
                  ] as const).map(([fmt, label]) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void handleExport(fmt)}
                      className="block w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/[0.08]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {onOpenForecast7d && (
              <button
                type="button"
                onClick={onOpenForecast7d}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/20"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                Full 1–7D Forecast
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadPredictions()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Model
            </button>
          </div>
        </div>
        {exportNotice && (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {exportNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#06090F] p-0.5">
              {(['1d', '3d', '7d'] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHorizon(h)}
                  className={`px-3 py-1 text-[11px] font-mono font-semibold uppercase rounded-md ${
                    horizon === h ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Next {h}
                </button>
              ))}
            </div>

            <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#06090F] p-0.5">
              {(['all', 'binance', 'bybit', 'both'] as const).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setExchange(ex)}
                  className={`px-2.5 py-1 text-[11px] font-semibold uppercase rounded-md ${
                    exchange === ex ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {ex === 'all' ? 'BIN + BYB' : ex}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <label htmlFor="min-conv-select">Min Conviction:</label>
            <select
              id="min-conv-select"
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="rounded-lg border border-white/[0.1] bg-[#06090F] px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value={0}>All (0+)</option>
              <option value={45}>45+ Watchlist</option>
              <option value={60}>60+ Strong</option>
              <option value={70}>70+ High Conviction</option>
            </select>
          </div>
        </div>

        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Coins Evaluated</div>
              <div className="text-lg font-bold font-mono text-slate-50">{data.totalEvaluated}</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">High Conviction (70+)</div>
              <div className="text-lg font-bold font-mono text-amber-300">{data.highConvictionCount}</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Active Accumulation</div>
              <div className="text-lg font-bold font-mono text-emerald-300">{data.strongAccumulationCount}</div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] p-12 text-center text-xs text-slate-400">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto text-amber-300 mb-2" />
          Scoring Binance &amp; Bybit accumulation signals…
        </div>
      ) : data && data.predictions.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B111C] p-10 text-center text-xs text-slate-400">
          No Binance/Bybit coins match the selected filter. Lower Min Conviction or run Sync CMC → DEX first.
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
            {data.predictions.map((p, idx) => {
              const lowPct =
                horizon === '1d'
                  ? p.projectedUpside1dLowPct
                  : horizon === '3d'
                  ? p.projectedUpside3dLowPct
                  : p.projectedUpside7dLowPct;
              const highPct =
                horizon === '1d'
                  ? p.projectedUpside1dHighPct
                  : horizon === '3d'
                  ? p.projectedUpside3dHighPct
                  : p.projectedUpside7dHighPct;

              const riskClass =
                p.riskLevel === 'Low'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : p.riskLevel === 'Moderate'
                  ? 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                  : p.riskLevel === 'Elevated'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-300';

              return (
                <div
                  key={`${p.tokenSymbol}-${p.chain}`}
                  className="rounded-2xl border border-white/[0.08] bg-[#0B111C] p-4 space-y-3 hover:border-amber-400/35 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">#{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => onOpenCoin?.(p.tokenSymbol)}
                          className="text-base font-bold text-slate-50 hover:text-sky-300 inline-flex items-center gap-1"
                        >
                          {p.tokenSymbol}
                          <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                        </button>
                        <span className="text-[10px] font-mono text-sky-300 uppercase">
                          {exLabel(p.exchange)}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${riskClass}`}>
                          {p.riskLevel} Risk
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {p.tokenName} · {p.chain.toUpperCase()} · {fmtPrice(p.currentPriceUsd)} (
                        <span className={p.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {p.change24hPct >= 0 ? '+' : ''}
                          {p.change24hPct.toFixed(2)}%
                        </span>
                        )
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Est. {horizon.toUpperCase()} Upside
                      </div>
                      <div className="text-lg font-bold font-mono text-emerald-300">
                        +{lowPct.toFixed(1)}% to +{highPct.toFixed(1)}%
                      </div>
                      <div className="text-[11px] font-mono text-amber-300">
                        Conviction {p.convictionScore.toFixed(1)}/100
                      </div>
                    </div>
                  </div>

                  {/* Conviction progress bar */}
                  <div className="h-1.5 overflow-hidden rounded bg-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-sky-500 via-amber-400 to-emerald-400"
                      style={{ width: `${Math.min(100, Math.max(4, p.convictionScore))}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="rounded-lg bg-white/[0.025] px-2.5 py-1.5">
                      <div className="text-[10px] text-slate-500">Smart / Whales</div>
                      <div className="font-mono font-semibold text-slate-200">
                        {p.smartWalletsCount} / {p.whaleWalletsCount}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.025] px-2.5 py-1.5">
                      <div className="text-[10px] text-slate-500">Net Flow 24h</div>
                      <div className={`font-mono font-semibold ${p.netFlow24hUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {fmtUsd(p.netFlow24hUsd)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.025] px-2.5 py-1.5">
                      <div className="text-[10px] text-slate-500">24h Vol / Liq</div>
                      <div className="font-mono text-slate-200">
                        {fmtUsd(p.volume24hUsd)} / {p.liquidityUsd > 0 ? fmtUsd(p.liquidityUsd) : '-'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.025] px-2.5 py-1.5">
                      <div className="text-[10px] text-slate-500">Trend</div>
                      <div className="font-semibold text-sky-300 truncate">{p.accumulationTrend}</div>
                    </div>
                  </div>

                  {/* All horizon comparison */}
                  <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-400 border-t border-white/[0.05] pt-2">
                    <span>1D: +{p.projectedUpside1dLowPct}–{p.projectedUpside1dHighPct}%</span>
                    <span>3D: +{p.projectedUpside3dLowPct}–{p.projectedUpside3dHighPct}%</span>
                    <span>7D: +{p.projectedUpside7dLowPct}–{p.projectedUpside7dHighPct}%</span>
                    {p.projectedPrice7dMidUsd > 0 && (
                      <span className="text-emerald-300/90">
                        7D Mid Target: {fmtPrice(p.projectedPrice7dMidUsd)}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 text-[11px] text-slate-300">
                    {p.keyDrivers.map((d) => (
                      <div key={d} className="flex items-start gap-1.5">
                        <span className="text-emerald-400">•</span>
                        <span>{d}</span>
                      </div>
                    ))}
                    {p.riskNotes.map((r) => (
                      <div key={r} className="flex items-start gap-1.5 text-amber-200/80">
                        <span className="text-amber-400">!</span>
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 flex items-start gap-2.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div>{data.methodologyNote}</div>
              <div className="text-amber-200/90 font-medium">{data.disclaimer}</div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
