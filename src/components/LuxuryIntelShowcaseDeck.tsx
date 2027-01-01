import { memo, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  SlidersHorizontal,
  Sparkles,
  Target,
} from 'lucide-react';
import { CoinSummaryQuant } from '../types/quant.ts';
import { formatCompactUsd, formatPct, formatPrice } from '../utils/format.ts';
import { isShortSignalLabel } from '../utils/signalMode.ts';

interface LuxuryIntelShowcaseDeckProps {
  summaries: CoinSummaryQuant[];
  longOnlyMode?: boolean;
  onSelectCoin: (symbol: string) => void;
  onNavigateExplorer: () => void;
}

type RsiZoneKey = 'oversold' | 'cooling' | 'balanced' | 'momentum' | 'overheated';

const RSI_ZONES: Array<{
  key: RsiZoneKey;
  label: string;
  range: string;
  toneClass: string;
  barClass: string;
}> = [
  {
    key: 'oversold',
    label: 'Oversold',
    range: 'RSI < 30',
    toneClass: 'text-emerald-600 dark:text-emerald-300',
    barClass: 'bg-emerald-500',
  },
  {
    key: 'cooling',
    label: 'Cooling',
    range: '30 – 45',
    toneClass: 'text-sky-600 dark:text-sky-300',
    barClass: 'bg-sky-400',
  },
  {
    key: 'balanced',
    label: 'Balanced',
    range: '45 – 55',
    toneClass: 'text-slate-600 dark:text-slate-300',
    barClass: 'bg-slate-400',
  },
  {
    key: 'momentum',
    label: 'Impulse',
    range: '55 – 70',
    toneClass: 'text-amber-600 dark:text-amber-300',
    barClass: 'bg-amber-400',
  },
  {
    key: 'overheated',
    label: 'Stretched',
    range: 'RSI > 70',
    toneClass: 'text-rose-600 dark:text-rose-300',
    barClass: 'bg-rose-500',
  },
];

