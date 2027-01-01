import { useState } from 'react';
import {
  Bell,
  Briefcase,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Mail,
  Send,
  Target,
} from 'lucide-react';
import { ConsensusTradePlan, HorizonPriceIdea } from '../types/quant.ts';
import { formatPrice } from '../utils/format.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type { PaperTradePrefill } from './PaperTradingView.tsx';
import { MIN_TRADE_PROFIT_PCT } from '../utils/bullBearClassifier.ts';

export function planToHorizonPriceIdea(
  plan: ConsensusTradePlan | null | undefined
): HorizonPriceIdea | null {
  if (!plan) return null;
  const bias: HorizonPriceIdea['bias'] =
    plan.action === 'LONG' || plan.alignmentStatus === 'pullback_uptrend'
      ? 'Long'
      : plan.action === 'SHORT' || plan.alignmentStatus === 'bounce_downtrend'
        ? 'Short'
        : 'Neutral';

  return {
    bias,
    entryZoneLow: plan.entryZoneLow,
    entryZoneHigh: plan.entryZoneHigh,
    stopLoss: plan.stopLoss,
    takeProfit1: plan.takeProfit1,
    takeProfit2: plan.takeProfit2,
    riskRewardRatio: plan.riskReward1,
    invalidationPrice: plan.stopLoss,
    setupType: plan.setupMode,
    rationale: plan.rationale,
    tp1HitProbPct: plan.tp1HitProbPct,
    slHitProbPct: plan.slHitProbPct,
  };
}

interface ConsensusSetupCardProps {
  symbol: string;
  assetClass?: 'crypto' | 'stock' | 'alpha';
  tokenId?: string;
  plan: ConsensusTradePlan | null | undefined;
  longOnlyMode?: boolean;
  replayModeActive?: boolean;
  onSetupDispatched?: () => void;
  onQuickPaperTrade?: (prefill: PaperTradePrefill) => void;
  onOpenAlertModal?: () => void;
  onExportCsv?: () => void;
  onShareCard?: () => void;
}

