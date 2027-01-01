import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Cpu,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Target,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { ShareTradeCardData, ShareTradeCardModal } from './ShareTradeCardModal.tsx';
import { DailyPredictionMatrixCard } from './DailyPredictionMatrixCard.tsx';
import {
  BullBearAccuracyReport,
  BullBearLookbackWindow,
  LiveAccuracyScorecard,
  MlCalibrationSnapshot,
} from '../types/quant.ts';
import { formatPct, formatPrice, formatTimestamp } from '../utils/format.ts';
import { meetsMinProfitThreshold } from '../utils/bullBearClassifier.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';

interface StockAccuracyViewProps {
  longOnlyMode?: boolean;
  onSelectStock: (symbol: string) => void;
}

interface StockAccuracyPayload {
  calibration: MlCalibrationSnapshot;
  scorecard: LiveAccuracyScorecard;
  report: BullBearAccuracyReport;
}

export function StockAccuracyView({
  longOnlyMode = false,
  onSelectStock,
}: StockAccuracyViewProps) {
  const { getToken } = useAuth();
  const { isAdmin } = useAccessControl();
  const [data, setData] = useState<StockAccuracyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [grading, setGrading] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [windowFilter, setWindowFilter] = useState<BullBearLookbackWindow>('all');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [dirFilter, setDirFilter] = useState<'all' | 'bullish' | 'bearish'>('all');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [shareCallCard, setShareCallCard] = useState<ShareTradeCardData | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({ window: windowFilter });
      if (symbolFilter.trim()) params.set('symbol', symbolFilter.trim().toUpperCase());
      const res = await siteFetch(`/api/stocks/accuracy?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as StockAccuracyPayload;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [getToken, windowFilter, symbolFilter]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleGradeNow = async () => {
    setGrading(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/stocks/accuracy/grade', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = await res.json();
        setFeedback(
          `Graded ${json.gradedForecastSnapshots ?? 0} equity forecasts and ${json.gradedRadarCalls ?? 0} equity radar calls.`
        );
        await loadReport();
      }
    } finally {
      setGrading(false);
    }
  };

  const handleRetrainStockCalibration = async () => {
    if (!isAdmin) return;
    setRetraining(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/stocks/calibration/retrain', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; calibration?: MlCalibrationSnapshot };
        const snap = json.calibration;
        setFeedback(
          `Recalibrated Stock Closed-Loop ML (${snap?.sampleCount ?? 0} equity samples, Platt slope ${snap?.plattSlope ?? 1}).`
        );
        await loadReport();
      }
    } finally {
      setRetraining(false);
    }
  };

  const report = data?.report;
  const scorecard = data?.scorecard;
  const calibration = data?.calibration;

  const calls = (report?.calls ?? []).filter((c) => {
    if (
      !meetsMinProfitThreshold({
        entryPrice: c.entryPrice,
        tp1: c.goalPrice,
        expectedChangePct: c.expectedChangePct,
        direction: c.direction,
      })
    ) {
      return false;
    }
    if (longOnlyMode && c.direction === 'bearish') return false;
    if (dirFilter !== 'all' && c.direction !== dirFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Calibration & KPI Header */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-50 flex items-center gap-2">
              <Target className="w-5 h-5 text-sky-400" />
              Stock Equity Goal Accuracy &amp; Closed-Loop Calibration
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Audits every US stock &amp; ETF prediction separately from crypto using split-adjusted Yahoo Finance candles, trading-day expiry timestamps, and dedicated <code className="text-sky-300">stock_global</code> Platt scaling.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGradeNow}
              disabled={grading || loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-400/30 bg-sky-500/15 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${grading ? 'animate-spin' : ''}`} />
              {grading ? 'Grading Stocks...' : 'Grade Due Equity Calls'}
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={handleRetrainStockCalibration}
                disabled={retraining}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-400/30 bg-emerald-500/15 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 whitespace-nowrap"
              >
                <Cpu className={`w-3.5 h-3.5 ${retraining ? 'animate-pulse' : ''}`} />
                {retraining ? 'Recalibrating...' : 'Retrain Stock ML'}
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div className="px-3.5 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200">
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
          <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07]">
            <div className="text-slate-400">Logged Equity Calls</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-100">
              {report?.summary.totalCalls ?? 0}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              {report?.summary.pendingCalls ?? 0} active live
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07]">
            <div className="text-slate-400">Goal Hit Rate (TP1)</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-emerald-400">
              {report?.summary.goalHitRatePct != null
                ? `${report.summary.goalHitRatePct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              {report?.summary.goalHitCount ?? 0} hits / {report?.summary.gradedCalls ?? 0} graded
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07]">
            <div className="text-slate-400">Directional Accuracy</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-sky-300">
              {report?.summary.overallAccuracyPct != null
                ? `${report.summary.overallAccuracyPct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              Avg Err {report?.summary.avgAbsErrorPct != null ? `${report.summary.avgAbsErrorPct}%` : '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07]">
            <div className="text-slate-400">Forecast MAPE (All)</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-100">
              {scorecard?.overallMapePct != null ? `${scorecard.overallMapePct.toFixed(2)}%` : '—'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              {scorecard?.gradedCount ?? 0} forecasts graded
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07]">
            <div className="text-slate-400">Bullish Calls Acc</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-emerald-300">
              {report?.summary.bullishAccuracyPct != null
                ? `${report.summary.bullishAccuracyPct.toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              {report?.summary.bullishTotal ?? 0} calls
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#070B12] border border-white/[0.07]">
            <div className="text-slate-400">Stock Platt Calibration</div>
            <div className="mt-1 text-sm font-mono tabular-nums font-semibold text-slate-100">
              a={calibration?.plattSlope?.toFixed(2) ?? '1.00'} · b={calibration?.plattIntercept?.toFixed(2) ?? '0.00'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              {calibration?.sampleCount ?? 0} feedback samples
            </div>
          </div>
        </div>
      </section>

      {/* Horizon Breakdown & Filters */}
      {scorecard && scorecard.byHorizon.length > 0 && (
        <section className="p-5 rounded-xl qb-panel space-y-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Equity Forecast Horizon Scorecard (Conformal P90 Bands)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs font-mono tabular-nums">
            {scorecard.byHorizon.map((h) => (
              <div key={h.horizon} className="p-3 rounded-lg bg-[#070B12] border border-white/[0.07]">
                <div className="text-slate-300 font-semibold">{h.horizon}</div>
                <div className="text-emerald-400 text-sm font-semibold mt-1">
                  {h.directionalAccPct.toFixed(1)}% Dir
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  MAPE {h.mapePct.toFixed(2)}% · P90 ±{h.conformalP90ErrorPct.toFixed(2)}%
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Logged Equity Calls Table */}
      <section className="rounded-xl qb-panel overflow-hidden">
        <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All History'],
                ['today', 'Today'],
                ['last_1d', '1D Ago'],
                ['last_3d', 'Last 3D'],
                ['last_7d', 'Last 7D'],
              ] as Array<[BullBearLookbackWindow, string]>
            ).map(([win, label]) => (
              <button
                key={win}
                type="button"
                onClick={() => setWindowFilter(win)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  windowFilter === win
                    ? 'border-sky-400/45 bg-sky-500/15 text-sky-200'
                    : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!longOnlyMode && (
              <select
                value={dirFilter}
                onChange={(e) => setDirFilter(e.target.value as 'all' | 'bullish' | 'bearish')}
                className="px-2.5 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200"
              >
                <option value="all">All Directions</option>
                <option value="bullish">Bullish Only</option>
                <option value="bearish">Bearish Only</option>
              </select>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={symbolFilter}
                onChange={(e) => setSymbolFilter(e.target.value)}
                placeholder="Filter ticker (e.g. NVDA)"
                className="pl-8 pr-3 py-1.5 w-44 text-xs font-mono bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                <th className="py-3 px-4 font-medium">Ticker</th>
                <th className="py-3 px-3 font-medium">Direction / Horizon</th>
                <th className="py-3 px-3 font-medium text-right">Entry Price</th>
                <th className="py-3 px-3 font-medium text-right">TP1 Goal / SL</th>
                <th className="py-3 px-3 font-medium text-right">Settled / Live</th>
                <th className="py-3 px-3 font-medium text-right">Return %</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-3 font-medium text-right">Logged At</th>
                <th className="py-3 px-4 font-medium text-right">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] tabular-nums font-mono">
              {loading && !data ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center font-sans text-slate-400">
                    Loading equity goal audit ledger...
                  </td>
                </tr>
              ) : calls.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center font-sans text-slate-400">
                    No equity calls logged for this filter yet. Open Stock Explorer or analyze any ticker in Equity Intelligence to start tracking live calls!
                  </td>
                </tr>
              ) : (
                calls.map((c) => {
                  const isBull = c.direction === 'bullish';
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelectStock(c.symbol)}
                      className="even:bg-white/[0.02] hover:bg-sky-400/[0.06] cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-sans">
                        <div className="font-semibold text-slate-100">{c.symbol}</div>
                        <div className="text-[10px] text-slate-500">
                          Conf {c.probabilityScore}% · Score {c.signalScore}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isBull ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isBull ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : (
                            <TrendingDown className="w-3.5 h-3.5" />
                          )}
                          {isBull ? 'LONG' : 'SHORT'} · {c.horizon}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">
                        {formatPrice(c.entryPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[11px]">
                        <div className="text-emerald-300">{formatPrice(c.goalPrice)}</div>
                        <div className="text-rose-300/80">SL {formatPrice(c.stopLossPrice)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-100">
                        {c.settledPrice != null
                          ? formatPrice(c.settledPrice)
                          : c.livePrice != null
                          ? formatPrice(c.livePrice)
                          : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          c.status === 'PENDING'
                            ? 'text-amber-300'
                            : (c.returnPct ?? 0) >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                        }`}
                      >
                        {c.status === 'PENDING' ? (
                          <div>
                            <div>Pending</div>
                            <div className="text-[10px] font-normal text-slate-400">
                              {c.progressToGoalPct != null ? `${c.progressToGoalPct}% done` : 'Active'}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div>{c.returnPct != null ? formatPct(c.returnPct) : '—'}</div>
                            <div className="text-[10px] font-normal text-slate-500">
                              {c.status === 'STRETCH_GOAL_HIT'
                                ? 'Locked @ TP2'
                                : c.status === 'GOAL_HIT'
                                  ? 'Locked @ TP1'
                                  : c.status === 'STOP_HIT'
                                    ? 'Locked @ SL'
                                    : 'Settled'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        {c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT' ? (
                          <span className={`${c.status === 'STRETCH_GOAL_HIT' ? 'qb-tp2-badge-hit' : 'qb-tp-badge-hit'} text-[11px]`}>
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 qb-tp-icon-pulse" />
                            {c.status === 'STRETCH_GOAL_HIT' ? 'TP2 Hit' : 'TP1 Hit'}
                          </span>
                        ) : c.status === 'DIR_CORRECT' ? (
                          <span className="inline-flex items-center gap-1 text-sky-300 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Dir Correct
                          </span>
                        ) : c.status === 'STOP_HIT' || c.status === 'MISSED' ? (
                          <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                            <XCircle className="w-3.5 h-3.5" />{' '}
                            {c.status === 'STOP_HIT' ? 'Stop Hit' : 'Missed'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                            <Clock className="w-3.5 h-3.5" /> Pending
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[11px] text-slate-400">
                        {formatTimestamp(c.createdAt)}
                      </td>
                      <td
                        className="py-2.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const isTargetHit =
                              c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT';
                            setShareCallCard({
                              mode: 'accuracy',
                              cardKind: isTargetHit
                                ? 'tp_achievement'
                                : c.status === 'PENDING'
                                  ? 'initial_announcement'
                                  : 'accuracy_proof',
                              symbol: c.symbol,
                              assetClass: 'stock',
                              side: isBull ? 'LONG' : 'SHORT',
                              entryPrice: c.entryPrice,
                              tp1: c.goalPrice,
                              tp2: c.stretchGoalPrice,
                              stopLoss: c.stopLossPrice,
                              settledPrice:
                                c.status === 'PENDING' ? null : (c.settledPrice ?? c.livePrice ?? null),
                              marketPrice: c.livePrice ?? c.settledPrice ?? c.entryPrice,
                              returnPct: c.status === 'PENDING' ? null : (c.returnPct ?? null),
                              progressToGoalPct: c.progressToGoalPct,
                              horizon: c.horizon,
                              timeframe: c.horizon,
                              predictedPrice: c.goalPrice,
                              predictionSource: 'Yahoo Finance',
                              status: c.status.replace(/_/g, ' '),
                              announcementRef: c.announcementRef,
                              announcedAt: c.createdAt,
                              achievedAt: c.achievedAt,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-400/35 bg-sky-500/10 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>
                            {c.status === 'GOAL_HIT' || c.status === 'STRETCH_GOAL_HIT'
                              ? 'TP Card'
                              : c.status === 'PENDING'
                                ? 'Chart'
                                : 'Proof'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <DailyPredictionMatrixCard
        assetClass="stock"
        longOnlyMode={longOnlyMode}
        onSelectSymbol={onSelectStock}
        refreshTrigger={report?.generatedAt}
      />

      <ShareTradeCardModal
        isOpen={Boolean(shareCallCard)}
        onClose={() => setShareCallCard(null)}
        data={shareCallCard}
      />
    </div>
  );
}
