import { useCallback, useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
  Bar,
} from 'recharts';
import { CheckCircle2, Download, Layers, RefreshCw, Sliders, Sparkles } from 'lucide-react';
import { FullCoinAnalysis } from '../../server/quant/scanner.ts';
import {
  Candle,
  DEFAULT_SIGNAL_WEIGHTS,
  ForecastHorizon,
  LiveAccuracyScorecard,
  ModelName,
  MultiAssetBacktestRow,
  SignalWeights,
} from '../types/quant.ts';
import { formatPrice } from '../utils/format.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';

interface BacktestingViewProps {
  symbol: string;
  onSelectSymbol: (sym: string) => void;
  availableSymbols: string[];
  onApplyWeights?: (weights: SignalWeights) => Promise<void> | void;
}

interface WeightOptCandidate {
  weights: SignalWeights;
  winRatePct: number;
  sharpe: number;
  tradesCount: number;
}

const ALL_CONSENSUS_TIMEFRAMES = ['15m', '1h', '2h', '4h', '6h', '1d'] as const;
const DEFAULT_STOCK_BACKTEST_UNIVERSE = ['NVDA', 'AAPL', 'MSFT', 'SPY', 'QQQ', 'TSLA', 'AMD', 'META'];

function runWalkForwardWeightSweep(
  candles: Candle[],
  forwardBars = 12
): { baseline: WeightOptCandidate; best: WeightOptCandidate } | null {
  if (!candles || candles.length < 60) return null;

  const evaluate = (w: SignalWeights): WeightOptCandidate => {
    const returns: number[] = [];
    for (let i = 26; i < candles.length - forwardBars; i++) {
      const slice = candles.slice(i - 20, i + 1);
      const closes = slice.map((c) => c.close);
      const cNow = closes[closes.length - 1];
      const smaFast = closes.slice(-5).reduce((a, b) => a + b, 0) / 5;
      const smaSlow = closes.reduce((a, b) => a + b, 0) / closes.length;
      const tech = Math.max(-1, Math.min(1, ((smaFast - smaSlow) / Math.max(1e-9, smaSlow)) * 35));

      const hi = Math.max(...slice.map((c) => c.high));
      const lo = Math.min(...slice.map((c) => c.low));
      const rangePos = hi > lo ? ((cNow - lo) / (hi - lo)) * 2 - 1 : 0;

      let upVol = 0;
      let dnVol = 0;
      for (const c of slice) {
        if (c.close >= c.open) upVol += c.volume;
        else dnVol += c.volume;
      }
      const vol = upVol + dnVol > 0 ? (upVol - dnVol) / (upVol + dnVol) : 0;

      const roc = closes[0] > 0 ? ((cNow - closes[0]) / closes[0]) * 18 : 0;
      const forecast = Math.max(-1, Math.min(1, roc));
      const last = slice[slice.length - 1];
      const wickBody =
        last.high - last.low > 0
          ? (last.close - (last.high + last.low) / 2) / ((last.high - last.low) / 2)
          : 0;

      const score =
        (tech * w.technical +
          rangePos * w.structure +
          forecast * w.forecast +
          wickBody * w.derivatives +
          vol * w.volume) /
        Math.max(1, 100 - w.sentiment);

      if (Math.abs(score) >= 0.14) {
        const fwd = candles[i + forwardBars].close;
        const rawRet = (fwd - cNow) / Math.max(1e-9, cNow);
        const dirRet = score >= 0 ? rawRet : -rawRet;
        returns.push(dirRet);
      }
    }

    if (returns.length === 0) {
      return { weights: w, winRatePct: 0, sharpe: 0, tradesCount: 0 };
    }
    const wins = returns.filter((r) => r > 0).length;
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance =
      returns.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, returns.length - 1);
    const std = Math.sqrt(variance);
    const sharpe = std > 1e-9 ? (mean / std) * Math.sqrt(returns.length) : 0;
    return {
      weights: w,
      winRatePct: Number(((wins / returns.length) * 100).toFixed(1)),
      sharpe: Number(sharpe.toFixed(2)),
      tradesCount: returns.length,
    };
  };

  const baseline = evaluate(DEFAULT_SIGNAL_WEIGHTS);
  const candidates: SignalWeights[] = [DEFAULT_SIGNAL_WEIGHTS];
  for (const technical of [15, 25, 35]) {
    for (const structure of [15, 20, 30]) {
      for (const forecast of [20, 25, 35]) {
        for (const volume of [10, 15, 20]) {
          const derivatives = 95 - technical - structure - forecast - volume;
          if (derivatives >= 5 && derivatives <= 25) {
            candidates.push({
              technical,
              structure,
              forecast,
              derivatives,
              volume,
              sentiment: 5,
            });
          }
        }
      }
    }
  }

  let best = baseline;
  for (const cand of candidates) {
    const res = evaluate(cand);
    if (res.tradesCount >= 8 && (res.sharpe > best.sharpe || (res.sharpe === best.sharpe && res.winRatePct > best.winRatePct))) {
      best = res;
    }
  }

  return { baseline, best };
}

