import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckCircle2,
  Coins,
  FileText,
  History,
  LayoutDashboard,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Square,
  Users,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import {
  TELEGRAM_SUBTAB_META,
  TelegramApprovalRequestDto,
  TelegramAuditEntryDto,
  TelegramCoinRuleDto,
  TelegramDeliveryLogDto,
  TelegramDestinationDto,
  TelegramEventRuleDto,
  TelegramOverviewDto,
  TelegramPublishPermissionDto,
  TelegramQueueItemDto,
  TelegramScheduledMessageDto,
  TelegramSubTab,
  TelegramTemplateDto,
} from '../../types/telegram.ts';
import { formatTimestamp } from '../../utils/format.ts';
import {
  CoinControlsSection,
  DestinationsSection,
  TradingNotificationsSection,
} from './telegram/TelegramChannelsAndCoins.tsx';
import {
  ApprovalsSection,
  ComposerSection,
  ScheduledSection,
  TemplatesSection,
} from './telegram/TelegramEditorialAndSchedule.tsx';
import {
  BotAndPermissionsSection,
  HistorySection,
  RulesAndSettingsSection,
} from './telegram/TelegramOpsAndBot.tsx';

const TAB_ICONS: Record<TelegramSubTab, React.FC<{ className?: string }>> = {
  tg_overview: LayoutDashboard,
  tg_destinations: Users,
  tg_notifications: Zap,
  tg_coins: Coins,
  tg_approvals: ShieldCheck,
  tg_composer: Send,
  tg_scheduled: CalendarClock,
  tg_templates: FileText,
  tg_history: History,
  tg_bot: Bot,
  tg_rules: Sliders,
};