export function ConsensusSetupCard({
  symbol,
  assetClass = 'crypto',
  tokenId,
  plan,
  longOnlyMode = false,
  replayModeActive = false,
  onSetupDispatched,
  onQuickPaperTrade,
  onOpenAlertModal,
  onExportCsv,
  onShareCard,
}: ConsensusSetupCardProps) {
  const { getToken, user } = useAuth();
  const [dispatching, setDispatching] = useState<'setup' | 'track' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  if (!plan) return null;

  const isShortDirection =
    plan.action === 'SHORT' ||
    (plan.action === 'WAIT' && plan.alignmentStatus === 'bounce_downtrend');
  const shortSuppressed = Boolean(longOnlyMode && isShortDirection);

  const actionColor = shortSuppressed
    ? 'text-slate-400'
    : plan.action === 'LONG'
      ? 'text-emerald-400'
      : plan.action === 'SHORT'
        ? 'text-rose-400'
        : 'text-amber-300';

  const handleDispatchSetup = async (trackTargets: boolean) => {
    if (shortSuppressed) return;
    if (!user) {
      setFeedback({ type: 'err', text: 'Sign in to send setup notifications & track alerts.' });
      return;
    }
    setDispatching(trackTargets ? 'track' : 'setup');
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/alerts/send-setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          symbol,
          assetClass,
          tokenId,
          trackTargets,
          sendEmail: true,
          respectLongOnly: longOnlyMode,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      const mailNote = json.emailSent
        ? ' & sent to Email'
        : ' (Site alert saved; enable SMTP/email alerts for mail)';
      const trackNote = trackTargets && json.createdAlertsCount
        ? ` · ${json.createdAlertsCount} TP1/SL monitors armed`
        : '';
      setFeedback({
        type: 'ok',
        text: `Setup saved to Notifications${mailNote}${trackNote}.`,
      });
      onSetupDispatched?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send setup notification.',
      });
    } finally {
      setDispatching(null);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plan.formattedSummary);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ type: 'err', text: 'Clipboard unavailable in browser.' });
    }
  };

  return (
    <div className="rounded-xl qb-panel-elevated overflow-hidden">
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <Target className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              Unified Multi-Timeframe Consensus Setup
            </h3>
            <span className={`font-mono text-xs font-bold ${actionColor}`}>
              {shortSuppressed ? 'SHORT OFF' : plan.action}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {plan.alignedTimeframes}/{plan.totalTimeframes} TFs Aligned
            </span>
            {replayModeActive && (
              <span className="text-[11px] font-mono text-amber-600 dark:text-amber-300">
                (Chart Replay Active — Live Setup Shown)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scans {assetClass === 'stock' ? '15m · 1h · 4h · 1d' : '15m · 1h · 2h · 4h · 6h · 1d'} simultaneously so switching chart candles never flips direction. Valid until TP2, SL, or HTF break.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!shortSuppressed && (
            <>
              <button
                type="button"
                onClick={() => handleDispatchSetup(false)}
                disabled={dispatching !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
                {dispatching === 'setup' ? 'Sending...' : 'Send Setup (Site + Email)'}
              </button>
              <button
                type="button"
                onClick={() => handleDispatchSetup(true)}
                disabled={dispatching !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {dispatching === 'track' ? 'Arming...' : 'Track TP1 & SL Alerts'}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </>
          )}
          {!shortSuppressed && onQuickPaperTrade && (
            <button
              type="button"
              onClick={() =>
                onQuickPaperTrade({
                  symbol,
                  assetClass: assetClass === 'stock' ? 'stock' : 'crypto',
                  side: isShortDirection ? 'short' : 'long',
                  entryPrice: plan.entryPrice,
                  stopLoss: plan.stopLoss,
                  takeProfit: plan.takeProfit1,
                  notes: `${assetClass === 'alpha' ? 'Alpha ' : ''}${plan.headline} · TP1 ${formatPrice(plan.takeProfit1)} / TP2 ${formatPrice(plan.takeProfit2)}`,
                })
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
            >
              <Briefcase className="w-3.5 h-3.5" />
              Paper Trade
            </button>
          )}
          {onOpenAlertModal && (
            <button
              type="button"
              onClick={onOpenAlertModal}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5" />
              Alert Rule
            </button>
          )}
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          )}
          {!shortSuppressed && onShareCard && (
            <button
              type="button"
              onClick={onShareCard}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Share Card
            </button>
          )}
        </div>
      </div>

      {shortSuppressed ? (
        <div className="p-5 flex flex-wrap items-center justify-between gap-4 bg-[#090D15]">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-amber-300">
              Short Setup Hidden — Longs-Only Mode Active
            </div>
            <p className="text-xs text-slate-400">
              Higher timeframes for {symbol} lean bearish ({plan.htfBias} HTF vs {plan.ltfBias} LTF). Short Entry, TP1, TP2, and SL targets remain hidden while Short signals are turned OFF in Settings.
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-300">Longs Only</span>
        </div>
      ) : Math.abs(plan.tp1Pct) <= MIN_TRADE_PROFIT_PCT + 1e-9 ? (
        <div className="p-5 flex flex-wrap items-center justify-between gap-4 bg-[#090D15]">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-amber-300">
              Setup Skipped — Projected Profit ≤ {MIN_TRADE_PROFIT_PCT.toFixed(2)}% Fee Floor
            </div>
            <p className="text-xs text-slate-400">
              The projected TP1 move for {symbol} ({Math.abs(plan.tp1Pct).toFixed(2)}%) does not clear exchange fees, so no trade setup is taken or displayed.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">No Trade</span>
        </div>
      ) : (
        <>
          {/* Core Levels: Entry / TP 1 / TP 2 / SL */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.07] bg-slate-50 dark:bg-[#070B12] font-mono tabular-nums">
            <div
              key={`entry-ref-${symbol}-${plan.entryPrice}-${plan.entryZoneLow}-${plan.entryZoneHigh}`}
              className="qb-calc-slide-pulse p-4"
            >
              <div className="font-sans text-xs text-slate-500 dark:text-slate-400">Entry Reference</div>
              <div className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">
                {formatPrice(plan.entryPrice)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Zone {formatPrice(plan.entryZoneLow)} – {formatPrice(plan.entryZoneHigh)}
              </div>
            </div>

            <div className="p-4">
              <div className="font-sans text-xs text-slate-500 dark:text-slate-400">TP 1 (Primary)</div>
              <div className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {formatPrice(plan.takeProfit1)}
              </div>
              <div className="mt-1 text-[11px] text-emerald-700/90 dark:text-emerald-300/90">
                +{Math.abs(plan.tp1Pct).toFixed(2)}% · R:R {plan.riskReward1}:1
              </div>
            </div>

            <div className="p-4">
              <div className="font-sans text-xs text-slate-500 dark:text-slate-400">TP 2 (Stretch)</div>
              <div className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-300">
                {formatPrice(plan.takeProfit2)}
              </div>
              <div className="mt-1 text-[11px] text-emerald-700/90 dark:text-emerald-200/90">
                +{Math.abs(plan.tp2Pct).toFixed(2)}% · R:R {plan.riskReward2}:1
              </div>
            </div>

            <div className="p-4">
              <div className="font-sans text-xs text-slate-500 dark:text-slate-400">SL (Invalidation)</div>
              <div className="mt-1 text-lg font-bold text-rose-600 dark:text-rose-400">
                {formatPrice(plan.stopLoss)}
              </div>
              <div className="mt-1 text-[11px] text-rose-700/90 dark:text-rose-300/90">
                -{Math.abs(plan.slPct).toFixed(2)}% Risk Stop
              </div>
            </div>
          </div>

          {/* Consensus Diagnostics + Event Validity */}
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[#0B1019] grid grid-cols-1 lg:grid-cols-12 gap-4 items-center text-xs">
            <div className="lg:col-span-7 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span className={`font-sans font-semibold ${actionColor}`}>{plan.headline}</span>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className="text-slate-700 dark:text-slate-300">
                  HTF (4H–1D): <span className={plan.htfBias === 'Bullish' ? 'text-emerald-600 dark:text-emerald-400' : plan.htfBias === 'Bearish' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-300'}>{plan.htfBias}</span>
                </span>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className="text-slate-700 dark:text-slate-300">
                  LTF (15m–2H): <span className={plan.ltfBias === 'Bullish' ? 'text-emerald-600 dark:text-emerald-400' : plan.ltfBias === 'Bearish' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-300'}>{plan.ltfBias}</span>
                </span>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className="text-sky-700 dark:text-sky-300">TP1 Odds {plan.tp1HitProbPct}% / Conf {plan.confidencePct}%</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{plan.rationale}</p>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Invalidation / Validity: {plan.validUntilCondition}
              </div>
            </div>

            <div className="lg:col-span-5">
              <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08] font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap overflow-x-auto">
                {plan.formattedSummary}
              </pre>
            </div>
          </div>
        </>
      )}

      {feedback && (
        <div
          className={`px-5 py-2.5 text-xs border-t ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