export const LuxuryIntelShowcaseDeck = memo(function LuxuryIntelShowcaseDeck({
  summaries,
  longOnlyMode = false,
  onSelectCoin,
  onNavigateExplorer,
}: LuxuryIntelShowcaseDeckProps) {
  const [selectedZone, setSelectedZone] = useState<RsiZoneKey>('momentum');
  const [simCoinSymbol, setSimCoinSymbol] = useState<string>('');
  const [capitalUsd, setCapitalUsd] = useState<number>(10000);
  const [riskPct, setRiskPct] = useState<number>(1.5);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNowDate(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const sessionState = useMemo(() => {
    const utcHour = nowDate.getUTCHours() + nowDate.getUTCMinutes() / 60;
    const regions = [
      { id: 'tokyo', city: 'Tokyo', window: '00:00–09:00 UTC', active: utcHour >= 0 && utcHour < 9 },
      { id: 'london', city: 'London', window: '08:00–17:00 UTC', active: utcHour >= 8 && utcHour < 17 },
      { id: 'ny', city: 'New York', window: '13:00–22:00 UTC', active: utcHour >= 13 && utcHour < 22 },
    ];
    const peakOverlap = regions[1].active && regions[2].active;
    return {
      regions,
      peakOverlap,
      utcStr: nowDate.toISOString().slice(11, 16),
    };
  }, [nowDate]);

  const rsiBuckets = useMemo(() => {
    const buckets: Record<RsiZoneKey, CoinSummaryQuant[]> = {
      oversold: [],
      cooling: [],
      balanced: [],
      momentum: [],
      overheated: [],
    };
    for (const s of summaries) {
      if (typeof s.rsi14 !== 'number' || !Number.isFinite(s.rsi14)) continue;
      if (longOnlyMode && isShortSignalLabel(s.signal.label)) continue;
      if (s.rsi14 < 30) buckets.oversold.push(s);
      else if (s.rsi14 < 45) buckets.cooling.push(s);
      else if (s.rsi14 <= 55) buckets.balanced.push(s);
      else if (s.rsi14 <= 70) buckets.momentum.push(s);
      else buckets.overheated.push(s);
    }
    for (const k of Object.keys(buckets) as RsiZoneKey[]) {
      buckets[k].sort((a, b) => Math.abs(b.signal.score) - Math.abs(a.signal.score));
    }
    return buckets;
  }, [summaries, longOnlyMode]);

  const maxBucketCount = useMemo(
    () =>
      Math.max(
        1,
        ...RSI_ZONES.map((z) => rsiBuckets[z.key].length)
      ),
    [rsiBuckets]
  );

  const featuredCoins = useMemo(() => {
    return [...summaries]
      .filter((s) => (longOnlyMode ? s.signal.score >= 0 : true))
      .sort((a, b) => {
        const aMtf = a.consensusPlan && a.consensusPlan.action !== 'WAIT' ? 25 : 0;
        const bMtf = b.consensusPlan && b.consensusPlan.action !== 'WAIT' ? 25 : 0;
        return (
          bMtf +
          Math.abs(b.signal.score) -
          (aMtf + Math.abs(a.signal.score))
        );
      })
      .slice(0, 5);
  }, [summaries, longOnlyMode]);

  const activeSimCoin = useMemo(() => {
    if (featuredCoins.length === 0) return null;
    return (
      featuredCoins.find((c) => c.asset.symbol === simCoinSymbol) ??
      featuredCoins[0]
    );
  }, [featuredCoins, simCoinSymbol]);

  const simNumbers = useMemo(() => {
    if (!activeSimCoin) return null;
    const cp = activeSimCoin.consensusPlan;
    const f24 = activeSimCoin.forecast24h;
    const spot = activeSimCoin.asset.currentPrice;
    const entry = cp && cp.entryPrice > 0 ? cp.entryPrice : spot;
    const isShort =
      !longOnlyMode &&
      ((cp && cp.action === 'SHORT') || (!cp && activeSimCoin.signal.score < 0));
    const fallbackStop = isShort ? entry * 1.035 : entry * 0.965;
    const fallbackTp1 =
      f24 && f24.predictedPrice > 0
        ? f24.predictedPrice
        : isShort
          ? entry * 0.95
          : entry * 1.05;
    const fallbackTp2 =
      f24 && (isShort ? f24.lowerBound > 0 : f24.upperBound > 0)
        ? isShort
          ? f24.lowerBound
          : f24.upperBound
        : isShort
          ? entry * 0.91
          : entry * 1.09;

    const stop = cp && cp.stopLoss > 0 ? cp.stopLoss : fallbackStop;
    const tp1 = cp && cp.takeProfit1 > 0 ? cp.takeProfit1 : fallbackTp1;
    const tp2 = cp && cp.takeProfit2 > 0 ? cp.takeProfit2 : fallbackTp2;

    const stopDistRatio = Math.max(0.008, Math.abs(entry - stop) / Math.max(1e-9, entry));
    const riskBudgetUsd = (capitalUsd * riskPct) / 100;
    const positionNotionalUsd = riskBudgetUsd / stopDistRatio;
    const cappedNotionalUsd = Math.min(capitalUsd * 5, positionNotionalUsd);
    const rr1 = Math.abs(tp1 - entry) / Math.max(1e-9, Math.abs(entry - stop));
    const rr2 = Math.abs(tp2 - entry) / Math.max(1e-9, Math.abs(entry - stop));

    return {
      isShort,
      entry,
      stop,
      tp1,
      tp2,
      riskBudgetUsd,
      notionalUsd: cappedNotionalUsd,
      units: cappedNotionalUsd / Math.max(1e-9, entry),
      tp1GainUsd: riskBudgetUsd * rr1,
      tp2GainUsd: riskBudgetUsd * rr2,
      rr1,
      rr2,
    };
  }, [activeSimCoin, capitalUsd, riskPct, longOnlyMode]);

  if (summaries.length === 0) return null;

  const activeZoneMeta = RSI_ZONES.find((z) => z.key === selectedZone) ?? RSI_ZONES[3];
  const activeZoneCoins = rsiBuckets[selectedZone].slice(0, 6);

  return (
    <section className="rounded-2xl qb-luxury-panel overflow-hidden">
      {/* Top Global Liquidity Session Strip */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg qb-gold-rim border flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5 qb-gold-text" />
          </span>
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50">
              Luxury Desk Intel: Liquidity Sessions, Momentum Buckets &amp; Payoff Simulator
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Interactive RSI regime histogram across {summaries.length} coins plus real-time position sizing
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 mr-1">
            <Clock className="w-3.5 h-3.5 qb-gold-text" />
            {sessionState.utcStr} UTC
          </span>
          {sessionState.regions.map((r) => (
            <span
              key={r.id}
              title={r.window}
              className={`px-2 py-0.5 rounded-md border text-[11px] whitespace-nowrap ${
                r.active
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-slate-400'
              }`}
            >
              {r.city} {r.active ? '· Live' : ''}
            </span>
          ))}
          {sessionState.peakOverlap && (
            <span className="px-2 py-0.5 rounded-md border qb-gold-rim qb-gold-text font-semibold whitespace-nowrap">
              LDN–NY Overlap
            </span>
          )}
        </div>
      </div>

      {/* Main 2-Column Interactive Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 dark:divide-white/[0.08]">
        {/* Left 6 Cols: Interactive RSI Histogram & Coin Drawer */}
        <div className="xl:col-span-6 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-display font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-sky-500" />
                Universe RSI-14 Distribution
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Click any bar to inspect coins in that momentum regime
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateExplorer}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Explorer <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Clickable 5-Bucket Interactive Bar Grid */}
          <div className="grid grid-cols-5 gap-2 items-end pt-2">
            {RSI_ZONES.map((z) => {
              const count = rsiBuckets[z.key].length;
              const pctHeight = Math.max(12, Math.round((count / maxBucketCount) * 84));
              const isSelected = selectedZone === z.key;
              return (
                <button
                  key={z.key}
                  type="button"
                  onClick={() => setSelectedZone(z.key)}
                  className={`group rounded-xl p-2 border text-left transition-all qb-tactile ${
                    isSelected
                      ? 'border-amber-400/55 bg-white dark:bg-[#121A2B] shadow-sm'
                      : 'border-slate-200/80 dark:border-white/[0.06] bg-white/50 dark:bg-white/[0.02] hover:bg-white dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="h-24 flex items-end justify-center pb-1">
                    <div
                      style={{ height: `${pctHeight}px` }}
                      className={`w-full max-w-[34px] rounded-t-md transition-all duration-300 ${z.barClass} ${
                        isSelected ? 'opacity-100' : 'opacity-70 group-hover:opacity-95'
                      }`}
                    />
                  </div>
                  <div className={`font-mono tabular-nums text-xs font-bold text-center ${z.toneClass}`}>
                    {count}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 text-center truncate mt-0.5">
                    {z.label}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 text-center truncate">
                    {z.range}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Bucket Live Coin Chips */}
          <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Top {activeZoneMeta.label} Assets ({activeZoneMeta.range})
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {rsiBuckets[selectedZone].length} matching pairs
              </span>
            </div>
            {activeZoneCoins.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
                No tracked assets currently fall inside {activeZoneMeta.range}.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeZoneCoins.map((item) => (
                  <button
                    key={item.asset.symbol}
                    type="button"
                    onClick={() => onSelectCoin(item.asset.symbol)}
                    className="qb-subpanel qb-tactile rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-left hover:border-sky-400/50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-bold text-xs text-slate-900 dark:text-slate-50">
                          {item.asset.symbol}
                        </span>
                        <span className={`font-mono text-[10px] ${activeZoneMeta.toneClass}`}>
                          RSI {item.rsi14?.toFixed(1)}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {item.signal.label} · {formatCompactUsd(item.asset.volume24h)}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                        {formatPrice(item.asset.currentPrice)}
                      </div>
                      <div
                        className={`text-[10px] font-medium ${
                          item.asset.change24hPct >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(item.asset.change24hPct, 1)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 6 Cols: Interactive Trade Payoff & Risk Simulator */}
        <div className="xl:col-span-6 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-display font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 qb-gold-text" />
                Interactive Target &amp; Position Payoff Simulator
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Test account sizing against live Entry, Stop Loss &amp; TP1/TP2 structures
              </p>
            </div>
            {activeSimCoin && (
              <button
                type="button"
                onClick={() => onSelectCoin(activeSimCoin.asset.symbol)}
                className="text-xs font-medium qb-gold-text hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                Open {activeSimCoin.asset.symbol} Chart <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Segmented Top Candidate Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            {featuredCoins.map((c) => {
              const isSelected = activeSimCoin?.asset.symbol === c.asset.symbol;
              return (
                <button
                  key={c.asset.symbol}
                  type="button"
                  onClick={() => setSimCoinSymbol(c.asset.symbol)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'qb-gold-rim border qb-gold-text'
                      : 'border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  {c.asset.symbol} ({c.signal.score > 0 ? '+' : ''}
                  {c.signal.score})
                </button>
              );
            })}
          </div>

          {/* Interactive Capital & Risk Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 qb-subpanel rounded-xl p-3.5">
            <label className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3" /> Account Capital
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-50">
                  ${capitalUsd.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={1000}
                max={100000}
                step={1000}
                value={capitalUsd}
                onChange={(e) => setCapitalUsd(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </label>

            <label className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Risk Per Setup</span>
                <span className="font-mono font-bold qb-gold-text">
                  {riskPct.toFixed(1)}% (${((capitalUsd * riskPct) / 100).toFixed(0)})
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={5}
                step={0.5}
                value={riskPct}
                onChange={(e) => setRiskPct(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </label>
          </div>

          {/* Live Payoff Grid */}
          {activeSimCoin && simNumbers && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="qb-subpanel rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Position Size</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50 mt-0.5">
                    ${Math.round(simNumbers.notionalUsd).toLocaleString()}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                    {simNumbers.units.toFixed(simNumbers.units >= 10 ? 1 : 3)} {activeSimCoin.asset.symbol}
                  </div>
                </div>

                <div className="qb-subpanel rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Stop Risk</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                    -${Math.round(simNumbers.riskBudgetUsd).toLocaleString()}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                    SL {formatPrice(simNumbers.stop)}
                  </div>
                </div>

                <div className="qb-subpanel rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">TP1 Est. Gain</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    +${Math.round(simNumbers.tp1GainUsd).toLocaleString()}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                    {formatPrice(simNumbers.tp1)} ({simNumbers.rr1.toFixed(1)}R)
                  </div>
                </div>

                <div className="qb-subpanel rounded-xl p-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">TP2 Stretch</div>
                  <div className="font-mono tabular-nums text-sm font-bold qb-gold-text mt-0.5">
                    +${Math.round(simNumbers.tp2GainUsd).toLocaleString()}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                    {formatPrice(simNumbers.tp2)} ({simNumbers.rr2.toFixed(1)}R)
                  </div>
                </div>
              </div>

              {/* Clean Proportional Risk vs Reward Trajectory Visual */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span>
                    {simNumbers.isShort ? 'SHORT' : 'LONG'} Calibration · Entry{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {formatPrice(simNumbers.entry)}
                    </strong>
                  </span>
                  <span>
                    Max R:R <strong className="qb-gold-text">{simNumbers.rr2.toFixed(2)}:1</strong>
                  </span>
                </div>
                <div className="h-2 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-white/[0.06] flex">
                  <div
                    style={{
                      width: `${Math.min(35, Math.max(15, 100 / (1 + simNumbers.rr2)))}%`,
                    }}
                    className="bg-rose-500/80"
                    title="Stop Loss Risk Segment"
                  />
                  <div
                    style={{
                      width: `${Math.min(45, Math.max(20, (simNumbers.rr1 / (1 + simNumbers.rr2)) * 100))}%`,
                    }}
                    className="bg-emerald-500"
                    title="TP1 Reward Segment"
                  />
                  <div className="flex-1 bg-amber-400/85" title="TP2 Extended Target Segment" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
