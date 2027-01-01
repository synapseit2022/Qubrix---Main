import { useId, useMemo } from 'react';
import { formatPrice } from '../utils/format.ts';

interface ForecastConeSparklineProps {
  symbol: string;
  currentPrice: number;
  predictedPrice: number;
  lowerBound?: number | null;
  upperBound?: number | null;
  sparkline24h?: number[] | null;
  isBullish: boolean;
}

export function ForecastConeSparkline({
  symbol,
  currentPrice,
  predictedPrice,
  lowerBound,
  upperBound,
  sparkline24h,
  isBullish,
}: ForecastConeSparklineProps) {
  const uid = useId().replace(/:/g, '');

  const geometry = useMemo(() => {
    const cleanHist = Array.isArray(sparkline24h)
      ? sparkline24h.filter((p) => Number.isFinite(p) && p > 0)
      : [];

    const hist =
      cleanHist.length >= 4
        ? cleanHist.slice(-16)
        : [
            currentPrice * (isBullish ? 0.985 : 1.015),
            currentPrice * (isBullish ? 0.992 : 1.008),
            currentPrice * (isBullish ? 0.996 : 1.004),
            currentPrice,
          ];

    const lo =
      typeof lowerBound === 'number' && Number.isFinite(lowerBound) && lowerBound > 0
        ? lowerBound
        : Math.min(currentPrice, predictedPrice) * 0.985;
    const hi =
      typeof upperBound === 'number' && Number.isFinite(upperBound) && upperBound > 0
        ? upperBound
        : Math.max(currentPrice, predictedPrice) * 1.015;

    const allVals = [...hist, currentPrice, predictedPrice, lo, hi];
    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const span = Math.max(1e-12, max - min);

    const w = 160;
    const h = 44;
    const padX = 4;
    const padY = 5;
    const splitX = 104;
    const endX = w - padX;
    const plotH = h - padY * 2;

    const toY = (v: number) => padY + (1 - (v - min) / span) * plotH;

    const histPts = hist.map((val, i) => {
      const x = padX + (i / Math.max(1, hist.length - 1)) * (splitX - padX);
      return { x, y: toY(val) };
    });
    // Anchor end of history at current spot
    const nowPt = { x: splitX, y: toY(currentPrice) };
    histPts[histPts.length - 1] = nowPt;

    const histPath = histPts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');

    const targetPt = { x: endX, y: toY(predictedPrice) };
    const hiY = toY(hi);
    const loY = toY(lo);

    const conePath = `M${nowPt.x.toFixed(1)},${nowPt.y.toFixed(1)} L${endX.toFixed(1)},${hiY.toFixed(1)} L${endX.toFixed(1)},${loY.toFixed(1)} Z`;
    const forecastLine = `M${nowPt.x.toFixed(1)},${nowPt.y.toFixed(1)} L${targetPt.x.toFixed(1)},${targetPt.y.toFixed(1)}`;
    const spotRuleY = nowPt.y;

    return {
      w,
      h,
      splitX,
      nowPt,
      targetPt,
      histPath,
      conePath,
      forecastLine,
      spotRuleY,
    };
  }, [currentPrice, predictedPrice, lowerBound, upperBound, sparkline24h, isBullish]);

  const accent = isBullish ? '#10B981' : '#F43F5E';
  const histStroke = '#38BDF8';

  return (
    <div
      className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#070B12]/70 px-2.5 py-1.5"
      title={`${symbol} Spot-to-24H ML Forecast Cone · Now ${formatPrice(currentPrice)} -> Target ${formatPrice(predictedPrice)}`}
    >
      <svg
        viewBox={`0 0 ${geometry.w} ${geometry.h}`}
        className="w-full h-11 overflow-visible"
        role="img"
        aria-label={`${symbol} 24-hour trajectory and ensemble forecast cone`}
      >
        <defs>
          <linearGradient id={`cone-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={accent} stopOpacity="0.08" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.26" />
          </linearGradient>
        </defs>

        {/* Horizontal spot price reference */}
        <line
          x1="4"
          y1={geometry.spotRuleY}
          x2={geometry.w - 4}
          y2={geometry.spotRuleY}
          stroke="rgba(148,163,184,0.22)"
          strokeWidth="0.9"
          strokeDasharray="2 3"
        />

        {/* Now marker divider */}
        <line
          x1={geometry.splitX}
          y1="3"
          x2={geometry.splitX}
          y2={geometry.h - 3}
          stroke="rgba(148,163,184,0.2)"
          strokeWidth="0.9"
          strokeDasharray="2 2"
        />

        {/* Historical / Recent Spot line */}
        <path
          d={geometry.histPath}
          fill="none"
          stroke={histStroke}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 24H Uncertainty Cone */}
        <path d={geometry.conePath} fill={`url(#cone-${uid})`} />

        {/* Projected Forecast Trajectory */}
        <path
          d={geometry.forecastLine}
          fill="none"
          stroke={accent}
          strokeWidth="1.6"
          strokeDasharray="3 2"
          strokeLinecap="round"
        />

        {/* Spot Anchor & 24H Target Nodes */}
        <circle cx={geometry.nowPt.x} cy={geometry.nowPt.y} r="2.3" fill={histStroke} />
        <circle cx={geometry.targetPt.x} cy={geometry.targetPt.y} r="2.6" fill={accent} />
      </svg>
      <div className="shrink-0 text-right font-mono tabular-nums text-[10px] leading-tight">
        <div className="text-slate-500 dark:text-slate-400">24H Target</div>
        <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
          {formatPrice(predictedPrice)}
        </div>
      </div>
    </div>
  );
}

interface TradeTrajectoryRulerProps {
  direction: 'long' | 'short';
  currentPrice: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2?: number | null;
  compact?: boolean;
}

export function TradeTrajectoryRuler({
  direction,
  currentPrice,
  entryPrice,
  stopLoss,
  takeProfit1,
  takeProfit2,
  compact = false,
}: TradeTrajectoryRulerProps) {
  const layout = useMemo(() => {
    const levels = [
      stopLoss,
      entryPrice,
      currentPrice,
      takeProfit1,
      ...(typeof takeProfit2 === 'number' && Number.isFinite(takeProfit2) && takeProfit2 > 0
        ? [takeProfit2]
        : []),
    ].filter((v) => Number.isFinite(v) && v > 0);

    if (levels.length < 3) return null;

    const min = Math.min(...levels);
    const max = Math.max(...levels);
    const span = Math.max(1e-12, max - min);

    const toPct = (price: number) => {
      const raw = ((price - min) / span) * 100;
      const directed = direction === 'long' ? raw : 100 - raw;
      return Math.max(2, Math.min(98, directed));
    };

    const slPos = toPct(stopLoss);
    const entryPos = toPct(entryPrice);
    const spotPos = toPct(currentPrice);
    const tp1Pos = toPct(takeProfit1);
    const tp2Pos =
      typeof takeProfit2 === 'number' && Number.isFinite(takeProfit2) && takeProfit2 > 0
        ? toPct(takeProfit2)
        : tp1Pos;

    return { slPos, entryPos, spotPos, tp1Pos, tp2Pos };
  }, [direction, currentPrice, entryPrice, stopLoss, takeProfit1, takeProfit2]);

  if (!layout) return null;

  const riskStart = Math.min(layout.slPos, layout.entryPos);
  const riskWidth = Math.max(1, Math.abs(layout.entryPos - layout.slPos));
  const rewardStart = Math.min(layout.entryPos, layout.tp2Pos);
  const rewardWidth = Math.max(1, Math.abs(layout.tp2Pos - layout.entryPos));

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      {!compact && (
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span className="text-rose-500 dark:text-rose-400">SL {formatPrice(stopLoss)}</span>
          <span className="text-sky-600 dark:text-sky-300">Spot {formatPrice(currentPrice)}</span>
          <span className="text-emerald-600 dark:text-emerald-400">
            Target {formatPrice(takeProfit2 && takeProfit2 > 0 ? takeProfit2 : takeProfit1)}
          </span>
        </div>
      )}
      <div
        className="relative h-2 w-full rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-visible"
        title={`Risk/Reward Map · SL ${formatPrice(stopLoss)} | Entry ${formatPrice(entryPrice)} | Spot ${formatPrice(currentPrice)} | TP1 ${formatPrice(takeProfit1)}${takeProfit2 ? ` | TP2 ${formatPrice(takeProfit2)}` : ''}`}
      >
        {/* Risk zone (SL <-> Entry) */}
        <div
          className="absolute top-0 bottom-0 rounded-l-full bg-rose-500/35"
          style={{ left: `${riskStart}%`, width: `${riskWidth}%` }}
        />
        {/* Reward zone (Entry <-> TP2) */}
        <div
          className="absolute top-0 bottom-0 rounded-r-full bg-emerald-500/35"
          style={{ left: `${rewardStart}%`, width: `${rewardWidth}%` }}
        />
        {/* SL marker */}
        <span
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-3 rounded-sm bg-rose-500"
          style={{ left: `${layout.slPos}%` }}
        />
        {/* Entry marker */}
        <span
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-3 rounded-sm bg-amber-400"
          style={{ left: `${layout.entryPos}%` }}
        />
        {/* TP1 marker */}
        <span
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-3 rounded-sm bg-emerald-400"
          style={{ left: `${layout.tp1Pos}%` }}
        />
        {/* Live Spot needle */}
        <span
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-sky-400 ring-2 ring-white dark:ring-[#070B12]"
          style={{ left: `${layout.spotPos}%` }}
        />
      </div>
    </div>
  );
}
