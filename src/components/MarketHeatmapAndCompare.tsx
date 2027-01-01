import { memo, useMemo, useState } from 'react';
import { ArrowLeftRight, Flame, Grid3X3, Scale } from 'lucide-react';
import { CoinSummaryQuant } from '../types/quant.ts';
import { formatCompactUsd, formatPct, formatPrice, getSignalStyles } from '../utils/format.ts';
import { getDisplaySignal } from '../utils/signalMode.ts';
import { LivePriceValue } from './LivePriceValue.tsx';

interface MarketHeatmapAndCompareProps {
  summaries: CoinSummaryQuant[];
  longOnlyMode?: boolean;
  onSelectCoin: (symbol: string) => void;
}

type HeatMetric = 'change24h' | 'signalScore';

function getTileSurface(metric: HeatMetric, value: number): string {
  if (metric === 'change24h') {
    if (value >= 6) {
      return 'bg-emerald-500/30 border-emerald-400/50 text-emerald-950 dark:text-emerald-100';
    }
    if (value >= 2) {
      return 'bg-emerald-500/18 border-emerald-400/35 text-emerald-900 dark:text-emerald-100';
    }
    if (value > 0) {
      return 'bg-emerald-500/10 border-emerald-400/25 text-slate-900 dark:text-slate-100';
    }
    if (value <= -6) {
      return 'bg-rose-500/30 border-rose-400/50 text-rose-950 dark:text-rose-100';
    }
    if (value <= -2) {
      return 'bg-rose-500/18 border-rose-400/35 text-rose-900 dark:text-rose-100';
    }
    if (value < 0) {
      return 'bg-rose-500/10 border-rose-400/25 text-slate-900 dark:text-slate-100';
    }
    return 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-slate-200';
  }

  // Signal Score (-100 to +100)
  if (value >= 45) {
    return 'bg-emerald-500/28 border-emerald-400/45 text-emerald-950 dark:text-emerald-100';
  }
  if (value >= 18) {
    return 'bg-emerald-500/15 border-emerald-400/30 text-emerald-900 dark:text-emerald-100';
  }
  if (value <= -45) {
    return 'bg-rose-500/28 border-rose-400/45 text-rose-950 dark:text-rose-100';
  }
  if (value <= -18) {
    return 'bg-rose-500/15 border-rose-400/30 text-rose-900 dark:text-rose-100';
  }
  return 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-slate-200';
}

