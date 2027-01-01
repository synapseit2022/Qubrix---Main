import React, { useMemo, useState } from 'react';
import { ExternalLink, Flame, Radar, ArrowRight, RefreshCw, Search, RotateCcw, Sparkles } from 'lucide-react';
import { AlphaMarketOverview, CoinSummaryQuant } from '../types/quant.ts';
import { formatCompactUsd, formatPct, formatPrice, getSignalStyles } from '../utils/format.ts';
import { isBearishScannerFlag } from '../utils/signalMode.ts';
import {
  filterScannerOpportunities,
  matchesMarketCapSegment,
  matchesPerformanceRange,
  matchesPriceBracket,
  matchesVolumeThreshold,
  MarketCapSegment,
  PerformanceRangePreset,
  PriceBracketFilter,
  VolumeThresholdPreset,
} from '../utils/scannerFilters.ts';
import { LivePriceValue } from './LivePriceValue.tsx';
import { TradeTrajectoryRuler } from './TradeTrajectoryRuler.tsx';

interface ScannerViewProps {
  summaries: CoinSummaryQuant[];
  alphaOverview?: AlphaMarketOverview | null;
  alphaLoading?: boolean;
  loading: boolean;
  longOnlyMode?: boolean;
  onSelectCoin: (symbol: string) => void;
  onRefreshSpot?: () => void;
}

const SETUP_CATEGORIES = [
  'All Setups',
  'Strong Bullish Setup',
  'Strong Bearish Setup',
  'TTM Volatility Squeeze',
  'RSI Bullish Divergence',
  'RSI Bearish Divergence',
  'Strong Trend (ADX > 28)',
  'High Institutional Buying Pressure',
  'Statistically Oversold (Z < -2)',
  'Statistically Overbought (Z > +2)',
  'RSI Oversold',
  'RSI Overbought',
  'MACD Bullish Cross',
  'MACD Bearish Cross',
  'Volume Breakout',
  'Sell-Side Liquidity Sweep',
  'Buy-Side Liquidity Sweep',
  'Bullish Structure Breakout',
  'Bearish Structure Breakdown',
  'Strong Risk/Reward Setup',
];

