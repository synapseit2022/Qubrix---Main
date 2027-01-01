import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Mail,
  Pause,
  Play,
  RefreshCw,
  Search,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CoinSummaryQuant } from '../types/quant.ts';
import {
  BullBearCandidate,
  classifyBullBearCandidates,
  hasFullMtfSetup,
} from '../utils/bullBearClassifier.ts';
import {
  downloadBullBearReportPdf,
  downloadCsvFile,
  downloadMarkdownReport,
  formatBullBearAsCsv,
  formatBullBearAsMarkdown,
} from '../utils/exportReport.ts';
import { formatCompactUsd, formatPct, formatPrice, formatTimestamp } from '../utils/format.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAutoCheckCountdown } from '../hooks/useAutoCheckCountdown.ts';
import { LivePriceValue } from './LivePriceValue.tsx';
import { TradeTrajectoryRuler } from './TradeTrajectoryRuler.tsx';

export type { BullBearCandidate };
export { classifyBullBearCandidates };

type MtfFilterMode = 'all' | 'full_mtf' | 'aligned';

interface BullBearRadarViewProps {
  summaries: CoinSummaryQuant[];
  loading: boolean;
  wsLive: boolean;
  longOnlyMode?: boolean;
  lastScanAt: number;
  autoCheckEnabled: boolean;
  autoCheckIntervalSec: number;
  nextCheckInSec?: number;
  onToggleAutoCheck: () => void;
  onChangeIntervalSec: (sec: number) => void;
  onTriggerScanNow: () => void;
  onSelectCoin: (symbol: string) => void;
  onOpenAlertModal: (symbol: string) => void;
  onOpenAccuracy?: () => void;
  onSetupDispatched?: () => void;
}

