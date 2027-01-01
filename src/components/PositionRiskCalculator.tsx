import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Calculator, Flame, RefreshCw, ShieldAlert } from 'lucide-react';
import { PaperTradeRecord } from '../types/quant.ts';
import { formatPrice } from '../utils/format.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';

interface CachedGlobalRiskDefaults {
  defaultRiskPerTradePct: number;
  defaultMaxPortfolioHeatPct: number;
  defaultLeverage: number;
  maxAllowedRiskPerTradePct: number;
}

const GLOBAL_RISK_CACHE_TTL_MS = 60_000;
let cachedGlobalRisk: { value: CachedGlobalRiskDefaults; expiresAt: number } | null = null;
let globalRiskInflight: Promise<CachedGlobalRiskDefaults | null> | null = null;

async function fetchGlobalRiskDefaults(): Promise<CachedGlobalRiskDefaults | null> {
  const now = Date.now();
  if (cachedGlobalRisk && cachedGlobalRisk.expiresAt > now) {
    return cachedGlobalRisk.value;
  }
  if (!globalRiskInflight) {
    globalRiskInflight = siteFetch('/api/config/risk')
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as Partial<CachedGlobalRiskDefaults>;
        const normalized: CachedGlobalRiskDefaults = {
          defaultRiskPerTradePct:
            Number.isFinite(Number(data.defaultRiskPerTradePct)) && Number(data.defaultRiskPerTradePct) > 0
              ? Number(data.defaultRiskPerTradePct)
              : 1,
          defaultMaxPortfolioHeatPct:
            Number.isFinite(Number(data.defaultMaxPortfolioHeatPct)) && Number(data.defaultMaxPortfolioHeatPct) > 0
              ? Number(data.defaultMaxPortfolioHeatPct)
              : 6,
          defaultLeverage: Math.max(1, Math.min(50, Math.round(Number(data.defaultLeverage) || 5))),
          maxAllowedRiskPerTradePct:
            Number.isFinite(Number(data.maxAllowedRiskPerTradePct)) && Number(data.maxAllowedRiskPerTradePct) > 0
              ? Number(data.maxAllowedRiskPerTradePct)
              : 20,
        };
        cachedGlobalRisk = { value: normalized, expiresAt: Date.now() + GLOBAL_RISK_CACHE_TTL_MS };
        return normalized;
      })
      .catch(() => null)
      .finally(() => {
        globalRiskInflight = null;
      });
  }
  return globalRiskInflight;
}

interface PositionRiskCalculatorProps {
  symbol: string;
  spotPrice: number;
  assetClass?: 'crypto' | 'stock';
  suggestedSide?: 'Long' | 'Short';
  suggestedEntry?: number | null;
  suggestedStopLoss?: number | null;
  suggestedTp1?: number | null;
  suggestedTp2?: number | null;
  longOnlyMode?: boolean;
  openTrades?: PaperTradeRecord[];
  maxPortfolioHeatPct?: number;
  onLaunchPaperTrade?: (prefill: {
    symbol: string;
    assetClass: 'crypto' | 'stock';
    side: 'long' | 'short';
    entryPrice: number;
    stopLoss: number | null;
    takeProfit: number | null;
    takeProfit2: number | null;
    sizeUsd: number;
    leverage: number;
    notes: string;
  }) => void;
}

function formatInputNum(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return '';
  if (n >= 1000) return n.toFixed(2);
  if (n >= 1) return n.toFixed(4);
  return n.toFixed(6);
}

