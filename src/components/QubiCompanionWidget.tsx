import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Compass,
  Flame,
  Globe2,
  Layers,
  Radar,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { AlphaMarketOverview, CoinSummaryQuant, GlobalMarketOverview } from '../types/quant.ts';
import { formatCompactUsd, formatPct, formatPrice } from '../utils/format.ts';

export type QubiMood = 'bullish' | 'neutral' | 'bearish';

export function QubiMascotAvatar({
  mood = 'neutral',
  size = 44,
  className = '',
}: {
  mood?: QubiMood;
  size?: number;
  className?: string;
}) {
  const accentStroke =
    mood === 'bullish' ? '#34D399' : mood === 'bearish' ? '#FB7185' : '#38BDF8';
  const eyeGlow =
    mood === 'bullish' ? '#A7F3D0' : mood === 'bearish' ? '#FECDD3' : '#BAE6FD';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="qubiBodyGrad" x1="12" y1="10" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="55%" stopColor="#0B111E" />
          <stop offset="100%" stopColor="#070A12" />
        </linearGradient>
        <linearGradient id="qubiGoldGrad" x1="14" y1="8" x2="50" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5D799" />
          <stop offset="50%" stopColor="#D4A459" />
          <stop offset="100%" stopColor="#9A6E2B" />
        </linearGradient>
        <radialGradient id="qubiHaloGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accentStroke} stopOpacity="0.32" />
          <stop offset="100%" stopColor="#06090F" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft Aura */}
      <circle cx="32" cy="34" r="28" fill="url(#qubiHaloGrad)" />

      {/* Bullish Champagne Halo Ring */}
      {mood === 'bullish' && (
        <ellipse
          cx="32"
          cy="10"
          rx="11"
          ry="2.8"
          stroke="url(#qubiGoldGrad)"
          strokeWidth="1.75"
          fill="none"
        />
      )}

      {/* Cute Crystalline Owl/Fox Ears */}
      <path
        d="M17 22L13 10L25 16.5Z"
        fill="url(#qubiBodyGrad)"
        stroke="url(#qubiGoldGrad)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M47 22L51 10L39 16.5Z"
        fill="url(#qubiBodyGrad)"
        stroke="url(#qubiGoldGrad)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M16.8 18.5L15 12.8L21.5 16.2Z" fill={accentStroke} fillOpacity="0.45" />
      <path d="M47.2 18.5L49 12.8L42.5 16.2Z" fill={accentStroke} fillOpacity="0.45" />

      {/* Main Rounded Obsidian Prism Head */}
      <rect
        x="12"
        y="16"
        width="40"
        height="36"
        rx="16"
        fill="url(#qubiBodyGrad)"
        stroke="url(#qubiGoldGrad)"
        strokeWidth="1.8"
      />

      {/* Inner Satin Faceplate */}
      <rect
        x="16.5"
        y="21.5"
        width="31"
        height="24.5"
        rx="11.5"
        fill="#070B13"
        stroke="#94A3B8"
        strokeOpacity="0.22"
        strokeWidth="1"
      />

      {/* Rosy Luxury Blush Cheeks */}
      <ellipse cx="21.5" cy="38.5" rx="3.2" ry="1.8" fill="#FB7185" fillOpacity="0.42" />
      <ellipse cx="42.5" cy="38.5" rx="3.2" ry="1.8" fill="#FB7185" fillOpacity="0.42" />

      {/* Reactive Expressive Eyes */}
      <g className="qb-eye-blink">
        {mood === 'bullish' ? (
          <>
            <path
              d="M21 32.5C22.2 29.8 25.8 29.8 27 32.5"
              stroke={eyeGlow}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M37 32.5C38.2 29.8 41.8 29.8 43 32.5"
              stroke={eyeGlow}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="24" cy="28.2" r="1.1" fill="#F5D799" />
            <circle cx="40" cy="28.2" r="1.1" fill="#F5D799" />
          </>
        ) : mood === 'bearish' ? (
          <>
            <rect x="20.5" y="29.5" width="7" height="5" rx="2.5" fill={accentStroke} />
            <rect x="36.5" y="29.5" width="7" height="5" rx="2.5" fill={accentStroke} />
            <circle cx="25" cy="31.2" r="1.1" fill="#FFF" />
            <circle cx="41" cy="31.2" r="1.1" fill="#FFF" />
          </>
        ) : (
          <>
            <circle cx="24" cy="32" r="3.4" fill={accentStroke} />
            <circle cx="40" cy="32" r="3.4" fill={accentStroke} />
            <circle cx="25.2" cy="30.7" r="1.25" fill="#F8FAFC" />
            <circle cx="41.2" cy="30.7" r="1.25" fill="#F8FAFC" />
          </>
        )}
      </g>

      {/* Cute Beak / Smile Crest */}
      <path
        d="M29.2 37.8C30.8 39.6 33.2 39.6 34.8 37.8"
        stroke="url(#qubiGoldGrad)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      {/* Tiny Gold Forehead Diamond Node */}
      <path d="M32 18.2L34.2 20.4L32 22.6L29.8 20.4Z" fill="url(#qubiGoldGrad)" />
    </svg>
  );
}