function parseOptionalBound(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function ScannerView({
  summaries,
  alphaOverview = null,
  alphaLoading = false,
  loading,
  longOnlyMode = false,
  onSelectCoin,
  onRefreshSpot,
}: ScannerViewProps) {
  const [scannerFeed, setScannerFeed] = useState<'spot' | 'alpha'>('spot');
  const [alphaVenue, setAlphaVenue] = useState<'ALL' | 'Binance Alpha' | 'Bybit Alpha'>('ALL');
  const [selectedSetup, setSelectedSetup] = useState('All Setups');
  const [minAbsScore, setMinAbsScore] = useState(0);
  const [search, setSearch] = useState('');
  const [priceBracket, setPriceBracket] = useState<PriceBracketFilter>('ALL');
  const [performancePreset, setPerformancePreset] = useState<PerformanceRangePreset>('ALL');
  const [perfMinInput, setPerfMinInput] = useState('');
  const [perfMaxInput, setPerfMaxInput] = useState('');
  const [volumeThreshold, setVolumeThreshold] = useState<VolumeThresholdPreset>('ALL');
  const [marketCapSegment, setMarketCapSegment] = useState<MarketCapSegment>('ALL');

  const visibleCategories = useMemo(
    () =>
      longOnlyMode
        ? SETUP_CATEGORIES.filter((cat) => cat === 'All Setups' || !isBearishScannerFlag(cat))
        : SETUP_CATEGORIES,
    [longOnlyMode]
  );

  const activeCategory = visibleCategories.includes(selectedSetup) ? selectedSetup : 'All Setups';
  const perfMinPct = useMemo(() => parseOptionalBound(perfMinInput), [perfMinInput]);
  const perfMaxPct = useMemo(() => parseOptionalBound(perfMaxInput), [perfMaxInput]);

  const opportunities = useMemo(
    () =>
      filterScannerOpportunities(summaries, {
        search,
        priceBracket,
        performancePreset,
        perfMinPct,
        perfMaxPct,
        volumeThreshold,
        marketCapSegment,
        activeCategory,
        minAbsScore,
        longOnlyMode,
      }),
    [
      summaries,
      search,
      priceBracket,
      performancePreset,
      perfMinPct,
      perfMaxPct,
      volumeThreshold,
      marketCapSegment,
      activeCategory,
      minAbsScore,
      longOnlyMode,
    ]
  );
  const trackedSymbolsSet = useMemo(() => new Set(summaries.map((s) => s.asset.symbol)), [summaries]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of summaries) {
      for (const flag of s.scannerFlags) {
        if (longOnlyMode && isBearishScannerFlag(flag)) continue;
        map.set(flag, (map.get(flag) ?? 0) + 1);
      }
    }
    return map;
  }, [summaries, longOnlyMode]);

  const topClusterMetrics = useMemo(() => {
    const bullishSetups = opportunities.filter((o) => o.signal.score > 0).length;
    const bearishSetups = opportunities.filter((o) => o.signal.score < 0).length;
    const squeezeSetups = opportunities.filter((o) =>
      o.scannerFlags.includes('TTM Volatility Squeeze')
    ).length;
    const mtfSetups = opportunities.filter(
      (o) => o.consensusPlan && !(longOnlyMode && o.consensusPlan.action === 'SHORT')
    ).length;
    return { bullishSetups, bearishSetups, squeezeSetups, mtfSetups };
  }, [opportunities, longOnlyMode]);

  const alphaOpportunities = useMemo(() => {
    const tokens = alphaOverview?.tokens ?? [];
    const q = search.trim().toLowerCase();
    return tokens
      .filter((t) => {
        if (alphaVenue !== 'ALL' && t.venue !== alphaVenue) return false;
        if (
          q &&
          !t.symbol.toLowerCase().includes(q) &&
          !t.name.toLowerCase().includes(q) &&
          !t.chainName.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (!matchesPriceBracket(t.price, priceBracket)) return false;
        if (!matchesPerformanceRange(t.change24hPct, performancePreset, perfMinPct, perfMaxPct)) return false;
        if (!matchesVolumeThreshold(t.volume24hUsd, volumeThreshold)) return false;
        const mcap = t.marketCapUsd ?? t.fdvUsd ?? null;
        if (!matchesMarketCapSegment(mcap, marketCapSegment)) return false;
        return true;
      })
      .slice(0, 60);
  }, [
    alphaOverview,
    alphaVenue,
    search,
    priceBracket,
    performancePreset,
    perfMinPct,
    perfMaxPct,
    volumeThreshold,
    marketCapSegment,
  ]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count += 1;
    if (scannerFeed === 'alpha' && alphaVenue !== 'ALL') count += 1;
    if (priceBracket !== 'ALL') count += 1;
    if (performancePreset !== 'ALL') count += 1;
    if (volumeThreshold !== 'ALL') count += 1;
    if (marketCapSegment !== 'ALL') count += 1;
    if (scannerFeed === 'spot' && activeCategory !== 'All Setups') count += 1;
    if (scannerFeed === 'spot' && minAbsScore > 0) count += 1;
    return count;
  }, [
    scannerFeed,
    alphaVenue,
    search,
    priceBracket,
    performancePreset,
    volumeThreshold,
    marketCapSegment,
    activeCategory,
    minAbsScore,
  ]);

  const resetAllFilters = () => {
    setAlphaVenue('ALL');
    setSearch('');
    setPriceBracket('ALL');
    setPerformancePreset('ALL');
    setPerfMinInput('');
    setPerfMaxInput('');
    setVolumeThreshold('ALL');
    setMarketCapSegment('ALL');
    setSelectedSetup('All Setups');
    setMinAbsScore(0);
  };

  return (
    <div className="space-y-5">
      {/* Scanner Controls */}
      <div data-tour="scanner-controls" className="p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-50 flex items-center gap-2">
                <Radar className="w-4 h-4 text-sky-400" />
                {scannerFeed === 'alpha'
                  ? 'Binance Alpha & Bybit Alpha Discovery Scanner'
                  : longOnlyMode
                    ? 'Automated Long-Only Multi-Factor Scanner'
                    : 'Automated Multi-Factor Market Scanner'}
              </h2>
              <div className="inline-flex items-center gap-1 p-0.5 bg-[#06090F] border border-white/[0.1] rounded-lg">
                <button
                  type="button"
                  onClick={() => setScannerFeed('spot')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    scannerFeed === 'spot' ? 'bg-sky-500/20 text-sky-200' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Technical Confluence ({summaries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScannerFeed('alpha')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    scannerFeed === 'alpha' ? 'bg-amber-500/20 text-amber-200' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  Binance &amp; Bybit Alpha ({alphaOverview?.totalCount ?? 0})
                </button>
              </div>
              {longOnlyMode && scannerFeed === 'spot' && (
                <span className="px-2 py-0.5 text-[11px] font-mono rounded border border-emerald-400/35 bg-emerald-500/10 text-emerald-300">
                  Short Signals OFF · Longs Only
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {scannerFeed === 'alpha'
                ? 'Filter real-time Binance Alpha Web3 tokens & Bybit Alpha Innovation/Pioneer listings by 24h momentum, volume & cap'
                : longOnlyMode
                  ? 'Detects Long / Bullish setups, MACD bull crosses, oversold reversals & SMC demand sweeps (short setups hidden)'
                  : 'Detects technical extremes, MACD crossovers, volume breakouts, SMC sweeps, and quantitative R:R setups'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono tabular-nums text-slate-400">
              {scannerFeed === 'alpha'
                ? `${alphaOpportunities.length} matching Alpha token${alphaOpportunities.length === 1 ? '' : 's'}`
                : `${opportunities.length} matching setup${opportunities.length === 1 ? '' : 's'}`}
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter symbol..."
                aria-label="Filter scanner symbols"
                className="pl-8 pr-2.5 py-1.5 w-36 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
            </div>
            <select
              value={priceBracket}
              onChange={(e) => setPriceBracket(e.target.value as PriceBracketFilter)}
              aria-label="Filter scanner by price tier"
              className="px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-sky-400/60"
            >
              <option value="ALL">Price: All</option>
              <option value="UNDER_1">Under $1</option>
              <option value="1_50">$1 – $50</option>
              <option value="50_PLUS">$50+</option>
            </select>
            {scannerFeed === 'alpha' ? (
              <select
                value={alphaVenue}
                onChange={(e) => setAlphaVenue(e.target.value as typeof alphaVenue)}
                aria-label="Filter Alpha venue"
                className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-amber-400/60"
              >
                <option value="ALL">All Alpha Venues</option>
                <option value="Binance Alpha">Binance Alpha</option>
                <option value="Bybit Alpha">Bybit Alpha</option>
              </select>
            ) : (
              <select
                value={minAbsScore}
                onChange={(e) => setMinAbsScore(Number(e.target.value))}
                aria-label="Minimum signal magnitude"
                className="px-3 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 font-mono focus:outline-none focus:border-sky-400/60"
              >
                <option value={0}>Magnitude: Any (0+)</option>
                <option value={25}>Moderate (25+)</option>
                <option value={45}>High Conviction (45+)</option>
              </select>
            )}
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Reset ({activeFilterCount})
              </button>
            )}
          </div>
        </div>

        {/* Multi-Factor Liquidity, Performance & Market Cap Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-2.5 pt-3 border-t border-white/[0.07] text-xs">
          <div className="xl:col-span-5 flex flex-wrap items-center gap-2">
            <label htmlFor="scanner-perf-preset" className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
              24H Perf
            </label>
            <select
              id="scanner-perf-preset"
              value={performancePreset}
              onChange={(e) => {
                const next = e.target.value as PerformanceRangePreset;
                setPerformancePreset(next);
                if (next !== 'CUSTOM') {
                  setPerfMinInput('');
                  setPerfMaxInput('');
                }
              }}
              aria-label="Filter scanner by 24h performance range"
              className="flex-1 min-w-[145px] px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-sky-400/60"
            >
              <option value="ALL">24H Range: All Moves</option>
              <option value="STRONG_GAINERS">Strong Gainers (+5% or higher)</option>
              <option value="MODERATE_GAINERS">Moderate Gainers (+1% to +5%)</option>
              <option value="FLAT">Consolidation (-1% to +1%)</option>
              <option value="PULLBACKS">Pullbacks (-5% to -1%)</option>
              <option value="DEEP_SELLOFF">Deep Selloff (-5% or lower)</option>
              <option value="CUSTOM">Custom Min / Max %</option>
            </select>
            <div className="flex items-center gap-1 font-mono tabular-nums">
              <input
                type="number"
                step="0.5"
                value={perfMinInput}
                onChange={(e) => {
                  const v = e.target.value;
                  setPerfMinInput(v);
                  if (v.trim() || perfMaxInput.trim()) {
                    setPerformancePreset('CUSTOM');
                  } else {
                    setPerformancePreset('ALL');
                  }
                }}
                placeholder="Min %"
                aria-label="Minimum 24h performance percent"
                className="w-20 px-2 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
              <span className="text-slate-500">–</span>
              <input
                type="number"
                step="0.5"
                value={perfMaxInput}
                onChange={(e) => {
                  const v = e.target.value;
                  setPerfMaxInput(v);
                  if (v.trim() || perfMinInput.trim()) {
                    setPerformancePreset('CUSTOM');
                  } else {
                    setPerformancePreset('ALL');
                  }
                }}
                placeholder="Max %"
                aria-label="Maximum 24h performance percent"
                className="w-20 px-2 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
            </div>
          </div>

          <div className="xl:col-span-3 flex items-center gap-2">
            <label htmlFor="scanner-volume-threshold" className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
              24H Volume
            </label>
            <select
              id="scanner-volume-threshold"
              value={volumeThreshold}
              onChange={(e) => setVolumeThreshold(e.target.value as VolumeThresholdPreset)}
              aria-label="Filter scanner by 24h volume threshold"
              className="flex-1 min-w-0 px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 font-mono focus:outline-none focus:border-sky-400/60"
            >
              <option value="ALL">All Volumes ($0+)</option>
              <option value="1M">$1M+ (Liquid)</option>
              <option value="10M">$10M+ (Active)</option>
              <option value="50M">$50M+ (Institutional)</option>
              <option value="250M">$250M+ (High Liquidity)</option>
              <option value="1B">$1B+ (Tier-1 Depth)</option>
            </select>
          </div>

          <div className="xl:col-span-4 flex items-center gap-2">
            <label htmlFor="scanner-mcap-segment" className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
              Market Cap
            </label>
            <select
              id="scanner-mcap-segment"
              value={marketCapSegment}
              onChange={(e) => setMarketCapSegment(e.target.value as MarketCapSegment)}
              aria-label="Filter scanner by market cap segment"
              className="flex-1 min-w-0 px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-sky-400/60"
            >
              <option value="ALL">All Market Caps</option>
              <option value="LARGE">Large Cap ($10B+)</option>
              <option value="MID">Mid Cap ($1B – $10B)</option>
              <option value="SMALL">Small Cap ($100M – $1B)</option>
              <option value="MICRO">Micro Cap (&lt;$100M)</option>
              <option value="UNRANKED">Unranked / MCap N/A</option>
            </select>
          </div>
        </div>

        {scannerFeed === 'spot' && (
          <div className="space-y-3 pt-3 border-t border-white/[0.07]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Matches <strong className="text-slate-100">{opportunities.length}</strong>
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-400">{topClusterMetrics.bullishSetups} Bullish</span>
                {!longOnlyMode && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-rose-400">{topClusterMetrics.bearishSetups} Bearish</span>
                  </>
                )}
                <span className="text-slate-600">·</span>
                <span className="text-amber-300">{topClusterMetrics.squeezeSetups} Squeezes</span>
                <span className="text-slate-600">·</span>
                <span className="text-sky-300">{topClusterMetrics.mtfSetups} Trade Plans Ready</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visibleCategories.map((cat) => {
                const cnt = cat === 'All Setups' ? null : (categoryCounts.get(cat) ?? 0);
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedSetup(cat)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeCategory === cat
                        ? 'bg-sky-500/20 border border-sky-400/35 text-sky-200 font-medium'
                        : 'bg-white/[0.02] border border-white/[0.07] text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span>{cat}</span>
                    {cnt !== null && cnt > 0 && (
                      <span className="font-mono tabular-nums text-[10px] opacity-75">
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Scanner Results */}
      {scannerFeed === 'alpha' ? (
        alphaLoading && alphaOpportunities.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 rounded-xl qb-panel" />
            ))}
          </div>
        ) : alphaOpportunities.length === 0 ? (
          <div className="p-12 rounded-xl qb-panel text-center space-y-3">
            <div className="text-sm font-medium text-slate-200">
              No Binance Alpha or Bybit Alpha tokens match the current scanner filters
            </div>
            <p className="text-xs text-slate-400">
              Try widening your 24h performance range, volume threshold, or market cap filter.
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 text-xs font-medium text-amber-200 hover:bg-amber-500/25 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset All Filters
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-xl qb-panel overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-white/[0.06]">
              {alphaOpportunities.map((tok) => {
                const isUp = tok.change24hPct >= 0;
                const isBinance = tok.venue === 'Binance Alpha';
                const inMainUniverse = trackedSymbolsSet.has(tok.symbol);
                return (
                  <div
                    key={tok.id}
                    className="p-5 bg-[#0B1019] hover:bg-[#0F1623] transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-bold text-slate-50">
                            {tok.symbol}
                          </span>
                          <span className="text-xs text-slate-400">{tok.name}</span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-mono rounded border whitespace-nowrap ${
                              isBinance
                                ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                                : 'border-sky-500/35 bg-sky-500/10 text-sky-300'
                            }`}
                          >
                            {tok.venue}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums text-xs">
                          <span className="text-sm font-semibold text-slate-100">
                            {formatPrice(tok.price)}
                          </span>
                          <span className={isUp ? 'text-emerald-400' : 'text-rose-400'}>
                            {formatPct(tok.change24hPct)}
                          </span>
                          <span className="text-slate-400">Vol {formatCompactUsd(tok.volume24hUsd)}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400">Chain {tok.chainName}</span>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums text-xs shrink-0">
                        <div className="text-slate-300">
                          {tok.liquidityUsd ? `Liq ${formatCompactUsd(tok.liquidityUsd)}` : 'Spot Zone'}
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          MCap {tok.marketCapUsd ? formatCompactUsd(tok.marketCapUsd) : tok.fdvUsd ? `FDV ${formatCompactUsd(tok.fdvUsd)}` : 'N/A'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06] text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                        {tok.hotTag && (
                          <span className="inline-flex items-center gap-0.5 text-amber-300">
                            <Flame className="w-3 h-3" /> Hot
                          </span>
                        )}
                        {(tok.onlineTge || tok.bnExclusive) && (
                          <span className="text-indigo-300">TGE</span>
                        )}
                        {tok.onlineAirdrop && <span className="text-emerald-300">Airdrop</span>}
                        {(tok.innovationTag || tok.stTag) && (
                          <span className="text-sky-300">Innovation</span>
                        )}
                        {Boolean(tok.annUrl || tok.listingTime) && (
                          <span className="text-purple-300">New Listing</span>
                        )}
                        {!tok.hotTag &&
                          !tok.onlineTge &&
                          !tok.bnExclusive &&
                          !tok.onlineAirdrop &&
                          !tok.innovationTag &&
                          !tok.stTag &&
                          !tok.annUrl &&
                          !tok.listingTime && <span className="text-slate-400">Alpha Feed</span>}
                      </div>
                      {inMainUniverse ? (
                        <button
                          type="button"
                          onClick={() => onSelectCoin(tok.symbol)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
                        >
                          Inspect Quant <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <a
                          href={
                            tok.annUrl ||
                            (isBinance
                              ? 'https://www.binance.com/en/alpha'
                              : `https://www.bybit.com/en/trade/spot/${encodeURIComponent(tok.symbol)}/USDT`)
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200"
                        >
                          Open {tok.venue} <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : loading && summaries.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-xl qb-panel" />
          ))}
        </div>
      ) : opportunities.length === 0 ? (
        <div className="p-12 rounded-xl qb-panel text-center space-y-3">
          {summaries.length === 0 ? (
            <>
              <div className="text-sm font-medium text-slate-200">
                Live crypto market feed is currently syncing or empty
              </div>
              <p className="text-xs text-slate-400">
                Refresh the market feed to load live exchange pairs and multi-factor setups.
              </p>
              {onRefreshSpot && (
                <button
                  type="button"
                  onClick={onRefreshSpot}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-400/35 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Market Feed
                </button>
              )}
            </>
          ) : (
            <>
              <div className="text-sm font-medium text-slate-200">
                No active setups match "{activeCategory}" with current filters
              </div>
              <p className="text-xs text-slate-400">
                Broaden your 24h performance range, lower the volume threshold, or reset filters to view all active setups.
              </p>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 text-xs font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset All Filters
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="rounded-xl qb-panel overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-white/[0.06]">
            {opportunities.map((item, idx) => {
              const sigStyle = getSignalStyles(item.signal.label);
              const magPct = Math.min(100, Math.abs(item.signal.score));
              const plan = item.consensusPlan;
              const f24Idea = item.forecast24h?.priceIdea;
              const entryLow = plan?.entryZoneLow ?? f24Idea?.entryZoneLow ?? null;
              const entryHigh = plan?.entryZoneHigh ?? f24Idea?.entryZoneHigh ?? null;
              const entryRef = plan?.entryPrice ?? item.asset.currentPrice;
              const sl = plan?.stopLoss ?? f24Idea?.stopLoss ?? null;
              const tp1 = plan?.takeProfit1 ?? f24Idea?.takeProfit1 ?? null;
              const tp2 = plan?.takeProfit2 ?? f24Idea?.takeProfit2 ?? null;
              const rr = plan?.riskReward1 ?? f24Idea?.riskRewardRatio ?? null;
              const isShortPlan =
                plan?.bias === 'Short' ||
                (!plan && f24Idea?.bias === 'Short') ||
                (!plan && !f24Idea && item.signal.score < 0);
              const suppressShortPlan = Boolean(longOnlyMode && isShortPlan);
              const hasTradeLevels = Boolean(!suppressShortPlan && sl && sl > 0 && tp1 && tp1 > 0);
              return (
                <div
                  key={item.asset.symbol}
                  onClick={() => onSelectCoin(item.asset.symbol)}
                  style={{ '--stagger-idx': Math.min(idx, 12) } as React.CSSProperties}
                  className="qb-stagger-item group p-5 bg-[#0B1019] hover:bg-[#0F1623] transition-colors cursor-pointer flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-bold text-slate-50 group-hover:text-sky-300 transition-colors">
                          {item.asset.symbol}/USDT
                        </span>
                        <span className="text-xs text-slate-400">{item.asset.name}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums text-xs">
                        <LivePriceValue
                          price={item.asset.currentPrice}
                          className="text-sm font-semibold text-slate-100"
                        />
                        <span className={item.asset.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {formatPct(item.asset.change24hPct)}
                        </span>
                        <span className="text-slate-400">Vol {formatCompactUsd(item.asset.volume24h)}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400">
                          MCap {item.asset.marketCap && item.asset.marketCap > 0 ? formatCompactUsd(item.asset.marketCap) : 'N/A'}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${sigStyle.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${sigStyle.dot}`} />
                        <span>{item.signal.label}</span>
                      </div>
                      <div className="font-mono tabular-nums text-xs text-slate-400 mt-0.5">
                        {item.signal.score > 0 ? '+' : ''}
                        {item.signal.score} / 100
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed">
                      {item.scannerFlags.includes('TTM Volatility Squeeze') && (
                        <span className="font-mono text-[11px] font-semibold text-amber-300">
                          [COILED SQUEEZE]
                        </span>
                      )}
                      <span className="text-sky-300/90 font-medium">
                        {item.scannerFlags.join(' · ') || 'Momentum / Quantitative Divergence'}
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        style={{ width: `${magPct}%` }}
                        className={`h-full rounded-full ${
                          item.signal.score >= 0 ? 'bg-emerald-400' : 'bg-rose-400'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/[0.06] bg-[#080C14]/80 px-3 py-2">
                    {suppressShortPlan ? (
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Trade Plan (Longs-Only Mode)</span>
                        <span className="font-mono text-slate-500">Short Setup OFF</span>
                      </div>
                    ) : hasTradeLevels ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                          <div>
                            <span className="text-slate-400 font-sans block text-[10px]">
                              Entry {rr && rr > 0 ? `· ${rr.toFixed(1)}R` : ''}
                            </span>
                            <span className="text-slate-200 font-medium block truncate">
                              {entryLow && entryHigh && entryLow > 0
                                ? `${formatPrice(entryLow)}–${formatPrice(entryHigh)}`
                                : formatPrice(entryRef)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-sans block text-[10px]">Stop Loss</span>
                            <span className="text-rose-400 font-medium block">{formatPrice(sl!)}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-sans block text-[10px]">TP 1</span>
                            <span className="text-emerald-400 font-semibold block">{formatPrice(tp1!)}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-sans block text-[10px]">TP 2</span>
                            <span className="text-emerald-300 font-medium block">
                              {tp2 && tp2 > 0 ? formatPrice(tp2) : '—'}
                            </span>
                          </div>
                        </div>
                        <TradeTrajectoryRuler
                          direction={isShortPlan ? 'short' : 'long'}
                          currentPrice={item.asset.currentPrice}
                          entryPrice={entryRef}
                          stopLoss={sl!}
                          takeProfit1={tp1!}
                          takeProfit2={tp2}
                          compact
                        />
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Trade Plan (Entry / SL / TP1 / TP2)</span>
                        <span>Inspect coin for live setup</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/[0.06] text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-slate-400 font-sans block">RSI (14)</span>
                      <span className="text-slate-200 mt-0.5 block">
                        {item.rsi14 !== null ? item.rsi14.toFixed(1) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-sans block">24H ML Forecast</span>
                      <span
                        className={`mt-0.5 block font-medium ${
                          (item.forecast24h?.expectedChangePct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {item.forecast24h ? formatPct(item.forecast24h.expectedChangePct) : '—'}
                      </span>
                    </div>
                    <div className="flex items-end justify-end">
                      <span className="inline-flex items-center gap-1 text-xs font-sans font-medium text-sky-400 group-hover:text-sky-300">
                        Inspect <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