export function PositionRiskCalculator({
  symbol,
  spotPrice,
  assetClass = 'crypto',
  suggestedSide = 'Long',
  suggestedEntry,
  suggestedStopLoss,
  suggestedTp1,
  suggestedTp2,
  longOnlyMode = false,
  openTrades = [],
  maxPortfolioHeatPct,
  onLaunchPaperTrade,
}: PositionRiskCalculatorProps) {
  const [globalRisk, setGlobalRisk] = useState<CachedGlobalRiskDefaults | null>(
    () => cachedGlobalRisk?.value ?? null
  );
  const [equityStr, setEquityStr] = useState('10000');
  const [riskPctStr, setRiskPctStr] = useState(() =>
    String(cachedGlobalRisk?.value.defaultRiskPerTradePct ?? 1)
  );
  const [leverage, setLeverage] = useState(() => cachedGlobalRisk?.value.defaultLeverage ?? 5);
  const [defaultsApplied, setDefaultsApplied] = useState(() => Boolean(cachedGlobalRisk));

  useEffect(() => {
    let active = true;
    fetchGlobalRiskDefaults().then((cfg) => {
      if (!active || !cfg) return;
      setGlobalRisk(cfg);
      if (!defaultsApplied) {
        setRiskPctStr(String(cfg.defaultRiskPerTradePct));
        setLeverage(cfg.defaultLeverage);
        setDefaultsApplied(true);
      }
    });
    return () => {
      active = false;
    };
  }, [defaultsApplied]);

  const effectiveHeatCap = maxPortfolioHeatPct ?? globalRisk?.defaultMaxPortfolioHeatPct ?? 6;
  const globalWarnPct = globalRisk?.maxAllowedRiskPerTradePct ?? 20;

  const [side, setSide] = useState<'Long' | 'Short'>(
    longOnlyMode ? 'Long' : suggestedSide
  );
  const [entryStr, setEntryStr] = useState(() =>
    formatInputNum(suggestedEntry ?? spotPrice)
  );
  const [stopStr, setStopStr] = useState(() =>
    formatInputNum(
      suggestedStopLoss ?? (spotPrice > 0 ? spotPrice * 0.96 : null)
    )
  );
  const [tp1Str, setTp1Str] = useState(() =>
    formatInputNum(suggestedTp1 ?? (spotPrice > 0 ? spotPrice * 1.06 : null))
  );

  // Sync defaults cleanly when symbol switches
  useEffect(() => {
    const baseEntry = suggestedEntry && suggestedEntry > 0 ? suggestedEntry : spotPrice;
    if (baseEntry > 0) {
      setEntryStr(formatInputNum(baseEntry));
      setStopStr(
        formatInputNum(
          suggestedStopLoss && suggestedStopLoss > 0
            ? suggestedStopLoss
            : side === 'Long'
              ? baseEntry * 0.96
              : baseEntry * 1.04
        )
      );
      setTp1Str(
        formatInputNum(
          suggestedTp1 && suggestedTp1 > 0
            ? suggestedTp1
            : side === 'Long'
              ? baseEntry * 1.06
              : baseEntry * 0.94
        )
      );
    }
  }, [symbol]);

  useEffect(() => {
    if (longOnlyMode && side === 'Short') {
      setSide('Long');
    }
  }, [longOnlyMode, side]);

  const handleLoadSetup = () => {
    const nextSide: 'Long' | 'Short' = longOnlyMode ? 'Long' : suggestedSide;
    const baseEntry = suggestedEntry && suggestedEntry > 0 ? suggestedEntry : spotPrice;
    setSide(nextSide);
    if (baseEntry > 0) setEntryStr(formatInputNum(baseEntry));
    if (suggestedStopLoss && suggestedStopLoss > 0) {
      setStopStr(formatInputNum(suggestedStopLoss));
    } else if (baseEntry > 0) {
      setStopStr(formatInputNum(nextSide === 'Long' ? baseEntry * 0.96 : baseEntry * 1.04));
    }
    if (suggestedTp1 && suggestedTp1 > 0) {
      setTp1Str(formatInputNum(suggestedTp1));
    } else if (baseEntry > 0) {
      setTp1Str(formatInputNum(nextSide === 'Long' ? baseEntry * 1.06 : baseEntry * 0.94));
    }
  };

  const equityNum = Math.max(0, Number(equityStr) || 0);

  // Calculate live open portfolio heat across open paper trades
  const portfolioHeat = useMemo(() => {
    const activeOpen = openTrades.filter((t) => t.status === 'open');
    let openRiskUsd = 0;
    for (const t of activeOpen) {
      if (t.stopLoss && t.stopLoss > 0 && t.entryPrice > 0) {
        const stopPct = Math.abs(t.entryPrice - t.stopLoss) / t.entryPrice;
        openRiskUsd += t.sizeUsd * t.leverage * stopPct;
      } else {
        // Fallback 2% assumed stop risk when no SL was recorded
        openRiskUsd += t.sizeUsd * t.leverage * 0.02;
      }
    }
    const currentHeatPct = equityNum > 0 ? (openRiskUsd / equityNum) * 100 : 0;
    return {
      openCount: activeOpen.length,
      openRiskUsd,
      currentHeatPct,
    };
  }, [openTrades, equityNum]);

  const calc = useMemo(() => {
    const equity = equityNum;
    const riskPct = Math.max(0.05, Math.min(100, Number(riskPctStr) || 0));
    const entry = Number(entryStr) || 0;
    const stop = Number(stopStr) || 0;
    const tp1 = Number(tp1Str) || 0;

    if (equity <= 0 || entry <= 0 || stop <= 0) {
      return null;
    }

    const validDirection =
      side === 'Long' ? stop < entry : stop > entry;
    const stopDistAbs = Math.abs(entry - stop);
    const stopDistPct = (stopDistAbs / entry) * 100;
    if (!validDirection || stopDistAbs <= 0) {
      return {
        validDirection: false as const,
        error:
          side === 'Long'
            ? 'Stop Loss must be below Entry Price for Long setups.'
            : 'Stop Loss must be above Entry Price for Short setups.',
      };
    }

    const maxLossUsd = equity * (riskPct / 100);
    const qty = maxLossUsd / stopDistAbs;
    const notionalUsd = qty * entry;
    const requiredMarginUsd = notionalUsd / Math.max(1, leverage);
    const effectiveLeverage = notionalUsd / Math.max(1e-9, equity);

    // Isolated margin liquidation approximation (~0.5% maintenance margin buffer)
    const maintBuffer = 0.005;
    const liqPrice =
      side === 'Long'
        ? entry * Math.max(0, 1 - 1 / Math.max(1, leverage) + maintBuffer)
        : entry * (1 + 1 / Math.max(1, leverage) - maintBuffer);

    const stopBeforeLiq =
      side === 'Long' ? stop > liqPrice : stop < liqPrice;

    const tpDistAbs =
      tp1 > 0
        ? side === 'Long'
          ? Math.max(0, tp1 - entry)
          : Math.max(0, entry - tp1)
        : 0;
    const tpProfitUsd = qty * tpDistAbs;
    const rrRatio = stopDistAbs > 0 ? tpDistAbs / stopDistAbs : 0;

    const tp2ProfitUsd =
      suggestedTp2 && suggestedTp2 > 0
        ? qty *
          (side === 'Long'
            ? Math.max(0, suggestedTp2 - entry)
            : Math.max(0, entry - suggestedTp2))
        : null;

    const tradeHeatPct = (maxLossUsd / equity) * 100;
    const projectedTotalHeatPct = portfolioHeat.currentHeatPct + tradeHeatPct;
    const heatExceeded = projectedTotalHeatPct > effectiveHeatCap;
    const riskAboveGlobalWarn = riskPct > globalWarnPct;

    return {
      validDirection: true as const,
      entry,
      stop,
      tp1: tp1 > 0 ? tp1 : null,
      riskPct,
      maxLossUsd,
      qty,
      notionalUsd,
      requiredMarginUsd,
      effectiveLeverage,
      stopDistPct,
      liqPrice,
      stopBeforeLiq,
      tpProfitUsd,
      tp2ProfitUsd,
      rrRatio,
      marginExceedsEquity: requiredMarginUsd > equity,
      tradeHeatPct,
      projectedTotalHeatPct,
      heatExceeded,
      riskAboveGlobalWarn,
    };
  }, [equityNum, riskPctStr, leverage, side, entryStr, stopStr, tp1Str, suggestedTp2, portfolioHeat.currentHeatPct, effectiveHeatCap, globalWarnPct]);

  const quoteLabel = assetClass === 'stock' ? `${symbol}/USD` : `${symbol}/USDT`;

  return (
    <div className="rounded-xl qb-panel overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calculator className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Position Size, Leverage &amp; Portfolio Heat Guard ({quoteLabel})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Fixed-fractional risk sizing against exact Stop Loss, liquidation bounds, and open-book risk exposure
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] rounded-md text-xs">
            <button
              type="button"
              onClick={() => setSide('Long')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                side === 'Long'
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Long
            </button>
            {!longOnlyMode && (
              <button
                type="button"
                onClick={() => setSide('Short')}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
                  side === 'Short'
                    ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Short
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleLoadSetup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            Load Plan
          </button>
          {onLaunchPaperTrade && calc && calc.validDirection && (
            <button
              type="button"
              onClick={() =>
                onLaunchPaperTrade({
                  symbol,
                  assetClass,
                  side: side === 'Long' ? 'long' : 'short',
                  entryPrice: calc.entry,
                  stopLoss: calc.stop,
                  takeProfit: calc.tp1,
                  takeProfit2: suggestedTp2 ?? null,
                  sizeUsd: Math.max(10, Math.round(calc.requiredMarginUsd * 100) / 100),
                  leverage,
                  notes: `Sized via Risk Guard (${calc.riskPct}% risk · ${calc.rrRatio.toFixed(2)}R)`,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-600 to-indigo-600 text-white hover:from-sky-500 hover:to-indigo-500 transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Send to Paper Journal
            </button>
          )}
        </div>
      </div>

      {/* Live Portfolio Heat Progress Guard */}
      <div className="px-5 py-2.5 border-b border-slate-200 dark:border-white/[0.06] bg-slate-50/80 dark:bg-[#070B12] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Flame
            className={`w-3.5 h-3.5 ${
              calc && calc.validDirection && calc.heatExceeded
                ? 'text-rose-500 dark:text-rose-400'
                : portfolioHeat.currentHeatPct > effectiveHeatCap * 0.75
                  ? 'text-amber-500 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          />
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Live Portfolio Heat Guard:
          </span>
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
            Open ({portfolioHeat.openCount}) ={' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {portfolioHeat.currentHeatPct.toFixed(2)}%
            </strong>
            {calc && calc.validDirection && (
              <>
                {' '}
                → Projected{' '}
                <strong
                  className={
                    calc.heatExceeded
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-sky-700 dark:text-sky-300'
                  }
                >
                  {calc.projectedTotalHeatPct.toFixed(2)}%
                </strong>
              </>
            )}{' '}
            / Max Cap {effectiveHeatCap.toFixed(1)}%
          </span>
        </div>

        <div className="w-44 h-2 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              calc && calc.validDirection && calc.heatExceeded
                ? 'bg-rose-500'
                : (calc && calc.validDirection ? calc.projectedTotalHeatPct : portfolioHeat.currentHeatPct) >
                    effectiveHeatCap * 0.75
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
            }`}
            style={{
              width: `${Math.min(
                100,
                ((calc && calc.validDirection
                  ? calc.projectedTotalHeatPct
                  : portfolioHeat.currentHeatPct) /
                  Math.max(1, effectiveHeatCap)) *
                  100
              )}%`,
            }}
          />
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Inputs */}
        <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-600 dark:text-slate-400 block">Account Equity ($)</span>
            <input
              type="number"
              min="1"
              step="100"
              value={equityStr}
              onChange={(e) => setEquityStr(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </label>

          <label className="space-y-1">
            <span className="text-slate-600 dark:text-slate-400 block">Risk per Trade (%)</span>
            <div className="space-y-1">
              <input
                type="number"
                min="0.1"
                max="50"
                step="0.25"
                value={riskPctStr}
                onChange={(e) => setRiskPctStr(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
              <div className="flex items-center gap-1 font-mono text-[10px]">
                {['0.5', '1', '2', '5'].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setRiskPctStr(pct)}
                    className={`px-1.5 py-0.5 rounded border whitespace-nowrap ${
                      riskPctStr === pct
                        ? 'border-sky-500/45 bg-sky-500/20 text-sky-700 dark:text-sky-200'
                        : 'border-slate-300 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-slate-600 dark:text-slate-400 block">Leverage ({leverage}x)</span>
            <div className="space-y-1">
              <input
                type="range"
                min={1}
                max={50}
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="w-full accent-sky-500 cursor-pointer mt-2"
              />
              <div className="flex items-center gap-1 font-mono text-[10px]">
                {[1, 3, 5, 10, 20].map((lev) => (
                  <button
                    key={lev}
                    type="button"
                    onClick={() => setLeverage(lev)}
                    className={`px-1.5 py-0.5 rounded border whitespace-nowrap ${
                      leverage === lev
                        ? 'border-sky-500/45 bg-sky-500/20 text-sky-700 dark:text-sky-200'
                        : 'border-slate-300 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {lev}x
                  </button>
                ))}
              </div>
            </div>
          </label>

          <label className="space-y-1">
            <span className="text-slate-600 dark:text-slate-400 block">Entry Price ($)</span>
            <input
              type="number"
              min="0"
              step="any"
              value={entryStr}
              onChange={(e) => setEntryStr(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </label>

          <label className="space-y-1">
            <span className="text-slate-600 dark:text-slate-400 block">Stop Loss ($)</span>
            <input
              type="number"
              min="0"
              step="any"
              value={stopStr}
              onChange={(e) => setStopStr(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-rose-500/35 font-mono tabular-nums text-rose-700 dark:text-rose-300 focus:outline-none focus:border-rose-500"
            />
          </label>

          <label className="space-y-1">
            <span className="text-slate-600 dark:text-slate-400 block">Target TP1 ($)</span>
            <input
              type="number"
              min="0"
              step="any"
              value={tp1Str}
              onChange={(e) => setTp1Str(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-emerald-500/35 font-mono tabular-nums text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        {/* Outputs */}
        <div className="lg:col-span-6">
          {!calc ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-slate-200 dark:border-white/[0.06] rounded-lg p-4">
              Enter valid equity, entry, and stop-loss levels to compute position sizing.
            </div>
          ) : !calc.validDirection ? (
            <div className="h-full flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300 border border-rose-500/30 bg-rose-500/10 rounded-lg p-4">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{calc.error}</span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-slate-200 dark:bg-white/[0.07] rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.07] text-xs">
                <div className="p-3 bg-white dark:bg-[#080C14]">
                  <div className="text-slate-500 dark:text-slate-400">Position Size</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
                    {calc.qty >= 100
                      ? calc.qty.toLocaleString(undefined, { maximumFractionDigits: 1 })
                      : calc.qty.toFixed(4)}{' '}
                    {symbol}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    ${calc.notionalUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })} notional
                  </div>
                </div>

                <div className="p-3 bg-white dark:bg-[#080C14]">
                  <div className="text-slate-500 dark:text-slate-400">Required Margin</div>
                  <div
                    className={`font-mono tabular-nums text-sm font-semibold mt-0.5 ${
                      calc.marginExceedsEquity
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    ${calc.requiredMarginUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    Eff. Lev {calc.effectiveLeverage.toFixed(2)}x
                  </div>
                </div>

                <div className="p-3 bg-white dark:bg-[#080C14]">
                  <div className="text-slate-500 dark:text-slate-400">Est. Liquidation</div>
                  <div
                    className={`font-mono tabular-nums text-sm font-semibold mt-0.5 ${
                      calc.stopBeforeLiq
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatPrice(calc.liqPrice)}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {calc.stopBeforeLiq ? 'SL triggers safely first' : 'SL past liquidation'}
                  </div>
                </div>

                <div className="p-3 bg-white dark:bg-[#080C14]">
                  <div className="text-slate-500 dark:text-slate-400">Max Risk at SL</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                    -${calc.maxLossUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    -{calc.stopDistPct.toFixed(2)}% stop distance
                  </div>
                </div>

                <div className="p-3 bg-white dark:bg-[#080C14]">
                  <div className="text-slate-500 dark:text-slate-400">Projected Profit (TP1)</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    +${calc.tpProfitUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                  {calc.tp2ProfitUsd != null && calc.tp2ProfitUsd > 0 && (
                    <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      TP2: +${calc.tp2ProfitUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </div>
                  )}
                </div>

                <div className="p-3 bg-white dark:bg-[#080C14]">
                  <div className="text-slate-500 dark:text-slate-400">Risk : Reward</div>
                  <div
                    className={`font-mono tabular-nums text-sm font-semibold mt-0.5 ${
                      calc.rrRatio >= 1.5
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {calc.rrRatio.toFixed(2)} : 1
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {calc.rrRatio >= 2
                      ? 'High Asymmetric R:R'
                      : calc.rrRatio >= 1
                        ? 'Balanced'
                        : 'Sub-1R Caution'}
                  </div>
                </div>
              </div>

              {(!calc.stopBeforeLiq ||
                calc.marginExceedsEquity ||
                calc.heatExceeded ||
                calc.riskAboveGlobalWarn) && (
                <div className="px-3 py-2 rounded-lg border border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                  <span>
                    {calc.riskAboveGlobalWarn
                      ? `High-Risk Warning: ${calc.riskPct.toFixed(2)}% risk per trade exceeds the platform advisory limit of ${globalWarnPct}%.`
                      : calc.heatExceeded
                        ? `Portfolio Heat Guard Warning: Adding this ${calc.tradeHeatPct.toFixed(1)}% risk lifts total open heat to ${calc.projectedTotalHeatPct.toFixed(1)}% (exceeds ${effectiveHeatCap}% cap).`
                        : !calc.stopBeforeLiq
                          ? `Warning: Isolated liquidation (${formatPrice(calc.liqPrice)}) hits before your Stop Loss. Lower leverage or tighten SL.`
                          : 'Warning: Required margin exceeds Account Equity at current leverage.'}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