export function BullBearRadarView({
  summaries,
  loading,
  wsLive,
  longOnlyMode = false,
  lastScanAt,
  autoCheckEnabled,
  autoCheckIntervalSec,
  nextCheckInSec,
  onToggleAutoCheck,
  onChangeIntervalSec,
  onTriggerScanNow,
  onSelectCoin,
  onOpenAlertModal,
  onOpenAccuracy,
  onSetupDispatched,
}: BullBearRadarViewProps) {
  const { getToken, user } = useAuth();
  const computedCountdown = useAutoCheckCountdown(
    lastScanAt,
    autoCheckEnabled,
    autoCheckIntervalSec
  );
  const effectiveNextCheckInSec = nextCheckInSec ?? computedCountdown;
  const [search, setSearch] = useState('');
  const [minProb, setMinProb] = useState(55);
  const [mtfFilter, setMtfFilter] = useState<MtfFilterMode>('all');
  const [focusView, setFocusView] = useState<'both' | 'bullish' | 'bearish'>('both');
  const [sendingSymbol, setSendingSymbol] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<Record<string, string>>({});

  // Full 6-TF Deep MTF enrichment state
  const [deepEnrichedMap, setDeepEnrichedMap] = useState<Record<string, CoinSummaryQuant>>({});
  const [deepAnalyzingSymbols, setDeepAnalyzingSymbols] = useState<Set<string>>(new Set());
  const [deepPassActive, setDeepPassActive] = useState(false);
  const [exportPreparing, setExportPreparing] = useState(false);
  const [calcPulseMap, setCalcPulseMap] = useState<Record<string, number>>({});
  const calcSignatureRef = useRef<Map<string, string>>(new Map());
  const attemptedSymbolsRef = useRef<Map<string, number>>(new Map());
  const deepInFlightRef = useRef(false);

  const effectiveFocusView: 'both' | 'bullish' | 'bearish' = longOnlyMode ? 'bullish' : focusView;

  // Merge live WS/overview prices with deep 6-TF MTF analysis results
  const mergedSummaries = useMemo(() => {
    if (Object.keys(deepEnrichedMap).length === 0) return summaries;
    return summaries.map((s) => {
      const sym = s.asset.symbol.toUpperCase();
      const deep = deepEnrichedMap[sym];
      if (!deep) return s;
      return {
        ...deep,
        asset: {
          ...deep.asset,
          currentPrice: s.asset.currentPrice > 0 ? s.asset.currentPrice : deep.asset.currentPrice,
          change24hPct: s.asset.change24hPct,
          volume24h: s.asset.volume24h > 0 ? s.asset.volume24h : deep.asset.volume24h,
        },
      };
    });
  }, [summaries, deepEnrichedMap]);

  const { bullish, bearish } = useMemo(
    () => classifyBullBearCandidates(mergedSummaries),
    [mergedSummaries]
  );

  // Trigger smooth slide-in + pulse animation whenever a symbol's 24H Target or Entry Zone calculation finishes/updates
  useEffect(() => {
    const bumped: Record<string, number> = {};
    let hasUpdates = false;
    for (const s of mergedSummaries) {
      const sym = s.asset.symbol.toUpperCase();
      const f24 = s.forecast24h;
      const cp = s.consensusPlan;
      if (!f24 && !cp) continue;
      const sig = [
        f24 ? `${f24.predictedPrice.toPrecision(6)}:${f24.expectedChangePct.toFixed(2)}` : '',
        cp
          ? `${cp.entryPrice.toPrecision(6)}:${cp.entryZoneLow.toPrecision(6)}:${cp.entryZoneHigh.toPrecision(6)}:${cp.stopLoss.toPrecision(6)}:${cp.takeProfit1.toPrecision(6)}`
          : '',
        deepEnrichedMap[sym] ? `deep:${deepEnrichedMap[sym].asset.lastUpdated}` : `scan:${lastScanAt}`,
      ].join('|');
      const prevSig = calcSignatureRef.current.get(sym);
      if (prevSig !== sig) {
        calcSignatureRef.current.set(sym, sig);
        if (prevSig !== undefined || deepEnrichedMap[sym] || lastScanAt > 0) {
          bumped[sym] = (calcPulseMap[sym] ?? 0) + 1;
          hasUpdates = true;
        }
      }
    }
    if (hasUpdates) {
      setCalcPulseMap((prev) => {
        const next = { ...prev };
        for (const sym of Object.keys(bumped)) {
          next[sym] = (prev[sym] ?? 0) + 1;
        }
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergedSummaries, deepEnrichedMap, lastScanAt]);

  const applyCandidateFilters = useCallback(
    (list: BullBearCandidate[]) => {
      const q = search.trim().toLowerCase();
      return list.filter((c) => {
        if (c.probabilityScore < minProb) return false;
        if (
          q &&
          !c.summary.asset.symbol.toLowerCase().includes(q) &&
          !c.summary.asset.name.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (mtfFilter === 'full_mtf' && !hasFullMtfSetup(c.summary)) return false;
        if (mtfFilter === 'aligned') {
          const act = c.summary.consensusPlan?.action;
          if (!hasFullMtfSetup(c.summary)) return false;
          if (c.direction === 'bullish' && act !== 'LONG') return false;
          if (c.direction === 'bearish' && act !== 'SHORT') return false;
        }
        return true;
      });
    },
    [search, minProb, mtfFilter]
  );

  const filteredBull = useMemo(
    () => applyCandidateFilters(bullish),
    [applyCandidateFilters, bullish]
  );

  const filteredBear = useMemo(
    () => (longOnlyMode ? [] : applyCandidateFilters(bearish)),
    [applyCandidateFilters, bearish, longOnlyMode]
  );

  const runDeepMtfBatch = useCallback(
    async (targetSymbols: string[], force = false): Promise<Record<string, CoinSummaryQuant>> => {
      const unique = Array.from(
        new Set(targetSymbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
      ).slice(0, 36);
      if (unique.length === 0) return {};

      const now = Date.now();
      for (const sym of unique) {
        attemptedSymbolsRef.current.set(sym, now);
      }

      setDeepAnalyzingSymbols((prev) => {
        const next = new Set(prev);
        unique.forEach((s) => next.add(s));
        return next;
      });

      const collected: Record<string, CoinSummaryQuant> = {};
      try {
        const token = await getToken();
        const chunkSize = 18;
        const chunks: string[][] = [];
        for (let i = 0; i < unique.length; i += chunkSize) {
          chunks.push(unique.slice(i, i + chunkSize));
        }

        await Promise.all(
          chunks.map(async (chunk) => {
            const res = await siteFetch('/api/market/radar/deep-mtf', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({ symbols: chunk, force }),
            });
            if (res.ok) {
              const json = (await res.json()) as { enriched?: CoinSummaryQuant[] };
              const enrichedList = Array.isArray(json.enriched) ? json.enriched : [];
              if (enrichedList.length > 0) {
                setDeepEnrichedMap((prev) => {
                  const next = { ...prev };
                  for (const item of enrichedList) {
                    const k = item.asset.symbol.toUpperCase();
                    next[k] = item;
                    collected[k] = item;
                  }
                  return next;
                });
              }
            }
          })
        );
      } catch {
        // Non-fatal network error; fallback summary stays rendered
      } finally {
        setDeepAnalyzingSymbols((prev) => {
          const next = new Set(prev);
          unique.forEach((s) => next.delete(s));
          return next;
        });
      }
      return collected;
    },
    [getToken]
  );

  // Automatic background 6-TF Deep MTF analysis for visible radar candidates missing Full MTF
  useEffect(() => {
    if (!user || summaries.length === 0 || deepInFlightRef.current) return;
    const now = Date.now();
    const retryAfterMs = 150_000;

    const visiblePool = [
      ...(effectiveFocusView !== 'bearish' ? bullish : []),
      ...(effectiveFocusView !== 'bullish' && !longOnlyMode ? bearish : []),
    ].filter((c) => c.probabilityScore >= minProb);

    const q = search.trim().toLowerCase();
    const prioritized = visiblePool.filter((c) => {
      if (
        q &&
        !c.summary.asset.symbol.toLowerCase().includes(q) &&
        !c.summary.asset.name.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (hasFullMtfSetup(c.summary)) return false;
      const sym = c.summary.asset.symbol.toUpperCase();
      const lastTry = attemptedSymbolsRef.current.get(sym) ?? 0;
      return now - lastTry > retryAfterMs;
    });

    if (prioritized.length === 0) return;

    const batch = prioritized.slice(0, 18).map((c) => c.summary.asset.symbol.toUpperCase());
    deepInFlightRef.current = true;
    setDeepPassActive(true);
    void runDeepMtfBatch(batch, false).finally(() => {
      deepInFlightRef.current = false;
      setDeepPassActive(false);
    });
  }, [
    user,
    summaries,
    bullish,
    bearish,
    minProb,
    search,
    effectiveFocusView,
    longOnlyMode,
    runDeepMtfBatch,
  ]);

  const handleManualDeepMtfScan = async () => {
    const visibleSymbols = [
      ...filteredBull.map((c) => c.summary.asset.symbol),
      ...filteredBear.map((c) => c.summary.asset.symbol),
    ].slice(0, 36);
    if (visibleSymbols.length === 0) return;
    setDeepPassActive(true);
    try {
      await runDeepMtfBatch(visibleSymbols, true);
    } finally {
      setDeepPassActive(false);
    }
  };

  const handleSendRadarSetup = async (sym: string) => {
    if (!user) {
      setSentNotice((prev) => ({ ...prev, [sym]: 'Sign in to send notifications' }));
      return;
    }
    setSendingSymbol(sym);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/alerts/send-setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          symbol: sym,
          assetClass: 'crypto',
          trackTargets: false,
          sendEmail: true,
          respectLongOnly: longOnlyMode,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setSentNotice((prev) => ({
        ...prev,
        [sym]: json.emailSent ? 'Site + Email Sent' : 'Site Notif Sent',
      }));
      onSetupDispatched?.();
    } catch (err) {
      setSentNotice((prev) => ({
        ...prev,
        [sym]: err instanceof Error ? err.message : 'Send failed',
      }));
    } finally {
      setSendingSymbol(null);
    }
  };

  const highConvictionCount =
    filteredBull.filter((c) => c.probabilityScore >= 72).length +
    filteredBear.filter((c) => c.probabilityScore >= 72).length;

  const fullMtfReadyCount =
    filteredBull.filter((c) => hasFullMtfSetup(c.summary)).length +
    filteredBear.filter((c) => hasFullMtfSetup(c.summary)).length;
  const totalFilteredCount = filteredBull.length + filteredBear.length;

  const spotlightCards = useMemo(() => {
    const cards: Array<{
      slotLabel: string;
      candidate: BullBearCandidate;
      accent: 'emerald' | 'rose' | 'sky';
    }> = [];

    if (filteredBull[0]) {
      cards.push({
        slotLabel: '#1 Bullish Conviction',
        candidate: filteredBull[0],
        accent: 'emerald',
      });
    }
    if (!longOnlyMode && filteredBear[0]) {
      cards.push({
        slotLabel: '#1 Bearish Conviction',
        candidate: filteredBear[0],
        accent: 'rose',
      });
    } else if (filteredBull[1]) {
      cards.push({
        slotLabel: '#2 Bullish Conviction',
        candidate: filteredBull[1],
        accent: 'emerald',
      });
    }

    const pool = [...filteredBull, ...(longOnlyMode ? [] : filteredBear)].filter(
      (c) => !cards.some((existing) => existing.candidate.summary.asset.symbol === c.summary.asset.symbol)
    );
    const fullMtfPool = pool.filter((c) => hasFullMtfSetup(c.summary));
    const bestRrCandidate = [...(fullMtfPool.length > 0 ? fullMtfPool : pool)].sort((a, b) => {
      const rrA =
        a.summary.consensusPlan?.riskReward1 ??
        a.summary.forecast24h?.priceIdea?.riskRewardRatio ??
        0;
      const rrB =
        b.summary.consensusPlan?.riskReward1 ??
        b.summary.forecast24h?.priceIdea?.riskRewardRatio ??
        0;
      if (rrB !== rrA) return rrB - rrA;
      return b.probabilityScore - a.probabilityScore;
    })[0];

    if (bestRrCandidate) {
      cards.push({
        slotLabel: hasFullMtfSetup(bestRrCandidate.summary)
          ? '#1 Best R:R Full MTF'
          : 'Top Asymmetric R:R',
        candidate: bestRrCandidate,
        accent: 'sky',
      });
    }
    return cards;
  }, [filteredBull, filteredBear, longOnlyMode]);

  const hasExportableRows = filteredBull.length > 0 || filteredBear.length > 0;

  const prepareEnrichedPayload = async (overrideFocus?: 'both' | 'bullish' | 'bearish') => {
    const targetFocus = longOnlyMode ? 'bullish' : (overrideFocus ?? effectiveFocusView);
    const activeRows = [
      ...(targetFocus !== 'bearish' ? filteredBull : []),
      ...(targetFocus !== 'bullish' && !longOnlyMode ? filteredBear : []),
    ];
    const missingSymbols = activeRows
      .filter((c) => !hasFullMtfSetup(c.summary))
      .map((c) => c.summary.asset.symbol.toUpperCase())
      .slice(0, 36);

    if (missingSymbols.length === 0) {
      return {
        bullish: filteredBull,
        bearish: longOnlyMode ? [] : filteredBear,
        totalTracked: mergedSummaries.length,
        minProbability: minProb,
        focusView: targetFocus,
        searchQuery: search,
        scanMode: (wsLive ? 'WS Live' : 'REST Poll') as 'WS Live' | 'REST Poll',
        lastScanAt,
      };
    }

    setExportPreparing(true);
    try {
      const freshlyCollected = await runDeepMtfBatch(missingSymbols, false);
      const nextMap = { ...deepEnrichedMap, ...freshlyCollected };
      const nextMerged = summaries.map((s) => {
        const deep = nextMap[s.asset.symbol.toUpperCase()];
        if (!deep) return s;
        return {
          ...deep,
          asset: {
            ...deep.asset,
            currentPrice: s.asset.currentPrice > 0 ? s.asset.currentPrice : deep.asset.currentPrice,
            change24hPct: s.asset.change24hPct,
            volume24h: s.asset.volume24h > 0 ? s.asset.volume24h : deep.asset.volume24h,
          },
        };
      });
      const reclassified = classifyBullBearCandidates(nextMerged);
      return {
        bullish: applyCandidateFilters(reclassified.bullish),
        bearish: longOnlyMode ? [] : applyCandidateFilters(reclassified.bearish),
        totalTracked: nextMerged.length,
        minProbability: minProb,
        focusView: targetFocus,
        searchQuery: search,
        scanMode: (wsLive ? 'WS Live' : 'REST Poll') as 'WS Live' | 'REST Poll',
        lastScanAt,
      };
    } finally {
      setExportPreparing(false);
    }
  };

  const handleDownloadPdf = async (overrideFocus?: 'both' | 'bullish' | 'bearish') => {
    const payload = await prepareEnrichedPayload(overrideFocus);
    downloadBullBearReportPdf(payload);
  };

  const handleDownloadCsv = async () => {
    const payload = await prepareEnrichedPayload();
    const slug =
      effectiveFocusView === 'bullish'
        ? 'bullish'
        : effectiveFocusView === 'bearish'
          ? 'bearish'
          : 'bull-bear';
    downloadCsvFile(
      `qubrix-${slug}-radar-${new Date().toISOString().slice(0, 10)}.csv`,
      formatBullBearAsCsv(payload)
    );
  };

  const handleDownloadMarkdown = async () => {
    const payload = await prepareEnrichedPayload();
    const slug =
      effectiveFocusView === 'bullish'
        ? 'bullish'
        : effectiveFocusView === 'bearish'
          ? 'bearish'
          : 'bull-bear';
    downloadMarkdownReport(
      `qubrix-${slug}-radar-${new Date().toISOString().slice(0, 10)}.md`,
      formatBullBearAsMarkdown(payload)
    );
  };

  const renderCandidateCard = (item: BullBearCandidate) => {
    const { summary, direction, probabilityScore, reasons } = item;
    const isBull = direction === 'bullish';
    const symUpper = summary.asset.symbol.toUpperCase();
    const calcRev = calcPulseMap[symUpper] ?? 0;
    const f24 = summary.forecast24h;
    const cp = summary.consensusPlan;
    const mtfList = summary.mtfConfluence ?? [];
    const isFullMtf = hasFullMtfSetup(summary);
    const isAnalyzing = deepAnalyzingSymbols.has(symUpper);
    const bullProb = f24?.bullishProb ?? (isBull ? probabilityScore : 100 - probabilityScore);
    const bearProb = f24?.bearishProb ?? (isBull ? 100 - probabilityScore : probabilityScore);

    const cpMatchesDirection =
      cp != null &&
      cp.entryPrice > 0 &&
      (isBull
        ? cp.bias !== 'Short' && cp.stopLoss < cp.entryPrice && cp.takeProfit1 > cp.entryPrice
        : cp.bias !== 'Long' && cp.stopLoss > cp.entryPrice && cp.takeProfit1 < cp.entryPrice);

    const mtfStatusTone = !cp
      ? 'text-slate-400 border-white/[0.08] bg-white/[0.03]'
      : cp.action === 'LONG'
        ? 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10'
        : cp.action === 'SHORT'
          ? 'text-rose-300 border-rose-400/35 bg-rose-500/10'
          : 'text-amber-300 border-amber-400/35 bg-amber-500/10';

    return (
      <div
        key={summary.asset.symbol}
        className="p-4 bg-[#0B1019] hover:bg-[#0F1623] transition-colors space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <button
            onClick={() => onSelectCoin(summary.asset.symbol)}
            className="flex items-center gap-3 text-left min-w-0 group"
          >
            {summary.asset.image ? (
              <img
                src={summary.asset.image}
                alt={summary.asset.symbol}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full bg-white/[0.04] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-xs font-mono text-slate-200 shrink-0">
                {summary.asset.symbol.slice(0, 2)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-bold text-sm text-slate-50 group-hover:text-sky-300 transition-colors">
                  {summary.asset.symbol}/USDT
                </span>
                <span
                  className={`text-xs font-mono font-semibold ${
                    isBull ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {probabilityScore}% {isBull ? 'Bull Watch' : 'Bear Watch'}
                </span>
                {cp && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${mtfStatusTone}`}
                  >
                    {isFullMtf ? 'Full MTF' : 'MTF'} · {cp.action} ({cp.alignedTimeframes}/
                    {Math.max(1, cp.totalTimeframes)} TFs)
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400 truncate max-w-[260px]">
                {summary.asset.name} · Vol {formatCompactUsd(summary.asset.volume24h)}
              </div>
            </div>
          </button>

          <div className="text-right font-mono tabular-nums shrink-0">
            <LivePriceValue
              price={summary.asset.currentPrice}
              className="text-sm font-semibold text-slate-100 block"
            />
            <div
              className={`text-xs font-medium ${
                summary.asset.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatPct(summary.asset.change24hPct)} (24H)
            </div>
          </div>
        </div>

        {/* Bull vs Bear Probability Split & 24H Price Target Card */}
        <div className="space-y-1.5">
          {f24 ? (
            <div
              key={`target-${symUpper}-${calcRev}`}
              className="qb-calc-slide-pulse rounded-lg border border-sky-400/20 bg-[#070B12] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
            >
              <span className="text-emerald-400">Bull {bullProb}%</span>
              <span className="text-sky-200 font-semibold">
                24H Price Target: {formatPrice(f24.predictedPrice)} ({formatPct(f24.expectedChangePct)})
              </span>
              <span className="text-rose-400">Bear {bearProb}%</span>
            </div>
          ) : (
            <div className="flex flex-wrap justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
              <span className="text-emerald-400">Bull {bullProb}%</span>
              <span className="text-amber-300/90">
                {isAnalyzing ? 'Running Deep 6-TF MTF...' : 'Awaiting Deep MTF Target'}
              </span>
              <span className="text-rose-400">Bear {bearProb}%</span>
            </div>
          )}
          <div className="h-1.5 rounded-full overflow-hidden flex bg-white/[0.06]">
            <div style={{ width: `${bullProb}%` }} className="bg-emerald-500" />
            <div
              style={{ width: `${Math.max(0, 100 - bullProb - bearProb)}%` }}
              className="bg-amber-400/60"
            />
            <div style={{ width: `${bearProb}%` }} className="bg-rose-500" />
          </div>
        </div>

        {/* Full MTF Setup Strip (6 Timeframes + HTF/LTF Bias + Accurate Entry Zone / TP1 / TP2 / SL) */}
        {cpMatchesDirection && cp ? (
          <div className="rounded-lg border border-white/[0.08] bg-[#070B12] overflow-hidden">
            <div className="px-2.5 py-1.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
                <Layers className="w-3 h-3 text-sky-400 shrink-0" />
                <span className="font-semibold text-slate-200">{cp.setupMode}</span>
                <span className="text-slate-600">·</span>
                <span>
                  HTF{' '}
                  <strong
                    className={
                      cp.htfBias === 'Bullish'
                        ? 'text-emerald-400'
                        : cp.htfBias === 'Bearish'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                    }
                  >
                    {cp.htfBias}
                  </strong>
                </span>
                <span className="text-slate-600">/</span>
                <span>
                  LTF{' '}
                  <strong
                    className={
                      cp.ltfBias === 'Bullish'
                        ? 'text-emerald-400'
                        : cp.ltfBias === 'Bearish'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                    }
                  >
                    {cp.ltfBias}
                  </strong>
                </span>
              </div>
              {mtfList.length > 0 && (
                <div className="flex items-center gap-1">
                  {mtfList.map((tf) => (
                    <span
                      key={tf.timeframe}
                      title={`${tf.timeframe.toUpperCase()}: ${tf.trend} (RSI ${tf.rsi14 ?? '—'})`}
                      className={`px-1 py-0.5 rounded text-[9px] uppercase ${
                        tf.trend === 'Bullish'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : tf.trend === 'Bearish'
                            ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-white/[0.05] text-slate-400'
                      }`}
                    >
                      {tf.timeframe}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-white/[0.06] text-[11px] font-mono tabular-nums">
              <div
                key={`entry-${symUpper}-${calcRev}`}
                className="qb-calc-slide-pulse px-2.5 py-2 bg-[#070B12]"
              >
                <div className="font-sans text-[10px] text-slate-500">Entry Zone</div>
                <div className="text-slate-100 font-semibold truncate">
                  {formatPrice(cp.entryPrice)}
                </div>
                <div className="text-[9.5px] text-slate-400 truncate">
                  {formatPrice(cp.entryZoneLow)} – {formatPrice(cp.entryZoneHigh)}
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#070B12]">
                <div className="font-sans text-[10px] text-slate-500">Stop Loss</div>
                <div className="text-rose-400 font-semibold truncate">
                  {formatPrice(cp.stopLoss)}
                </div>
                <div className="text-[9.5px] text-rose-300/80">-{Math.abs(cp.slPct).toFixed(2)}%</div>
              </div>
              <div className="px-2.5 py-2 bg-[#070B12]">
                <div className="font-sans text-[10px] text-slate-500">TP 1</div>
                <div className="text-emerald-400 font-semibold truncate">
                  {formatPrice(cp.takeProfit1)}
                </div>
                <div className="text-[9.5px] text-emerald-300/80">
                  +{Math.abs(cp.tp1Pct).toFixed(2)}% · {cp.riskReward1}:1
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#070B12]">
                <div className="font-sans text-[10px] text-slate-500">TP 2</div>
                <div className="text-emerald-300 font-semibold truncate">
                  {formatPrice(cp.takeProfit2)}
                </div>
                <div className="text-[9.5px] text-emerald-200/80">
                  +{Math.abs(cp.tp2Pct).toFixed(2)}% · {cp.riskReward2}:1
                </div>
              </div>
              <div className="px-2.5 py-2 bg-[#070B12] col-span-2 sm:col-span-1">
                <div className="font-sans text-[10px] text-slate-500">TP1 Odds</div>
                <div className="text-sky-300 font-semibold">{cp.tp1HitProbPct}%</div>
                <div className="text-[9.5px] text-slate-400">Conf {cp.confidencePct}%</div>
              </div>
            </div>

            <div className="px-2.5 py-2 border-t border-white/[0.06] bg-[#070B12]">
              <TradeTrajectoryRuler
                direction={isBull ? 'long' : 'short'}
                currentPrice={summary.asset.currentPrice}
                entryPrice={cp.entryPrice}
                stopLoss={cp.stopLoss}
                takeProfit1={cp.takeProfit1}
                takeProfit2={cp.takeProfit2}
              />
            </div>
          </div>
        ) : (
          <div className="px-3 py-2 rounded-lg border border-white/[0.07] bg-[#070B12] flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-400">
              {isAnalyzing
                ? `Fetching 6-TF candles (15m–1D) & L2 Order Book for ${summary.asset.symbol}...`
                : 'Deep 6-TF MTF plan not yet synced for this discovery mover.'}
            </span>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void runDeepMtfBatch([summary.asset.symbol], true)}
              className="px-2.5 py-1 text-[11px] font-medium rounded border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 whitespace-nowrap"
            >
              {isAnalyzing ? 'Analyzing...' : 'Run Full MTF'}
            </button>
          </div>
        )}

        {/* Quantitative Detection Drivers */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
          <div className="text-xs text-slate-300 truncate" title={reasons.join(' · ')}>
            {sentNotice[summary.asset.symbol] ? (
              <span className="font-mono text-sky-300">{sentNotice[summary.asset.symbol]}</span>
            ) : (
              reasons.join(' · ')
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => handleSendRadarSetup(summary.asset.symbol)}
              disabled={sendingSymbol === summary.asset.symbol}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors whitespace-nowrap"
              title={`Send ${summary.asset.symbol} Entry / TP1 / TP2 / SL setup to Notifications & Email`}
            >
              <Mail className="w-3 h-3" />
              {sendingSymbol === summary.asset.symbol ? 'Sending...' : 'Send Setup'}
            </button>
            <button
              onClick={() => onOpenAlertModal(summary.asset.symbol)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:border-sky-400/40 hover:text-sky-300 transition-colors whitespace-nowrap"
              title={`Set price alert for ${summary.asset.symbol}`}
            >
              <Bell className="w-3 h-3" />
              Alert
            </button>
            <button
              onClick={() => onSelectCoin(summary.asset.symbol)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-sky-500/15 border border-sky-400/25 text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
            >
              Analyze <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Continuous Auto-Checking Control Header */}
      <div className="p-5 rounded-xl qb-panel-elevated space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-slate-50">
                {longOnlyMode
                  ? 'Automatic Long Trajectory Radar · Full MTF'
                  : 'Automatic Bull / Bear Trajectory Radar · Full MTF'}
              </h2>
              {autoCheckEnabled && (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Auto-Checking Live
                </span>
              )}
              {(deepPassActive || deepAnalyzingSymbols.size > 0) && (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-sky-300">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Deep 6-TF MTF Analyzing ({deepAnalyzingSymbols.size})
                </span>
              )}
              {longOnlyMode && (
                <span className="px-2 py-0.5 text-[11px] font-mono rounded border border-emerald-400/35 bg-emerald-500/10 text-emerald-300">
                  Short Signals OFF · Longs Only
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {longOnlyMode
                ? `Continuously scans all ${mergedSummaries.length} tracked coins and runs Full 6-TF MTF deep analysis (15m–1D + L2 Order Book) for accurate 24H Target, Entry Zone, Stop Loss, TP1 & TP2.`
                : `Continuously scans all ${mergedSummaries.length} tracked coins and runs Full 6-TF MTF deep analysis (15m–1D + L2 Order Book + Derivatives) for accurate 24H Target, Entry Zone, Stop Loss, TP1 & TP2.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onToggleAutoCheck}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                autoCheckEnabled
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-white/[0.1] bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
              }`}
            >
              {autoCheckEnabled ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {autoCheckEnabled ? `Auto (${effectiveNextCheckInSec}s)` : 'Paused'}
            </button>

            <select
              value={autoCheckIntervalSec}
              onChange={(e) => onChangeIntervalSec(Number(e.target.value))}
              aria-label="Auto-check interval"
              className="px-2.5 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 font-mono"
            >
              <option value={30}>Every 30s</option>
              <option value={45}>Every 45s</option>
              <option value={60}>Every 60s</option>
              <option value={90}>Every 90s</option>
            </select>

            <button
              onClick={onTriggerScanNow}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Check Now
            </button>

            <button
              onClick={() => void handleManualDeepMtfScan()}
              disabled={deepPassActive || !hasExportableRows}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-400/35 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              title="Re-run Full 6-Timeframe MTF deep analysis on top visible candidates"
            >
              <Layers className={`w-3.5 h-3.5 ${deepPassActive ? 'animate-pulse' : ''}`} />
              <span>{deepPassActive ? 'Deep MTF...' : 'Deep MTF Scan'}</span>
            </button>

            {onOpenAccuracy && (
              <button
                onClick={onOpenAccuracy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0"
                title="Check whether previous Bull & Bear calls hit their target goals"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Goal Hit History</span>
              </button>
            )}

            <div className="flex items-center gap-1.5 pl-1 border-l border-white/[0.08]">
              <button
                onClick={() => void handleDownloadPdf()}
                disabled={!hasExportableRows || exportPreparing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                title="Enrich all visible candidates with Full MTF levels and download PDF Report"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {exportPreparing
                    ? 'Preparing MTF...'
                    : effectiveFocusView === 'bullish'
                      ? 'Longs PDF'
                      : effectiveFocusView === 'bearish'
                        ? 'Bearish PDF'
                        : 'Bull & Bear PDF'}
                </span>
              </button>
              <button
                onClick={() => void handleDownloadCsv()}
                disabled={!hasExportableRows || exportPreparing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                title="Export Bull & Bear data to CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                onClick={() => void handleDownloadMarkdown()}
                disabled={!hasExportableRows || exportPreparing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                title="Export Bull & Bear briefing to Markdown"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.MD</span>
              </button>
            </div>
          </div>
        </div>

        {/* Hairline Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.07] text-xs">
          <div className="p-3.5 bg-[#080C14]">
            <div className="text-slate-400">Likely Going Bullish (Long)</div>
            <div className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-400">
              {filteredBull.length} Coins
            </div>
          </div>
          <div className="p-3.5 bg-[#080C14]">
            <div className="text-slate-400">Short / Bearish Signals</div>
            <div
              className={`mt-1 font-mono tabular-nums text-lg font-bold ${
                longOnlyMode ? 'text-slate-500' : 'text-rose-400'
              }`}
            >
              {longOnlyMode ? 'OFF (Hidden)' : `${filteredBear.length} Coins`}
            </div>
          </div>
          <div className="p-3.5 bg-[#080C14]">
            <div className="text-slate-400">Full MTF Setup Ready</div>
            <div className="mt-1 font-mono tabular-nums text-lg font-bold text-sky-300">
              {fullMtfReadyCount}/{totalFilteredCount}
            </div>
          </div>
          <div className="p-3.5 bg-[#080C14]">
            <div className="text-slate-400">High Conviction (72%+)</div>
            <div className="mt-1 font-mono tabular-nums text-lg font-bold text-indigo-300">
              {highConvictionCount} Setups
            </div>
          </div>
          <div className="p-3.5 bg-[#080C14]">
            <div className="text-slate-400">Live Sync Telemetry</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-200">
              {wsLive ? 'WS Live' : 'REST Poll'} · {formatTimestamp(lastScanAt)}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-[200px] max-w-xs flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter radar by coin..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
            </div>

            <select
              value={minProb}
              onChange={(e) => setMinProb(Number(e.target.value))}
              aria-label="Minimum conviction threshold"
              className="px-3 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 font-mono"
            >
              <option value={50}>Min Likelihood: 50%+</option>
              <option value={55}>Moderate: 55%+</option>
              <option value={65}>Strong: 65%+</option>
              <option value={75}>High Conviction: 75%+</option>
            </select>

            <select
              value={mtfFilter}
              onChange={(e) => setMtfFilter(e.target.value as MtfFilterMode)}
              aria-label="Full MTF Setup filter"
              className="px-3 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200 font-mono"
            >
              <option value="all">All Radar Setups</option>
              <option value="full_mtf">Full MTF Setup Only (6-TF)</option>
              <option value="aligned">Aligned MTF Only (LONG / SHORT)</option>
            </select>
          </div>

          {!longOnlyMode ? (
            <div className="flex items-center gap-0.5 p-1 bg-[#06090F] border border-white/[0.08] rounded-lg text-xs">
              {(
                [
                  ['both', 'Split Bull / Bear'],
                  ['bullish', 'Bullish Watch Only'],
                  ['bearish', 'Bearish Watch Only'],
                ] as const
              ).map(([key, lbl]) => (
                <button
                  key={key}
                  onClick={() => setFocusView(key)}
                  className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                    focusView === key
                      ? 'bg-sky-500/20 text-sky-200 font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          ) : (
            <span className="px-3 py-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 text-xs font-mono text-emerald-300">
              Longs-Only View Active · Full MTF
            </span>
          )}
        </div>
      </div>

      {/* High-Conviction Radar Spotlight */}
      {spotlightCards.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {spotlightCards.map(({ slotLabel, candidate, accent }) => {
            const sym = candidate.summary.asset.symbol;
            const spot = candidate.summary.asset.currentPrice;
            const f24 = candidate.summary.forecast24h;
            const cp = candidate.summary.consensusPlan;
            const pi = f24?.priceIdea;
            const sl = cp?.stopLoss ?? pi?.stopLoss ?? 0;
            const entry =
              cp?.entryPrice ??
              (pi && pi.entryZoneLow > 0 && pi.entryZoneHigh > 0
                ? (pi.entryZoneLow + pi.entryZoneHigh) / 2
                : spot);
            const tp1 = cp?.takeProfit1 ?? pi?.takeProfit1 ?? 0;
            const tp2 = cp?.takeProfit2 ?? pi?.takeProfit2 ?? 0;
            const rr = cp?.riskReward1 ?? pi?.riskRewardRatio ?? null;
            const isLong = candidate.direction === 'bullish';
            const borderCls =
              accent === 'emerald'
                ? 'border-emerald-500/25 hover:border-emerald-400/45'
                : accent === 'rose'
                  ? 'border-rose-500/25 hover:border-rose-400/45'
                  : 'border-sky-500/25 hover:border-sky-400/45';
            const slotCls =
              accent === 'emerald'
                ? 'text-emerald-300'
                : accent === 'rose'
                  ? 'text-rose-300'
                  : 'text-sky-300';

            return (
              <div
                key={`${slotLabel}-${sym}`}
                className={`qb-card-interactive rounded-xl qb-panel border ${borderCls} p-4 flex flex-col justify-between gap-3 transition-colors`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className={`text-[11px] font-medium flex items-center gap-1 ${slotCls}`}>
                      <Target className="w-3 h-3" />
                      {slotLabel}
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="font-display font-bold text-base text-slate-50">{sym}</span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {candidate.probabilityScore}% Prob
                      </span>
                      {rr != null && rr > 0 && (
                        <span className="text-[11px] font-mono text-amber-300">
                          {rr.toFixed(1)}R
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <LivePriceValue price={spot} className="text-sm font-semibold text-slate-100 block" />
                    <span
                      className={`text-[11px] font-medium ${
                        (f24?.expectedChangePct ?? candidate.summary.asset.change24hPct) >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      24H {f24 ? formatPct(f24.expectedChangePct) : formatPct(candidate.summary.asset.change24hPct)}
                    </span>
                  </div>
                </div>

                {sl > 0 && tp1 > 0 && (
                  <TradeTrajectoryRuler
                    direction={isLong ? 'long' : 'short'}
                    currentPrice={spot}
                    entryPrice={entry}
                    stopLoss={sl}
                    takeProfit1={tp1}
                    takeProfit2={tp2}
                    compact
                  />
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-400 truncate">
                    {candidate.summary.asset.name} · {hasFullMtfSetup(candidate.summary) ? 'Full 6-TF' : 'ML Setup'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectCoin(sym)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-400/25 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25 transition-colors shrink-0"
                  >
                    Analyze <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Automatic Split Bull / Bear Candidates */}
      <div
        className={`grid grid-cols-1 ${effectiveFocusView === 'both' ? 'xl:grid-cols-2' : ''} gap-5`}
      >
        {(effectiveFocusView === 'both' || effectiveFocusView === 'bullish') && (
          <section className="rounded-xl qb-panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.07] bg-[#080C14] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-50">
                  Coins Likely Going Bullish (Long MTF Setups)
                </h3>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono tabular-nums text-xs text-emerald-400 flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5" /> {filteredBull.length} detected
                </span>
                {filteredBull.length > 0 && (
                  <button
                    onClick={() => void handleDownloadPdf('bullish')}
                    disabled={exportPreparing}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-45 transition-colors whitespace-nowrap"
                    title="Download Bullish-only PDF Report"
                  >
                    <FileText className="w-3 h-3" />
                    {exportPreparing ? 'Preparing...' : 'Bull PDF'}
                  </button>
                )}
              </div>
            </div>
            {filteredBull.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No bullish setups above {minProb}% conviction match the current MTF filter. Lower threshold or switch MTF filter to All Radar Setups.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[680px] overflow-y-auto">
                {filteredBull.map(renderCandidateCard)}
              </div>
            )}
          </section>
        )}

        {!longOnlyMode &&
          (effectiveFocusView === 'both' || effectiveFocusView === 'bearish') && (
            <section className="rounded-xl qb-panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/[0.07] bg-[#080C14] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingDown className="w-4 h-4 text-rose-400" />
                  <h3 className="text-sm font-semibold text-slate-50">
                    Coins Likely Going Bearish (Short MTF Setups)
                  </h3>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono tabular-nums text-xs text-rose-400 flex items-center gap-1">
                    <ArrowDownRight className="w-3.5 h-3.5" /> {filteredBear.length} detected
                  </span>
                  {filteredBear.length > 0 && (
                    <button
                      onClick={() => void handleDownloadPdf('bearish')}
                      disabled={exportPreparing}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 disabled:opacity-45 transition-colors whitespace-nowrap"
                      title="Download Bearish-only PDF Report"
                    >
                      <FileText className="w-3 h-3" />
                      {exportPreparing ? 'Preparing...' : 'Bear PDF'}
                    </button>
                  )}
                </div>
              </div>
              {filteredBear.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No bearish setups above {minProb}% conviction match the current MTF filter. Lower threshold or switch MTF filter to All Radar Setups.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-[680px] overflow-y-auto">
                  {filteredBear.map(renderCandidateCard)}
                </div>
              )}
            </section>
          )}
      </div>
    </div>
  );
}
