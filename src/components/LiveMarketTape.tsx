import { memo, useMemo, useState } from 'react';
import { Activity, Pause, Play, TrendingDown, TrendingUp, Zap } from 'lucide-react';
import { CoinSummaryQuant } from '../types/quant.ts';
import { formatPct } from '../utils/format.ts';
import { LivePriceValue } from './LivePriceValue.tsx';

interface LiveMarketTapeProps {
  summaries: CoinSummaryQuant[];
  selectedSymbol?: string;
  wsLive: boolean;
  longOnlyMode?: boolean;
  bullCount: number;
  bearCount: number;
  onSelectCoin: (symbol: string) => void;
}

export const LiveMarketTape = memo(function LiveMarketTape({
  summaries,
  selectedSymbol,
  wsLive,
  longOnlyMode = false,
  bullCount,
  bearCount,
  onSelectCoin,
}: LiveMarketTapeProps) {
  const [paused, setPaused] = useState(false);

  const tapeCoins = useMemo(() => {
    if (summaries.length === 0) return [];
    const byVol = [...summaries].sort((a, b) => b.asset.volume24h - a.asset.volume24h).slice(0, 8);
    const byAbsMove = [...summaries]
      .sort((a, b) => Math.abs(b.asset.change24hPct) - Math.abs(a.asset.change24hPct))
      .slice(0, 8);
    const seen = new Set<string>();
    const combined: CoinSummaryQuant[] = [];
    for (const item of [...byVol, ...byAbsMove]) {
      if (!seen.has(item.asset.symbol)) {
        seen.add(item.asset.symbol);
        combined.push(item);
      }
    }
    return combined.slice(0, 14);
  }, [summaries]);

  const pulseMetrics = useMemo(() => {
    if (summaries.length === 0) return null;
    const advancing = summaries.filter((s) => s.asset.change24hPct > 0).length;
    const advancingPct = Math.round((advancing / summaries.length) * 100);
    const squeezeCount = summaries.filter((s) =>
      s.scannerFlags.includes('TTM Volatility Squeeze')
    ).length;
    const topGainer = [...summaries].sort(
      (a, b) => b.asset.change24hPct - a.asset.change24hPct
    )[0];
    return {
      advancingPct,
      squeezeCount,
      topGainer,
    };
  }, [summaries]);

  if (tapeCoins.length === 0) return null;

  return (
    <div className="mb-5 rounded-xl qb-panel overflow-hidden">
      <div className="flex flex-col lg:flex-row lg:items-center divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0] dark:divide-slate-400/[0.14]">
        {/* Compact Market Regime Telemetry Summary */}
        {pulseMetrics && (
          <div className="px-3.5 py-2 flex items-center justify-between lg:justify-start gap-3 text-[11px] font-mono tabular-nums shrink-0 bg-[#F8FAFC] dark:bg-[#0E1420]">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsLive ? 'bg-emerald-500' : 'bg-amber-400'
                }`}
              />
              <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                {pulseMetrics.advancingPct}% Advancing
              </span>
            </div>

            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">·</span>

            <div className="hidden sm:flex items-center gap-1.5 text-[#475569] dark:text-[#94A3B8] whitespace-nowrap">
              <Zap className="w-3 h-3 text-amber-500 dark:text-amber-400" />
              <span>{pulseMetrics.squeezeCount} Squeezes</span>
            </div>

            <span className="text-slate-300 dark:text-slate-700 hidden xl:inline">·</span>

            <div className="hidden xl:flex items-center gap-1.5 whitespace-nowrap">
              <TrendingUp className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
              <span className="text-emerald-700 dark:text-emerald-400">{bullCount} Bull</span>
              {!longOnlyMode && (
                <>
                  <span className="text-slate-400 dark:text-slate-600">/</span>
                  <TrendingDown className="w-3 h-3 text-rose-500 dark:text-rose-400" />
                  <span className="text-rose-600 dark:text-rose-400">{bearCount} Bear</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Resume live ticker tape' : 'Pause live ticker tape'}
              title={paused ? 'Resume ticker tape' : 'Pause ticker tape'}
              className="p-1 rounded-md border border-[#E2E8F0] dark:border-slate-400/[0.14] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
            >
              {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            </button>
          </div>
        )}

        {/* Scrolling Interactive Spot Tape with Edge Fade Mask */}
        <div
          className={`relative flex-1 min-w-0 overflow-hidden qb-marquee-container ${
            paused ? 'qb-marquee-paused' : ''
          }`}
        >
          <div className="qb-marquee-track py-1.5">
            {[0, 1].map((dupIdx) => (
              <div
                key={dupIdx}
                className="flex items-center divide-x divide-[#E2E8F0]/80 dark:divide-slate-400/[0.1]"
                aria-hidden={dupIdx === 1}
              >
                {tapeCoins.map((item) => {
                  const isUp = item.asset.change24hPct >= 0;
                  const isSelected = selectedSymbol === item.asset.symbol;
                  return (
                    <button
                      key={`${dupIdx}-${item.asset.symbol}`}
                      type="button"
                      tabIndex={dupIdx === 1 ? -1 : 0}
                      onClick={() => onSelectCoin(item.asset.symbol)}
                      className={`px-3.5 py-0.5 flex items-center gap-2 text-xs transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        isSelected
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                          : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {item.asset.symbol}
                      </span>
                      <LivePriceValue
                        price={item.asset.currentPrice}
                        className="text-[#475569] dark:text-[#94A3B8] text-[11px] tabular-nums"
                      />
                      <span
                        className={`font-mono tabular-nums text-[11px] font-medium ${
                          isUp
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(item.asset.change24hPct, 1)}
                      </span>
                      {item.scannerFlags.includes('TTM Volatility Squeeze') && (
                        <Activity
                          className="w-3 h-3 text-amber-500 dark:text-amber-400 shrink-0"
                          aria-label="Volatility Squeeze"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});
