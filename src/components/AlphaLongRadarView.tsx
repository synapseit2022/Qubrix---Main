import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bell,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  LayoutGrid,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Table2,
  Target,
  X,
} from 'lucide-react';
import { AlphaMarketOverview, AlphaTokenRecord } from '../types/quant.ts';
import {
  AlphaLongCandidate,
  AlphaLongResearchResponse,
  AlphaLongSetupTier,
  classifyAlphaLongCandidates,
} from '../utils/alphaLongClassifier.ts';
import {
  downloadAlphaLongRadarPdf,
  downloadCsvFile,
  downloadMarkdownReport,
  formatAlphaLongAsCsv,
  formatAlphaLongAsMarkdown,
} from '../utils/exportReport.ts';
import { formatCompactUsd, formatPct, formatPrice, formatTimestamp } from '../utils/format.ts';
import { useAutoCheckCountdown } from '../hooks/useAutoCheckCountdown.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';

interface AlphaLongRadarViewProps {
  alphaOverview: AlphaMarketOverview | null;
  loading: boolean;
  lastScanAt: number;
  autoCheckEnabled: boolean;
  autoCheckIntervalSec: number;
  onToggleAutoCheck: () => void;
  onChangeIntervalSec: (sec: number) => void;
  onTriggerScanAlpha: () => void;
  onPredictAlpha: (token: AlphaTokenRecord) => void;
  onOpenAlphaExplorer?: () => void;
  onOpenAlphaPredictor?: () => void;
  onOpenAlphaAccuracy?: () => void;
  onOpenAlertModal?: (symbol: string) => void;
  onPaperTradeCreated?: () => void;
  onOpenPaperJournal?: () => void;
}

type CatalystFilter = 'ALL' | 'HOT' | 'TGE' | 'AIRDROP' | 'CEX' | 'INNOVATION';
type TierFilter = 'ALL' | AlphaLongSetupTier;
type AlphaRadarSort = 'conviction' | 'tp1Reach' | 'change24h' | 'volume' | 'liquidity' | 'rr';
type RadarViewMode = 'cards' | 'desk';

function AlphaTokenAvatar({
  token,
  size = 'md',
}: {
  token: AlphaTokenRecord;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [token.iconUrl, token.id]);

  const dims =
    size === 'lg'
      ? 'w-11 h-11 text-sm rounded-xl'
      : size === 'sm'
      ? 'w-7 h-7 text-[11px] rounded-md'
      : 'w-9 h-9 text-xs rounded-lg';

  if (token.iconUrl && !imgFailed) {
    return (
      <img
        src={token.iconUrl}
        alt={`${token.symbol} icon`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} bg-slate-100 dark:bg-white/[0.05] border border-slate-200/70 dark:border-white/[0.08] shrink-0 object-cover transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105 motion-reduce:group-hover:scale-100`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.1] flex items-center justify-center font-mono font-bold text-slate-700 dark:text-slate-200 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105 motion-reduce:group-hover:scale-100`}
    >
      {token.symbol.slice(0, 3)}
    </div>
  );
}

function getEffectiveSpotPrice(token: AlphaTokenRecord): number {
  return typeof token.verifiedPrice === 'number' && Number.isFinite(token.verifiedPrice) && token.verifiedPrice > 0
    ? token.verifiedPrice
    : token.price;
}

function getCatalystLabels(item: AlphaLongCandidate): string[] {
  const t = item.token;
  return [
    t.venue,
    t.chainName,
    item.tier,
    t.onlineTge || t.bnExclusive ? (t.bnExclusive ? 'Binance Exclusive' : 'Online TGE') : null,
    t.hotTag ? 'Hot Flow' : null,
    t.onlineAirdrop ? 'Airdrop' : null,
    t.listingCex ? 'CEX Listed' : null,
    t.innovationTag ? 'Innovation' : null,
  ].filter((x): x is string => Boolean(x));
}

