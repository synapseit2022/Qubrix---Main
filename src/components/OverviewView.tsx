import React, { useMemo } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Compass,
  Flame,
  Layers,
  Radar,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { AlphaMarketOverview, AlphaTokenRecord, CoinSummaryQuant, GlobalMarketOverview } from '../types/quant.ts';
import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  formatTimestamp,
  getSignalStyles,
} from '../utils/format.ts';
import { getDisplaySignal, isShortSignalLabel } from '../utils/signalMode.ts';
import { CatalystCalendarBanner } from './CatalystCalendarBanner.tsx';
import { LivePriceValue } from './LivePriceValue.tsx';
import { ForecastConeSparkline } from './TradeTrajectoryRuler.tsx';
import { MarketHeatmapAndCompare } from './MarketHeatmapAndCompare.tsx';
import { LuxuryIntelShowcaseDeck } from './LuxuryIntelShowcaseDeck.tsx';

interface OverviewViewProps {
  overview: GlobalMarketOverview | null;
  summaries: CoinSummaryQuant[];
  alphaOverview?: AlphaMarketOverview | null;
  alphaLoading?: boolean;
  loading: boolean;
  longOnlyMode?: boolean;
  onSelectCoin: (symbol: string) => void;
  onNavigate: (
    tab:
      | 'explorer'
      | 'alpha_explorer'
      | 'alpha_predictor'
      | 'alpha_radar'
      | 'alpha_accuracy'
      | 'scanner'
      | 'bullbear'
      | 'coin'
      | 'predictions'
      | 'settings'
      | 'onchain'
  ) => void;
  onRefresh?: () => void;
  onOpenAlphaExplorer?: () => void;
  onPredictAlpha?: (token: AlphaTokenRecord) => void;
}