export const TelegramControlCenter: React.FC<{
  activeSubTab: TelegramSubTab;
  onChangeSubTab: (next: TelegramSubTab) => void;
}> = ({ activeSubTab, onChangeSubTab }) => {
  const { getToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busyMaster, setBusyMaster] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [overview, setOverview] = useState<TelegramOverviewDto | null>(null);
  const [destinations, setDestinations] = useState<TelegramDestinationDto[]>([]);
  const [coinRules, setCoinRules] = useState<TelegramCoinRuleDto[]>([]);
  const [approvals, setApprovals] = useState<TelegramApprovalRequestDto[]>([]);
  const [scheduled, setScheduled] = useState<TelegramScheduledMessageDto[]>([]);
  const [templates, setTemplates] = useState<TelegramTemplateDto[]>([]);
  const [rules, setRules] = useState<TelegramEventRuleDto[]>([]);
  const [logs, setLogs] = useState<TelegramDeliveryLogDto[]>([]);
  const [queue, setQueue] = useState<TelegramQueueItemDto[]>([]);
  const [audit, setAudit] = useState<TelegramAuditEntryDto[]>([]);
  const [permissionsList, setPermissionsList] = useState<TelegramPublishPermissionDto[]>([]);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 5000);
  }, []);

  const apiFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      const token = await getToken();
      return siteFetch(path, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(init?.headers || {}),
        },
      });
    },
    [getToken]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, dRes, cRes, aRes, sRes, tRes, rRes, hRes, pRes] = await Promise.all([
        apiFetch('/api/admin/telegram/overview'),
        apiFetch('/api/admin/telegram/destinations'),
        apiFetch('/api/admin/telegram/coins'),
        apiFetch('/api/admin/telegram/approvals'),
        apiFetch('/api/admin/telegram/scheduled'),
        apiFetch('/api/admin/telegram/templates'),
        apiFetch('/api/admin/telegram/rules'),
        apiFetch('/api/admin/telegram/history'),
        apiFetch('/api/admin/telegram/permissions'),
      ]);

      if (ovRes.ok) setOverview(await ovRes.json());
      if (dRes.ok) setDestinations((await dRes.json()).destinations || []);
      if (cRes.ok) setCoinRules((await cRes.json()).rules || []);
      if (aRes.ok) setApprovals((await aRes.json()).requests || []);
      if (sRes.ok) setScheduled((await sRes.json()).messages || []);
      if (tRes.ok) setTemplates((await tRes.json()).templates || []);
      if (rRes.ok) setRules((await rRes.json()).rules || []);
      if (hRes.ok) {
        const hist = await hRes.json();
        setLogs(hist.logs || []);
        setQueue(hist.queue || []);
        setAudit(hist.audit || []);
      }
      if (pRes.ok) setPermissionsList((await pRes.json()).permissions || []);
    } catch {
      notify('err', 'Failed to load Telegram Control Center data.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleMasterAutomation = async () => {
    if (!overview) return;
    setBusyMaster(true);
    try {
      const next = !overview.automationSettings.automationEnabled;
      const res = await apiFetch('/api/admin/telegram/settings', {
        method: 'PUT',
        body: JSON.stringify({ automationEnabled: next, ...(next ? { emergencyStop: false } : {}) }),
      });
      if (!res.ok) throw new Error('Failed to toggle master switch');
      notify(
        'ok',
        next
          ? 'Master Telegram automation ENABLED.'
          : 'Master Telegram automation PAUSED (existing rules & scheduled messages preserved).'
      );
      await loadAll();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Master toggle failed');
    } finally {
      setBusyMaster(false);
    }
  };

  const toggleEmergencyStop = async () => {
    if (!overview) return;
    setBusyMaster(true);
    try {
      const next = !overview.automationSettings.emergencyStop;
      const res = await apiFetch('/api/admin/telegram/settings', {
        method: 'PUT',
        body: JSON.stringify({ emergencyStop: next, ...(next ? { automationEnabled: false } : {}) }),
      });
      if (!res.ok) throw new Error('Emergency stop update failed');
      notify(next ? 'err' : 'ok', next ? 'EMERGENCY STOP activated — all Telegram publishing halted.' : 'Emergency stop cleared.');
      await loadAll();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusyMaster(false);
    }
  };

  const enableAutoTradeEvents = async () => {
    if (!overview) return;
    setBusyMaster(true);
    try {
      const res = await apiFetch('/api/admin/telegram/settings', {
        method: 'PUT',
        body: JSON.stringify({
          automationEnabled: true,
          emergencyStop: false,
          autoPublishVerifiedTradeEvents: true,
        }),
      });
      if (!res.ok) throw new Error('Failed to enable automated trade signals');
      notify('ok', 'Automated verified trade signals are now ENABLED (Crypto, Stocks & Alpha).');
      await loadAll();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Enable failed');
    } finally {
      setBusyMaster(false);
    }
  };

  const toggleMarketSignal = async (marketKey: 'MARKET_CRYPTO' | 'MARKET_ALPHA' | 'MARKET_STOCK', label: string) => {
    if (!overview) return;
    const currentOn = overview.automationSettings.eventEnabledMap[marketKey] !== false;
    setBusyMaster(true);
    try {
      const res = await apiFetch('/api/admin/telegram/settings', {
        method: 'PUT',
        body: JSON.stringify({ eventEnabledMap: { [marketKey]: !currentOn } }),
      });
      if (!res.ok) throw new Error(`Failed to update ${label} signal setting`);
      notify('ok', `${label} Telegram signals ${!currentOn ? 'ENABLED' : 'TURNED OFF'}.`);
      await loadAll();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Update failed');
    } finally {
      setBusyMaster(false);
    }
  };

  const autoOn = Boolean(overview?.automationSettings.automationEnabled && !overview?.automationSettings.emergencyStop);
  const autoTradeOn = Boolean(overview?.automationSettings.autoPublishVerifiedTradeEvents);
  const cryptoSignalsOn = overview?.automationSettings.eventEnabledMap?.MARKET_CRYPTO !== false;
  const alphaSignalsOn = overview?.automationSettings.eventEnabledMap?.MARKET_ALPHA !== false;
  const stockSignalsOn = overview?.automationSettings.eventEnabledMap?.MARKET_STOCK !== false;
  const botConnected = overview?.botConfig.connectionStatus === 'connected';
  const totalConnectedDest = (overview?.stats.connectedGroups ?? 0) + (overview?.stats.connectedChannels ?? 0);
  const tickEndpointUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/automation/tick` : '/api/automation/tick';

  return (
    <div className="space-y-5">
      {/* Royal Header + Master Controls */}
      <div className="rounded-xl qb-luxury-panel qb-royal-frame p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Telegram Control Center
            </h2>
            <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded ${overview?.botConfig.connectionStatus === 'connected' ? 'qb-badge-bull' : 'qb-badge-warn'}`}>
              Bot: {overview?.botConfig.connectionStatus || 'loading'}
            </span>
            {overview?.automationSettings.emergencyStop && (
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded qb-badge-bear">
                Emergency Stop Active
              </span>
            )}
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Manage verified trading alerts, per-coin &amp; per-group policies, approval-gated news, schedules, templates, and audit history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyMaster || !overview}
            onClick={toggleMasterAutomation}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border shadow-sm cursor-pointer transition-colors disabled:opacity-50 ${
              autoOn
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
                : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-400'
            }`}
          >
            {autoOn ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoOn ? 'Pause Automation' : 'Enable Automation'}
          </button>
          <button
            type="button"
            disabled={busyMaster || !overview}
            onClick={toggleEmergencyStop}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border shadow-sm cursor-pointer transition-colors disabled:opacity-50 ${
              overview?.automationSettings.emergencyStop
                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 border-amber-300'
                : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-400'
            }`}
          >
            <Square className="w-3 h-3 fill-current" />
            {overview?.automationSettings.emergencyStop ? 'Clear Emergency Stop' : 'Emergency Stop'}
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="p-2 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 hover:border-blue-400 shadow-sm cursor-pointer transition-colors"
            title="Refresh Telegram Control Center"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs flex items-center gap-2 ${
            toast.type === 'ok' ? 'qb-badge-bull' : 'qb-badge-bear'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      {overview && (!botConnected || totalConnectedDest === 0 || !autoOn || !autoTradeOn) && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5">
              <div className="font-semibold">Automated signals are currently blocked by:</div>
              <ul className="list-disc list-inside text-[11px] space-y-0.5 opacity-95">
                {!botConnected && <li>Telegram bot token is not connected yet (open <strong>Bot</strong> tab).</li>}
                {totalConnectedDest === 0 && <li>No enabled Telegram group or channel is added (open <strong>Channels</strong> tab).</li>}
                {overview.automationSettings.emergencyStop && <li>Emergency Stop is active.</li>}
                {!overview.automationSettings.emergencyStop && !overview.automationSettings.automationEnabled && (
                  <li>Master Telegram automation switch is paused.</li>
                )}
                {!autoTradeOn && (
                  <li><strong>Auto Trade Events</strong> is OFF — new signals &amp; TP/SL updates will not auto-send.</li>
                )}
              </ul>
            </div>
          </div>
          {!autoTradeOn && (
            <button
              type="button"
              disabled={busyMaster}
              onClick={enableAutoTradeEvents}
              className="shrink-0 px-3.5 py-2 rounded-lg text-xs font-semibold qb-btn-primary"
            >
              Enable Auto Signals
            </button>
          )}
        </div>
      )}

      {overview && (
        <div className="rounded-xl qb-panel px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Market Signal Channels (Crypto · Alpha · Stock)
            </div>
            <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Turn automated Telegram signals ON or OFF individually for Crypto, Alpha, or Stock.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'MARKET_CRYPTO' as const, label: 'Crypto', on: cryptoSignalsOn },
                { key: 'MARKET_ALPHA' as const, label: 'Alpha', on: alphaSignalsOn },
                { key: 'MARKET_STOCK' as const, label: 'Stock', on: stockSignalsOn },
              ]
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                disabled={busyMaster}
                onClick={() => toggleMarketSignal(m.key, m.label)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 border shadow-sm cursor-pointer transition-colors disabled:opacity-50 ${
                  m.on
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-100 dark:border-slate-500'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${m.on ? 'bg-white' : 'bg-rose-500'}`} />
                <span>{m.label}: {m.on ? 'ON' : 'OFF'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 11-Subsection Quick Bar */}
      <div className="flex flex-wrap gap-2">
        {TELEGRAM_SUBTAB_META.map((item) => {
          const Icon = TAB_ICONS[item.id];
          const isActive = activeSubTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeSubTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border shadow-sm cursor-pointer transition-colors ${
                isActive
                  ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-400 ring-1 ring-blue-300/60'
                  : 'bg-white dark:bg-slate-800/95 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 hover:border-blue-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.shortLabel}</span>
              {item.id === 'tg_approvals' && (overview?.stats.pendingApprovals ?? 0) > 0 && (
                <span className="ml-0.5 px-1.5 py-0 rounded-full text-[10px] font-mono bg-amber-500 text-white tabular-nums">
                  {overview?.stats.pendingApprovals}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Subsection Views */}
      {loading && !overview ? (
        <div className="rounded-xl qb-panel p-10 flex items-center justify-center gap-2 text-xs text-[#64748B]">
          <RefreshCw className="w-4 h-4 animate-spin text-blue-500" />
          Loading Telegram Control Center...
        </div>
      ) : (
        <>
          {activeSubTab === 'tg_overview' && overview && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
                {[
                  { label: 'Connected Groups', value: overview.stats.connectedGroups },
                  { label: 'Connected Channels', value: overview.stats.connectedChannels },
                  { label: 'Sent Today', value: overview.stats.sentToday },
                  { label: 'Pending Approval', value: overview.stats.pendingApprovals, tone: overview.stats.pendingApprovals > 0 ? 'text-amber-500' : '' },
                  { label: 'Scheduled', value: overview.stats.scheduledMessages },
                  { label: 'Active Rules', value: overview.stats.activeRules },
                  { label: 'Disabled Rules', value: overview.stats.disabledRules },
                  { label: 'Successful', value: overview.stats.successfulDeliveries, tone: 'text-emerald-600 dark:text-emerald-400' },
                  { label: 'Failed', value: overview.stats.failedDeliveries, tone: overview.stats.failedDeliveries > 0 ? 'text-rose-500' : '' },
                  { label: 'In Queue', value: overview.stats.queuedMessages },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl qb-panel p-3.5">
                    <div className="text-[10px] font-mono uppercase text-[#64748B] dark:text-[#94A3B8]">{kpi.label}</div>
                    <div className={`text-2xl font-mono font-bold tabular-nums mt-1 ${kpi.tone || 'text-[#0F172A] dark:text-[#F8FAFC]'}`}>
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                <div className="xl:col-span-2 rounded-xl qb-panel overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-slate-400/[0.12] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Recent Telegram Activity</span>
                    <button type="button" onClick={() => onChangeSubTab('tg_history')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                      View Full History
                    </button>
                  </div>
                  <div className="divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08] max-h-96 overflow-y-auto">
                    {overview.recentActivity.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#64748B]">No Telegram deliveries yet.</div>
                    ) : overview.recentActivity.map((ev) => (
                      <div key={ev.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{ev.eventType || ev.category}</span>
                          {ev.symbol ? <span className="ml-2 font-mono text-[11px] text-blue-600 dark:text-blue-400">{ev.symbol}</span> : null}
                          <div className="text-[11px] text-[#64748B]">
                            {ev.destinationName || ev.chatId} · {ev.messageType} · {ev.triggerSource} · {ev.actorEmail}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[10px]">
                          <span className={`px-2 py-0.5 rounded ${ev.status === 'SENT' ? 'qb-badge-bull' : 'qb-badge-bear'}`}>{ev.status}</span>
                          <div className="text-[#64748B] mt-0.5">{formatTimestamp(ev.createdAt)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl qb-panel p-4 space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    Publishing Safety Hierarchy
                  </div>
                  <ol className="space-y-2 text-[11px] text-[#475569] dark:text-[#94A3B8] list-decimal list-inside">
                    <li>Global automation pause &amp; emergency stop</li>
                    <li>Global admin &amp; mandatory approval policy</li>
                    <li>Destination category &amp; coin policy</li>
                    <li>Coin-specific event &amp; quality threshold</li>
                    <li>Event-type enable/disable rule</li>
                    <li>Idempotency duplicate &amp; cooldown guards</li>
                  </ol>
                  <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-400/[0.12] space-y-1 text-[11px] font-mono">
                    <div>Auto Trade Events: <strong>{overview.automationSettings.autoPublishVerifiedTradeEvents ? 'ON' : 'OFF'}</strong></div>
                    <div>News Approval Gate: <strong>{overview.automationSettings.requireApprovalForNews ? 'REQUIRED' : 'ON'}</strong></div>
                    <div>AI Content Gate: <strong>{overview.automationSettings.requireApprovalForAiContent ? 'REQUIRED' : 'ON'}</strong></div>
                    <div>Single-Owner Mode: <strong>{overview.botConfig.singleOwnerApprovalMode ? 'ON' : 'OFF'}</strong></div>
                  </div>
                  <div className="pt-2.5 border-t border-[#E2E8F0] dark:border-slate-400/[0.12] space-y-1.5 text-[11px]">
                    <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">24/7 Background Automation</div>
                    <p className="text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                      Signal scanning, TP/SL grading, and Telegram sending run on the server automatically — you do not need your laptop or browser open. If your hosting sleeps when idle, ping this URL every 2–5 minutes with an uptime monitor:
                    </p>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 truncate px-2 py-1 rounded bg-slate-100 dark:bg-slate-900/70 text-[10px] font-mono text-[#334155] dark:text-[#CBD5E1]">
                        {tickEndpointUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(tickEndpointUrl).then(
                            () => notify('ok', 'Copied automation keep-alive URL.'),
                            () => notify('err', 'Could not copy URL.')
                          );
                        }}
                        className="px-3 py-1.5 rounded-md text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white border border-blue-400 shadow-sm cursor-pointer transition-colors"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeSubTab === 'tg_destinations' && (
            <DestinationsSection destinations={destinations} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_notifications' && overview && (
            <TradingNotificationsSection settings={overview.automationSettings} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_coins' && (
            <CoinControlsSection rules={coinRules} destinations={destinations} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_approvals' && (
            <ApprovalsSection requests={approvals} destinations={destinations} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_composer' && (
            <ComposerSection destinations={destinations} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_scheduled' && (
            <ScheduledSection messages={scheduled} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_templates' && (
            <TemplatesSection templates={templates} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_history' && (
            <HistorySection logs={logs} queue={queue} audit={audit} />
          )}

          {activeSubTab === 'tg_bot' && overview && (
            <BotAndPermissionsSection botConfig={overview.botConfig} permissionsList={permissionsList} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}

          {activeSubTab === 'tg_rules' && overview && (
            <RulesAndSettingsSection rules={rules} settings={overview.automationSettings} destinations={destinations} templates={templates} apiFetch={apiFetch} onRefresh={loadAll} notify={notify} />
          )}
        </>
      )}
    </div>
  );
};