interface QubiCompanionWidgetProps {
  mode?: 'workspace' | 'guest';
  overview?: GlobalMarketOverview | null;
  summaries?: CoinSummaryQuant[];
  alphaOverview?: AlphaMarketOverview | null;
  longOnlyMode?: boolean;
  guestSnapshot?: {
    sentiment: string;
    trackedCrypto: number;
    bullishCount: number;
    alphaTotal: number;
    cryptoAcc: string;
    topCrypto: Array<{
      symbol: string;
      name: string;
      price: number;
      change24hPct: number;
      signalLabel: string;
      signalScore: number;
    }>;
    topAlpha: Array<{
      symbol: string;
      name: string;
      venue: string;
      price: number;
      change24hPct: number;
      volume24hUsd: number;
    }>;
  } | null;
  onSelectCoin?: (symbol: string) => void;
  onNavigate?: (tab: string) => void;
  onGuestAction?: (action: 'markets' | 'plans' | 'guide' | 'signin' | 'buy') => void;
}

type ConciergeTab = 'digest' | 'sessions' | 'shortcuts';

export function QubiCompanionWidget({
  mode = 'workspace',
  overview = null,
  summaries = [],
  alphaOverview = null,
  longOnlyMode = false,
  guestSnapshot = null,
  onSelectCoin,
  onNavigate,
  onGuestAction,
}: QubiCompanionWidgetProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ConciergeTab>('digest');
  const [simCapital, setSimCapital] = useState<number>(5000);
  const [simRiskPct, setSimRiskPct] = useState<number>(1.5);
  const [utcNow, setUtcNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setUtcNow(new Date()), 15_000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const mood: QubiMood = useMemo(() => {
    const sent = (
      mode === 'guest'
        ? guestSnapshot?.sentiment
        : overview?.overallSentiment
    )?.toLowerCase() ?? '';
    if (sent.includes('bull')) return 'bullish';
    if (sent.includes('bear')) return 'bearish';
    return 'neutral';
  }, [mode, guestSnapshot?.sentiment, overview?.overallSentiment]);

  const workspaceIntel = useMemo(() => {
    if (summaries.length === 0) return null;
    const sortedScore = [...summaries]
      .filter((s) => !longOnlyMode || s.signal.score >= 0)
      .sort((a, b) => Math.abs(b.signal.score) - Math.abs(a.signal.score));
    const topPick = sortedScore[0] ?? null;
    const squeezePick =
      summaries.find(
        (s) =>
          s.scannerFlags.includes('TTM Volatility Squeeze') &&
          (!longOnlyMode || s.signal.score >= 0)
      ) ?? null;
    const topGainer = [...summaries].sort(
      (a, b) => b.asset.change24hPct - a.asset.change24hPct
    )[0] ?? null;
    const advancingCount = summaries.filter((s) => s.asset.change24hPct > 0).length;
    const advancingPct = Math.round((advancingCount / summaries.length) * 100);
    const topAlpha = alphaOverview?.tokens?.[0] ?? null;
    return { topPick, squeezePick, topGainer, advancingPct, topAlpha };
  }, [summaries, alphaOverview, longOnlyMode]);

  const sessions = useMemo(() => {
    const h = utcNow.getUTCHours() + utcNow.getUTCMinutes() / 60;
    const defs = [
      { name: 'Tokyo', region: 'APAC Flow', start: 0, end: 9 },
      { name: 'London', region: 'EU Institutional', start: 8, end: 17 },
      { name: 'New York', region: 'US Macro & ETF', start: 13, end: 22 },
    ];
    const items = defs.map((d) => ({
      ...d,
      active: h >= d.start && h < d.end,
    }));
    const londonActive = items[1].active;
    const nyActive = items[2].active;
    const label =
      londonActive && nyActive
        ? 'London + New York Peak Liquidity Overlap'
        : nyActive
          ? 'New York Equity & Spot Session Active'
          : londonActive
            ? 'London FX & Derivatives Session Active'
            : 'APAC Session · Tight Mean-Reversion Flow';
    return { items, label, utcClock: utcNow.toISOString().slice(11, 16) };
  }, [utcNow]);

  const sizerAsset = workspaceIntel?.topPick ?? null;
  const riskUsd = Number(((simCapital * simRiskPct) / 100).toFixed(2));
  const estStopDistPct = (() => {
    const cp = sizerAsset?.consensusPlan;
    if (cp && cp.entryPrice > 0 && cp.stopLoss > 0) {
      return Math.max(0.5, Math.min(18, (Math.abs(cp.entryPrice - cp.stopLoss) / cp.entryPrice) * 100));
    }
    return 3.2;
  })();
  const suggestedPositionUsd = Number((riskUsd / (estStopDistPct / 100)).toFixed(0));

  const badgeCount =
    mode === 'workspace'
      ? summaries.filter((s) => s.scannerFlags.includes('TTM Volatility Squeeze')).length
      : guestSnapshot?.bullishCount ?? 0;

  return (
    <>
      {/* Floating Qubi Concierge Widget */}
      <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-30 flex items-center gap-2.5">
        {open && (
          <div
            role="dialog"
            aria-label="Qubi Interactive Desk Concierge"
            className="fixed bottom-20 right-4 sm:bottom-24 sm:right-6 w-[min(390px,calc(100vw-2rem))] rounded-2xl qb-luxury-panel qb-royal-frame overflow-hidden shadow-[0_18px_42px_-12px_rgba(15,23,42,0.24)] dark:shadow-[0_22px_50px_-14px_rgba(0,0,0,0.82)] qb-view-enter z-40"
          >
            {/* Concierge Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl qb-gold-rim border flex items-center justify-center shrink-0">
                  <QubiMascotAvatar mood={mood} size={36} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-50">
                      Qubi Concierge
                    </span>
                    <span className="text-[11px] font-mono qb-gold-text">
                      · {mood === 'bullish' ? 'Bullish Mood' : mood === 'bearish' ? 'Shield Mode' : 'Balanced'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Live desk digest, liquidity clocks &amp; instant sizer
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Qubi concierge"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Tab Switch */}
            <div className="px-4 pt-2.5 pb-2 border-b border-slate-200/80 dark:border-white/[0.06] flex items-center gap-1 bg-slate-50/70 dark:bg-[#070B12]/70">
              {(
                [
                  { id: 'digest', label: 'Desk Digest' },
                  { id: 'sessions', label: 'Clocks & Sizer' },
                  { id: 'shortcuts', label: 'Quick Jump' },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#141D2E] text-slate-900 dark:text-slate-50 border border-slate-200 dark:border-white/[0.1] shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
              {tab === 'digest' && mode === 'workspace' && (
                <>
                  {workspaceIntel ? (
                    <div className="space-y-2.5">
                      <div className="qb-subpanel rounded-xl p-3 space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          <span>Live Market Mood</span>
                          <span className="qb-gold-text font-semibold">
                            {workspaceIntel.advancingPct}% Advancing
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                          {mood === 'bullish'
                            ? 'Momentum breadth favors trend continuation. Inspect high-confluence Long & MTF setups.'
                            : mood === 'bearish'
                              ? 'Defensive regime active. Prioritize VPVR support zones and keep stop-loss sizing disciplined.'
                              : 'Balanced rotation across majors. Look for coiled volatility squeezes before breakouts.'}
                        </p>
                      </div>

                      {workspaceIntel.topPick && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCoin?.(workspaceIntel.topPick!.asset.symbol);
                            setOpen(false);
                          }}
                          className="w-full qb-subpanel qb-tactile rounded-xl p-3 text-left flex items-center justify-between gap-2 hover:border-sky-400/50"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                              <Sparkles className="w-3 h-3 qb-gold-text" /> Top Quant Conviction
                            </div>
                            <div className="text-xs font-display font-bold text-slate-900 dark:text-slate-50 mt-0.5">
                              {workspaceIntel.topPick.asset.symbol} · {workspaceIntel.topPick.signal.label}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {formatPrice(workspaceIntel.topPick.asset.currentPrice)}
                            </div>
                            <div className="text-[11px] qb-gold-text font-semibold">
                              Score {workspaceIntel.topPick.signal.score > 0 ? '+' : ''}
                              {workspaceIntel.topPick.signal.score}
                            </div>
                          </div>
                        </button>
                      )}

                      {workspaceIntel.squeezePick && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCoin?.(workspaceIntel.squeezePick!.asset.symbol);
                            setOpen(false);
                          }}
                          className="w-full qb-subpanel qb-tactile rounded-xl p-3 text-left flex items-center justify-between gap-2 hover:border-amber-400/50"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                              <Flame className="w-3 h-3 text-amber-500" /> Volatility Squeeze Alert
                            </div>
                            <div className="text-xs font-display font-bold text-slate-900 dark:text-slate-50 mt-0.5">
                              {workspaceIntel.squeezePick.asset.symbol} · Coiled Compression
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums text-xs font-semibold text-amber-600 dark:text-amber-300 shrink-0">
                            {formatPct(workspaceIntel.squeezePick.asset.change24hPct, 1)}
                          </div>
                        </button>
                      )}

                      {workspaceIntel.topAlpha && (
                        <button
                          type="button"
                          onClick={() => {
                            onNavigate?.('alpha_radar');
                            setOpen(false);
                          }}
                          className="w-full qb-subpanel qb-tactile rounded-xl p-3 text-left flex items-center justify-between gap-2 hover:border-emerald-400/50"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                              <Radar className="w-3 h-3 text-emerald-500" /> Hottest Alpha Feed Mover
                            </div>
                            <div className="text-xs font-display font-bold text-slate-900 dark:text-slate-50 mt-0.5 truncate">
                              {workspaceIntel.topAlpha.symbol} · {workspaceIntel.topAlpha.venue}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                            {formatPct(workspaceIntel.topAlpha.change24hPct, 1)}
                          </div>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="qb-subpanel rounded-xl p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                      Syncing live Binance &amp; Bybit quant snapshots...
                    </div>
                  )}
                </>
              )}

              {tab === 'digest' && mode === 'guest' && (
                <div className="space-y-2.5">
                  <div className="qb-subpanel rounded-xl p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span>Public Market Snapshot</span>
                      <span className="qb-gold-text font-semibold">
                        {guestSnapshot?.sentiment || 'Live'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      Tracking {guestSnapshot?.trackedCrypto ?? 300} spot/perp coins and{' '}
                      {guestSnapshot?.alphaTotal ?? 0} Alpha tokens with verifiable accuracy tracking.
                    </p>
                  </div>

                  {(guestSnapshot?.topCrypto ?? []).slice(0, 3).map((coin) => (
                    <div
                      key={coin.symbol}
                      className="qb-subpanel rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                          {coin.symbol}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-2">
                          {coin.signalLabel}
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-right shrink-0">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 mr-2">
                          {formatPrice(coin.price)}
                        </span>
                        <span
                          className={
                            coin.change24hPct >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {formatPct(coin.change24hPct, 1)}
                        </span>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      onGuestAction?.('buy');
                      setOpen(false);
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-600 text-slate-950 text-xs font-bold hover:brightness-105 transition-all"
                  >
                    Unlock Full MTF &amp; Alpha Terminal
                  </button>
                </div>
              )}

              {tab === 'sessions' && (
                <div className="space-y-3">
                  <div className="qb-subpanel rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <Globe2 className="w-3.5 h-3.5 qb-gold-text" /> Global Liquidity Clock
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {sessions.utcClock} UTC
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {sessions.items.map((s) => (
                        <div
                          key={s.name}
                          className={`rounded-lg px-2 py-1.5 border text-[11px] ${
                            s.active
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-white/[0.07] text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <div className="font-semibold">{s.name}</div>
                          <div className="text-[10px] font-mono">
                            {s.active ? 'Open' : 'Quiet'}
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {sessions.label}
                    </p>
                  </div>

                  <div className="qb-subpanel rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-sky-500" /> Instant Position Sizer
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {sizerAsset ? sizerAsset.asset.symbol : '3.2% Stop'}
                      </span>
                    </div>

                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        <span>Capital</span>
                        <span className="text-slate-900 dark:text-slate-100 font-semibold">
                          ${simCapital.toLocaleString()}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={500}
                        max={50000}
                        step={500}
                        value={simCapital}
                        onChange={(e) => setSimCapital(Number(e.target.value))}
                        className="w-full accent-sky-500"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        <span>Max Risk %</span>
                        <span className="text-slate-900 dark:text-slate-100 font-semibold">
                          {simRiskPct.toFixed(1)}% ({formatCompactUsd(riskUsd)})
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={5}
                        step={0.5}
                        value={simRiskPct}
                        onChange={(e) => setSimRiskPct(Number(e.target.value))}
                        className="w-full accent-amber-500"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-200 dark:border-white/[0.06] text-xs font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] text-slate-500">Suggested Notional</div>
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          ${suggestedPositionUsd.toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-500">Stop Distance</div>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {estStopDistPct.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'shortcuts' && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {mode === 'workspace' ? (
                    <>
                      {[
                        { tabId: 'bullbear', label: 'Bull/Bear Radar', icon: Radar },
                        { tabId: 'alpha_radar', label: 'Alpha Long Radar', icon: Flame },
                        { tabId: 'scanner', label: 'Signal Scanner', icon: Activity },
                        { tabId: 'explorer', label: 'Market Explorer', icon: Compass },
                        { tabId: 'coin', label: 'Coin Intelligence', icon: TrendingUp },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.tabId}
                            type="button"
                            onClick={() => {
                              onNavigate?.(item.tabId);
                              setOpen(false);
                            }}
                            className="qb-subpanel qb-tactile rounded-xl p-2.5 text-left flex items-center justify-between gap-2 hover:border-sky-400/50"
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100 truncate">
                              <Icon className="w-3.5 h-3.5 qb-gold-text shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          </button>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      {(
                        [
                          { id: 'markets', label: 'Live Markets', icon: Activity },
                          { id: 'plans', label: 'Plans & Rails', icon: ShieldCheck },
                          { id: 'guide', label: 'Accuracy Guide', icon: Compass },
                          { id: 'signin', label: 'Enter Terminal', icon: ArrowRight },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onGuestAction?.(item.id);
                              setOpen(false);
                            }}
                            className="qb-subpanel qb-tactile rounded-xl p-2.5 text-left flex items-center justify-between gap-2 hover:border-sky-400/50"
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-100 truncate">
                              <Icon className="w-3.5 h-3.5 qb-gold-text shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Floating Concierge Launcher with Elevation Shadow & Compact Unread Badge */}
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label="Open Qubi Interactive Concierge"
          title="Open Qubi Interactive Quant Concierge"
          className="group relative flex items-center gap-2.5 rounded-full pl-1.5 pr-4 py-1.5 qb-luxury-panel shadow-[0_10px_28px_-8px_rgba(15,23,42,0.22),0_2px_6px_-2px_rgba(15,23,42,0.08)] dark:shadow-[0_14px_34px_-10px_rgba(0,0,0,0.8)] hover:border-amber-400/55 qb-tactile cursor-pointer"
        >
          <span className="w-10 h-10 rounded-full bg-slate-900 dark:bg-[#070A11] border border-amber-400/40 flex items-center justify-center qb-mascot-bob shrink-0">
            <QubiMascotAvatar mood={mood} size={34} />
          </span>
          <div className="hidden sm:flex flex-col text-left pr-0.5">
            <span className="text-xs font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-none">
              Qubi
            </span>
            <span className="text-[10.5px] font-mono tabular-nums qb-gold-text mt-1 leading-none">
              {badgeCount > 0 ? `${badgeCount} live` : 'Desk Digest'}
            </span>
          </div>
          {badgeCount > 0 && !open && (
            <span
              className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-[#2563EB] dark:bg-[#3B82F6] text-white text-[10px] font-mono font-bold tabular-nums flex items-center justify-center ring-2 ring-[#F4F6F9] dark:ring-[#070A11] shadow-xs"
              aria-label={`${badgeCount} active signals`}
            >
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </button>
      </div>
    </>
  );
}
