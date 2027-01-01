import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bell, Download, FileText } from 'lucide-react';
import { FullCoinAnalysis } from '../../server/quant/scanner.ts';
import { LivePriceTick } from '../types/quant.ts';
import {
  downloadCoinReportPdf,
  downloadCsvFile,
  downloadMarkdownReport,
  formatCoinReportAsMarkdown,
  formatForecastsAsCsv,
} from '../utils/exportReport.ts';
import { formatPct, formatPrice, formatShortDate } from '../utils/format.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ConsensusSetupCard } from './ConsensusSetupCard.tsx';

interface PredictionsViewProps {
  symbol: string;
  onSelectSymbol: (sym: string) => void;
  availableSymbols: string[];
  liveTick?: LivePriceTick | null;
  wsLive?: boolean;
  longOnlyMode?: boolean;
  onOpenAlertModal?: (symbol: string) => void;
  onSetupDispatched?: () => void;
}

export function PredictionsView({
  symbol,
  onSelectSymbol,
  availableSymbols,
  liveTick,
  wsLive = false,
  longOnlyMode = false,
  onOpenAlertModal,
  onSetupDispatched,
}: PredictionsViewProps) {
  const { user, getToken } = useAuth();
  const [data, setData] = useState<FullCoinAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [historySnapshots, setHistorySnapshots] = useState<
    Array<{
      id: number;
      timeframe: string;
      horizon?: string;
      currentPrice: number;
      predictedPrice: number;
      actualPrice?: number | null;
      absErrorPct?: number | null;
      directionCorrect?: boolean | null;
      tp1Hit?: boolean | null;
      slHit?: boolean | null;
      expectedChangePct: number;
      confidence: number;
      createdAt: string;
    }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getToken()
      .then((token) => {
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        return Promise.all([
          siteFetch(`/api/quant/coin/${symbol}?timeframe=1h`, { headers })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          siteFetch(`/api/quant/forecasts/history/${symbol}`, { headers })
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => []),
        ]);
      })
      .then(([coinJson, histJson]) => {
        if (!cancelled) {
          setData(coinJson);
          setHistorySnapshots(Array.isArray(histJson) ? histJson : []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, user, getToken]);

  const f24 = useMemo(() => {
    if (!data) return null;
    return data.forecasts.find((f) => f.horizon === '24h') ?? data.forecasts[0] ?? null;
  }, [data]);

  const liveSpotPrice =
    liveTick && Number.isFinite(liveTick.price) && liveTick.price > 0
      ? liveTick.price
      : data?.asset.currentPrice ?? null;

  const priceChartData = useMemo(() => {
    if (!data) return [];
    const slice = data.candles.slice(-40).map((c) => ({
      label: formatShortDate(c.timestamp),
      close: c.close,
    }));
    if (slice.length > 0 && liveSpotPrice != null) {
      slice[slice.length - 1] = {
        ...slice[slice.length - 1],
        close: liveSpotPrice,
      };
    }
    return slice;
  }, [data, liveSpotPrice]);

  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-20 rounded-xl qb-panel" />
        <div className="h-96 rounded-xl qb-panel" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-10 rounded-xl qb-panel text-center text-sm text-slate-400">
        Insufficient candle history to compute multi-timeframe setups for {symbol}.
      </div>
    );
  }

  const plan = data.consensusPlan;
  const bt24 = data.backtestsByHorizon['24h']?.Ensemble;
  const isShortPlan = Boolean(
    plan &&
      (plan.action === 'SHORT' ||
        (plan.action === 'WAIT' && plan.alignmentStatus === 'bounce_downtrend'))
  );
  const shortSuppressed = Boolean(longOnlyMode && isShortPlan);

  const handleDownloadPdf = () => {
    downloadCoinReportPdf(data, null, null);
  };

  const handleDownloadCsv = () => {
    downloadCsvFile(
      `qubrix-${symbol.toLowerCase()}-setup.csv`,
      formatForecastsAsCsv(data.asset.symbol, data.forecasts)
    );
  };

  const handleDownloadReport = () => {
    downloadMarkdownReport(
      `qubrix-${symbol.toLowerCase()}-setup-report.md`,
      formatCoinReportAsMarkdown(data, null, null)
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="p-4 sm:p-5 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={symbol}
            onChange={(e) => onSelectSymbol(e.target.value)}
            aria-label="Select asset for setup scanner"
            className="px-3.5 py-2 text-sm font-display font-bold bg-[#06090F] border border-white/[0.12] rounded-lg text-slate-50 focus:outline-none focus:border-sky-400/60"
          >
            {Array.from(new Set([symbol, ...availableSymbols])).map((sym) => (
              <option key={sym} value={sym}>
                {sym}/USDT
              </option>
            ))}
          </select>
          <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2.5">
            <span>Unified Multi-Timeframe Setup Scanner (15m–1D)</span>
            {liveSpotPrice != null && (
              <>
                <span className="text-slate-600">·</span>
                <span className="font-mono tabular-nums text-slate-100 font-semibold">
                  {formatPrice(liveSpotPrice)}
                </span>
              </>
            )}
            {wsLive && (
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-mono text-[11px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                LIVE
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenAlertModal && (
            <button
              onClick={() => onOpenAlertModal(symbol)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5" />
              Set Alert
            </button>
          )}
          <button
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            onClick={handleDownloadReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            .MD
          </button>
        </div>
      </div>

      {/* Unified Consensus Setup Card (Entry / TP1 / TP2 / SL + Send Setup / Track Alerts) */}
      <ConsensusSetupCard
        symbol={symbol}
        assetClass="crypto"
        plan={plan}
        longOnlyMode={longOnlyMode}
        onSetupDispatched={onSetupDispatched}
        onOpenAlertModal={onOpenAlertModal ? () => onOpenAlertModal(symbol) : undefined}
        onExportCsv={handleDownloadCsv}
      />

      {/* Price Structure Chart with Structural Entry/TP1/TP2/SL Levels + Quantitative Factor Weights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 p-5 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Canonical Structure & Setup Levels ({symbol}/USDT · 1H Anchor)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Structural Entry, TP 1, TP 2, and SL levels plotted over recent price action (event-based validity, no fixed calendar timer)
              </p>
            </div>
            {!shortSuppressed && plan && (
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span className="text-slate-200">Entry {formatPrice(plan.entryPrice)}</span>
                <span className="text-emerald-400">TP1 {formatPrice(plan.takeProfit1)}</span>
                <span className="text-emerald-300">TP2 {formatPrice(plan.takeProfit2)}</span>
                <span className="text-rose-400">SL {formatPrice(plan.stopLoss)}</span>
              </div>
            )}
          </div>

          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={priceChartData} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10 }} minTickGap={20} />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: '#64748B', fontSize: 10 }}
                  width={76}
                  tickFormatter={(v: number) => (v >= 100 ? `$${v.toFixed(0)}` : `$${v.toFixed(3)}`)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#070B13',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(v: unknown) => [formatPrice(Number(v)), 'Spot Close']}
                />
                {!shortSuppressed && plan && (
                  <>
                    <ReferenceLine
                      y={plan.entryPrice}
                      stroke="#94A3B8"
                      strokeDasharray="3 3"
                      label={{ value: 'Entry', fill: '#CBD5E1', fontSize: 10, position: 'insideTopLeft' }}
                    />
                    <ReferenceLine
                      y={plan.takeProfit1}
                      stroke="#10B981"
                      strokeDasharray="4 2"
                      label={{ value: 'TP 1', fill: '#34D399', fontSize: 10, position: 'insideTopRight' }}
                    />
                    <ReferenceLine
                      y={plan.takeProfit2}
                      stroke="#34D399"
                      strokeDasharray="2 2"
                      label={{ value: 'TP 2', fill: '#6EE7B7', fontSize: 10, position: 'insideTopRight' }}
                    />
                    <ReferenceLine
                      y={plan.stopLoss}
                      stroke="#F43F5E"
                      strokeDasharray="4 2"
                      label={{ value: 'SL', fill: '#FB7185', fontSize: 10, position: 'insideBottomRight' }}
                    />
                  </>
                )}
                <Area
                  type="monotone"
                  dataKey="close"
                  fill="#38BDF8"
                  fillOpacity={0.08}
                  stroke="none"
                />
                <Line type="monotone" dataKey="close" stroke="#E2E8F0" strokeWidth={2} dot={false} name="Close" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">
                Directional Probabilities & Accuracy
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                OOB {bt24 ? `${bt24.directionalAccuracyPct}%` : '—'}
              </span>
            </div>
            {f24 && (
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-emerald-400 font-medium">Bullish Probability</span>
                  <span className="font-mono tabular-nums text-slate-100">{f24.bullishProb}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-amber-300 font-medium">
                    Neutral (±{f24.neutralThresholdPct}%)
                  </span>
                  <span className="font-mono tabular-nums text-slate-100">{f24.neutralProb}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-rose-400 font-medium">Bearish Probability</span>
                  <span className="font-mono tabular-nums text-slate-100">{f24.bearishProb}%</span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden flex bg-white/[0.06] mt-2">
                  <div style={{ width: `${f24.bullishProb}%` }} className="bg-emerald-500" />
                  <div style={{ width: `${f24.neutralProb}%` }} className="bg-amber-400" />
                  <div style={{ width: `${f24.bearishProb}%` }} className="bg-rose-500" />
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-white/[0.07] space-y-2.5">
            <div className="text-xs font-semibold text-slate-200">
              Deterministic Factor Contributions
            </div>
            <div className="divide-y divide-white/[0.05]">
              {Object.entries(data.signal.components).map(([key, comp]) => (
                <div key={key} className="py-1.5 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-slate-200 font-sans capitalize">
                    {key} ({comp.weight}%)
                  </span>
                  <span className={comp.raw >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {comp.raw > 0 ? `+${comp.raw}` : comp.raw}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Timeframe Scanner Matrix & Historical Graded Outcomes */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 rounded-xl qb-panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-white/[0.07] flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">
              All-Timeframe Trend & Liquidity Breakdown — {symbol}/USDT
            </h3>
            <span className="text-xs font-mono text-slate-400">
              {plan ? `${plan.alignedTimeframes}/${plan.totalTimeframes} TFs Aligned` : '15m · 1h · 2h · 4h · 6h · 1d'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Timeframe</th>
                  <th className="py-2.5 px-4">Trend Verdict</th>
                  <th className="py-2.5 px-4 text-right">RSI (14)</th>
                  <th className="py-2.5 px-4">EMA 20/50</th>
                  <th className="py-2.5 px-4">Supertrend</th>
                  <th className="py-2.5 px-4">SMC Bias</th>
                  <th className="py-2.5 px-4 text-right">Support</th>
                  <th className="py-2.5 px-4 text-right">Resistance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {(data.multiTimeframeConfluence ?? []).map((mtf) => (
                  <tr key={mtf.timeframe} className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-slate-100 uppercase">{mtf.timeframe}</td>
                    <td className="py-2.5 px-4 font-sans font-semibold">
                      <span
                        className={
                          mtf.trend === 'Bullish'
                            ? 'text-emerald-400'
                            : mtf.trend === 'Bearish'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                        }
                      >
                        {mtf.trend}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-200">{mtf.rsi14 ?? '—'}</td>
                    <td className="py-2.5 px-4 capitalize text-slate-300">{mtf.emaAlignment}</td>
                    <td className={`py-2.5 px-4 capitalize ${mtf.supertrend === 'bullish' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {mtf.supertrend}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-slate-300">{mtf.smcBias}</td>
                    <td className="py-2.5 px-4 text-right text-emerald-300">
                      {mtf.nearestSupport != null ? formatPrice(mtf.nearestSupport) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-rose-300">
                      {mtf.nearestResistance != null ? formatPrice(mtf.nearestResistance) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4 rounded-xl qb-panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-white/[0.07]">
            <h3 className="text-sm font-semibold text-slate-100">Logged & Graded Snapshots (Cloud SQL)</h3>
          </div>
          <div className="divide-y divide-white/[0.05] max-h-80 overflow-y-auto text-xs font-mono tabular-nums">
            {historySnapshots.length === 0 ? (
              <div className="p-6 text-center text-slate-400 font-sans">
                Consensus checks archive automatically for live TP1/SL accuracy calibration.
              </div>
            ) : (
              historySnapshots.map((snap) => (
                <div key={snap.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-slate-200 truncate">
                      <span className="text-sky-300 mr-1.5">[{snap.horizon ?? '24h'}]</span>
                      {formatPrice(snap.currentPrice)} → {formatPrice(snap.predictedPrice)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(snap.createdAt).toLocaleString()}
                      {snap.actualPrice != null && (
                        <span className="ml-1.5 text-slate-300">
                          · Act: {formatPrice(snap.actualPrice)} ({snap.absErrorPct?.toFixed(2)}% err)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={snap.expectedChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {formatPct(snap.expectedChangePct)}
                    </div>
                    {snap.directionCorrect != null ? (
                      <div className={`text-[10px] ${snap.directionCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {snap.directionCorrect ? 'DIR OK' : 'DIR MISS'}
                        {snap.tp1Hit ? ' · TP1' : snap.slHit ? ' · SL' : ''}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-500">Pending</div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