export const MarketHeatmapAndCompare = memo(function MarketHeatmapAndCompare({
  summaries,
  longOnlyMode = false,
  onSelectCoin,
}: MarketHeatmapAndCompareProps) {
  const [heatMetric, setHeatMetric] = useState<HeatMetric>('change24h');
  const [hoveredSym, setHoveredSym] = useState<string | null>(null);
  const [leftSym, setLeftSym] = useState('BTC');
  const [rightSym, setRightSym] = useState('ETH');

  const topHeatTiles = useMemo(
    () => [...summaries].sort((a, b) => b.asset.volume24h - a.asset.volume24h).slice(0, 24),
    [summaries]
  );

  const sortedOptions = useMemo(
    () => [...summaries].sort((a, b) => b.asset.volume24h - a.asset.volume24h).slice(0, 80),
    [summaries]
  );

  const bySymbol = useMemo(
    () => new Map(summaries.map((s) => [s.asset.symbol, s])),
    [summaries]
  );

  const activeTile = useMemo(() => {
    if (hoveredSym && bySymbol.has(hoveredSym)) return bySymbol.get(hoveredSym)!;
    return topHeatTiles[0] ?? null;
  }, [hoveredSym, bySymbol, topHeatTiles]);

  const leftCoin = bySymbol.get(leftSym) ?? topHeatTiles[0] ?? null;
  const rightCoin =
    bySymbol.get(rightSym) ??
    topHeatTiles.find((c) => c.asset.symbol !== leftCoin?.asset.symbol) ??
    topHeatTiles[1] ??
    null;

  if (summaries.length === 0) return null;

  const topGainerSym =
    [...summaries].sort((a, b) => b.asset.change24hPct - a.asset.change24hPct)[0]?.asset.symbol ??
    'SOL';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left 7-col: Interactive 24-Tile Market Heat Mosaic */}
      <section className="xl:col-span-7 rounded-xl qb-panel overflow-hidden flex flex-col justify-between">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2">
              <Grid3X3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Top 24 Liquidity Heat Mosaic
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Hover any block for live telemetry · Click to open full quantitative breakdown
            </p>
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] text-[11px]">
            <button
              type="button"
              onClick={() => setHeatMetric('change24h')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                heatMetric === 'change24h'
                  ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              24H Move %
            </button>
            <button
              type="button"
              onClick={() => setHeatMetric('signalScore')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                heatMetric === 'signalScore'
                  ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Quant Signal
            </button>
          </div>
        </div>

        <div className="p-4 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-1.5">
          {topHeatTiles.map((item, idx) => {
            const effSig = getDisplaySignal(item.signal, longOnlyMode);
            const val =
              heatMetric === 'change24h' ? item.asset.change24hPct : effSig.score;
            const tone = getTileSurface(heatMetric, val);
            const isSelected = activeTile?.asset.symbol === item.asset.symbol;
            return (
              <button
                key={item.asset.symbol}
                type="button"
                onMouseEnter={() => setHoveredSym(item.asset.symbol)}
                onFocus={() => setHoveredSym(item.asset.symbol)}
                onClick={() => onSelectCoin(item.asset.symbol)}
                style={{ '--stagger-idx': Math.min(idx, 12) } as React.CSSProperties}
                className={`qb-stagger-item qb-card-interactive p-2.5 rounded-lg border text-left transition-all ${tone} ${
                  isSelected ? 'ring-1 ring-sky-400/70' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display font-bold text-xs truncate">
                    {item.asset.symbol}
                  </span>
                  {item.scannerFlags.includes('TTM Volatility Squeeze') && (
                    <Flame className="w-3 h-3 text-amber-500 dark:text-amber-300 shrink-0" />
                  )}
                </div>
                <div className="mt-1 font-mono tabular-nums text-[11px] font-semibold">
                  {heatMetric === 'change24h'
                    ? formatPct(item.asset.change24hPct, 1)
                    : `${effSig.score > 0 ? '+' : ''}${effSig.score}`}
                </div>
                <div className="font-mono tabular-nums text-[10px] opacity-75 truncate">
                  {formatPrice(item.asset.currentPrice)}
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Hovered Tile Telemetry Footer */}
        {activeTile && (
          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-white/[0.07] bg-slate-50/90 dark:bg-[#080C14] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                {activeTile.asset.symbol}/USDT
              </span>
              <span className="text-slate-500 dark:text-slate-400 truncate font-sans">
                {activeTile.asset.name}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <LivePriceValue
                price={activeTile.asset.currentPrice}
                className="text-slate-900 dark:text-slate-100 font-semibold"
              />
              <span className="text-slate-400 dark:text-slate-600">·</span>
              <span className="text-slate-600 dark:text-slate-300">
                Vol {formatCompactUsd(activeTile.asset.volume24h)}
              </span>
              <span className="text-slate-400 dark:text-slate-600">·</span>
              <span className="text-slate-600 dark:text-slate-300">
                RSI {activeTile.rsi14 !== null ? activeTile.rsi14.toFixed(1) : '—'}
              </span>
              {activeTile.forecast24h && (
                <>
                  <span className="text-slate-400 dark:text-slate-600">·</span>
                  <span
                    className={
                      activeTile.forecast24h.expectedChangePct >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    24H ML {formatPct(activeTile.forecast24h.expectedChangePct)}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Right 5-col: Interactive Head-to-Head Quant Duel */}
      <section className="xl:col-span-5 rounded-xl qb-panel overflow-hidden flex flex-col justify-between">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Head-to-Head Quant Duel
            </h2>
          </div>
          <div className="flex items-center gap-1 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setLeftSym('BTC');
                setRightSym('ETH');
              }}
              className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300 transition-colors"
            >
              BTC/ETH
            </button>
            <button
              type="button"
              onClick={() => {
                setLeftSym('SOL');
                setRightSym(topGainerSym === 'SOL' ? 'BTC' : topGainerSym);
              }}
              className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300 transition-colors"
            >
              SOL/{topGainerSym === 'SOL' ? 'BTC' : topGainerSym}
            </button>
          </div>
        </div>

        {leftCoin && rightCoin && (
          <div className="p-4 space-y-4 flex-1 flex flex-col justify-between">
            {/* Asset Pickers + Swap */}
            <div className="flex items-center gap-2">
              <select
                value={leftCoin.asset.symbol}
                onChange={(e) => setLeftSym(e.target.value)}
                aria-label="Compare left asset"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400/60"
              >
                {sortedOptions.map((c) => (
                  <option key={c.asset.symbol} value={c.asset.symbol}>
                    {c.asset.symbol} · {c.asset.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  const l = leftCoin.asset.symbol;
                  const r = rightCoin.asset.symbol;
                  setLeftSym(r);
                  setRightSym(l);
                }}
                aria-label="Swap compared coins"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>

              <select
                value={rightCoin.asset.symbol}
                onChange={(e) => setRightSym(e.target.value)}
                aria-label="Compare right asset"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400/60"
              >
                {sortedOptions.map((c) => (
                  <option key={c.asset.symbol} value={c.asset.symbol}>
                    {c.asset.symbol} · {c.asset.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Duel Metric Rows */}
            {(() => {
              const lSig = getDisplaySignal(leftCoin.signal, longOnlyMode);
              const rSig = getDisplaySignal(rightCoin.signal, longOnlyMode);
              const lSigStyle = getSignalStyles(lSig.label);
              const rSigStyle = getSignalStyles(rSig.label);
              const lScoreNorm = Math.max(5, Math.min(100, Math.abs(lSig.score)));
              const rScoreNorm = Math.max(5, Math.min(100, Math.abs(rSig.score)));
              const lWin = lSig.score >= rSig.score;

              return (
                <div className="space-y-3 text-xs">
                  {/* Live Price & 24H % Header */}
                  <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => onSelectCoin(leftCoin.asset.symbol)}
                      className="text-left group"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-50 group-hover:text-sky-500">
                          {leftCoin.asset.symbol}
                        </span>
                        <span className={`text-[11px] font-medium ${lSigStyle.text}`}>
                          {lSig.displayLabel}
                        </span>
                      </div>
                      <LivePriceValue
                        price={leftCoin.asset.currentPrice}
                        className="text-sm font-semibold text-slate-800 dark:text-slate-100 block mt-0.5"
                      />
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          leftCoin.asset.change24hPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(leftCoin.asset.change24hPct)} (24H)
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectCoin(rightCoin.asset.symbol)}
                      className="text-right group"
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <span className={`text-[11px] font-medium ${rSigStyle.text}`}>
                          {rSig.displayLabel}
                        </span>
                        <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-50 group-hover:text-sky-500">
                          {rightCoin.asset.symbol}
                        </span>
                      </div>
                      <LivePriceValue
                        price={rightCoin.asset.currentPrice}
                        className="text-sm font-semibold text-slate-800 dark:text-slate-100 block mt-0.5"
                      />
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          rightCoin.asset.change24hPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(rightCoin.asset.change24hPct)} (24H)
                      </span>
                    </button>
                  </div>

                  {/* Quantitative Tug-of-War Rows */}
                  <div className="space-y-2.5 font-mono tabular-nums text-[11px]">
                    <div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-300 mb-1">
                        <span className={lWin ? 'text-sky-600 dark:text-sky-300 font-semibold' : ''}>
                          {lSig.score > 0 ? '+' : ''}
                          {lSig.score}
                        </span>
                        <span className="font-sans text-[10px] text-slate-500">Signal Conviction</span>
                        <span className={!lWin ? 'text-sky-600 dark:text-sky-300 font-semibold' : ''}>
                          {rSig.score > 0 ? '+' : ''}
                          {rSig.score}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 h-1.5">
                        <div className="bg-slate-200 dark:bg-white/[0.06] rounded-l-full overflow-hidden flex justify-end">
                          <div
                            style={{ width: `${lScoreNorm}%` }}
                            className={lSig.score >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}
                          />
                        </div>
                        <div className="bg-slate-200 dark:bg-white/[0.06] rounded-r-full overflow-hidden">
                          <div
                            style={{ width: `${rScoreNorm}%` }}
                            className={rSig.score >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 items-center py-1.5 border-t border-slate-200 dark:border-white/[0.06]">
                      <span
                        className={
                          (leftCoin.forecast24h?.expectedChangePct ?? 0) >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {leftCoin.forecast24h
                          ? formatPct(leftCoin.forecast24h.expectedChangePct)
                          : '—'}
                      </span>
                      <span className="text-center font-sans text-[10px] text-slate-500">
                        24H ML Target
                      </span>
                      <span
                        className={`text-right ${
                          (rightCoin.forecast24h?.expectedChangePct ?? 0) >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {rightCoin.forecast24h
                          ? formatPct(rightCoin.forecast24h.expectedChangePct)
                          : '—'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 items-center py-1.5 border-t border-slate-200 dark:border-white/[0.06]">
                      <span className="text-slate-800 dark:text-slate-200">
                        {leftCoin.rsi14 !== null ? leftCoin.rsi14.toFixed(1) : '—'}
                      </span>
                      <span className="text-center font-sans text-[10px] text-slate-500">RSI (14)</span>
                      <span className="text-right text-slate-800 dark:text-slate-200">
                        {rightCoin.rsi14 !== null ? rightCoin.rsi14.toFixed(1) : '—'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 items-center py-1.5 border-t border-slate-200 dark:border-white/[0.06]">
                      <span className="text-slate-700 dark:text-slate-300">
                        {formatCompactUsd(leftCoin.asset.volume24h)}
                      </span>
                      <span className="text-center font-sans text-[10px] text-slate-500">24H Volume</span>
                      <span className="text-right text-slate-700 dark:text-slate-300">
                        {formatCompactUsd(rightCoin.asset.volume24h)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </section>
    </div>
  );
});