function FearGreedGauge({ value, label }: { value: number | null | undefined; label: string }) {
  const score =
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
  const radius = 50;
  const cx = 68;
  const cy = 62;
  const circumference = Math.PI * radius;
  const dashOffset = score !== null ? circumference - (score / 100) * circumference : circumference;
  const arcColor =
    score === null
      ? '#64748B'
      : score >= 65
        ? '#10B981'
        : score >= 45
          ? '#3B82F6'
          : score >= 28
            ? '#F59E0B'
            : '#F43F5E';

  const ticks = [0, 25, 50, 75, 100];

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-44 h-24 flex items-end justify-center">
        <svg viewBox="0 0 136 78" className="w-full h-full overflow-visible" aria-hidden="true">
          {/* Background Track */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            className="stroke-slate-200 dark:stroke-slate-400/20"
            strokeWidth="10"
            strokeLinecap="round"
          />
          {/* Subtle 0-100 Scale Tick Markers */}
          {ticks.map((t) => {
            const angle = Math.PI * (1 - t / 100);
            const innerR = radius + 8;
            const outerR = radius + 12;
            const labelR = radius + 18;
            const x1 = cx + innerR * Math.cos(angle);
            const y1 = cy - innerR * Math.sin(angle);
            const x2 = cx + outerR * Math.cos(angle);
            const y2 = cy - outerR * Math.sin(angle);
            const lx = cx + labelR * Math.cos(angle);
            const ly = cy - labelR * Math.sin(angle);
            return (
              <g key={t}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  className="stroke-slate-300 dark:stroke-slate-600"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
                {(t === 0 || t === 50 || t === 100) && (
                  <text
                    x={lx}
                    y={ly + (t === 50 ? 2 : 3)}
                    textAnchor={t === 0 ? 'end' : t === 100 ? 'start' : 'middle'}
                    className="fill-[#64748B] dark:fill-[#94A3B8] font-mono tabular-nums"
                    fontSize="8.5"
                  >
                    {t}
                  </text>
                )}
              </g>
            );
          })}
          {/* Active Value Arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={arcColor}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        </svg>
        <div className="absolute bottom-1 text-center">
          <div className="font-mono tabular-nums text-3xl font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-none">
            {score ?? '—'}
          </div>
        </div>
      </div>
      <div
        className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium"
        style={{
          color: arcColor,
          backgroundColor: `${arcColor}14`,
        }}
      >
        {label}
      </div>
    </div>
  );
}

export const OverviewView = React.memo(function OverviewView({
  overview,
  summaries,
  alphaOverview = null,
  alphaLoading = false,
  loading,
  longOnlyMode = false,
  onSelectCoin,
  onNavigate,
  onRefresh,
  onOpenAlphaExplorer,
  onPredictAlpha,
}: OverviewViewProps) {
  const analytics = useMemo(() => {
    const sortedByChangeDesc = [...summaries].sort((a, b) => b.asset.change24hPct - a.asset.change24hPct);
    const sortedByChangeAsc = [...summaries].sort((a, b) => a.asset.change24hPct - b.asset.change24hPct);
    const highestVolume = [...summaries].sort((a, b) => b.asset.volume24h - a.asset.volume24h).slice(0, 6);

    const strongestForecasts = [...summaries]
      .filter((s) => {
        if (s.forecast24h === null) return false;
        if (longOnlyMode) {
          return (
            !isShortSignalLabel(s.signal.label) &&
            s.signal.score > 0 &&
            s.forecast24h.expectedChangePct >= 0
          );
        }
        return true;
      })
      .sort((a, b) =>
        longOnlyMode
          ? b.signal.score - a.signal.score
          : Math.abs(b.signal.score) - Math.abs(a.signal.score)
      )
      .slice(0, 6);

    let strongBuy = 0;
    let buy = 0;
    let neutral = 0;
    let sell = 0;
    let strongSell = 0;
    let advancing24h = 0;
    let rsiSum = 0;
    let rsiCount = 0;

    for (const s of summaries) {
      if (s.asset.change24hPct > 0) advancing24h += 1;
      if (typeof s.rsi14 === 'number' && Number.isFinite(s.rsi14)) {
        rsiSum += s.rsi14;
        rsiCount += 1;
      }
      const eff = getDisplaySignal(s.signal, longOnlyMode);
      if (eff.displayLabel === 'Strong Buy') strongBuy += 1;
      else if (eff.displayLabel === 'Buy') buy += 1;
      else if (eff.displayLabel === 'Sell') sell += 1;
      else if (eff.displayLabel === 'Strong Sell') strongSell += 1;
      else neutral += 1;
    }

    const squeezePicks = [...summaries]
      .filter((s) => s.scannerFlags.includes('TTM Volatility Squeeze'))
      .filter((s) => !longOnlyMode || !isShortSignalLabel(s.signal.label))
      .sort((a, b) => Math.abs(b.signal.score) - Math.abs(a.signal.score))
      .slice(0, 4);

    const institutionalPicks = [...summaries]
      .filter(
        (s) =>
          s.scannerFlags.includes('High Institutional Buying Pressure') ||
          s.scannerFlags.includes('Bullish Structure Breakout') ||
          s.scannerFlags.includes('Volume Breakout')
      )
      .filter((s) => !longOnlyMode || !isShortSignalLabel(s.signal.label))
      .sort((a, b) => b.signal.score - a.signal.score)
      .slice(0, 4);

    const mtfActionablePicks = [...summaries]
      .filter((s) => {
        const cp = s.consensusPlan;
        if (!cp) return false;
        if (cp.action === 'LONG') return true;
        if (!longOnlyMode && cp.action === 'SHORT') return true;
        return false;
      })
      .sort(
        (a, b) =>
          (b.consensusPlan?.confidencePct ?? 0) - (a.consensusPlan?.confidencePct ?? 0) ||
          Math.abs(b.signal.score) - Math.abs(a.signal.score)
      )
      .slice(0, 4);

    const meanRsi = rsiCount > 0 ? rsiSum / rsiCount : null;
    const advancingPct = summaries.length > 0 ? Math.round((advancing24h / summaries.length) * 100) : 0;

    return {
      topGainers: sortedByChangeDesc.slice(0, 6),
      topLosers: sortedByChangeAsc.slice(0, 6),
      highestVolume,
      strongestForecasts,
      signalCounts: { strongBuy, buy, neutral, sell, strongSell },
      squeezePicks,
      institutionalPicks,
      mtfActionablePicks,
      meanRsi,
      advancing24h,
      advancingPct,
    };
  }, [summaries, longOnlyMode]);

  if (loading && !overview) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8 h-52 rounded-xl qb-panel" />
          <div className="xl:col-span-4 h-52 rounded-xl qb-panel" />
        </div>
        <div className="h-36 rounded-xl qb-panel" />
        <div className="h-72 rounded-xl qb-panel" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="h-72 rounded-xl qb-panel" />
          <div className="h-72 rounded-xl qb-panel" />
          <div className="h-72 rounded-xl qb-panel" />
        </div>
      </div>
    );
  }

  const total = Math.max(1, overview?.trackedCoinsCount ?? summaries.length);
  const bullPct = Math.round(((overview?.bullishCoinsCount ?? 0) / total) * 100);
  const neutPct = Math.round(((overview?.neutralCoinsCount ?? 0) / total) * 100);
  const bearPct = Math.max(0, 100 - bullPct - neutPct);
  const btcDom = overview?.btcDominancePct ?? 0;
  const ethDom = overview?.ethDominancePct ?? 0;
  const altDom = Math.max(0, Number((100 - btcDom - ethDom).toFixed(1)));
  const trackedSymbolSet = new Set(summaries.map((s) => s.asset.symbol));
  const featuredAlphaTokens = (() => {
    if (!alphaOverview || alphaOverview.tokens.length === 0) return [];
    const binanceTop = alphaOverview.tokens.filter((t) => t.venue === 'Binance Alpha').slice(0, 3);
    const bybitTop = alphaOverview.tokens.filter((t) => t.venue === 'Bybit Alpha').slice(0, 3);
    return [...binanceTop, ...bybitTop].slice(0, 6);
  })();

  const regimeBadgeClass =
    overview?.overallSentiment === 'Bullish'
      ? 'qb-badge-bull'
      : overview?.overallSentiment === 'Bearish'
        ? 'qb-badge-bear'
        : 'qb-badge-neutral';

  const maxAbsGainer = Math.max(1, ...analytics.topGainers.map((s) => Math.abs(s.asset.change24hPct)));
  const maxAbsLoser = Math.max(1, ...analytics.topLosers.map((s) => Math.abs(s.asset.change24hPct)));
  const maxVol = Math.max(1, ...analytics.highestVolume.map((s) => s.asset.volume24h));

  const sigTotal = Math.max(1, summaries.length);
  const sbPct = (analytics.signalCounts.strongBuy / sigTotal) * 100;
  const bPct = (analytics.signalCounts.buy / sigTotal) * 100;
  const nPct = (analytics.signalCounts.neutral / sigTotal) * 100;
  const sPct = (analytics.signalCounts.sell / sigTotal) * 100;
  const ssPct = (analytics.signalCounts.strongSell / sigTotal) * 100;

  const regimeNarrative = (() => {
    if (summaries.length === 0) return 'Synchronizing Binance + Bybit spot liquidity feeds...';
    const fgiText = overview?.fearGreedIndex
      ? `sentiment at ${overview.fearGreedIndex.value}/100 (${overview.fearGreedIndex.classification})`
      : 'live breadth telemetry';
    const sqText =
      analytics.squeezePicks.length > 0
        ? `${analytics.squeezePicks.length} coiled volatility squeezes detected`
        : 'balanced volatility compression';
    return `${analytics.advancingPct}% of tracked pairs advancing over 24H · BTC captures ${btcDom}% of flow · ${fgiText} · ${sqText}.`;
  })();

  return (
    <div className="space-y-6">
      <CatalystCalendarBanner compact scope="ALL" />

      {/* Asymmetric Focal Macro Hero Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 8-col Macro & Market Breadth Hero */}
        <section
          data-tour="overview-hero"
          className="xl:col-span-8 rounded-2xl qb-luxury-panel qb-royal-frame p-5 sm:p-6 flex flex-col justify-between gap-5 overflow-hidden"
        >
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0 flex-1">
              {/* Header row with compact soft-tinted Regime pill beside title */}
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Binance + Bybit 24H Exchange Volume
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold leading-tight ${regimeBadgeClass}`}
                >
                  {overview?.overallSentiment ?? 'Neutral'} Regime
                </span>
              </div>

              <div className="mt-2 font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                {formatCompactUsd(overview?.totalVolume24hUsd)}
              </div>

              <p className="mt-2 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed max-w-2xl">
                {regimeNarrative}
              </p>

              <div className="mt-2.5 text-[11px] text-[#64748B] dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span>Binance + Bybit Spot</span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span>{overview?.trackedCoinsCount ?? summaries.length} Active Assets</span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span>
                  Universe RSI Mean{' '}
                  <strong className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {analytics.meanRsi !== null ? analytics.meanRsi.toFixed(1) : '—'}
                  </strong>
                </span>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                <span>Synced {formatTimestamp(overview?.lastUpdated)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() => onNavigate('onchain')}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.16] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
              >
                Whale &amp; On-Chain
              </button>
              <button
                onClick={() => onNavigate('bullbear')}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.16] bg-[#F8FAFC] dark:bg-white/[0.03] text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
              >
                {longOnlyMode ? 'Long Radar' : 'Bull / Bear Radar'}
              </button>
              <button
                onClick={() => onNavigate('scanner')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg qb-btn-primary whitespace-nowrap shrink-0"
              >
                Open Scanner
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Hairline-divided Dominance & Breadth Bars */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-[#E2E8F0] dark:border-slate-400/[0.14]">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Market Breadth</span>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    {overview?.bullishCoinsCount ?? 0} Bull
                  </span>
                  <span className="text-[#64748B] dark:text-slate-400 font-medium">
                    {overview?.neutralCoinsCount ?? 0} Neut
                  </span>
                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                    {overview?.bearishCoinsCount ?? 0} Bear
                  </span>
                </div>
              </div>
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                <span>{bullPct}% Bullish</span>
                <span>{neutPct}% Neutral</span>
                <span>{bearPct}% Bearish</span>
              </div>
              {/* Thin stacked horizontal breadth bar directly beneath Market Breadth percentages */}
              <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-slate-400/[0.14] flex">
                <div style={{ width: `${bullPct}%` }} className="bg-[#10B981] transition-all duration-500" />
                <div style={{ width: `${neutPct}%` }} className="bg-[#94A3B8] transition-all duration-500" />
                <div style={{ width: `${bearPct}%` }} className="bg-[#F43F5E] transition-all duration-500" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Capital Dominance</span>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                  <span className="text-[#2563EB] dark:text-[#60A5FA] font-medium">BTC {btcDom}%</span>
                  <span className="text-indigo-600 dark:text-indigo-400 font-medium">ETH {ethDom}%</span>
                  <span className="text-[#64748B] dark:text-[#94A3B8] font-medium">Alts {altDom}%</span>
                </div>
              </div>
              <div className="flex justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                <span>Binance &amp; Bybit spot flow weighting</span>
                <span className="font-mono tabular-nums text-[#0F172A] dark:text-[#F8FAFC] font-medium">
                  {analytics.advancing24h}/{summaries.length} Green (24H)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-slate-400/[0.14] flex">
                <div style={{ width: `${btcDom}%` }} className="bg-[#2563EB] transition-all duration-500" />
                <div style={{ width: `${ethDom}%` }} className="bg-indigo-400 transition-all duration-500" />
                <div style={{ width: `${altDom}%` }} className="bg-slate-400 dark:bg-slate-600 transition-all duration-500" />
              </div>
            </div>
          </div>
        </section>

        {/* Right 4-col Fear & Greed Radial Gauge */}
        <section className="xl:col-span-4 rounded-2xl qb-panel qb-royal-frame p-5 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Fear &amp; Greed Index
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                Macro sentiment barometer
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              0–100 Scale
            </span>
          </div>

          <div className="py-1 flex items-center justify-center">
            <FearGreedGauge
              value={overview?.fearGreedIndex?.value}
              label={overview?.fearGreedIndex?.classification ?? 'Unavailable'}
            />
          </div>

          <div className="grid grid-cols-2 divide-x divide-[#E2E8F0] dark:divide-slate-400/[0.14] pt-3 border-t border-[#E2E8F0] dark:border-slate-400/[0.14] text-xs">
            <div className="pr-3">
              <div className="text-[#64748B] dark:text-[#94A3B8]">Global 24H Flow</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">
                {formatCompactUsd(overview?.totalVolume24hUsd)}
              </div>
            </div>
            <div className="pl-3">
              <div className="text-[#64748B] dark:text-[#94A3B8]">MTF Ready Setups</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#2563EB] dark:text-[#60A5FA] mt-0.5">
                {analytics.mtfActionablePicks.length > 0
                  ? `${analytics.mtfActionablePicks.length}+ High Conf`
                  : `${overview?.trackedCoinsCount ?? 0} Assets`}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Live Signal Spectrum & Quantitative Setup Spotlight Bento */}
      {summaries.length > 0 && (
        <section className="rounded-2xl qb-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-400/[0.14] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Radar className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  Universe Signal Distribution &amp; Tactical Spotlights
                </h2>
              </div>
              {/* Crisp Segmented Counter Pills */}
              <div
                className="inline-flex flex-wrap items-center rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.14] bg-[#F8FAFC] dark:bg-[#0E1420] divide-x divide-[#E2E8F0] dark:divide-slate-400/[0.14] overflow-hidden text-[11px] font-mono tabular-nums"
                role="group"
                aria-label="Signal distribution counts"
              >
                <span className="px-2.5 py-1 inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                  <span>Strong Buy</span>
                  <strong className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{analytics.signalCounts.strongBuy}</strong>
                </span>
                <span className="px-2.5 py-1 inline-flex items-center gap-1.5 text-emerald-700/85 dark:text-emerald-300/85">
                  <span>Buy</span>
                  <strong className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{analytics.signalCounts.buy}</strong>
                </span>
                <span className="px-2.5 py-1 inline-flex items-center gap-1.5 text-[#475569] dark:text-[#94A3B8]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#94A3B8]" />
                  <span>Neutral</span>
                  <strong className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{analytics.signalCounts.neutral}</strong>
                </span>
                {!longOnlyMode && (
                  <>
                    <span className="px-2.5 py-1 inline-flex items-center gap-1.5 text-rose-600/85 dark:text-rose-300/85">
                      <span>Sell</span>
                      <strong className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{analytics.signalCounts.sell}</strong>
                    </span>
                    <span className="px-2.5 py-1 inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F43F5E]" />
                      <span>Strong Sell</span>
                      <strong className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{analytics.signalCounts.strongSell}</strong>
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-slate-400/[0.14] flex">
              <div style={{ width: `${sbPct}%` }} className="bg-[#10B981] transition-all duration-500" />
              <div style={{ width: `${bPct}%` }} className="bg-emerald-400/70 transition-all duration-500" />
              <div style={{ width: `${nPct}%` }} className="bg-[#94A3B8] transition-all duration-500" />
              {!longOnlyMode && (
                <>
                  <div style={{ width: `${sPct}%` }} className="bg-rose-400/70 transition-all duration-500" />
                  <div style={{ width: `${ssPct}%` }} className="bg-[#F43F5E] transition-all duration-500" />
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.07]">
            {/* Spotlight 1: Coiled Volatility Squeezes */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                  Coiled Volatility Squeezes (TTM)
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('scanner')}
                  className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Scan All
                </button>
              </div>
              {analytics.squeezePicks.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  No extreme Bollinger/Keltner compression coils right now.
                </div>
              ) : (
                <div className="space-y-1">
                  {analytics.squeezePicks.map((item) => (
                    <button
                      key={item.asset.symbol}
                      type="button"
                      onClick={() => onSelectCoin(item.asset.symbol)}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.04] flex items-center justify-between gap-2 text-xs transition-colors text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                          {item.asset.symbol}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          Score {item.signal.score > 0 ? '+' : ''}
                          {item.signal.score}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                        <LivePriceValue
                          price={item.asset.currentPrice}
                          className="text-slate-800 dark:text-slate-200 text-[11px]"
                        />
                        <span
                          className={`text-[11px] font-medium ${
                            item.asset.change24hPct >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatPct(item.asset.change24hPct, 1)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Spotlight 2: Institutional Flow & Structure Breakouts */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Institutional Flow &amp; Breakouts
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('onchain')}
                  className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Order Flow
                </button>
              </div>
              {analytics.institutionalPicks.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  Monitoring L2 order book &amp; volume breakout anomalies.
                </div>
              ) : (
                <div className="space-y-1">
                  {analytics.institutionalPicks.map((item) => (
                    <button
                      key={item.asset.symbol}
                      type="button"
                      onClick={() => onSelectCoin(item.asset.symbol)}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.04] flex items-center justify-between gap-2 text-xs transition-colors text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                          {item.asset.symbol}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.scannerFlags[0] || item.trend}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                        <span className="text-[11px] text-sky-700 dark:text-sky-300">
                          {formatCompactUsd(item.asset.volume24h)}
                        </span>
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          +{item.signal.score}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Spotlight 3: Actionable MTF Trade Setups */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Actionable MTF Trade Plans
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('bullbear')}
                  className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Open Radar
                </button>
              </div>
              {analytics.mtfActionablePicks.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  Inspect any coin or open Bull/Bear Radar for Full 6-TF plans.
                </div>
              ) : (
                <div className="space-y-1">
                  {analytics.mtfActionablePicks.map((item) => {
                    const cp = item.consensusPlan!;
                    const isLong = cp.action === 'LONG';
                    return (
                      <button
                        key={item.asset.symbol}
                        type="button"
                        onClick={() => onSelectCoin(item.asset.symbol)}
                        className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.04] flex items-center justify-between gap-2 text-xs transition-colors text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                            {item.asset.symbol}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              isLong
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {cp.action} · {cp.alignedTimeframes}/{cp.totalTimeframes} TF
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                          TP1 {formatPrice(cp.takeProfit1)} · {cp.riskReward1}:1
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Interactive Market Heat Mosaic + Head-to-Head Quant Duel */}
      <div className="qb-below-fold">
        <MarketHeatmapAndCompare
          summaries={summaries}
          longOnlyMode={longOnlyMode}
          onSelectCoin={onSelectCoin}
        />
      </div>

      {/* Interactive Liquidity Clocks, Universe RSI Histogram & Setup Payoff Simulator */}
      <div className="qb-below-fold">
        <LuxuryIntelShowcaseDeck
          summaries={summaries}
          longOnlyMode={longOnlyMode}
          onSelectCoin={onSelectCoin}
          onNavigateExplorer={() => onNavigate('explorer')}
        />
      </div>

      {/* Strongest Quantitative & AI Forecast Signals Matrix with 24H Forecast Cone */}
      <section className="rounded-xl qb-panel overflow-hidden qb-below-fold">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {longOnlyMode
                  ? 'Strongest Long Quantitative & AI Forecast Signals'
                  : 'Strongest Quantitative & AI Forecast Signals'}
              </h2>
              {longOnlyMode && (
                <button
                  onClick={() => onNavigate('settings')}
                  className="px-2 py-0.5 text-[11px] font-mono rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                >
                  Longs Only · Shorts OFF
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {longOnlyMode
                ? 'Bullish directional setups with visual 24H Ensemble ML forecast cones and confidence bands'
                : 'Composite deterministic scoring (-100 to +100) paired with 24H Ensemble ML forecast cones'}
            </p>
          </div>
          <button
            onClick={() => onNavigate('explorer')}
            className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-500 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            Full Universe <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {!loading && summaries.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Live crypto tickers are currently syncing or upstream exchange feeds timed out.
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click Refresh Market Feed to pull Binance and Bybit live spot market data.
            </p>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-500/35 bg-sky-500/15 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/25 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh Market Feed
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-slate-200 dark:bg-white/[0.06]">
            {analytics.strongestForecasts.map((item, idx) => {
              const dispSig = getDisplaySignal(item.signal, longOnlyMode);
              const sigStyle = getSignalStyles(dispSig.label);
              const f24 = item.forecast24h!;
              const isPos = f24.expectedChangePct >= 0;
              const magPct = Math.min(100, Math.abs(dispSig.score));
              const cp = item.consensusPlan;
              return (
                <button
                  key={item.asset.symbol}
                  onClick={() => onSelectCoin(item.asset.symbol)}
                  style={{ '--stagger-idx': idx } as React.CSSProperties}
                  className="qb-stagger-item group p-5 bg-white dark:bg-[#121826] hover:bg-[#F8FAFC] dark:hover:bg-[#161E30] text-left transition-colors flex flex-col justify-between gap-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {item.asset.image ? (
                        <img
                          src={item.asset.image}
                          alt={item.asset.symbol}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/[0.04] shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-xs font-mono text-slate-700 dark:text-slate-200 shrink-0">
                          {item.asset.symbol.slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-50 group-hover:text-sky-600 dark:group-hover:text-sky-300 transition-colors">
                            {item.asset.symbol}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.asset.name}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2">
                          <LivePriceValue
                            price={item.asset.currentPrice}
                            className="text-base font-semibold text-slate-900 dark:text-slate-100"
                          />
                          <span
                            className={`font-mono tabular-nums text-[11px] font-medium ${
                              item.asset.change24hPct >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatPct(item.asset.change24hPct, 1)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className={`text-xs font-semibold ${sigStyle.text}`}>
                        {item.signal.label}
                      </div>
                      <div className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Score {item.signal.score > 0 ? '+' : ''}
                        {item.signal.score}
                      </div>
                    </div>
                  </div>

                  {/* Visual Spot Trajectory + 24H Ensemble Forecast Cone */}
                  <ForecastConeSparkline
                    symbol={item.asset.symbol}
                    currentPrice={item.asset.currentPrice}
                    predictedPrice={f24.predictedPrice}
                    lowerBound={f24.lowerBound}
                    upperBound={f24.upperBound}
                    sparkline24h={item.asset.sparkline24h}
                    isBullish={isPos}
                  />

                  {/* Unboxed Metadata Telemetry Row + Signal Strength Track */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        RSI {item.rsi14 !== null ? item.rsi14.toFixed(1) : '—'}
                        {item.signal.regime ? ` · ${item.signal.regime}` : ''}
                      </span>
                      {cp && !(longOnlyMode && cp.action === 'SHORT') ? (
                        <span className="text-sky-700 dark:text-sky-300 shrink-0">
                          {cp.action} · {cp.riskReward1}:1 R:R
                        </span>
                      ) : (
                        <span className="shrink-0">{formatCompactUsd(item.asset.volume24h)} Vol</span>
                      )}
                    </div>
                    <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        style={{ width: `${magPct}%` }}
                        className={`h-full rounded-full ${
                          item.signal.score >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-200 dark:border-white/[0.06] text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">24H Forecast</div>
                      <div
                        className={`font-mono tabular-nums font-semibold mt-0.5 ${
                          isPos
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(f24.expectedChangePct)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Bull / Bear</div>
                      <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                        {f24.bullishProb}% / {f24.bearishProb}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-500 dark:text-slate-400">Confidence</div>
                      <div className="font-mono tabular-nums text-sky-700 dark:text-sky-300 font-medium mt-0.5">
                        {f24.confidence}%
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Binance Alpha & Bybit Alpha Pulse */}
      {(featuredAlphaTokens.length > 0 || alphaLoading) && (
        <section className="rounded-xl qb-panel overflow-hidden qb-below-fold">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  Binance Alpha &amp; Bybit Alpha Pulse
                </h2>
                {alphaOverview && (
                  <span className="text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-300">
                    · {alphaOverview.binanceAlphaCount} Binance Alpha · {alphaOverview.bybitAlphaCount} Bybit Alpha
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live emerging Web3 &amp; Innovation zone tokens across Binance Alpha chains and Bybit Innovation/Pioneer pairs
                {alphaOverview?.chainBreakdown?.length
                  ? ` · Chains: ${alphaOverview.chainBreakdown
                      .slice(0, 4)
                      .map((c) => c.chain)
                      .join(', ')}`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('alpha_predictor')}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.16] bg-[#F8FAFC] dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Compass className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Alpha Predictor</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('alpha_radar')}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.16] bg-[#F8FAFC] dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Flame className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Alpha Long Radar</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('alpha_accuracy')}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.16] bg-[#F8FAFC] dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Alpha Goal Accuracy</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenAlphaExplorer ? onOpenAlphaExplorer() : onNavigate('alpha_explorer')
                }
                className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                Explore Alpha Feed <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {alphaOverview?.chainBreakdown && alphaOverview.chainBreakdown.length > 0 && (
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#080C14]/70 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                <span className="text-slate-500 dark:text-slate-400 font-sans">Chain Footprint:</span>
                {alphaOverview.chainBreakdown.slice(0, 5).map((cb, idx) => (
                  <span key={cb.chain} className="inline-flex items-center gap-1">
                    {idx > 0 && <span className="text-slate-300 dark:text-slate-700 mr-2">·</span>}
                    <strong className="text-slate-900 dark:text-slate-100">{cb.chain}</strong>
                    <span className="text-amber-700 dark:text-amber-300">{cb.count}</span>
                  </span>
                ))}
              </div>
              <div className="w-full sm:w-48 h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.07] overflow-hidden flex shrink-0">
                {(() => {
                  const totalChains = Math.max(
                    1,
                    alphaOverview.chainBreakdown.slice(0, 5).reduce((s, c) => s + c.count, 0)
                  );
                  const palette = [
                    'bg-amber-400',
                    'bg-sky-400',
                    'bg-indigo-400',
                    'bg-emerald-400',
                    'bg-slate-400',
                  ];
                  return alphaOverview.chainBreakdown.slice(0, 5).map((cb, i) => (
                    <div
                      key={cb.chain}
                      style={{ width: `${(cb.count / totalChains) * 100}%` }}
                      className={palette[i % palette.length]}
                      title={`${cb.chain}: ${cb.count} tokens`}
                    />
                  ));
                })()}
              </div>
            </div>
          )}

          {alphaLoading && featuredAlphaTokens.length === 0 ? (
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 rounded-lg bg-slate-100 dark:bg-white/[0.04]" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-slate-200 dark:bg-white/[0.06]">
              {featuredAlphaTokens.map((tok) => {
                const isUp = tok.change24hPct >= 0;
                const isBinance = tok.venue === 'Binance Alpha';
                const inMainUniverse = trackedSymbolSet.has(tok.symbol);
                return (
                  <button
                    key={tok.id}
                    type="button"
                    onClick={() =>
                      onPredictAlpha
                        ? onPredictAlpha(tok)
                        : inMainUniverse
                          ? onSelectCoin(tok.symbol)
                          : onOpenAlphaExplorer
                            ? onOpenAlphaExplorer()
                            : onNavigate('explorer')
                    }
                    className="group p-4 bg-white dark:bg-[#0B1019] hover:bg-slate-50 dark:hover:bg-[#0F1623] text-left transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {tok.iconUrl ? (
                          <img
                            src={tok.iconUrl}
                            alt={tok.symbol}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-md bg-slate-100 dark:bg-white/[0.05] shrink-0 object-cover"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center text-[11px] font-mono text-slate-700 dark:text-slate-200 shrink-0">
                            {tok.symbol.slice(0, 2)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-300">
                              {tok.symbol}
                            </span>
                            <span
                              className={`text-[11px] font-mono whitespace-nowrap ${
                                isBinance
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-sky-700 dark:text-sky-300'
                              }`}
                            >
                              {isBinance ? 'Binance Alpha' : 'Bybit Alpha'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {tok.name} · {tok.chainName}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {formatPrice(tok.price)}
                        </div>
                        <div
                          className={`text-xs font-medium ${
                            isUp
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatPct(tok.change24hPct)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.06] text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>Vol {formatCompactUsd(tok.volume24hUsd)}</span>
                      <div className="flex items-center gap-1.5">
                        {tok.hotTag && (
                          <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-300">
                            <Flame className="w-3 h-3" /> Hot
                          </span>
                        )}
                        {(tok.onlineTge || tok.bnExclusive) && (
                          <span className="text-indigo-600 dark:text-indigo-300">TGE</span>
                        )}
                        {tok.onlineAirdrop && (
                          <span className="text-emerald-600 dark:text-emerald-300">Airdrop</span>
                        )}
                        {(tok.innovationTag || tok.stTag) && (
                          <span className="text-sky-600 dark:text-sky-300">Innovation</span>
                        )}
                        {Boolean(tok.annUrl || tok.listingTime) && (
                          <span className="text-purple-600 dark:text-purple-300">New</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Three-Column Market Movers & Liquidity with Proportional Depth Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 qb-below-fold">
        {/* Top Gainers */}
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Top Gainers (24H)
              </h3>
            </div>
            <button
              onClick={() => onNavigate('explorer')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/[0.05]">
            {analytics.topGainers.map((s, idx) => {
              const barPct = Math.min(100, (Math.abs(s.asset.change24hPct) / maxAbsGainer) * 100);
              return (
                <button
                  key={s.asset.symbol}
                  onClick={() => onSelectCoin(s.asset.symbol)}
                  className="relative w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors text-left overflow-hidden"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 bg-emerald-500/[0.06] dark:bg-emerald-500/[0.07] transition-all duration-500"
                    style={{ width: `${barPct}%` }}
                  />
                  <div className="relative flex items-center gap-2.5 min-w-0">
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 w-4">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {s.asset.symbol}
                    </span>
                    <span className="text-xs text-slate-500 truncate">
                      {s.asset.primaryPair}
                    </span>
                  </div>
                  <div className="relative text-right font-mono tabular-nums shrink-0">
                    <LivePriceValue
                      price={s.asset.currentPrice}
                      className="text-xs text-slate-800 dark:text-slate-200 block"
                    />
                    <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {formatPct(s.asset.change24hPct)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Top Losers */}
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Top Losers (24H)
              </h3>
            </div>
            <button
              onClick={() => onNavigate('explorer')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/[0.05]">
            {analytics.topLosers.map((s, idx) => {
              const barPct = Math.min(100, (Math.abs(s.asset.change24hPct) / maxAbsLoser) * 100);
              return (
                <button
                  key={s.asset.symbol}
                  onClick={() => onSelectCoin(s.asset.symbol)}
                  className="relative w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors text-left overflow-hidden"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 bg-rose-500/[0.06] dark:bg-rose-500/[0.07] transition-all duration-500"
                    style={{ width: `${barPct}%` }}
                  />
                  <div className="relative flex items-center gap-2.5 min-w-0">
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 w-4">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {s.asset.symbol}
                    </span>
                    <span className="text-xs text-slate-500 truncate">
                      {s.asset.primaryPair}
                    </span>
                  </div>
                  <div className="relative text-right font-mono tabular-nums shrink-0">
                    <LivePriceValue
                      price={s.asset.currentPrice}
                      className="text-xs text-slate-800 dark:text-slate-200 block"
                    />
                    <div className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      {formatPct(s.asset.change24hPct)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Highest Volume */}
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Highest 24H Volume
              </h3>
            </div>
            <button
              onClick={() => onNavigate('explorer')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/[0.05]">
            {analytics.highestVolume.map((s, idx) => {
              const barPct = Math.min(100, (s.asset.volume24h / maxVol) * 100);
              return (
                <button
                  key={s.asset.symbol}
                  onClick={() => onSelectCoin(s.asset.symbol)}
                  className="relative w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors text-left overflow-hidden"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 bg-sky-500/[0.06] dark:bg-sky-500/[0.07] transition-all duration-500"
                    style={{ width: `${barPct}%` }}
                  />
                  <div className="relative flex items-center gap-2.5 min-w-0">
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 w-4">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {s.asset.symbol}
                    </span>
                    <span className="text-xs text-slate-500 truncate">
                      {s.asset.exchanges.slice(0, 3).join(' · ')}
                    </span>
                  </div>
                  <div className="relative text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs text-slate-800 dark:text-slate-200">
                      {formatCompactUsd(s.asset.volume24h)}
                    </div>
                    <div
                      className={`text-xs font-medium ${
                        s.asset.change24hPct >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatPct(s.asset.change24hPct)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Data Provider Freshness & Methodology Disclaimer */}
      <footer className="px-4 py-3.5 rounded-xl qb-panel flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="text-slate-800 dark:text-slate-200 font-medium inline-flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Feed Provenance
          </span>
          {overview?.providers &&
            Object.entries(overview.providers).map(([name, info]) => (
              <span key={name} className="font-mono tabular-nums">
                <span
                  className={
                    info.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  ·
                </span>{' '}
                {name}: {info.ok ? `${info.latencyMs}ms` : info.message ?? 'degraded'}
              </span>
            ))}
        </div>
        <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>Probabilistic quantitative estimates, not financial advice.</span>
        </div>
      </footer>
    </div>
  );
});