export function BacktestingView({
  symbol,
  onSelectSymbol,
  availableSymbols,
  onApplyWeights,
}: BacktestingViewProps) {
  const { user, getToken } = useAuth();
  const { isDark } = useTheme();
  const [data, setData] = useState<FullCoinAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [horizon, setHorizon] = useState<ForecastHorizon>('24h');
  const [selectedModel, setSelectedModel] = useState<ModelName>('Ensemble');
  const [scorecard, setScorecard] = useState<LiveAccuracyScorecard | null>(null);
  const [scorecardScope, setScorecardScope] = useState<'all' | 'symbol'>('all');
  const [grading, setGrading] = useState(false);

  const [optResult, setOptResult] = useState<{
    baseline: WeightOptCandidate;
    best: WeightOptCandidate;
  } | null>(null);
  const [applyingWeights, setApplyingWeights] = useState(false);
  const [customTimeframes, setCustomTimeframes] = useState<string[]>([
    '15m',
    '1h',
    '2h',
    '4h',
    '6h',
    '1d',
  ]);
  const [savingTimeframes, setSavingTimeframes] = useState(false);
  const [toolMessage, setToolMessage] = useState<string | null>(null);

  const loadScorecard = useCallback(
    async (scope: 'all' | 'symbol', sym: string) => {
      try {
        const token = await getToken();
        const qs = scope === 'symbol' ? `?symbol=${sym}` : '';
        const res = await siteFetch(`/api/quant/accuracy${qs}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          setScorecard(await res.json());
        }
      } catch {
        // ignore non-critical
      }
    },
    [getToken]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setOptResult(null);
    getToken()
      .then((token) =>
        siteFetch(`/api/quant/coin/${symbol}?timeframe=1h`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
      )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, user, getToken]);

  useEffect(() => {
    loadScorecard(scorecardScope, symbol);
  }, [loadScorecard, scorecardScope, symbol, user]);

  useEffect(() => {
    if (!user) return;
    getToken().then(async (token) => {
      if (!token) return;
      try {
        const res = await siteFetch('/api/account/channels', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.customConsensusTimeframes) && json.customConsensusTimeframes.length > 0) {
            setCustomTimeframes(json.customConsensusTimeframes);
          }
        }
      } catch {
        // ignore
      }
    });
  }, [user, getToken]);

  const handleRunLiveGrader = async () => {
    setGrading(true);
    try {
      const token = await getToken();
      await siteFetch('/api/quant/accuracy/grade', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await loadScorecard(scorecardScope, symbol);
    } finally {
      setGrading(false);
    }
  };

  const handleOptimizeWeights = () => {
    if (!data?.candles) return;
    const res = runWalkForwardWeightSweep(data.candles, horizon === '4h' ? 4 : 12);
    setOptResult(res);
    setToolMessage(null);
  };

  const handleApplyOptimizedWeights = async () => {
    if (!optResult) return;
    setApplyingWeights(true);
    setToolMessage(null);
    try {
      if (onApplyWeights) {
        await onApplyWeights(optResult.best.weights);
        setToolMessage('Applied optimized pillar weights to your live account screener & signals.');
      } else {
        const token = await getToken();
        if (!token) return;
        const res = await siteFetch('/api/settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ signalWeights: optResult.best.weights }),
        });
        if (res.ok) {
          setToolMessage('Saved optimized pillar weights to Cloud SQL.');
        } else {
          const err = await res.json().catch(() => ({}));
          setToolMessage(err.error || 'Custom Quant Weights requires Pro/VIP feature access.');
        }
      }
    } finally {
      setApplyingWeights(false);
    }
  };

  const handleToggleTf = (tf: string) => {
    setCustomTimeframes((prev) => {
      if (prev.includes(tf)) {
        if (prev.length <= 2) return prev;
        return prev.filter((t) => t !== tf);
      }
      return ALL_CONSENSUS_TIMEFRAMES.filter((x) => prev.includes(x) || x === tf);
    });
  };

  const handleSaveTimeframes = async () => {
    setSavingTimeframes(true);
    setToolMessage(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/account/channels', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ customConsensusTimeframes: customTimeframes }),
      });
      if (res.ok) {
        setToolMessage(`Saved custom MTF Consensus timeframes (${customTimeframes.join(', ')}).`);
      }
    } finally {
      setSavingTimeframes(false);
    }
  };

  const [multiAssetSelection, setMultiAssetSelection] = useState<
    Array<{ symbol: string; assetClass: 'crypto' | 'stock' }>
  >([
    { symbol: 'BTC', assetClass: 'crypto' },
    { symbol: 'ETH', assetClass: 'crypto' },
    { symbol: 'SOL', assetClass: 'crypto' },
    { symbol: 'NVDA', assetClass: 'stock' },
    { symbol: 'SPY', assetClass: 'stock' },
  ]);
  const [multiForwardBars, setMultiForwardBars] = useState<number>(12);
  const [runningMultiBacktest, setRunningMultiBacktest] = useState(false);
  const [multiBacktestResult, setMultiBacktestResult] = useState<{
    rows: MultiAssetBacktestRow[];
    portfolio: {
      avgWinRatePct: number;
      avgTotalReturnPct: number;
      worstDrawdownPct: number;
      avgSharpe: number;
      avgRMultiple: number;
    };
    forwardBars: number;
  } | null>(null);

  const toggleMultiBacktestAsset = (sym: string, assetClass: 'crypto' | 'stock') => {
    setMultiAssetSelection((prev) => {
      const exists = prev.some((x) => x.symbol === sym && x.assetClass === assetClass);
      if (exists) {
        if (prev.length <= 1) return prev;
        return prev.filter((x) => !(x.symbol === sym && x.assetClass === assetClass));
      }
      if (prev.length >= 10) return prev;
      return [...prev, { symbol: sym, assetClass }];
    });
  };

  const handleRunMultiAssetBacktest = async () => {
    if (multiAssetSelection.length === 0) return;
    setRunningMultiBacktest(true);
    setToolMessage(null);
    try {
      const token = await getToken();
      if (!token) return;
      const activeWeights = optResult?.best.weights ?? DEFAULT_SIGNAL_WEIGHTS;
      const res = await siteFetch('/api/quant/multi-backtest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          symbols: multiAssetSelection,
          weights: activeWeights,
          forwardBars: multiForwardBars,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        setMultiBacktestResult(json);
      } else {
        const err = await res.json().catch(() => ({}));
        setToolMessage(err.error || 'Could not run multi-asset strategy backtest.');
      }
    } finally {
      setRunningMultiBacktest(false);
    }
  };

  const handleExportMultiBacktestCsv = () => {
    if (!multiBacktestResult || multiBacktestResult.rows.length === 0) return;
    const headers = ['Symbol', 'AssetClass', 'Trades', 'WinRatePct', 'TotalReturnPct', 'MaxDrawdownPct', 'Sharpe', 'AvgR'];
    const lines = multiBacktestResult.rows.map((r) =>
      [r.symbol, r.assetClass, r.tradesCount, r.winRatePct, r.totalReturnPct, r.maxDrawdownPct, r.sharpe, r.avgRMultiple].join(',')
    );
    const blob = new Blob([[headers.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qubrix-multi-backtest-${multiForwardBars}h.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-24 rounded-xl qb-panel" />
        <div className="h-96 rounded-xl qb-panel" />
      </div>
    );
  }

  const horizonModels = data?.backtestsByHorizon[horizon];
  const activeMetrics = horizonModels?.[selectedModel];

  if (!data || !horizonModels || !activeMetrics) {
    return (
      <div className="p-10 rounded-xl qb-panel text-center text-sm text-slate-500 dark:text-slate-400">
        Walk-forward backtest metrics unavailable for {symbol}.
      </div>
    );
  }

  const modelRows = Object.values(horizonModels);
  const chartGridStroke = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.08)';
  const chartTickFill = isDark ? '#64748B' : '#475569';
  const tooltipStyle = {
    backgroundColor: isDark ? '#070B13' : '#FFFFFF',
    borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)',
    color: isDark ? '#F1F5F9' : '#0F172A',
    borderRadius: '8px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      {/* Live Cloud SQL Forward Accuracy Scorecard */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Live Forward Forecast Accuracy &amp; Conformal Calibration (Cloud SQL)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tracks real persisted multi-horizon predictions against actual exchange settlement prices &amp; intrabar TP1/SL barriers
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 p-1 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
              <button
                onClick={() => setScorecardScope('all')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  scorecardScope === 'all'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                All Coins
              </button>
              <button
                onClick={() => setScorecardScope('symbol')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  scorecardScope === 'symbol'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {symbol} Only
              </button>
            </div>
            <button
              onClick={handleRunLiveGrader}
              disabled={grading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${grading ? 'animate-spin' : ''}`} />
              {grading ? 'Grading...' : 'Grade Matured'}
            </button>
          </div>
        </div>

        {scorecard && (
          <div className="divide-y divide-slate-200 dark:divide-white/[0.07]">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 dark:bg-white/[0.06] text-xs">
              {[
                ['Logged Snapshots', String(scorecard.totalLogged)],
                ['Matured / Graded', `${scorecard.gradedCount} (${scorecard.pendingCount} pending)`],
                [
                  'Live Dir. Accuracy',
                  scorecard.overallDirectionalAccPct != null ? `${scorecard.overallDirectionalAccPct}%` : 'Awaiting 15m+',
                ],
                [
                  'Live Mean Error',
                  scorecard.overallMapePct != null ? `${scorecard.overallMapePct}%` : '—',
                ],
                [
                  'TP1 Path Hit Rate',
                  scorecard.overallTp1HitRatePct != null ? `${scorecard.overallTp1HitRatePct}%` : '—',
                ],
                [
                  'SL Path Hit Rate',
                  scorecard.overallSlHitRatePct != null ? `${scorecard.overallSlHitRatePct}%` : '—',
                ],
              ].map(([k, v]) => (
                <div key={k} className="p-4 bg-white dark:bg-[#0B1019]">
                  <div className="text-slate-500 dark:text-slate-400">{k}</div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">{v}</div>
                </div>
              ))}
            </div>

            {scorecard.byHorizon.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Horizon</th>
                      <th className="py-2.5 px-4 text-right">Graded</th>
                      <th className="py-2.5 px-4 text-right">Live Dir. Acc</th>
                      <th className="py-2.5 px-4 text-right">Live MAPE</th>
                      <th className="py-2.5 px-4 text-right">Conformal P90 Band</th>
                      <th className="py-2.5 px-4 text-right">TP1 Hit Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                    {scorecard.byHorizon.map((row) => (
                      <tr key={row.horizon} className="even:bg-slate-50/70 dark:even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150">
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">{row.horizon}</td>
                        <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{row.gradedCount}</td>
                        <td className="py-2.5 px-4 text-right text-emerald-600 dark:text-emerald-400">{row.directionalAccPct}%</td>
                        <td className="py-2.5 px-4 text-right text-slate-800 dark:text-slate-200">{row.mapePct}%</td>
                        <td className="py-2.5 px-4 text-right text-sky-700 dark:text-sky-300">±{row.conformalP90ErrorPct}%</td>
                        <td className="py-2.5 px-4 text-right text-emerald-700 dark:text-emerald-300">
                          {row.tp1HitRatePct != null ? `${row.tp1HitRatePct}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {scorecard.recentGraded.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Asset</th>
                      <th className="py-2.5 px-4">Horizon</th>
                      <th className="py-2.5 px-4 text-right">Entry Spot</th>
                      <th className="py-2.5 px-4 text-right">Predicted</th>
                      <th className="py-2.5 px-4 text-right">Actual</th>
                      <th className="py-2.5 px-4 text-right">Error %</th>
                      <th className="py-2.5 px-4 text-right">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                    {scorecard.recentGraded.slice(0, 8).map((g) => (
                      <tr key={g.id} className="even:bg-slate-50/70 dark:even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150">
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">{g.symbol}</td>
                        <td className="py-2.5 px-4 text-sky-700 dark:text-sky-300">{g.horizon}</td>
                        <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{formatPrice(g.currentPrice)}</td>
                        <td className="py-2.5 px-4 text-right text-slate-800 dark:text-slate-200">{formatPrice(g.predictedPrice)}</td>
                        <td className="py-2.5 px-4 text-right text-slate-900 dark:text-slate-100">{formatPrice(g.actualPrice)}</td>
                        <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{g.absErrorPct.toFixed(2)}%</td>
                        <td className="py-2.5 px-4 text-right">
                          <span className={g.directionCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {g.directionCorrect ? 'DIR OK' : 'DIR MISS'}
                          </span>
                          {g.tp1Hit && <span className="ml-1.5 text-emerald-700 dark:text-emerald-300">· TP1</span>}
                          {g.slHit && <span className="ml-1.5 text-rose-700 dark:text-rose-300">· SL</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Walk-Forward Weight Optimizer & Custom MTF Consensus Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-5 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Backtest Pillar Weight Optimizer ({symbol})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Grid-search optimal 6-pillar scoring weights on {symbol}&apos;s chronological historical candles
              </p>
            </div>
            <button
              type="button"
              onClick={handleOptimizeWeights}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-indigo-600 text-xs font-semibold text-white hover:from-sky-500 hover:to-indigo-500 whitespace-nowrap"
            >
              <Sliders className="w-3.5 h-3.5" />
              Optimize Weights
            </button>
          </div>

          {optResult ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]">
                  <div className="text-slate-500 dark:text-slate-400">Baseline Default Weights</div>
                  <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    Win Rate {optResult.baseline.winRatePct}% · Sharpe {optResult.baseline.sharpe} ({optResult.baseline.tradesCount} signals)
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Tech {optResult.baseline.weights.technical}% · Struct {optResult.baseline.weights.structure}% · Fcst {optResult.baseline.weights.forecast}% · Deriv {optResult.baseline.weights.derivatives}% · Vol {optResult.baseline.weights.volume}%
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                  <div className="text-emerald-700 dark:text-emerald-300 font-semibold">Optimized Historical Weights</div>
                  <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-50">
                    Win Rate {optResult.best.winRatePct}% · Sharpe {optResult.best.sharpe} ({optResult.best.tradesCount} signals)
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-emerald-800 dark:text-emerald-200">
                    Tech {optResult.best.weights.technical}% · Struct {optResult.best.weights.structure}% · Fcst {optResult.best.weights.forecast}% · Deriv {optResult.best.weights.derivatives}% · Vol {optResult.best.weights.volume}%
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Applies immediately across Coin Intelligence &amp; Screener rankings.
                </span>
                <button
                  type="button"
                  disabled={applyingWeights}
                  onClick={handleApplyOptimizedWeights}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-xs font-semibold text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {applyingWeights ? 'Applying...' : 'Apply to My Account'}
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#070B12] text-xs text-slate-500 dark:text-slate-400">
              Click <strong>Optimize Weights</strong> to evaluate combinations of Technical, Structure, Forecast, Derivatives, and Volume weights on {symbol}&apos;s historical candles.
            </div>
          )}
        </div>

        <div className="lg:col-span-5 p-5 rounded-xl qb-panel space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Custom MTF Consensus Builder
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pick at least 2 timeframes for your personal trade alignment engine
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {ALL_CONSENSUS_TIMEFRAMES.map((tf) => {
              const active = customTimeframes.includes(tf);
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => handleToggleTf(tf)}
                  className={`px-3 py-2 rounded-lg border font-mono text-xs font-semibold transition-colors ${
                    active
                      ? 'border-sky-500/45 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#06090F] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Selected: {customTimeframes.join(' · ')}
            </span>
            <button
              type="button"
              disabled={savingTimeframes}
              onClick={handleSaveTimeframes}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 whitespace-nowrap"
            >
              {savingTimeframes ? 'Saving...' : 'Save Timeframes'}
            </button>
          </div>
        </div>
      </div>

      {toolMessage && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toolMessage}</span>
        </div>
      )}

      {/* Multi-Asset Portfolio Strategy Backtester */}
      <div className="rounded-xl qb-panel p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Multi-Asset Portfolio Strategy Backtester (Crypto + US Equities)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Evaluate your active Signal Weight profile simultaneously across up to 10 Crypto &amp; Equity tickers over real 1H historical candles.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={multiForwardBars}
              onChange={(e) => setMultiForwardBars(Number(e.target.value))}
              className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value={6}>6H Horizon</option>
              <option value={12}>12H Horizon</option>
              <option value={24}>24H Horizon</option>
            </select>
            {multiBacktestResult && multiBacktestResult.rows.length > 0 && (
              <button
                type="button"
                onClick={handleExportMultiBacktestCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            <button
              type="button"
              disabled={runningMultiBacktest || multiAssetSelection.length === 0}
              onClick={handleRunMultiAssetBacktest}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-indigo-600 text-xs font-semibold text-white hover:from-sky-500 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${runningMultiBacktest ? 'animate-spin' : ''}`} />
              {runningMultiBacktest
                ? 'Backtesting...'
                : `Run Backtest (${multiAssetSelection.length}/10)`}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.07] space-y-2">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Crypto Basket</div>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set(['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'LINK', 'AVAX', 'DOGE', ...availableSymbols]))
                .slice(0, 12)
                .map((sym) => {
                  const active = multiAssetSelection.some((x) => x.symbol === sym && x.assetClass === 'crypto');
                  return (
                    <button
                      key={`cr-${sym}`}
                      type="button"
                      onClick={() => toggleMultiBacktestAsset(sym, 'crypto')}
                      className={`px-2 py-1 rounded border font-mono text-[11px] transition-colors ${
                        active
                          ? 'border-sky-500/45 bg-sky-500/15 text-sky-700 dark:text-sky-200 font-semibold'
                          : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {sym}
                    </button>
                  );
                })}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.07] space-y-2">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">US Equities &amp; ETFs</div>
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_STOCK_BACKTEST_UNIVERSE.map((sym) => {
                const active = multiAssetSelection.some((x) => x.symbol === sym && x.assetClass === 'stock');
                return (
                  <button
                    key={`st-${sym}`}
                    type="button"
                    onClick={() => toggleMultiBacktestAsset(sym, 'stock')}
                    className={`px-2 py-1 rounded border font-mono text-[11px] transition-colors ${
                      active
                        ? 'border-indigo-500/45 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold'
                        : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {sym}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {multiBacktestResult && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500 dark:text-slate-400">Portfolio Avg Win Rate</div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {multiBacktestResult.portfolio.avgWinRatePct}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500 dark:text-slate-400">Avg Strategy Return</div>
                <div
                  className={`mt-1 font-mono font-semibold tabular-nums ${
                    multiBacktestResult.portfolio.avgTotalReturnPct >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {multiBacktestResult.portfolio.avgTotalReturnPct >= 0 ? '+' : ''}
                  {multiBacktestResult.portfolio.avgTotalReturnPct}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500 dark:text-slate-400">Worst Max Drawdown</div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                  -{multiBacktestResult.portfolio.worstDrawdownPct}%
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500 dark:text-slate-400">Avg Sharpe Ratio</div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                  {multiBacktestResult.portfolio.avgSharpe}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500 dark:text-slate-400">Avg Realized R</div>
                <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {multiBacktestResult.portfolio.avgRMultiple >= 0 ? '+' : ''}
                  {multiBacktestResult.portfolio.avgRMultiple}R
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-3">Asset</th>
                    <th className="py-2 px-3">Market</th>
                    <th className="py-2 px-3 text-right">Signals</th>
                    <th className="py-2 px-3 text-right">Win Rate</th>
                    <th className="py-2 px-3 text-right">Total Return</th>
                    <th className="py-2 px-3 text-right">Max Drawdown</th>
                    <th className="py-2 px-3 text-right">Sharpe</th>
                    <th className="py-2 px-3 text-right">Avg R</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                  {multiBacktestResult.rows.map((row) => (
                    <tr
                      key={`${row.assetClass}-${row.symbol}`}
                      className="even:bg-slate-50/70 dark:even:bg-white/[0.02] hover:bg-sky-500/[0.05]"
                    >
                      <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                        {row.symbol}
                      </td>
                      <td className="py-2 px-3 uppercase text-[10px] text-slate-500 dark:text-slate-400">
                        {row.assetClass}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">{row.tradesCount}</td>
                      <td className="py-2 px-3 text-right text-emerald-600 dark:text-emerald-400">{row.winRatePct}%</td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          row.totalReturnPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.totalReturnPct >= 0 ? '+' : ''}
                        {row.totalReturnPct}%
                      </td>
                      <td className="py-2 px-3 text-right text-rose-600 dark:text-rose-400">-{row.maxDrawdownPct}%</td>
                      <td className="py-2 px-3 text-right text-sky-700 dark:text-sky-300">{row.sharpe}</td>
                      <td className="py-2 px-3 text-right text-slate-800 dark:text-slate-200">
                        {row.avgRMultiple >= 0 ? '+' : ''}
                        {row.avgRMultiple}R
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Selector Bar */}
      <div className="p-4 sm:p-5 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={symbol}
            onChange={(e) => onSelectSymbol(e.target.value)}
            className="px-3.5 py-2 text-sm font-display font-bold bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-50 focus:outline-none focus:border-sky-500"
          >
            {Array.from(new Set([symbol, ...availableSymbols])).map((sym) => (
              <option key={sym} value={sym}>
                {sym}/USDT
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Strict Chronological Walk-Forward Out-of-Sample Validation ({activeMetrics.sampleCount} folds)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {(['1h', '4h', '24h', '7d'] as ForecastHorizon[]).map((h) => (
              <button
                key={h}
                onClick={() => setHorizon(h)}
                className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors ${
                  horizon === h
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {h}
              </button>
            ))}
          </div>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value as ModelName)}
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 font-mono"
          >
            {modelRows.map((m) => (
              <option key={m.model} value={m.model}>
                {m.model}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Selected Model Metric Strip */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 dark:bg-white/[0.06] text-xs">
          {[
            ['Directional Accuracy', `${activeMetrics.directionalAccuracyPct}%`],
            ['MAE / RMSE', `${activeMetrics.mae} / ${activeMetrics.rmse}`],
            ['MAPE', `${activeMetrics.mapePct}%`],
            ['Precision / Recall', `${activeMetrics.precisionPct}% / ${activeMetrics.recallPct}%`],
            ['Brier Score', `${activeMetrics.brierScore}`],
            ['Sharpe / Win Rate', `${activeMetrics.sharpeRatio} / ${activeMetrics.strategyWinRatePct}%`],
          ].map(([k, v]) => (
            <div key={k} className="p-4 bg-white dark:bg-[#0B1019]">
              <div className="text-slate-500 dark:text-slate-400">{k}</div>
              <div className="mt-1.5 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">{v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Equity Curve + Calibration Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 p-5 rounded-xl qb-panel space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Out-of-Sample Strategy Return vs Buy &amp; Hold ({selectedModel} · {horizon})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                Max Drawdown: {activeMetrics.maxDrawdownPct}% · Profit Factor: {activeMetrics.profitFactor}
              </p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activeMetrics.equityCurve}>
                <CartesianGrid stroke={chartGridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="step" tick={{ fill: chartTickFill, fontSize: 10 }} />
                <YAxis
                  tick={{ fill: chartTickFill, fontSize: 10 }}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [`${v}%`]} />
                <Line
                  type="monotone"
                  dataKey="strategyReturnPct"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={false}
                  name="Model Strategy (%)"
                />
                <Line
                  type="monotone"
                  dataKey="buyHoldReturnPct"
                  stroke="#64748B"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  dot={false}
                  name="Buy & Hold (%)"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Probability Calibration Curve</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Predicted bullish confidence bucket vs observed empirical frequency
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeMetrics.calibrationBins}>
                <CartesianGrid stroke={chartGridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="predictedBucketPct"
                  tick={{ fill: chartTickFill, fontSize: 10 }}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: chartTickFill, fontSize: 10 }}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="observedFreqPct" fill="#0284C7" name="Observed Up Freq %" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Model-by-Model Comparison Table */}
      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.07]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Model-by-Model Out-of-Sample Comparison ({horizon} Horizon)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Model</th>
                <th className="py-2.5 px-4 text-right">Dir. Acc</th>
                <th className="py-2.5 px-4 text-right">MAE</th>
                <th className="py-2.5 px-4 text-right">RMSE</th>
                <th className="py-2.5 px-4 text-right">MAPE</th>
                <th className="py-2.5 px-4 text-right">Brier</th>
                <th className="py-2.5 px-4 text-right">Win Rate</th>
                <th className="py-2.5 px-4 text-right">Max DD</th>
                <th className="py-2.5 px-4 text-right">Profit Factor</th>
                <th className="py-2.5 px-4 text-right">Sharpe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
              {modelRows.map((m) => (
                <tr
                  key={m.model}
                  onClick={() => setSelectedModel(m.model)}
                  className={`cursor-pointer transition-colors duration-150 ${
                    selectedModel === m.model
                      ? 'bg-sky-500/[0.12] hover:bg-sky-500/[0.16]'
                      : 'even:bg-slate-50/70 dark:even:bg-white/[0.022] hover:bg-sky-400/[0.06]'
                  }`}
                >
                  <td className="py-2.5 px-4 font-sans font-semibold text-slate-900 dark:text-slate-100">{m.model}</td>
                  <td className="py-2.5 px-4 text-right text-emerald-600 dark:text-emerald-400">{m.directionalAccuracyPct}%</td>
                  <td className="py-2.5 px-4 text-right text-slate-800 dark:text-slate-200">{m.mae}</td>
                  <td className="py-2.5 px-4 text-right text-slate-800 dark:text-slate-200">{m.rmse}</td>
                  <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{m.mapePct}%</td>
                  <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{m.brierScore}</td>
                  <td className="py-2.5 px-4 text-right text-slate-800 dark:text-slate-200">{m.strategyWinRatePct}%</td>
                  <td className="py-2.5 px-4 text-right text-rose-600 dark:text-rose-400">{m.maxDrawdownPct}%</td>
                  <td className="py-2.5 px-4 text-right text-slate-800 dark:text-slate-200">{m.profitFactor}</td>
                  <td className="py-2.5 px-4 text-right text-sky-700 dark:text-sky-300">{m.sharpeRatio}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
