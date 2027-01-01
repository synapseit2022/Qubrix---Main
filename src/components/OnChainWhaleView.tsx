import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Coins,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Waves,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CoinSummaryQuant,
  OnChainAssetFlow,
  OnChainWhaleOverview,
  WhaleTapeSummary,
} from '../types/quant.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { formatCompactUsd, formatPct, formatPrice, formatTimestamp } from '../utils/format.ts';
import { PositionRiskCalculator } from './PositionRiskCalculator.tsx';

interface OnChainWhaleViewProps {
  summaries: CoinSummaryQuant[];
  selectedSymbol: string;
  longOnlyMode?: boolean;
  onSelectCoin: (symbol: string) => void;
}

function formatCompactCount(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
  if (val >= 1e3) return `${(val / 1e3).toFixed(1)}K`;
  return val.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function formatSignedCompactUsd(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function OnChainWhaleView({
  summaries,
  selectedSymbol,
  longOnlyMode = false,
  onSelectCoin,
}: OnChainWhaleViewProps) {
  const { getToken } = useAuth();
  const [data, setData] = useState<OnChainWhaleOverview | null>(null);
  const [whaleTape, setWhaleTape] = useState<WhaleTapeSummary | null>(null);
  const [tapeSymbol, setTapeSymbol] = useState<string>(selectedSymbol || 'BTC');
  const [loading, setLoading] = useState(true);
  const [tapeLoading, setTapeLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedFlowAsset, setSelectedFlowAsset] = useState<string>('BTC');
  const [flowFilter, setFlowFilter] = useState<'all' | 'accumulation' | 'distribution'>('all');
  const [assetQuery, setAssetQuery] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/onchain/overview?symbol=${encodeURIComponent(tapeSymbol)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const json = (await res.json()) as OnChainWhaleOverview;
      setData(json);
      setWhaleTape(json.whaleTape);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load on-chain telemetry');
    } finally {
      setLoading(false);
    }
  }, [getToken, tapeSymbol]);

  const loadWhaleTapeOnly = useCallback(
    async (sym: string) => {
      setTapeLoading(true);
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/onchain/whale-tape/${encodeURIComponent(sym)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const json = (await res.json()) as WhaleTapeSummary;
          setWhaleTape(json);
        }
      } finally {
        setTapeLoading(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const filteredFlows = useMemo(() => {
    const list = data?.assetFlows ?? [];
    return list.filter((a) => {
      if (flowFilter === 'accumulation' && a.flowBias !== 'Accumulation (Outflow)') return false;
      if (flowFilter === 'distribution' && a.flowBias !== 'Distribution (Inflow)') return false;
      if (assetQuery.trim()) {
        const q = assetQuery.trim().toLowerCase();
        if (!a.symbol.toLowerCase().includes(q) && !a.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [data?.assetFlows, flowFilter, assetQuery]);

  const activeAssetFlow: OnChainAssetFlow | null = useMemo(() => {
    if (!data?.assetFlows.length) return null;
    return (
      data.assetFlows.find((a) => a.symbol === selectedFlowAsset) ??
      data.assetFlows[0]
    );
  }, [data?.assetFlows, selectedFlowAsset]);

  const aggregateFlows = useMemo(() => {
    const nonStable = (data?.assetFlows ?? []).filter(
      (a) => a.symbol !== 'USDT' && a.symbol !== 'USDC'
    );
    let totalIn = 0;
    let totalOut = 0;
    let totalAddresses = 0;
    for (const a of nonStable) {
      if (a.inflowExUsd24h != null) totalIn += a.inflowExUsd24h;
      if (a.outflowExUsd24h != null) totalOut += a.outflowExUsd24h;
      if (a.activeAddresses24h != null) totalAddresses += a.activeAddresses24h;
    }
    return {
      totalIn,
      totalOut,
      netFlow: totalIn - totalOut,
      totalAddresses,
    };
  }, [data?.assetFlows]);

  const activeSummary = useMemo(
    () => summaries.find((s) => s.asset.symbol === tapeSymbol) ?? summaries[0] ?? null,
    [summaries, tapeSymbol]
  );

  const whaleBuySharePct = useMemo(() => {
    if (!whaleTape) return 50;
    const total = whaleTape.buyVolumeUsd + whaleTape.sellVolumeUsd;
    if (total <= 0) return 50;
    return Math.round((whaleTape.buyVolumeUsd / total) * 100);
  }, [whaleTape]);

  const quickTapeCoins = useMemo(() => {
    const base = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'SUI'];
    const available = new Set(summaries.map((s) => s.asset.symbol));
    return base.filter((b) => available.size === 0 || available.has(b));
  }, [summaries]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="h-28 rounded-xl qb-panel" />
          <div className="h-28 rounded-xl qb-panel" />
          <div className="h-28 rounded-xl qb-panel" />
          <div className="h-28 rounded-xl qb-panel" />
        </div>
        <div className="h-96 rounded-xl qb-panel" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="rounded-xl qb-panel-elevated p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-50 flex items-center gap-2">
            <Waves className="w-5 h-5 text-sky-400" />
            On-Chain Whale Flows, Active Addresses &amp; Stablecoin Liquidity
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Real CoinMetrics exchange inflows/cold-storage outflows, DeFiLlama stablecoin mint/burn flows, Bitcoin mempool telemetry &amp; live exchange block prints
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-mono tabular-nums text-slate-400">
            Synced {formatTimestamp(data?.lastUpdated)}
          </span>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            Refresh Flows
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={loadOverview} className="underline shrink-0">
            Retry
          </button>
        </div>
      )}

      {/* 4-Column Macro On-Chain KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl qb-panel p-4 space-y-1.5">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>24H Major Exchange Netflow</span>
            <span
              className={`font-mono text-[11px] font-semibold ${
                aggregateFlows.netFlow <= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {aggregateFlows.netFlow <= 0 ? 'Cold Storage Outflow' : 'Exchange Deposit'}
            </span>
          </div>
          <div
            className={`font-mono tabular-nums text-2xl font-bold ${
              aggregateFlows.netFlow <= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatSignedCompactUsd(aggregateFlows.netFlow)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center justify-between pt-1 border-t border-white/[0.06]">
            <span>In: {formatCompactUsd(aggregateFlows.totalIn)}</span>
            <span>Out: {formatCompactUsd(aggregateFlows.totalOut)}</span>
          </div>
        </div>

        <div className="rounded-xl qb-panel p-4 space-y-1.5">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Stablecoin Dry Powder</span>
            <span
              className={`font-mono text-[11px] font-semibold ${
                (data?.stablecoinsSummary.netMint7dUsd ?? 0) >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              7D {formatSignedCompactUsd(data?.stablecoinsSummary.netMint7dUsd)}
            </span>
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-50">
            {formatCompactUsd(data?.stablecoinsSummary.totalMarketCapUsd)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center justify-between pt-1 border-t border-white/[0.06]">
            <span>24H: {formatSignedCompactUsd(data?.stablecoinsSummary.netMint24hUsd)}</span>
            <span>30D: {formatSignedCompactUsd(data?.stablecoinsSummary.netMint30dUsd)}</span>
          </div>
        </div>

        <div className="rounded-xl qb-panel p-4 space-y-1.5">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Tracked Daily Active Addresses</span>
            <span className="font-mono text-[11px] text-sky-300">On-Chain</span>
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-50">
            {formatCompactCount(aggregateFlows.totalAddresses)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center justify-between pt-1 border-t border-white/[0.06]">
            <span>BTC: {formatCompactCount(data?.btcNetwork.activeAddresses24h)}</span>
            <span>
              ETH:{' '}
              {formatCompactCount(
                data?.assetFlows.find((a) => a.symbol === 'ETH')?.activeAddresses24h
              )}
            </span>
          </div>
        </div>

        <div className="rounded-xl qb-panel p-4 space-y-1.5">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Bitcoin Network &amp; Mempool</span>
            <span className="font-mono text-[11px] text-amber-300">
              {data?.btcNetwork.hashRateEh != null ? `${data.btcNetwork.hashRateEh} EH/s` : 'BTC Mainnet'}
            </span>
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-50">
            {data?.btcNetwork.mempoolFastSatVb != null
              ? `${data.btcNetwork.mempoolFastSatVb} sat/vB`
              : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center justify-between pt-1 border-t border-white/[0.06]">
            <span>24H Tx: {formatCompactCount(data?.btcNetwork.txCount24h)}</span>
            <span>Settled: {formatCompactUsd(data?.btcNetwork.estimatedTxVolumeUsd)}</span>
          </div>
        </div>
      </div>

      {/* On-Chain Anomaly & Isolation Forest Early-Warning Detectors */}
      {data?.anomalyAlerts && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl qb-panel p-4 space-y-2 border border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                Stablecoin Mint Velocity &amp; CEX Deposit Spike Scanner
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  data.anomalyAlerts.stablecoinCexWarning.alertLevel === 'cex_deposit_flush_warning'
                    ? 'text-rose-400'
                    : data.anomalyAlerts.stablecoinCexWarning.alertLevel === 'stablecoin_dry_powder_surge'
                      ? 'text-emerald-400'
                      : 'text-sky-300'
                }`}
              >
                {data.anomalyAlerts.stablecoinCexWarning.alertLevel.replace(/_/g, ' ')} ·{' '}
                {data.anomalyAlerts.stablecoinCexWarning.severityScorePct}% severity
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {data.anomalyAlerts.stablecoinCexWarning.headline}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400 pt-1 border-t border-white/[0.06]">
              <span>
                Peak Inflow σ: <strong className="text-slate-100">{data.anomalyAlerts.stablecoinCexWarning.inflowZScore}σ</strong>
              </span>
              <span>
                7D Stablecoin Velocity: <strong className="text-slate-100">{data.anomalyAlerts.stablecoinCexWarning.stablecoinVelocityPct}%</strong>
              </span>
              {data.anomalyAlerts.stablecoinCexWarning.flaggedSymbols.length > 0 && (
                <span>
                  Flagged Inflows: <strong className="text-rose-300">{data.anomalyAlerts.stablecoinCexWarning.flaggedSymbols.join(', ')}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl qb-panel p-4 space-y-2 border border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                Isolation Forest &amp; Autoencoder Whale Tape Classifier ({whaleTape?.symbol ?? tapeSymbol})
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  data.anomalyAlerts.whaleTapeAnomaly.classification === 'wash_trade_anomaly'
                    ? 'text-rose-400'
                    : data.anomalyAlerts.whaleTapeAnomaly.classification === 'smart_wallet_accumulation'
                      ? 'text-emerald-400'
                      : 'text-sky-300'
                }`}
              >
                {data.anomalyAlerts.whaleTapeAnomaly.classification.replace(/_/g, ' ')} ·{' '}
                {data.anomalyAlerts.whaleTapeAnomaly.anomalyScorePct}% score
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {data.anomalyAlerts.whaleTapeAnomaly.note}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400 pt-1 border-t border-white/[0.06]">
              <span>
                Autoencoder Reconstruction Error:{' '}
                <strong className="text-slate-100">{data.anomalyAlerts.whaleTapeAnomaly.reconstructionError}</strong>
              </span>
              <span>
                Anomaly Outlier Index: <strong className="text-slate-100">{data.anomalyAlerts.whaleTapeAnomaly.anomalyScorePct}/100</strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Exchange Inflows vs Cold Storage Outflows (Whale Deposits vs Withdrawals) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 rounded-xl qb-panel overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Exchange Inflows (Deposits) vs. Cold Storage Outflows
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Negative netflow signals coins leaving exchanges to cold storage (accumulation)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={assetQuery}
                  onChange={(e) => setAssetQuery(e.target.value)}
                  placeholder="Filter asset..."
                  className="pl-8 pr-2.5 py-1 text-xs rounded-md bg-[#06090F] border border-white/[0.09] text-slate-200 w-32 focus:outline-none focus:border-sky-400/50"
                />
              </div>
              <div className="flex items-center gap-0.5 p-0.5 bg-[#06090F] border border-white/[0.08] rounded-md text-[11px]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'accumulation', label: 'Outflow' },
                    { id: 'distribution', label: 'Inflow' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFlowFilter(f.id)}
                    className={`px-2 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                      flowFilter === f.id
                        ? 'bg-sky-500/20 text-sky-200 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-3">Asset</th>
                  <th className="py-2.5 px-3 text-right">Inflow (24H)</th>
                  <th className="py-2.5 px-3 text-right">Outflow (24H)</th>
                  <th className="py-2.5 px-3 text-right">Netflow (24H)</th>
                  <th className="py-2.5 px-3 text-right">Active Addr</th>
                  <th className="py-2.5 px-3 text-right">Exch Reserve 7D</th>
                  <th className="py-2.5 px-3 text-right">Regime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {filteredFlows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500 font-sans">
                      No on-chain flow records match current filter.
                    </td>
                  </tr>
                ) : (
                  filteredFlows.map((row) => {
                    const isSelected = activeAssetFlow?.symbol === row.symbol;
                    const netNeg = (row.netflowExUsd24h ?? 0) <= 0;
                    return (
                      <tr
                        key={row.symbol}
                        onClick={() => setSelectedFlowAsset(row.symbol)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-sky-500/[0.12]'
                            : 'even:bg-white/[0.02] hover:bg-sky-400/[0.06]'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-semibold text-slate-100">{row.symbol}</div>
                          <div className="text-[11px] text-slate-400">{row.name}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-rose-300">
                          {formatCompactUsd(row.inflowExUsd24h)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-emerald-300">
                          {formatCompactUsd(row.outflowExUsd24h)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            row.netflowExUsd24h == null
                              ? 'text-slate-500'
                              : netNeg
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                          }`}
                        >
                          {formatSignedCompactUsd(row.netflowExUsd24h)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-200">
                          <div>{formatCompactCount(row.activeAddresses24h)}</div>
                          {row.activeAddressesChange7dPct != null && (
                            <div
                              className={`text-[10px] ${
                                row.activeAddressesChange7dPct >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatPct(row.activeAddressesChange7dPct, 1)} 7D
                            </div>
                          )}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right ${
                            (row.exchangeReserveChange7dPct ?? 0) <= 0
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                          }`}
                        >
                          {row.exchangeReserveChange7dPct != null
                            ? formatPct(row.exchangeReserveChange7dPct, 2)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans">
                          <span
                            className={`text-[11px] font-medium ${
                              row.flowBias === 'Accumulation (Outflow)'
                                ? 'text-emerald-400'
                                : row.flowBias === 'Distribution (Inflow)'
                                  ? 'text-rose-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {row.flowBias}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 7-Day Netflow & Active Address Chart for Selected Asset */}
        <div className="xl:col-span-5 rounded-xl qb-panel p-5 flex flex-col justify-between gap-4">
          {activeAssetFlow ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    {activeAssetFlow.symbol} 7-Day Net Exchange Flow ($ USD)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Green = net cold-storage withdrawal · Red = net exchange deposit ({activeAssetFlow.asOfDate})
                  </p>
                </div>
                {activeAssetFlow.symbol !== 'USDT' && activeAssetFlow.symbol !== 'USDC' && (
                  <button
                    type="button"
                    onClick={() => onSelectCoin(activeAssetFlow.symbol)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-sky-400/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
                  >
                    Open Chart
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activeAssetFlow.history}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => v.slice(5)}
                      tick={{ fill: '#94A3B8', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v: number) => formatSignedCompactUsd(v)}
                      tick={{ fill: '#94A3B8', fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1220',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                      formatter={(value: unknown) => [
                        formatSignedCompactUsd(typeof value === 'number' ? value : Number(value)),
                        'Net Exchange Flow',
                      ]}
                    />
                    <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" />
                    <Bar dataKey="netflowUsd" radius={[3, 3, 0, 0]}>
                      {activeAssetFlow.history.map((entry, idx) => (
                        <Cell
                          key={idx}
                          fill={(entry.netflowUsd ?? 0) <= 0 ? '#10B981' : '#F43F5E'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-3 gap-px bg-white/[0.07] rounded-lg overflow-hidden border border-white/[0.07] text-xs font-mono tabular-nums">
                <div className="p-3 bg-[#080C14]">
                  <div className="text-slate-400 font-sans">7D Cumulative Net</div>
                  <div
                    className={`font-semibold mt-0.5 ${
                      (activeAssetFlow.netflow7dUsd ?? 0) <= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {formatSignedCompactUsd(activeAssetFlow.netflow7dUsd)}
                  </div>
                </div>
                <div className="p-3 bg-[#080C14]">
                  <div className="text-slate-400 font-sans">Exchange Reserve</div>
                  <div className="text-slate-100 font-semibold mt-0.5">
                    {formatCompactCount(activeAssetFlow.exchangeReserveNative)} {activeAssetFlow.symbol}
                  </div>
                </div>
                <div className="p-3 bg-[#080C14]">
                  <div className="text-slate-400 font-sans">24H Transactions</div>
                  <div className="text-slate-100 font-semibold mt-0.5">
                    {formatCompactCount(activeAssetFlow.txCount24h)}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              No asset flow history available right now.
            </div>
          )}
        </div>
      </div>

      {/* Stablecoin Minting / Netflows + DeFi Chain TVL */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 rounded-xl qb-panel overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Coins className="w-4 h-4 text-emerald-400" />
                Stablecoin Minting &amp; Burn Netflows (DeFiLlama Live Supply)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Net stablecoin minting adds deployable buying liquidity; net redemptions drain spot bids
              </p>
            </div>
            <span
              className={`text-xs font-mono font-semibold ${
                (data?.stablecoinsSummary.netMint7dUsd ?? 0) >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {data?.stablecoinsSummary.regime}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Stablecoin</th>
                  <th className="py-2.5 px-4 text-right">Circulating Cap</th>
                  <th className="py-2.5 px-4 text-right">Share</th>
                  <th className="py-2.5 px-4 text-right">24H Mint/Burn</th>
                  <th className="py-2.5 px-4 text-right">7D Mint/Burn</th>
                  <th className="py-2.5 px-4 text-right">30D Flow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {(data?.stablecoinsSummary.topStablecoins ?? []).map((st) => (
                  <tr key={st.symbol} className="even:bg-white/[0.02] hover:bg-sky-400/[0.05]">
                    <td className="py-2.5 px-4 font-sans">
                      <span className="font-semibold text-slate-100">{st.symbol}</span>
                      <span className="text-slate-500 ml-1.5 text-[11px]">{st.name}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-100">
                      {formatCompactUsd(st.circulatingUsd)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-300">
                      {st.dominancePct.toFixed(1)}%
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right ${
                        st.change24hUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatSignedCompactUsd(st.change24hUsd)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-semibold ${
                        st.change7dUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatSignedCompactUsd(st.change7dUsd)} ({formatPct(st.change7dPct, 1)})
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right ${
                        st.change30dUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatSignedCompactUsd(st.change30dUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Chain TVL Liquidity Leaderboard */}
        <div className="xl:col-span-4 rounded-xl qb-panel overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-white/[0.07]">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" />
              On-Chain Ecosystem TVL Share
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">Top DeFi capital concentration by chain</p>
          </div>

          <div className="p-4 space-y-3 flex-1">
            {(data?.topChains ?? []).map((ch) => (
              <div key={ch.name} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-200">
                    {ch.name}
                    {ch.tokenSymbol ? (
                      <span className="text-slate-500 font-mono ml-1.5 text-[11px]">
                        ({ch.tokenSymbol})
                      </span>
                    ) : null}
                  </span>
                  <span className="font-mono tabular-nums text-slate-100">
                    {formatCompactUsd(ch.tvlUsd)}{' '}
                    <span className="text-slate-400">({ch.sharePct}%)</span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, ch.sharePct)}%` }}
                    className="h-full bg-gradient-to-r from-sky-400 to-indigo-400"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Real-Time Exchange Whale Tape */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-amber-300" />
              Live Exchange Whale Block Tape ({whaleTape?.symbol ?? tapeSymbol}/USDT · ≥
              {formatCompactUsd(whaleTape?.thresholdUsd ?? 25000)})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Aggregated large-notional prints across Binance + Bybit spot books &amp; top-trader L/S positioning
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {quickTapeCoins.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => {
                  setTapeSymbol(sym);
                  loadWhaleTapeOnly(sym);
                }}
                className={`px-2 py-1 text-xs font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                  tapeSymbol === sym
                    ? 'border-sky-400/45 bg-sky-500/20 text-sky-200 font-semibold'
                    : 'border-white/[0.08] text-slate-400 hover:text-slate-200'
                }`}
              >
                {sym}
              </button>
            ))}
            <button
              type="button"
              onClick={() => loadWhaleTapeOnly(tapeSymbol)}
              disabled={tapeLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${tapeLoading ? 'animate-spin text-sky-400' : ''}`} />
              Scan Tape
            </button>
          </div>
        </div>

        {whaleTape && (
          <div className="px-5 py-3 border-b border-white/[0.07] bg-[#080C14] flex flex-wrap items-center justify-between gap-4 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-emerald-400">
                Whale Buy: {formatCompactUsd(whaleTape.buyVolumeUsd)}
              </span>
              <span className="text-rose-400">
                Whale Sell: {formatCompactUsd(whaleTape.sellVolumeUsd)}
              </span>
              <span
                className={
                  whaleTape.netWhaleDeltaUsd >= 0
                    ? 'text-emerald-300 font-semibold'
                    : 'text-rose-300 font-semibold'
                }
              >
                Net Whale Delta: {formatSignedCompactUsd(whaleTape.netWhaleDeltaUsd)}
              </span>
            </div>
            <div className="flex items-center gap-4 text-slate-400">
              {whaleTape.topTraderLongRatio != null && (
                <span>
                  Top-Trader L/S:{' '}
                  <span className="text-slate-100 font-semibold">
                    {whaleTape.topTraderLongRatio}
                  </span>
                </span>
              )}
              <div className="w-28 h-2 rounded-full overflow-hidden bg-rose-500/40 flex">
                <div
                  style={{ width: `${whaleBuySharePct}%` }}
                  className="h-full bg-emerald-400"
                />
              </div>
              <span>{whaleBuySharePct}% Buy</span>
            </div>
          </div>
        )}

        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                <th className="py-2 px-4">Time</th>
                <th className="py-2 px-4">Venue</th>
                <th className="py-2 px-4">Side</th>
                <th className="py-2 px-4 text-right">Price</th>
                <th className="py-2 px-4 text-right">Size</th>
                <th className="py-2 px-4 text-right">Notional (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
              {!whaleTape || whaleTape.prints.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 font-sans">
                    No qualifying institutional block prints in latest exchange trade window.
                  </td>
                </tr>
              ) : (
                whaleTape.prints.slice(0, 18).map((p, idx) => (
                  <tr key={`${p.timestamp}-${idx}`} className="even:bg-white/[0.02]">
                    <td className="py-2 px-4 text-slate-400">
                      {new Date(p.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-2 px-4 font-sans text-slate-300">{p.exchange}</td>
                    <td className="py-2 px-4">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          p.side === 'buy' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {p.side === 'buy' ? (
                          <ArrowUpRight className="w-3 h-3" />
                        ) : (
                          <ArrowDownRight className="w-3 h-3" />
                        )}
                        {p.side === 'buy' ? 'WHALE BUY' : 'WHALE SELL'}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-right text-slate-100">{formatPrice(p.price)}</td>
                    <td className="py-2 px-4 text-right text-slate-300">
                      {p.qty >= 100 ? p.qty.toFixed(1) : p.qty.toFixed(3)} {p.symbol}
                    </td>
                    <td
                      className={`py-2 px-4 text-right font-semibold ${
                        p.side === 'buy' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      ${p.notionalUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mandatory Crypto Position Size & Risk-of-Ruin Calculator */}
      <PositionRiskCalculator
        symbol={tapeSymbol}
        spotPrice={activeSummary?.asset.currentPrice ?? 0}
        suggestedSide={
          activeSummary?.forecast24h?.priceIdea?.bias === 'Short' ? 'Short' : 'Long'
        }
        suggestedEntry={activeSummary?.asset.currentPrice ?? null}
        suggestedStopLoss={activeSummary?.forecast24h?.priceIdea?.stopLoss ?? null}
        suggestedTp1={activeSummary?.forecast24h?.priceIdea?.takeProfit1 ?? null}
        suggestedTp2={activeSummary?.forecast24h?.priceIdea?.takeProfit2 ?? null}
        longOnlyMode={longOnlyMode}
      />

      <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
        <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span>
          Live sources: CoinMetrics Community API v4 (exchange inflows/outflows &amp; active addresses), DeFiLlama (stablecoin supply &amp; TVL), Blockchain.info + Mempool.space, and Binance/Bybit public trade feeds.
        </span>
      </div>
    </div>
  );
}