function TrajectoryEnvelopeRuler({ item }: { item: AlphaLongCandidate }) {
  const spot = getEffectiveSpotPrice(item.token);
  const minBound = Math.min(item.stopLoss, item.entryZoneLow, spot) * 0.992;
  const maxBound = Math.max(item.takeProfit2, item.takeProfit1, spot) * 1.008;
  const span = Math.max(1e-12, maxBound - minBound);
  const toPct = (px: number) => Math.max(2, Math.min(98, ((px - minBound) / span) * 100));

  const slPct = toPct(item.stopLoss);
  const entryLowPct = toPct(item.entryZoneLow);
  const entryHighPct = toPct(item.entryZoneHigh);
  const spotPct = toPct(spot);
  const tp1Pct = toPct(item.takeProfit1);
  const tp2Pct = toPct(item.takeProfit2);

  const tp1Upside = spot > 0 ? ((item.takeProfit1 - spot) / spot) * 100 : 0;
  const tp2Upside = spot > 0 ? ((item.takeProfit2 - spot) / spot) * 100 : 0;
  const slRisk = spot > 0 ? ((item.stopLoss - spot) / spot) * 100 : 0;

  return (
    <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-700 dark:text-slate-300">
          Spot Long Trajectory Envelope
        </span>
        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
          SL {slRisk.toFixed(1)}% · TP1 +{tp1Upside.toFixed(1)}% · TP2 +{tp2Upside.toFixed(1)}%
        </span>
      </div>

      {/* Horizontal Geometry Track */}
      <div className="relative h-7 flex items-center select-none" aria-hidden="true">
        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] relative overflow-hidden">
          {/* Risk segment (SL -> Spot) */}
          <div
            style={{
              left: `${Math.min(slPct, spotPct)}%`,
              width: `${Math.max(1.5, Math.abs(spotPct - slPct))}%`,
            }}
            className="absolute inset-y-0 bg-rose-500/55"
          />
          {/* Entry accumulation corridor */}
          <div
            style={{
              left: `${Math.min(entryLowPct, entryHighPct)}%`,
              width: `${Math.max(2, Math.abs(entryHighPct - entryLowPct))}%`,
            }}
            className="absolute inset-y-0 bg-sky-500/80"
          />
          {/* Upside target stretch (Spot -> TP2) */}
          <div
            style={{
              left: `${Math.min(spotPct, tp2Pct)}%`,
              width: `${Math.max(2, Math.abs(tp2Pct - spotPct))}%`,
            }}
            className="absolute inset-y-0 bg-gradient-to-r from-emerald-500/85 to-emerald-400/55"
          />
        </div>

        {/* Stop Loss Marker */}
        <span
          style={{ left: `${slPct}%` }}
          className="absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-white dark:border-[#0B1019]"
        />
        {/* Live Spot Marker */}
        <span
          style={{ left: `${spotPct}%` }}
          className="absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-slate-900 dark:bg-white border-2 border-sky-500 shadow-xs"
        />
        {/* TP1 Marker */}
        <span
          style={{ left: `${tp1Pct}%` }}
          className="absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#0B1019]"
        />
        {/* TP2 Marker */}
        <span
          style={{ left: `${tp2Pct}%` }}
          className="absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-white dark:border-[#0B1019]"
        />
      </div>

      {/* Clean Hairline 4-Level Ledger (no boxed cards-within-cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono tabular-nums text-xs">
        <div>
          <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Stop Loss</div>
          <div className="text-rose-600 dark:text-rose-400 font-semibold mt-0.5">
            {formatPrice(item.stopLoss)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {item.riskReward1.toFixed(1)}R Risk
          </div>
        </div>

        <div>
          <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Entry Zone</div>
          <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
            {formatPrice(item.entryZoneLow)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            to {formatPrice(item.entryZoneHigh)}
          </div>
        </div>

        <div>
          <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Target TP1</div>
          <div className="text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
            {formatPrice(item.takeProfit1)}
          </div>
          <div className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80">
            +{tp1Upside.toFixed(2)}%
          </div>
        </div>

        <div>
          <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Stretch TP2</div>
          <div className="text-emerald-700 dark:text-emerald-300 font-semibold mt-0.5">
            {formatPrice(item.takeProfit2)}
          </div>
          <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
            +{tp2Upside.toFixed(2)}%
          </div>
        </div>
      </div>
    </div>
  );
}

export function AlphaLongRadarView({
  alphaOverview,
  loading,
  lastScanAt,
  autoCheckEnabled,
  autoCheckIntervalSec,
  onToggleAutoCheck,
  onChangeIntervalSec,
  onTriggerScanAlpha,
  onPredictAlpha,
  onOpenAlphaExplorer,
  onOpenAlphaPredictor,
  onOpenAlphaAccuracy,
  onOpenAlertModal,
  onPaperTradeCreated,
  onOpenPaperJournal,
}: AlphaLongRadarViewProps) {
  const { getToken, user } = useAuth();
  const nextCheckInSec = useAutoCheckCountdown(
    lastScanAt,
    autoCheckEnabled,
    autoCheckIntervalSec
  );

  const [search, setSearch] = useState('');
  const [minProb, setMinProb] = useState(68);
  const [shortlistLimit, setShortlistLimit] = useState<number>(10);
  const [customLimitInput, setCustomLimitInput] = useState<string>('10');
  const [venueFilter, setVenueFilter] = useState<'ALL' | 'Binance Alpha' | 'Bybit Alpha'>('ALL');
  const [tierFilter, setTierFilter] = useState<TierFilter>('ALL');
  const [chainFilter, setChainFilter] = useState<string>('ALL');
  const [catalystFilter, setCatalystFilter] = useState<CatalystFilter>('ALL');
  const [sortBy, setSortBy] = useState<AlphaRadarSort>('conviction');
  const [sortAsc, setSortAsc] = useState(false);
  const [viewMode, setViewMode] = useState<RadarViewMode>('cards');

  const [deepResearch, setDeepResearch] = useState<AlphaLongResearchResponse | null>(null);
  const [deepResearchMeta, setDeepResearchMeta] = useState<{
    venue: string;
    limit: number;
  } | null>(null);
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepError, setDeepError] = useState<string | null>(null);
  const [forceResearchNonce, setForceResearchNonce] = useState(0);

  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [tradeToast, setTradeToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [exportOpen]);

  const allTokens = alphaOverview?.tokens ?? [];

  useEffect(() => {
    if (!user || allTokens.length === 0) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    const run = async () => {
      setDeepLoading(true);
      setDeepError(null);
      try {
        const token = await getToken();
        if (!token || !active) return;

        const params = new URLSearchParams({
          limit: String(shortlistLimit),
          venue: venueFilter,
        });
        if (forceResearchNonce > 0) {
          params.set('refresh', '1');
        }

        const res = await siteFetch(`/api/market/alpha/long-research?${params.toString()}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Candle verification unavailable');
        }

        const data = (await res.json()) as AlphaLongResearchResponse;
        if (!active) return;
        setDeepResearch(data);
        setDeepResearchMeta({ venue: venueFilter, limit: shortlistLimit });
      } catch (err) {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        setDeepError(
          err instanceof Error ? err.message : 'Using strict pre-screen shortlist'
        );
      } finally {
        if (active) setDeepLoading(false);
      }
    };

    run();

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    user,
    getToken,
    allTokens.length,
    alphaOverview?.lastUpdated,
    shortlistLimit,
    venueFilter,
    forceResearchNonce,
  ]);

  const localStrictResearch = useMemo<AlphaLongResearchResponse>(() => {
    const scoped =
      venueFilter === 'ALL'
        ? allTokens
        : allTokens.filter((t) => t.venue === venueFilter);
    const base = classifyAlphaLongCandidates(scoped, {
      researchMode: 'strict',
      includeGuarded: false,
      minScore: 66,
      maxCandidates: shortlistLimit,
    });
    return {
      ...base,
      universeCount: scoped.length,
      preScreenCount: base.qualifiedCount,
      candleVerifiedPassedCount: base.candidates.length,
      candleRejectedCount: 0,
      candleRejectionReasons: {
        overboughtRsi: 0,
        bearishTrend: 0,
        overextendedFromEma: 0,
        wideSpread: 0,
        insufficientDepth: 0,
      },
      deepResearchActive: false,
      lastUpdated: alphaOverview?.lastUpdated ?? lastScanAt,
    };
  }, [allTokens, venueFilter, shortlistLimit, alphaOverview?.lastUpdated, lastScanAt]);

  const activeResearch = useMemo(() => {
    if (
      deepResearch &&
      deepResearchMeta &&
      deepResearchMeta.venue === venueFilter &&
      deepResearchMeta.limit === shortlistLimit
    ) {
      return deepResearch;
    }
    return localStrictResearch;
  }, [deepResearch, deepResearchMeta, venueFilter, shortlistLimit, localStrictResearch]);

  // Pre-tier filter list so tier tabs show accurate live counts for current search/venue/chain
  const baseScopedCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeResearch.candidates.filter((item) => {
      const t = item.token;
      if (item.probabilityScore < minProb) return false;
      if (venueFilter !== 'ALL' && t.venue !== venueFilter) return false;
      if (chainFilter !== 'ALL' && t.chainName !== chainFilter) return false;
      if (catalystFilter === 'HOT' && !t.hotTag) return false;
      if (catalystFilter === 'TGE' && !(t.onlineTge || t.bnExclusive)) return false;
      if (catalystFilter === 'AIRDROP' && !t.onlineAirdrop) return false;
      if (catalystFilter === 'CEX' && !t.listingCex) return false;
      if (catalystFilter === 'INNOVATION' && !t.innovationTag) return false;
      if (
        q &&
        !t.symbol.toLowerCase().includes(q) &&
        !t.name.toLowerCase().includes(q) &&
        !t.chainName.toLowerCase().includes(q) &&
        !(t.contractAddress && t.contractAddress.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [activeResearch.candidates, search, minProb, venueFilter, chainFilter, catalystFilter]);

  const tierCounts = useMemo(() => {
    let breakout = 0;
    let accumulation = 0;
    let early = 0;
    for (const c of baseScopedCandidates) {
      if (c.tier === 'Breakout Leader') breakout += 1;
      else if (c.tier === 'Accumulation Watch') accumulation += 1;
      else early += 1;
    }
    return {
      all: baseScopedCandidates.length,
      breakout,
      accumulation,
      early,
    };
  }, [baseScopedCandidates]);

  const filteredCandidates = useMemo(() => {
    const list =
      tierFilter === 'ALL'
        ? [...baseScopedCandidates]
        : baseScopedCandidates.filter((item) => item.tier === tierFilter);

    const dir = sortAsc ? 1 : -1;
    list.sort((a, b) => {
      switch (sortBy) {
        case 'tp1Reach':
          return dir * (a.tp1ReachabilityPct - b.tp1ReachabilityPct);
        case 'change24h':
          return dir * (a.token.change24hPct - b.token.change24hPct);
        case 'volume':
          return dir * (a.token.volume24hUsd - b.token.volume24hUsd);
        case 'liquidity':
          return dir * ((a.token.liquidityUsd ?? 0) - (b.token.liquidityUsd ?? 0));
        case 'rr':
          return dir * (a.riskReward1 - b.riskReward1);
        default: {
          const scoreA = a.probabilityScore * 0.58 + a.tp1ReachabilityPct * 0.42;
          const scoreB = b.probabilityScore * 0.58 + b.tp1ReachabilityPct * 0.42;
          if (Math.abs(scoreA - scoreB) >= 0.4) {
            return dir * (scoreA - scoreB);
          }
          return b.token.volume24hUsd - a.token.volume24hUsd;
        }
      }
    });

    return list;
  }, [baseScopedCandidates, tierFilter, sortBy, sortAsc]);

  const focusedCandidate = useMemo(() => {
    if (filteredCandidates.length === 0) return null;
    if (focusedId) {
      const match = filteredCandidates.find((c) => c.token.id === focusedId);
      if (match) return match;
    }
    return filteredCandidates[0];
  }, [filteredCandidates, focusedId]);

  const topChains = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activeResearch.candidates) {
      const c = item.token.chainName;
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([chain, count]) => ({ chain, count }));
  }, [activeResearch.candidates]);

  const highGradeCount = useMemo(
    () =>
      filteredCandidates.filter(
        (c) => c.researchGrade === 'A+' || c.researchGrade === 'A'
      ).length,
    [filteredCandidates]
  );

  const avgMetrics = useMemo(() => {
    if (filteredCandidates.length === 0) {
      return { avgConviction: 0, avgRr: 0, avgTp1Reach: 0 };
    }
    const sumConv = filteredCandidates.reduce((acc, c) => acc + c.probabilityScore, 0);
    const sumRr = filteredCandidates.reduce((acc, c) => acc + c.riskReward1, 0);
    const sumReach = filteredCandidates.reduce((acc, c) => acc + c.tp1ReachabilityPct, 0);
    return {
      avgConviction: Math.round(sumConv / filteredCandidates.length),
      avgRr: sumRr / filteredCandidates.length,
      avgTp1Reach: Math.round(sumReach / filteredCandidates.length),
    };
  }, [filteredCandidates]);

  const hasActiveFilters =
    search.trim() !== '' ||
    minProb !== 68 ||
    shortlistLimit !== 10 ||
    venueFilter !== 'ALL' ||
    tierFilter !== 'ALL' ||
    chainFilter !== 'ALL' ||
    catalystFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearch('');
    setMinProb(68);
    setShortlistLimit(10);
    setCustomLimitInput('10');
    setVenueFilter('ALL');
    setTierFilter('ALL');
    setChainFilter('ALL');
    setCatalystFilter('ALL');
    setSortBy('conviction');
    setSortAsc(false);
  };

  const handleTriggerFullResearchScan = () => {
    setForceResearchNonce((n) => n + 1);
    onTriggerScanAlpha();
  };

  const handleSortToggle = (column: AlphaRadarSort) => {
    if (sortBy === column) {
      setSortAsc((prev) => !prev);
    } else {
      setSortBy(column);
      setSortAsc(false);
    }
  };

  const handleCopyContract = async (token: AlphaTokenRecord) => {
    if (!token.contractAddress) return;
    try {
      await navigator.clipboard?.writeText(token.contractAddress);
      setCopiedId(token.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === token.id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API restricted in context
    }
  };

  const handlePaperTrialLong = async (item: AlphaLongCandidate) => {
    if (!user) {
      setTradeToast({ ok: false, text: 'Sign in required to log an Alpha Long paper trial.' });
      return;
    }
    const tok = item.token;
    const spotPrice = getEffectiveSpotPrice(tok);
    setLoggingId(tok.id);
    setTradeToast(null);
    try {
      const token = await getToken();
      if (!token) {
        setTradeToast({ ok: false, text: 'Authentication token unavailable. Please sign in again.' });
        return;
      }
      const res = await siteFetch('/api/paper-trades', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          symbol: tok.symbol,
          pair: `${tok.symbol.toUpperCase()}/${tok.pairSymbol.endsWith('USDC') ? 'USDC' : 'USDT'} · ${tok.venue} [${tok.pairSymbol}]`,
          pairSymbol: tok.pairSymbol,
          venue: tok.venue,
          assetClass: 'crypto',
          side: 'long',
          entryPrice: spotPrice,
          sizeUsd: 1000,
          leverage: 1,
          stopLoss: item.stopLoss,
          takeProfit: item.takeProfit1,
          takeProfit2: item.takeProfit2,
          trailingBreakeven: true,
          notes: `Alpha Long Radar (${tok.venue} · ${item.tier}) · Conviction ${item.probabilityScore}% · ${item.reasons.join(', ')}`,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to log Alpha Long paper trial.');
      }
      setTradeToast({
        ok: true,
        text: `Logged $1,000 LONG Paper Trial for ${tok.symbol} (${tok.venue} · ${item.probabilityScore}% conviction).`,
      });
      onPaperTradeCreated?.();
    } catch (err) {
      setTradeToast({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to log paper trial.',
      });
    } finally {
      setLoggingId(null);
    }
  };

  const buildReportPayload = () => ({
    candidates: filteredCandidates,
    totalTracked: allTokens.length,
    minProbability: minProb,
    venueFilter,
    catalystFilter,
    searchQuery: search,
    lastScanAt: lastScanAt || alphaOverview?.lastUpdated || Date.now(),
  });

  const handleDownloadPdf = () => {
    setExportOpen(false);
    downloadAlphaLongRadarPdf(buildReportPayload());
  };

  const handleDownloadCsv = () => {
    setExportOpen(false);
    downloadCsvFile(
      `qubrix-alpha-long-radar-${new Date().toISOString().slice(0, 10)}.csv`,
      formatAlphaLongAsCsv(buildReportPayload())
    );
  };

  const handleDownloadMarkdown = () => {
    setExportOpen(false);
    downloadMarkdownReport(
      `qubrix-alpha-long-radar-${new Date().toISOString().slice(0, 10)}.md`,
      formatAlphaLongAsMarkdown(buildReportPayload())
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Radar Header & Telemetry Strip */}
      <section className="rounded-xl qb-panel-elevated p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Binance Alpha &amp; Bybit Innovation</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                Longs-Only Trajectory Desk
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                Strict 1H Candle &amp; Liquidity Shortlist
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {deepLoading
                  ? 'Verifying 1H Candles & Spreads...'
                  : autoCheckEnabled
                  ? `Auto-Sync Active (${nextCheckInSec}s)`
                  : 'Manual Sync Mode'}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Alpha Long Radar
              </h1>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Top {shortlistLimit} Curated Shortlist · {allTokens.length} Live Pairs Screened
              </span>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
              Eliminates thin pools, wash-churn, falling knives, and blown-off spikes across {allTokens.length || '240+'} pairs—auditing live 1H RSI, EMA20/50 trend, ATR14 stop-target geometry, and orderbook spread to surface only high-accuracy setups.
            </p>
          </div>

          {/* Primary Action & Utility Cluster */}
          <div className="flex flex-col items-start xl:items-end gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] overflow-hidden">
                <button
                  type="button"
                  onClick={onToggleAutoCheck}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] transition-colors whitespace-nowrap shrink-0"
                  title={autoCheckEnabled ? 'Pause automatic radar polling' : 'Resume automatic radar polling'}
                >
                  {autoCheckEnabled ? (
                    <Pause className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  <span className="font-mono tabular-nums">
                    {autoCheckEnabled ? `${nextCheckInSec}s` : 'Paused'}
                  </span>
                </button>
                <div className="w-px h-5 bg-slate-200 dark:bg-white/[0.1]" />
                <select
                  value={autoCheckIntervalSec}
                  onChange={(e) => onChangeIntervalSec(Number(e.target.value))}
                  aria-label="Alpha radar auto-check interval"
                  className="px-2.5 py-2 text-xs bg-transparent text-slate-700 dark:text-slate-200 font-mono focus:outline-none"
                >
                  <option value={30}>30s</option>
                  <option value={45}>45s</option>
                  <option value={60}>60s</option>
                  <option value={90}>90s</option>
                </select>
              </div>

              {/* Unified Export Popover */}
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  onClick={() => setExportOpen((prev) => !prev)}
                  disabled={filteredCandidates.length === 0}
                  aria-expanded={exportOpen}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {exportOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0B1019] shadow-lg py-1 z-30">
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      className="w-full px-3.5 py-2 text-left text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] flex items-center gap-2 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Download PDF Report</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCsv}
                      className="w-full px-3.5 py-2 text-left text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] flex items-center gap-2 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Export CSV Sheet</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMarkdown}
                      className="w-full px-3.5 py-2 text-left text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] flex items-center gap-2 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Markdown Briefing</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Single Dominant Primary CTA */}
              <button
                type="button"
                onClick={handleTriggerFullResearchScan}
                disabled={loading || deepLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading || deepLoading ? 'animate-spin' : ''}`} />
                <span>{loading || deepLoading ? 'Auditing Setups...' : 'Run Deep Research'}</span>
              </button>
            </div>

            {/* Clean Typography Workspace Jump Links */}
            <nav
              aria-label="Alpha workspace links"
              className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              {onOpenAlphaPredictor && (
                <button
                  type="button"
                  onClick={onOpenAlphaPredictor}
                  className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  <Compass className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Alpha Predictor</span>
                </button>
              )}
              {onOpenAlphaExplorer && (
                <button
                  type="button"
                  onClick={onOpenAlphaExplorer}
                  className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Alpha Explorer</span>
                </button>
              )}
              {onOpenAlphaAccuracy && (
                <button
                  type="button"
                  onClick={onOpenAlphaAccuracy}
                  className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Goal Accuracy</span>
                </button>
              )}
            </nav>
          </div>
        </div>

        {/* Hairline 4-Column Quantitative Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-white/[0.08] rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.08]">
          <div className="px-4 py-3.5 bg-white dark:bg-[#080C14]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Curated Shortlist</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {filteredCandidates.length}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
              Top {shortlistLimit} cap · {activeResearch.universeCount} screened
            </div>
          </div>

          <div className="px-4 py-3.5 bg-white dark:bg-[#080C14]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Grade A/A+ &amp; TP1 Odds</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-bold text-amber-600 dark:text-amber-400">
              {highGradeCount} A/A+ · {avgMetrics.avgTp1Reach}%
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
              Avg {avgMetrics.avgConviction}% score · {avgMetrics.avgRr.toFixed(2)}R TP1
            </div>
          </div>

          <div className="px-4 py-3.5 bg-white dark:bg-[#080C14]">
            <div className="text-xs text-slate-500 dark:text-slate-400">1H Candle Verification</div>
            <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
              {activeResearch.deepResearchActive
                ? `${activeResearch.candleVerifiedPassedCount} Passed`
                : deepLoading
                ? 'Auditing...'
                : `${activeResearch.candidates.length} Pre-Screened`}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {activeResearch.deepResearchActive
                ? `${activeResearch.candleRejectedCount} cut by 1H RSI / EMA / spread`
                : deepError || (user ? 'Synced strict multi-pillar pre-screen' : 'Sign in for 1H candle verification')}
            </div>
          </div>

          <div className="px-4 py-3.5 bg-white dark:bg-[#080C14]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Noise Filtered Out</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 leading-7">
              {activeResearch.guardedCount + activeResearch.rejectedResearchCount} Excluded ·{' '}
              {formatTimestamp(activeResearch.lastUpdated || alphaOverview?.lastUpdated || lastScanAt)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Thin pools, ST risk, blowoffs &amp; weak trends removed
            </div>
          </div>
        </div>

        {/* Research Funnel & Deterministic Rejection Ledger */}
        {activeResearch.evaluatedCount > 0 && (
          <div className="pt-1 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="font-mono tabular-nums flex flex-wrap items-center gap-2">
              <span className="font-sans font-semibold text-slate-700 dark:text-slate-200">
                Research Funnel:
              </span>
              <span>{activeResearch.evaluatedCount} Screened</span>
              <span aria-hidden="true">→</span>
              <span>{activeResearch.preScreenCount} Strict Pre-Screen</span>
              <span aria-hidden="true">→</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {activeResearch.deepResearchActive
                  ? `${activeResearch.candleVerifiedPassedCount} Candle Verified`
                  : `${activeResearch.candidates.length} Shortlist`}
              </span>
              <span aria-hidden="true">→</span>
              <span>{filteredCandidates.length} Shown</span>
            </div>

            <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>
                Thin Vol/Liq:{' '}
                {activeResearch.guardedCount + activeResearch.rejectionBreakdown.thinVolumeOrLiquidity}
              </span>
              <span aria-hidden="true">·</span>
              <span>Weak/Dip: {activeResearch.rejectionBreakdown.weakMomentumOrRange}</span>
              <span aria-hidden="true">·</span>
              <span>Blowoff: {activeResearch.rejectionBreakdown.overextendedOrBlowoff}</span>
              <span aria-hidden="true">·</span>
              <span>Low Conf: {activeResearch.rejectionBreakdown.lowConfluence}</span>
              {activeResearch.deepResearchActive && activeResearch.candleRejectedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    1H Audit Cuts: {activeResearch.candleRejectionReasons.overboughtRsi} RSI /{' '}
                    {activeResearch.candleRejectionReasons.bearishTrend} Trend /{' '}
                    {activeResearch.candleRejectionReasons.overextendedFromEma} Ext /{' '}
                    {activeResearch.candleRejectionReasons.wideSpread} Spread
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {tradeToast && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 text-xs ${
            tradeToast.ok
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{tradeToast.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {tradeToast.ok && onOpenPaperJournal && (
              <button
                type="button"
                onClick={onOpenPaperJournal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 font-semibold whitespace-nowrap"
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>Open Paper Journal</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTradeToast(null)}
              className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Focal Anchor: Interactive Trajectory Spotlight for Focused Setup */}
      {focusedCandidate && (
        <section
          aria-label="Focused Alpha Setup Inspector"
          className="rounded-xl qb-panel overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-px bg-slate-200 dark:bg-white/[0.08]"
        >
          {/* Left: Asset Telemetry & Price Trajectory Ruler */}
          <div className="lg:col-span-7 p-5 sm:p-6 bg-white dark:bg-[#0B1019] flex flex-col justify-between gap-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <AlphaTokenAvatar token={focusedCandidate.token} size="lg" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Focused Radar Setup
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getCatalystLabels(focusedCandidate).join(' · ')}</span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2.5 mt-0.5">
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
                      {focusedCandidate.token.symbol}
                    </h2>
                    <span className="text-sm text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                      {focusedCandidate.token.name}
                    </span>
                    {focusedCandidate.token.contractAddress && (
                      <button
                        type="button"
                        onClick={() => handleCopyContract(focusedCandidate.token)}
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
                        title="Copy token contract address"
                      >
                        {copiedId === focusedCandidate.token.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>
                              {focusedCandidate.token.contractAddress.slice(0, 6)}…
                              {focusedCandidate.token.contractAddress.slice(-4)}
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
                  {formatPrice(getEffectiveSpotPrice(focusedCandidate.token))}
                </div>
                <div className="flex items-center sm:justify-end gap-2 text-xs mt-0.5">
                  <span
                    className={`inline-flex items-center gap-0.5 font-semibold ${
                      focusedCandidate.token.change24hPct >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <ArrowUpRight
                      className={`w-3.5 h-3.5 ${
                        focusedCandidate.token.change24hPct < 0 ? 'rotate-90' : ''
                      }`}
                    />
                    {formatPct(focusedCandidate.token.change24hPct)} (24H)
                  </span>
                  {focusedCandidate.token.priceConfidenceGrade && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="font-sans text-slate-500 dark:text-slate-400">
                        {focusedCandidate.token.priceConfidenceGrade}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Depth Telemetry Line (no nested boxes) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-200 dark:border-white/[0.08] font-mono tabular-nums text-xs">
              <div>
                <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">24H Volume</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCompactUsd(focusedCandidate.token.volume24hUsd)}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Pool Liquidity</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCompactUsd(focusedCandidate.token.liquidityUsd)}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                  {focusedCandidate.dexNetBuyShare1hPct != null ? 'DEX 1H Buy Flow' : 'Vol / Liq Turnover'}
                </div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {focusedCandidate.dexNetBuyShare1hPct != null ? (
                    <span
                      className={
                        focusedCandidate.dexNetBuyShare1hPct >= 55
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : focusedCandidate.dexNetBuyShare1hPct <= 42
                            ? 'text-rose-600 dark:text-rose-400'
                            : ''
                      }
                    >
                      {focusedCandidate.dexNetBuyShare1hPct.toFixed(1)}% buys
                    </span>
                  ) : focusedCandidate.volumeToLiquidityRatio !== null ? (
                    `${focusedCandidate.volumeToLiquidityRatio.toFixed(2)}x`
                  ) : (
                    '—'
                  )}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                  24H Range · Lifecycle
                </div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span>
                    {focusedCandidate.rangePositionPct !== null
                      ? `${focusedCandidate.rangePositionPct}%`
                      : '—'}
                  </span>
                  {focusedCandidate.postTgePhase && focusedCandidate.postTgePhase !== 'seasoned' && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-sans font-semibold">
                      {focusedCandidate.postTgePhase === 'fresh_tge' ? 'Fresh TGE' : 'Unlock Watch'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {focusedCandidate.alphaMlTelemetry && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 px-3 py-1.5 rounded-lg qb-subpanel">
                <span>
                  Survival Stability:{' '}
                  <strong
                    className={
                      focusedCandidate.alphaMlTelemetry.hazardTier === 'high_hazard'
                        ? 'text-rose-600 dark:text-rose-400'
                        : focusedCandidate.alphaMlTelemetry.hazardTier === 'elevated_dilution'
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    {focusedCandidate.alphaMlTelemetry.survivalProbPct}%
                  </strong>
                </span>
                <span>
                  DEX/CEX Lead:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {focusedCandidate.alphaMlTelemetry.dexCexLeadStatus.replace(/_/g, ' ')}
                  </strong>
                </span>
                <span>
                  Bandit Score:{' '}
                  <strong className="text-sky-700 dark:text-sky-300">
                    {focusedCandidate.alphaMlTelemetry.contextualBanditScorePct}%
                  </strong>
                </span>
              </div>
            )}

            <TrajectoryEnvelopeRuler item={focusedCandidate} />

            {/* 1H Candle & Orderbook Verification Line when deep research audit is active */}
            {focusedCandidate.candleAudit?.verified && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-200 dark:border-white/[0.08] font-mono tabular-nums text-xs">
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    1H Trend &amp; SMC
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                    {focusedCandidate.candleAudit.trendLabel}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    SMC {focusedCandidate.candleAudit.smcBias ?? 'neutral'}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    1H RSI (14)
                  </div>
                  <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {focusedCandidate.candleAudit.rsi14 !== null
                      ? focusedCandidate.candleAudit.rsi14.toFixed(1)
                      : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sweet-spot 47–66
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    ATR (14) / Barrier Model
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {focusedCandidate.candleAudit.atrPct !== null
                      ? `${focusedCandidate.candleAudit.atrPct.toFixed(2)}%`
                      : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {focusedCandidate.candleAudit.barrierModelLabel ||
                      (focusedCandidate.candleAudit.tp1AtrMultiple !== null
                        ? `${focusedCandidate.candleAudit.tp1AtrMultiple.toFixed(2)}x ATR to TP1`
                        : focusedCandidate.candleAudit.candleSource)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    VWAP &amp; Spread
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {focusedCandidate.candleAudit.vwapDistPct !== null
                      ? `${focusedCandidate.candleAudit.vwapDistPct >= 0 ? '+' : ''}${focusedCandidate.candleAudit.vwapDistPct.toFixed(2)}%`
                      : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Spread{' '}
                    {focusedCandidate.candleAudit.spreadPct !== null
                      ? `${focusedCandidate.candleAudit.spreadPct.toFixed(2)}%`
                      : '—'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: Conviction Breakdown, Signal Drivers & Direct Desk Actions */}
          <div className="lg:col-span-5 p-5 sm:p-6 bg-slate-50/70 dark:bg-[#080C14] flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Score · Grade {focusedCandidate.researchGrade} · {focusedCandidate.confluenceCount}/5 Pillars
                  </div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                    {focusedCandidate.probabilityScore}%
                    <span className="ml-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                      ({focusedCandidate.tp1ReachabilityPct}% TP1 Hit Odds)
                    </span>
                  </div>
                </div>
                <div className="text-right text-xs">
                  <div className="text-slate-500 dark:text-slate-400">Setup Classification</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {focusedCandidate.tier}
                  </div>
                </div>
              </div>

              <div className="h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-white/[0.08]">
                <div
                  style={{ width: `${focusedCandidate.probabilityScore}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all"
                />
              </div>

              <div className="space-y-2 pt-1">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {focusedCandidate.candleAudit?.verified
                    ? '1H Candle-Verified Bullish Confluence'
                    : 'Deterministic Bullish Confluence'}
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {focusedCandidate.reasons.map((reason) => (
                    <li key={reason} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>

                {focusedCandidate.riskFlags.length > 0 && (
                  <div className="pt-2 space-y-1 text-xs text-amber-700 dark:text-amber-300">
                    {focusedCandidate.riskFlags.map((flag) => (
                      <div key={flag} className="flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span>{flag}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => onPredictAlpha(focusedCandidate.token)}
                className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap"
              >
                <Target className="w-3.5 h-3.5" />
                <span>Run Live Prediction</span>
              </button>

              <button
                type="button"
                onClick={() => handlePaperTrialLong(focusedCandidate)}
                disabled={loggingId === focusedCandidate.token.id}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>{loggingId === focusedCandidate.token.id ? 'Logging...' : 'Paper Long'}</span>
              </button>

              {onOpenAlertModal && (
                <button
                  type="button"
                  onClick={() => onOpenAlertModal(focusedCandidate.token.symbol)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] text-slate-700 dark:text-slate-200 hover:border-sky-400/50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Alert</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 3. Interactive Screener Matrix & Filter Workbench */}
      <section className="rounded-xl qb-panel overflow-hidden">
        {/* Toolbar Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Tier Segmented Tabs */}
            <div
              role="tablist"
              aria-label="Setup tier filter"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#06090F] text-xs"
            >
              {(
                [
                  ['ALL', `All Setups (${tierCounts.all})`],
                  ['Breakout Leader', `Breakout (${tierCounts.breakout})`],
                  ['Accumulation Watch', `Accumulation (${tierCounts.accumulation})`],
                  ['Early Momentum', `Early (${tierCounts.early})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tierFilter === key}
                  onClick={() => setTierFilter(key)}
                  className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    tierFilter === key
                      ? 'bg-white dark:bg-[#131C2D] text-slate-900 dark:text-slate-50 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Right Controls: Venue Switch + View Switch */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#06090F] text-xs">
                {(
                  [
                    ['ALL', 'All Venues'],
                    ['Binance Alpha', 'Binance Alpha'],
                    ['Bybit Alpha', 'Bybit Alpha'],
                  ] as const
                ).map(([key, lbl]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setVenueFilter(key)}
                    className={`px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      venueFilter === key
                        ? 'bg-white dark:bg-[#131C2D] text-slate-900 dark:text-amber-200 font-semibold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#06090F] text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('desk')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === 'desk'
                      ? 'bg-white dark:bg-[#131C2D] text-slate-900 dark:text-slate-50 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Desk Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === 'cards'
                      ? 'bg-white dark:bg-[#131C2D] text-slate-900 dark:text-slate-50 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
              </div>
            </div>
          </div>

          {/* Search, Thresholds, Catalysts & Quick Chain Rotation */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[200px] max-w-xs flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ticker, chain, contract..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#06090F] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500/60"
                />
              </div>

              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#06090F] overflow-hidden">
                <select
                  value={[3, 5, 8, 10, 15, 20, 25, 50].includes(shortlistLimit) ? String(shortlistLimit) : 'CUSTOM'}
                  onChange={(e) => {
                    if (e.target.value === 'CUSTOM') return;
                    const next = Number(e.target.value);
                    setShortlistLimit(next);
                    setCustomLimitInput(String(next));
                  }}
                  aria-label="Curated shortlist cap"
                  className="px-2.5 py-2 text-xs bg-transparent text-slate-900 dark:text-slate-200 font-mono focus:outline-none"
                >
                  <option value="3">Top 3 Setups</option>
                  <option value="5">Top 5 Setups</option>
                  <option value="8">Top 8 Setups</option>
                  <option value="10">Top 10 Setups</option>
                  <option value="15">Top 15 Setups</option>
                  <option value="20">Top 20 Setups</option>
                  <option value="25">Top 25 Setups</option>
                  <option value="50">Top 50 Setups</option>
                  {![3, 5, 8, 10, 15, 20, 25, 50].includes(shortlistLimit) && (
                    <option value="CUSTOM">Top {shortlistLimit} (Custom)</option>
                  )}
                </select>
                <div className="w-px h-5 bg-slate-200 dark:bg-white/[0.1]" />
                <input
                  type="number"
                  min={3}
                  max={50}
                  value={customLimitInput}
                  onChange={(e) => {
                    setCustomLimitInput(e.target.value);
                    const n = Math.round(Number(e.target.value));
                    if (Number.isFinite(n) && n >= 3 && n <= 50) {
                      setShortlistLimit(n);
                    }
                  }}
                  onBlur={() => {
                    const n = Math.round(Number(customLimitInput));
                    const clamped = Number.isFinite(n) ? Math.max(3, Math.min(50, n)) : shortlistLimit;
                    setShortlistLimit(clamped);
                    setCustomLimitInput(String(clamped));
                  }}
                  aria-label="Custom Alpha shortlist count"
                  title="Enter exact number of top Alpha setups (3–50)"
                  className="w-12 px-2 py-2 text-xs text-center font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>

              <select
                value={minProb}
                onChange={(e) => setMinProb(Number(e.target.value))}
                aria-label="Minimum Alpha Long conviction"
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#06090F] text-slate-900 dark:text-slate-200 font-mono"
              >
                <option value={65}>Score 65%+</option>
                <option value={68}>Score 68%+</option>
                <option value={72}>Score 72%+</option>
                <option value={75}>Score 75%+</option>
                <option value={80}>Score 80%+</option>
              </select>

              <select
                value={catalystFilter}
                onChange={(e) => setCatalystFilter(e.target.value as CatalystFilter)}
                aria-label="Filter by Alpha catalyst"
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#06090F] text-slate-900 dark:text-slate-200"
              >
                <option value="ALL">All Catalysts</option>
                <option value="HOT">Hot Rotation</option>
                <option value="TGE">Online TGE / Exclusive</option>
                <option value="AIRDROP">Active Airdrop</option>
                <option value="CEX">CEX Spot Listed</option>
                <option value="INNOVATION">Bybit Innovation</option>
              </select>

              <select
                value={chainFilter}
                onChange={(e) => setChainFilter(e.target.value)}
                aria-label="Filter by blockchain network"
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#06090F] text-slate-900 dark:text-slate-200"
              >
                <option value="ALL">All Chains</option>
                {(alphaOverview?.chainBreakdown ?? []).map((cb) => (
                  <option key={cb.chain} value={cb.chain}>
                    {cb.chain} ({cb.count})
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as AlphaRadarSort);
                  setSortAsc(false);
                }}
                aria-label="Sort Alpha Long candidates"
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#06090F] text-slate-900 dark:text-slate-200"
              >
                <option value="conviction">Sort: Market Hit Rank</option>
                <option value="tp1Reach">Sort: TP1 Hit Odds</option>
                <option value="change24h">Sort: 24H Momentum</option>
                <option value="volume">Sort: 24H Volume</option>
                <option value="liquidity">Sort: Pool Liquidity</option>
                <option value="rr">Sort: Risk / Reward</option>
              </select>

              <span className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400 px-1 whitespace-nowrap">
                Strict Guard On ({activeResearch.guardedCount + activeResearch.rejectedResearchCount} Filtered)
              </span>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>

          {/* Chain Quick-Filter Strip */}
          {topChains.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/80 dark:border-white/[0.06] text-xs">
              <span className="text-slate-500 dark:text-slate-400 mr-1">Chain Rotation:</span>
              <button
                type="button"
                onClick={() => setChainFilter('ALL')}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  chainFilter === 'ALL'
                    ? 'bg-slate-900 dark:bg-white/[0.14] text-white font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.06]'
                }`}
              >
                All
              </button>
              {topChains.map(({ chain, count }) => (
                <button
                  key={chain}
                  type="button"
                  onClick={() => setChainFilter(chain === chainFilter ? 'ALL' : chain)}
                  className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap font-mono tabular-nums ${
                    chainFilter === chain
                      ? 'bg-emerald-600 text-white font-medium'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {chain} ({count})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Loading, Empty & Populated Views */}
        {loading && allTokens.length === 0 ? (
          <div className="p-5 space-y-2.5 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-11 rounded-lg bg-slate-100 dark:bg-white/[0.04]"
              />
            ))}
          </div>
        ) : allTokens.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Flame className="w-7 h-7 text-amber-500 mx-auto" />
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Live Alpha market feed has not populated yet
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Run a live scan across Binance Alpha and Bybit Innovation Open APIs to rank active bullish setups.
            </p>
            <button
              type="button"
              onClick={onTriggerScanAlpha}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync Alpha Feed</span>
            </button>
          </div>
        ) : filteredCandidates.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No Alpha Long setups passed strict institutional filters ({minProb}%+ score)
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              In weak or choppy market sessions, strict 1H candle, liquidity, and confluence checks keep capital safe instead of forcing low-quality setups.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019] text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Radar Filters</span>
            </button>
          </div>
        ) : viewMode === 'desk' ? (
          /* High-Density Institutional Desk Table */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#070B12] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Asset &amp; Catalyst</th>
                  <th className="py-2.5 px-3 text-right">Spot Price</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('change24h')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>24H %</span>
                      {sortBy === 'change24h' &&
                        (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('conviction')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>Grade · Score</span>
                      {sortBy === 'conviction' &&
                        (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('tp1Reach')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>TP1 Odds · 1H</span>
                      {sortBy === 'tp1Reach' &&
                        (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('volume')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>Vol / Liq</span>
                      {sortBy === 'volume' &&
                        (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">Entry / TP1 · TP2</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('rr')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>SL / R:R</span>
                      {sortBy === 'rr' &&
                        (sortAsc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] text-xs">
                {filteredCandidates.map((item, idx) => {
                  const t = item.token;
                  const isFocused = focusedCandidate?.token.id === t.id;
                  const spotPrice = getEffectiveSpotPrice(t);
                  const isUp = t.change24hPct >= 0;

                  return (
                    <tr
                      key={t.id}
                      onClick={() => setFocusedId(t.id)}
                      className={`group cursor-pointer transition-[background-color,box-shadow] duration-150 ${
                        isFocused
                          ? 'bg-emerald-500/[0.08] dark:bg-emerald-500/[0.09] shadow-[inset_3px_0_0_0_rgba(16,185,129,0.85)]'
                          : 'bg-white dark:bg-[#0B1019] hover:bg-slate-50/90 dark:hover:bg-[#0F1726] hover:shadow-[inset_3px_0_0_0_rgba(16,185,129,0.45)]'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {idx + 1}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AlphaTokenAvatar token={t} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-50">
                                {t.symbol}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                                {t.name}
                              </span>
                              {item.isGuarded && (
                                <ShieldAlert
                                  className="w-3.5 h-3.5 text-amber-500 shrink-0"
                                  aria-label="Guarded risk warning"
                                />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[270px]">
                              {getCatalystLabels(item).join(' · ')}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatPrice(spotPrice)}
                        </div>
                        {t.priceSourceTag && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {t.priceSourceTag}
                          </div>
                        )}
                      </td>

                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          isUp
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPct(t.change24hPct)}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          {item.researchGrade} · {item.probabilityScore}%
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.confluenceCount}/5 pillars
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.tp1ReachabilityPct}% TP1
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.candleAudit?.verified
                            ? item.candleAudit.rsi14 !== null
                              ? `1H RSI ${item.candleAudit.rsi14.toFixed(1)}`
                              : '1H Book Verified'
                            : 'Pre-Screen'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-900 dark:text-slate-100">
                          {formatCompactUsd(t.volume24hUsd)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t.liquidityUsd ? `Liq ${formatCompactUsd(t.liquidityUsd)}` : '—'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-700 dark:text-slate-300">
                          {formatPrice(item.entryZoneLow)}
                        </div>
                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          TP1 {formatPrice(item.takeProfit1)} · TP2 {formatPrice(item.takeProfit2)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-rose-600 dark:text-rose-400">
                          {formatPrice(item.stopLoss)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.riskReward1.toFixed(1)}R
                        </div>
                      </td>

                      <td
                        className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePaperTrialLong(item)}
                            disabled={loggingId === t.id}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors"
                          >
                            {loggingId === t.id ? '...' : 'Paper'}
                          </button>

                          {onOpenAlertModal && (
                            <button
                              type="button"
                              onClick={() => onOpenAlertModal(t.symbol)}
                              className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:border-sky-400/50 hover:text-sky-600 dark:hover:text-sky-300 transition-colors"
                              title={`Set alert for ${t.symbol}`}
                              aria-label={`Set alert for ${t.symbol}`}
                            >
                              <Bell className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onPredictAlpha(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition-colors"
                          >
                            <span>Predict</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Elevated Interactive Cards Grid with Smooth Lift & Hover Glow */
          <div className="p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-2 gap-4 bg-slate-50/70 dark:bg-[#06090F]/70">
            {filteredCandidates.map((item, idx) => {
              const t = item.token;
              const isFocused = focusedCandidate?.token.id === t.id;
              const spotPrice = getEffectiveSpotPrice(t);
              const isUp = t.change24hPct >= 0;
              const tp1GainPct = spotPrice > 0 ? ((item.takeProfit1 - spotPrice) / spotPrice) * 100 : 0;
              const tp2GainPct = spotPrice > 0 ? ((item.takeProfit2 - spotPrice) / spotPrice) * 100 : 0;

              return (
                <article
                  key={t.id}
                  tabIndex={0}
                  onClick={() => setFocusedId(t.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setFocusedId(t.id);
                    }
                  }}
                  aria-label={`Inspect ${t.symbol} Alpha Long setup`}
                  className={`group relative overflow-hidden rounded-xl border p-5 cursor-pointer flex flex-col justify-between gap-4 outline-none transition-[transform,box-shadow,border-color,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1 motion-reduce:hover:translate-y-0 focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    isFocused
                      ? 'border-emerald-500/55 dark:border-emerald-400/50 bg-emerald-500/[0.04] dark:bg-[#0D1926] shadow-[0_12px_28px_-12px_rgba(16,185,129,0.28),0_0_0_1px_rgba(16,185,129,0.22)] dark:shadow-[0_16px_34px_-14px_rgba(16,185,129,0.32),0_0_0_1px_rgba(52,211,153,0.24)]'
                      : 'border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B1019] shadow-xs hover:border-emerald-500/45 dark:hover:border-emerald-400/40 hover:bg-white dark:hover:bg-[#0E1624] hover:shadow-[0_16px_32px_-14px_rgba(16,185,129,0.22),0_6px_16px_-6px_rgba(15,23,42,0.08)] dark:hover:shadow-[0_18px_38px_-14px_rgba(16,185,129,0.28),0_0_0_1px_rgba(52,211,153,0.18)]'
                  }`}
                >
                  {/* Ambient Hover Glow & Top Specular Rim */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 transition-opacity duration-200 bg-[radial-gradient(420px_circle_at_90%_0%,rgba(16,185,129,0.11),transparent_58%),radial-gradient(320px_circle_at_10%_100%,rgba(14,165,233,0.07),transparent_55%)] ${
                      isFocused ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent transition-opacity duration-200 ${
                      isFocused ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  />

                  {/* Top Row: Identity + Verified Price */}
                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AlphaTokenAvatar token={t} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-xs text-slate-400 dark:text-slate-500">
                            #{idx + 1}
                          </span>
                          <span className="font-display font-bold text-base text-slate-900 dark:text-slate-50 truncate transition-colors duration-200 group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                            {t.symbol}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {t.name}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {getCatalystLabels(item).join(' · ')}
                        </div>
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {formatPrice(spotPrice)}
                      </div>
                      <div
                        className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                          isUp
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        <ArrowUpRight className={`w-3 h-3 ${!isUp ? 'rotate-90' : ''}`} />
                        {formatPct(t.change24hPct)} (24H)
                      </div>
                      {t.priceSourceTag && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {t.priceSourceTag}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Conviction Meter + Candle Verification + Liquidity Telemetry */}
                  <div className="relative z-10 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Grade {item.researchGrade} · {item.probabilityScore}% Score · {item.tp1ReachabilityPct}% TP1 Odds
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {item.confluenceCount}/5 Pillars · Vol {formatCompactUsd(t.volume24hUsd)}
                        {t.liquidityUsd ? ` · Liq ${formatCompactUsd(t.liquidityUsd)}` : ''}
                        {item.candleAudit?.verified && item.candleAudit.rsi14 !== null
                          ? ` · 1H RSI ${item.candleAudit.rsi14.toFixed(1)}`
                          : item.rangePositionPct !== null
                          ? ` · Range ${item.rangePositionPct}%`
                          : ''}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-white/[0.08]">
                      <div
                        style={{ width: `${item.probabilityScore}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-[filter] duration-200 group-hover:brightness-110"
                      />
                    </div>
                  </div>

                  {/* Hairline Price Plan Strip (Unboxed Ledger) */}
                  <div className="relative z-10 grid grid-cols-4 gap-3 pt-2.5 border-t border-slate-200 dark:border-white/[0.07] transition-colors duration-200 group-hover:border-emerald-500/20 text-xs font-mono tabular-nums">
                    <div>
                      <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Entry</div>
                      <div className="text-slate-900 dark:text-slate-100 font-semibold truncate">
                        {formatPrice(item.entryZoneLow)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                        TP1 {tp1GainPct > 0 ? `(+${tp1GainPct.toFixed(1)}%)` : ''}
                      </div>
                      <div className="text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                        {formatPrice(item.takeProfit1)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                        TP2 {tp2GainPct > 0 ? `(+${tp2GainPct.toFixed(1)}%)` : ''}
                      </div>
                      <div className="text-emerald-700 dark:text-emerald-300 font-semibold truncate">
                        {formatPrice(item.takeProfit2)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                        SL ({item.riskReward1.toFixed(1)}R)
                      </div>
                      <div className="text-rose-600 dark:text-rose-400 font-semibold truncate">
                        {formatPrice(item.stopLoss)}
                      </div>
                    </div>
                  </div>

                  {/* Drivers & Actions Row */}
                  <div
                    className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-slate-200 dark:border-white/[0.06] transition-colors duration-200 group-hover:border-emerald-500/20"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div
                        className="text-xs text-slate-700 dark:text-slate-300 truncate"
                        title={item.reasons.join(' · ')}
                      >
                        {item.reasons.join(' · ')}
                      </div>
                      {item.riskFlags.length > 0 && (
                        <div className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300 truncate">
                          <ShieldAlert className="w-3 h-3 shrink-0" />
                          <span>{item.riskFlags.join(' · ')}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePaperTrialLong(item)}
                        disabled={loggingId === t.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <Briefcase className="w-3 h-3" />
                        <span>{loggingId === t.id ? 'Logging...' : 'Paper Long'}</span>
                      </button>

                      {onOpenAlertModal && (
                        <button
                          type="button"
                          onClick={() => onOpenAlertModal(t.symbol)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:border-sky-400/50 transition-colors whitespace-nowrap"
                        >
                          <Bell className="w-3 h-3" />
                          <span>Alert</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onPredictAlpha(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
                      >
                        <span>Predict</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
