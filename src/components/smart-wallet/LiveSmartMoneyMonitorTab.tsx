import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import {
  ALL_MONITOR_EVENT_TYPES,
  type WalletMonitoringEventDto,
} from '../../types/smartWalletPro.ts';

interface Props {
  onOpenProfile: (address: string, chain: string) => void;
}

function fmtUsd(v: number): string {
  const abs = Math.abs(Number(v || 0));
  if (abs >= 1_000_000) return `$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(abs / 1_000).toFixed(1)}K`;
  return `$${abs.toFixed(0)}`;
}

function severityClass(sev: string): string {
  if (sev === 'critical') return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
  if (sev === 'high') return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
  if (sev === 'medium') return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
  return 'border-slate-600/40 bg-slate-700/30 text-slate-300';
}

export const LiveSmartMoneyMonitorTab: React.FC<Props> = ({ onOpenProfile }) => {
  const { getToken } = useAuth();
  const [events, setEvents] = useState<WalletMonitoringEventDto[]>([]);
  const [eventType, setEventType] = useState('all');
  const [chain, setChain] = useState('all');
  const [minUsd, setMinUsd] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const qs = new URLSearchParams({ limit: '80' });
      if (eventType !== 'all') qs.set('eventType', eventType);
      if (chain !== 'all') qs.set('chain', chain);
      if (minUsd > 0) qs.set('minUsd', String(minUsd));
      const res = await siteFetch(`/api/smart-wallet/monitor/events?${qs.toString()}`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (res.ok) {
        const json = await res.json();
        setEvents(Array.isArray(json.events) ? json.events : []);
      }
    } finally {
      setLoading(false);
    }
  }, [chain, eventType, getToken, minUsd]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleEvaluate = async () => {
    setEvaluating(true);
    setBanner(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/smart-wallet/monitor/events/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const json = await res.json();
      if (res.ok) {
        setBanner(
          `Evaluated ${json.eventsSaved} live event(s). Dispatched ${json.notificationsDispatched?.sent || 0} notification(s) (${json.notificationsDispatched?.skipped || 0} duplicates suppressed).`
        );
        await loadEvents();
      }
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Activity className="h-4 w-4 text-emerald-400" />
            Module 10 · Live Smart Money Monitor
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Tracks 12 event types across monitored wallets and routes matching alerts to your personal Discord, Telegram, and Email notification rules.
          </p>
        </div>
        <button
          onClick={handleEvaluate}
          disabled={evaluating}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${evaluating ? 'animate-spin' : ''}`} />
          {evaluating ? 'Evaluating...' : 'Evaluate & Dispatch Alerts'}
        </button>
      </div>

      {banner && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {banner}
        </div>
      )}

      <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 flex items-center gap-2 text-[11px] text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        Important: An exchange deposit indicates tokens moved toward a venue — it does NOT confirm a sale occurred.
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3 md:grid-cols-3">
        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All 12 Event Types</option>
          {ALL_MONITOR_EVENT_TYPES.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.label}
            </option>
          ))}
        </select>
        <select
          value={chain}
          onChange={(e) => setChain(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Networks</option>
          <option value="ethereum">Ethereum</option>
          <option value="solana">Solana</option>
          <option value="bsc">BSC</option>
          <option value="base">Base</option>
          <option value="arbitrum">Arbitrum</option>
        </select>
        <input
          type="number"
          min={0}
          value={minUsd || ''}
          onChange={(e) => setMinUsd(Number(e.target.value || 0))}
          placeholder="Min USD threshold"
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
        />
      </div>

      <div className="space-y-2">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading live monitoring feed...</div>
        ) : events.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
            No monitoring events match your current filters. Click &quot;Evaluate &amp; Dispatch Alerts&quot; to refresh from latest on-chain telemetry.
          </div>
        ) : (
          events.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${severityClass(ev.severity)}`}>
                    {ev.severity}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                    {ev.eventType.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[11px] font-semibold text-white">{ev.title}</span>
                </div>
                <p className="text-xs text-slate-300">{ev.summary}</p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                  {ev.walletAddress && ev.walletAddress !== 'multiple-tracked-wallets' && (
                    <button
                      onClick={() => onOpenProfile(ev.walletAddress, ev.chain)}
                      className="font-mono text-sky-300 hover:underline"
                    >
                      {ev.walletAddress.slice(0, 6)}…{ev.walletAddress.slice(-5)}
                    </button>
                  )}
                  <span className="uppercase">{ev.chain}</span>
                  <span>Score {ev.intelligenceScore.toFixed(1)} · {ev.confidenceLevel}</span>
                  <span className="text-amber-300/80">{ev.interpretationNote}</span>
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-sm font-bold text-white">{fmtUsd(ev.usdValue)}</div>
                <div className="text-[10px] text-slate-500">{ev.detectedAt.slice(0, 16).replace('T', ' ')}</div>
                {ev.explorerUrl && (
                  <a
                    href={ev.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[10px] text-sky-300 hover:underline"
                  >
                    Explorer <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
