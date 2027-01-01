import { memo, useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, ChevronDown, ChevronUp } from 'lucide-react';
import { CatalystEvent } from '../types/quant.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';

interface CatalystPayload {
  events: CatalystEvent[];
  highImpactWithin24h: CatalystEvent[];
  macroRiskGateActive: boolean;
  riskGateReason: string | null;
}

interface CatalystCalendarBannerProps {
  scope?: 'ALL' | 'CRYPTO' | 'STOCK';
  compact?: boolean;
}

export const CatalystCalendarBanner = memo(function CatalystCalendarBanner({
  scope = 'ALL',
  compact = false,
}: CatalystCalendarBannerProps) {
  const { user, getToken } = useAuth();
  const [data, setData] = useState<CatalystPayload | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getToken().then(async (token) => {
      if (!token) return;
      try {
        const res = await siteFetch('/api/catalysts', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && !cancelled) {
          setData((await res.json()) as CatalystPayload);
        }
      } catch {
        // ignore non-critical catalyst banner fetch
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user, getToken]);

  if (!data || data.events.length === 0) return null;

  const scopedEvents = data.events.filter(
    (ev) => scope === 'ALL' || ev.assetScope === 'ALL' || ev.assetScope === scope
  );
  if (scopedEvents.length === 0) return null;

  const nextEvent = scopedEvents[0];
  const highRiskNear = data.macroRiskGateActive && data.highImpactWithin24h.some(
    (e) => scope === 'ALL' || e.assetScope === 'ALL' || e.assetScope === scope
  );

  return (
    <section
      className={`rounded-xl border overflow-hidden ${
        highRiskNear
          ? 'border-amber-500/40 bg-amber-500/10'
          : 'qb-panel'
      }`}
    >
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          {highRiskNear ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
          ) : (
            <CalendarClock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          )}
          <div className="min-w-0">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {highRiskNear ? '24H Macro Volatility Gate Active:' : 'Next Macro / Derivatives Catalyst:'}
            </span>{' '}
            <span className="text-slate-700 dark:text-slate-300">
              {highRiskNear && data.riskGateReason
                ? data.riskGateReason
                : `${nextEvent.title} (${
                    nextEvent.hoursUntil <= 0
                      ? 'Live Window'
                      : nextEvent.hoursUntil < 24
                        ? `in ${nextEvent.hoursUntil}h`
                        : `in ${(nextEvent.hoursUntil / 24).toFixed(1)}d`
                  })`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline whitespace-nowrap shrink-0"
        >
          <span>{expanded ? 'Hide Schedule' : `Calendar (${scopedEvents.length})`}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div
          className={`px-4 py-3 border-t border-slate-200 dark:border-white/[0.08] bg-white/70 dark:bg-[#070B12] grid grid-cols-1 ${
            compact ? 'md:grid-cols-2' : 'md:grid-cols-3'
          } gap-2.5 text-xs`}
        >
          {scopedEvents.slice(0, compact ? 4 : 6).map((ev) => (
            <div
              key={ev.id}
              className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B1019] space-y-1"
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <span
                  className={`font-semibold uppercase ${
                    ev.impact === 'high'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {ev.impact} IMPACT · {ev.assetScope}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {ev.hoursUntil <= 0
                    ? 'Active'
                    : ev.hoursUntil < 24
                      ? `${ev.hoursUntil}h`
                      : `${(ev.hoursUntil / 24).toFixed(1)}d`}
                </span>
              </div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {ev.title}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {ev.summary}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
});
