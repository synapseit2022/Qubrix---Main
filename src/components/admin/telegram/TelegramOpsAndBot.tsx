import React, { useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  KeyRound,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  TELEGRAM_PERMISSION_LIST,
  TelegramAuditEntryDto,
  TelegramAutomationSettingsDto,
  TelegramBotConfigDto,
  TelegramDeliveryLogDto,
  TelegramDestinationDto,
  TelegramEventRuleCondition,
  TelegramEventRuleDto,
  TelegramEventType,
  TelegramParseMode,
  TelegramPermissionKey,
  TelegramPublishPermissionDto,
  TelegramQueueItemDto,
  TelegramTemplateDto,
} from '../../../types/telegram.ts';
import { formatTimestamp } from '../../../utils/format.ts';

interface ApiCallFn {
  (path: string, init?: RequestInit): Promise<Response>;
}

export const HistorySection: React.FC<{
  logs: TelegramDeliveryLogDto[];
  queue: TelegramQueueItemDto[];
  audit: TelegramAuditEntryDto[];
}> = ({ logs, queue, audit }) => {
  const [view, setView] = useState<'logs' | 'queue' | 'audit'>('logs');
  const [symFilter, setSymFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const filteredLogs = logs.filter((l) => {
    if (symFilter.trim() && !l.symbol.toUpperCase().includes(symFilter.trim().toUpperCase())) return false;
    if (statusFilter && l.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {([
            ['logs', `Delivery Logs (${logs.length})`],
            ['queue', `Queue (${queue.length})`],
            ['audit', `Immutable Audit (${audit.length})`],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setView(k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                view === k ? 'qb-btn-primary' : 'qb-subpanel text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {view === 'logs' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              value={symFilter}
              onChange={(e) => setSymFilter(e.target.value)}
              placeholder="Filter symbol..."
              className="px-2.5 py-1.5 rounded-lg qb-subpanel font-mono w-32"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg qb-subpanel"
            >
              <option value="">All Statuses</option>
              <option value="SENT">SENT</option>
              <option value="FAILED">FAILED</option>
              <option value="RATE_LIMITED">RATE_LIMITED</option>
            </select>
          </div>
        )}
      </div>

      {view === 'logs' && (
        <div className="rounded-xl qb-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] dark:border-slate-400/[0.12] bg-[#F8FAFC] dark:bg-[#0E1420] text-[10px] font-mono uppercase text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-3 py-2.5">Event / Type</th>
                <th className="px-3 py-2.5">Coin</th>
                <th className="px-3 py-2.5">Destination</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Source / Actor</th>
                <th className="px-3 py-2.5">Latency / Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08]">
              {filteredLogs.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">No delivery logs recorded yet.</td></tr>
              ) : filteredLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono text-[11px] tabular-nums whitespace-nowrap">{formatTimestamp(l.createdAt)}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{l.eventType || l.category} · <span className="text-[#64748B]">{l.messageType}</span></td>
                  <td className="px-3 py-2 font-semibold">{l.symbol || '—'}</td>
                  <td className="px-3 py-2 text-[11px]">{l.destinationName || l.chatId}</td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        l.status === 'SENT' && (l.eventType === 'TP2_HIT' || l.eventType === 'TP3_HIT')
                          ? 'qb-tp2-badge-hit !py-0.5 !px-2 text-[10px] font-mono'
                          : l.status === 'SENT' && l.eventType === 'TP1_HIT'
                            ? 'qb-tp-badge-hit !py-0.5 !px-2 text-[10px] font-mono'
                            : `text-[10px] font-mono px-2 py-0.5 rounded ${l.status === 'SENT' ? 'qb-badge-bull' : l.status === 'RATE_LIMITED' ? 'qb-badge-warn' : 'qb-badge-bear'}`
                      }
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-[#64748B]">{l.triggerSource} · {l.actorEmail}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[#64748B]">
                    {l.errorMessage ? <span className="text-rose-500">{l.errorMessage}</span> : l.latencyMs ? `${l.latencyMs}ms (#${l.telegramMessageId})` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === 'queue' && (
        <div className="rounded-xl qb-panel overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] dark:border-slate-400/[0.12] bg-[#F8FAFC] dark:bg-[#0E1420] text-[10px] font-mono uppercase text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Idempotency Key</th>
                <th className="px-3 py-2.5">Event</th>
                <th className="px-3 py-2.5">Coin</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Attempts</th>
                <th className="px-3 py-2.5">Next Attempt</th>
                <th className="px-3 py-2.5">Last Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08]">
              {queue.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">Queue is empty.</td></tr>
              ) : queue.map((q) => (
                <tr key={q.id}>
                  <td className="px-4 py-2 font-mono text-[10px] max-w-[200px] truncate">{q.idempotencyKey}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{q.sourceEventType}</td>
                  <td className="px-3 py-2 font-semibold">{q.symbol || '—'}</td>
                  <td className="px-3 py-2"><span className={`text-[10px] font-mono px-2 py-0.5 rounded ${q.status === 'SENT' ? 'qb-badge-bull' : q.status === 'FAILED' ? 'qb-badge-bear' : 'qb-badge-warn'}`}>{q.status}</span></td>
                  <td className="px-3 py-2 font-mono tabular-nums">{q.attempts}/{q.maxAttempts}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{formatTimestamp(q.nextAttemptAt)}</td>
                  <td className="px-3 py-2 text-[11px] text-rose-500">{q.lastError || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === 'audit' && (
        <div className="rounded-xl qb-panel divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08] max-h-[540px] overflow-y-auto">
          {audit.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">No publishing audit entries yet.</div>
          ) : audit.map((a) => (
            <div key={a.id} className="px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded qb-subpanel">{a.action}</span>
                  <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{a.summary}</span>
                </div>
                <div className="text-[11px] font-mono text-[#64748B]">Actor: {a.actorEmail} · {a.entityType}:{a.entityId}</div>
              </div>
              <span className="text-[10px] font-mono text-[#64748B]">{formatTimestamp(a.createdAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const BotAndPermissionsSection: React.FC<{
  botConfig: TelegramBotConfigDto;
  permissionsList: TelegramPublishPermissionDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ botConfig, permissionsList, apiFetch, onRefresh, notify }) => {
  const [tokenInput, setTokenInput] = useState('');
  const [parseMode, setParseMode] = useState<TelegramParseMode>(botConfig.defaultParseMode);
  const [timezone, setTimezone] = useState(botConfig.defaultTimezone);
  const [rateLimit, setRateLimit] = useState(botConfig.rateLimitPerMinute);
  const [singleOwner, setSingleOwner] = useState(botConfig.singleOwnerApprovalMode);
  const [ownerEmail, setOwnerEmail] = useState(botConfig.ownerEmail);
  const [busy, setBusy] = useState<string | null>(null);
  const [newSubjectKey, setNewSubjectKey] = useState('');
  const [newSubjectType, setNewSubjectType] = useState<'role' | 'user'>('user');

  const saveConfig = async (clearBotToken = false) => {
    setBusy('save');
    try {
      const res = await apiFetch('/api/admin/telegram/bot-config', {
        method: 'PUT',
        body: JSON.stringify({
          ...(tokenInput.trim() ? { botToken: tokenInput.trim() } : {}),
          clearBotToken,
          defaultParseMode: parseMode,
          defaultTimezone: timezone,
          rateLimitPerMinute: rateLimit,
          singleOwnerApprovalMode: singleOwner,
          ownerEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save config');
      setTokenInput('');
      notify('ok', clearBotToken ? 'Bot token cleared.' : 'Bot configuration saved securely.');
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Config save failed');
    } finally {
      setBusy(null);
    }
  };

  const verifyBot = async () => {
    setBusy('verify');
    try {
      const res = await apiFetch('/api/admin/telegram/bot-config/verify', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Verification failed');
      notify('ok', `Connected to @${json.config?.botUsername || json.config?.botId}.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Bot verify failed');
      await onRefresh();
    } finally {
      setBusy(null);
    }
  };

  const togglePerm = async (row: TelegramPublishPermissionDto, key: TelegramPermissionKey) => {
    try {
      const nextPerms = { ...row.permissions, [key]: !row.permissions[key] };
      const res = await apiFetch('/api/admin/telegram/permissions', {
        method: 'POST',
        body: JSON.stringify({
          subjectType: row.subjectType,
          subjectKey: row.subjectKey,
          permissions: nextPerms,
        }),
      });
      if (!res.ok) throw new Error('Permission update failed');
      notify('ok', `Updated ${key} for ${row.subjectKey}.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Permission save failed');
    }
  };

  const addSubject = async () => {
    if (!newSubjectKey.trim()) return;
    await apiFetch('/api/admin/telegram/permissions', {
      method: 'POST',
      body: JSON.stringify({
        subjectType: newSubjectType,
        subjectKey: newSubjectKey.trim().toLowerCase(),
        permissions: { view_dashboard: true, create_drafts: true, view_delivery_logs: true },
      }),
    });
    setNewSubjectKey('');
    notify('ok', 'Added permission entry.');
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl qb-luxury-panel p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-blue-500" />
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Telegram Bot Configuration (Encrypted Server-Side)
              </h3>
              <p className="text-[11px] text-[#64748B]">
                Token is encrypted with AES-256-GCM at rest and never exposed to browsers or logs.
              </p>
            </div>
          </div>
          <span className={`text-[10px] font-mono uppercase px-2.5 py-1 rounded ${botConfig.connectionStatus === 'connected' ? 'qb-badge-bull' : botConfig.connectionStatus === 'error' ? 'qb-badge-bear' : 'qb-badge-warn'}`}>
            {botConfig.connectionStatus}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="font-medium text-[#475569] dark:text-[#94A3B8]">
              BotFather Token {botConfig.tokenConfigured ? `(Saved: ${botConfig.tokenHint} via ${botConfig.tokenSource})` : '(Not configured)'}
            </span>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder={botConfig.tokenConfigured ? '•••••••• (leave blank to keep existing)' : '123456789:ABCdef...'}
              className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Primary Owner Email (Single-Owner Mode)</span>
            <input
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="owner@company.com"
              className="w-full px-3 py-2 rounded-lg qb-subpanel"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Default Parse Mode</span>
            <select value={parseMode} onChange={(e) => setParseMode(e.target.value as TelegramParseMode)} className="w-full px-3 py-2 rounded-lg qb-subpanel">
              <option value="HTML">HTML</option>
              <option value="MarkdownV2">MarkdownV2</option>
              <option value="PLAIN">Plain Text</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Timezone</span>
              <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono" />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Rate Limit / min</span>
              <input type="number" min={5} max={60} value={rateLimit} onChange={(e) => setRateLimit(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono tabular-nums" />
            </label>
          </div>
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={singleOwner} onChange={(e) => setSingleOwner(e.target.checked)} />
          <span className="text-[#0F172A] dark:text-slate-200 font-medium">
            Enable Single-Owner Approval Mode (only primary owner can approve news &amp; announcements)
          </span>
        </label>

        {botConfig.botUsername && (
          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
            Verified Bot: @{botConfig.botUsername} ({botConfig.botFirstName}) · ID {botConfig.botId}
          </div>
        )}
        {botConfig.lastError && <div className="text-[11px] text-rose-500">Last error: {botConfig.lastError}</div>}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy !== null} onClick={() => saveConfig(false)} className="px-4 py-2 rounded-lg qb-btn-primary font-medium inline-flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" /> Save Secure Config
          </button>
          <button type="button" disabled={busy !== null} onClick={verifyBot} className="px-3.5 py-2 rounded-lg qb-subpanel inline-flex items-center gap-1.5">
            {busy === 'verify' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
            Verify Connection
          </button>
          {botConfig.tokenConfigured && botConfig.tokenSource === 'database' && (
            <button type="button" disabled={busy !== null} onClick={() => saveConfig(true)} className="ml-auto px-3 py-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10">
              Clear Saved Token
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl qb-panel p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-blue-500" />
            <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Administrator Telegram Permissions Matrix
            </h4>
          </div>
          <div className="flex items-center gap-2">
            <select value={newSubjectType} onChange={(e) => setNewSubjectType(e.target.value as 'role' | 'user')} className="px-2 py-1.5 rounded-lg qb-subpanel">
              <option value="user">User Email</option>
              <option value="role">Role Slug</option>
            </select>
            <input value={newSubjectKey} onChange={(e) => setNewSubjectKey(e.target.value)} placeholder="email or role..." className="px-2.5 py-1.5 rounded-lg qb-subpanel w-44" />
            <button type="button" onClick={addSubject} className="px-3 py-1.5 rounded-lg qb-btn-primary">Add</button>
          </div>
        </div>

        <div className="space-y-3">
          {permissionsList.map((row) => (
            <div key={`${row.subjectType}:${row.subjectKey}`} className="p-3 rounded-lg qb-subpanel space-y-2">
              <div className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                {row.subjectType.toUpperCase()}: {row.subjectKey}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2">
                {TELEGRAM_PERMISSION_LIST.map((p) => (
                  <label key={p.key} className="flex items-center gap-1.5 cursor-pointer text-[11px]" title={p.description}>
                    <input
                      type="checkbox"
                      checked={Boolean(row.permissions[p.key])}
                      onChange={() => togglePerm(row, p.key)}
                    />
                    <span className="text-[#0F172A] dark:text-slate-200">{p.label}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const RulesAndSettingsSection: React.FC<{
  rules: TelegramEventRuleDto[];
  settings: TelegramAutomationSettingsDto;
  destinations: TelegramDestinationDto[];
  templates: TelegramTemplateDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ rules, settings, destinations, templates, apiFetch, onRefresh, notify }) => {
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState<TelegramEventType>('TP1_HIT');
  const [logic, setLogic] = useState<'ALL' | 'ANY'>('ALL');
  const [actionType, setActionType] = useState<'publish_template' | 'create_approval_draft'>('publish_template');
  const [templateKey, setTemplateKey] = useState('tp1_hit');
  const [coinFilterMode, setCoinFilterMode] = useState<'all' | 'include' | 'exclude'>('all');
  const [coinsText, setCoinsText] = useState('');
  const [cooldownMin, setCooldownMin] = useState(15);
  const [selectedDestIds, setSelectedDestIds] = useState<number[]>([]);
  const [conditions, setConditions] = useState<TelegramEventRuleCondition[]>([]);

  const [defaultCooldown, setDefaultCooldown] = useState(settings.defaultCooldownMin);
  const [defaultDedup, setDefaultDedup] = useState(settings.defaultDedupWindowMin);
  const [maxRetries, setMaxRetries] = useState(settings.maxRetryAttempts);
  const [backoffSec, setBackoffSec] = useState(settings.retryBaseBackoffSec);

  const toggleDest = (id: number) => {
    setSelectedDestIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const resetForm = () => {
    setEditingRuleId(null);
    setName('');
    setDescription('');
    setConditions([]);
    setCoinsText('');
    setCoinFilterMode('all');
    setCooldownMin(15);
    setSelectedDestIds([]);
  };

  const startEditRule = (r: TelegramEventRuleDto) => {
    setEditingRuleId(r.id);
    setName(r.name);
    setDescription(r.description || '');
    setEventType(r.eventType);
    setLogic(r.conditionLogic);
    setActionType(r.actionType as 'publish_template' | 'create_approval_draft');
    setTemplateKey(r.templateKey);
    setCoinFilterMode(r.coinFilterMode);
    setCoinsText((r.coinFilters || []).join(', '));
    setCooldownMin(r.cooldownMin);
    setSelectedDestIds(r.destinationIds || []);
    setConditions(r.conditions || []);
  };

  const createRule = async () => {
    try {
      const targetDestIds = selectedDestIds.length > 0 ? selectedDestIds : destinations.map((d) => d.id);
      const res = await apiFetch('/api/admin/telegram/rules', {
        method: 'POST',
        body: JSON.stringify({
          ...(editingRuleId ? { id: editingRuleId } : {}),
          name,
          description: description.trim(),
          eventType,
          conditionLogic: logic,
          conditions,
          actionType,
          templateKey,
          destinationIds: targetDestIds,
          coinFilterMode,
          coinFilters: coinsText.split(',').map((s) => s.trim()).filter(Boolean),
          cooldownMin,
          enabled: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save rule');
      resetForm();
      notify('ok', editingRuleId ? 'Automation rule updated.' : 'Automation rule created.');
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Rule save failed');
    }
  };

  const toggleRule = async (r: TelegramEventRuleDto) => {
    await apiFetch('/api/admin/telegram/rules', {
      method: 'POST',
      body: JSON.stringify({ ...r, enabled: !r.enabled }),
    });
    notify('ok', `Rule "${r.name}" ${r.enabled ? 'disabled' : 'enabled'}.`);
    await onRefresh();
  };

  const deleteRule = async (id: number) => {
    await apiFetch(`/api/admin/telegram/rules/${id}`, { method: 'DELETE' });
    notify('ok', 'Rule removed.');
    await onRefresh();
  };

  const saveGlobalSafety = async () => {
    await apiFetch('/api/admin/telegram/settings', {
      method: 'PUT',
      body: JSON.stringify({
        defaultCooldownMin: defaultCooldown,
        defaultDedupWindowMin: defaultDedup,
        maxRetryAttempts: maxRetries,
        retryBaseBackoffSec: backoffSec,
      }),
    });
    notify('ok', 'Global cooldown, dedup, and retry policies saved.');
    await onRefresh();
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="rounded-xl qb-panel p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-blue-500" />
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            Visual IF / AND / OR Automation Rule Builder
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rule Name (e.g. BTC TP1 VIP)" className="px-3 py-2 rounded-lg qb-subpanel" />
          <select value={eventType} onChange={(e) => setEventType(e.target.value as TelegramEventType)} className="px-3 py-2 rounded-lg qb-subpanel">
            <option value="NEW_SIGNAL">WHEN: NEW_SIGNAL</option>
            <option value="TP1_HIT">WHEN: TP1_HIT</option>
            <option value="TP2_HIT">WHEN: TP2_HIT</option>
            <option value="TP3_HIT">WHEN: TP3_HIT</option>
            <option value="SL_CONFIRMED">WHEN: SL_CONFIRMED</option>
            <option value="NEWS_DETECTED">WHEN: NEWS_DETECTED (Draft Only)</option>
            <option value="MACRO_CATALYST">WHEN: MACRO_CATALYST (Draft Only)</option>
          </select>
          <select value={logic} onChange={(e) => setLogic(e.target.value as 'ALL' | 'ANY')} className="px-3 py-2 rounded-lg qb-subpanel">
            <option value="ALL">Match ALL (AND)</option>
            <option value="ANY">Match ANY (OR)</option>
          </select>
          <select value={actionType} onChange={(e) => setActionType(e.target.value as 'publish_template' | 'create_approval_draft')} className="px-3 py-2 rounded-lg qb-subpanel">
            <option value="publish_template">THEN: Publish Template</option>
            <option value="create_approval_draft">THEN: Create Approval Draft</option>
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)} className="px-3 py-2 rounded-lg qb-subpanel">
            {templates.map((t) => (
              <option key={t.templateKey} value={t.templateKey}>Template: {t.name}</option>
            ))}
          </select>
          <select value={coinFilterMode} onChange={(e) => setCoinFilterMode(e.target.value as 'all' | 'include' | 'exclude')} className="px-3 py-2 rounded-lg qb-subpanel">
            <option value="all">All Coins</option>
            <option value="include">Only Coins</option>
            <option value="exclude">Exclude Coins</option>
          </select>
          <input value={coinsText} onChange={(e) => setCoinsText(e.target.value)} placeholder="BTC, ETH, SOL" className="px-3 py-2 rounded-lg qb-subpanel font-mono" />
          <input type="number" value={cooldownMin} onChange={(e) => setCooldownMin(Number(e.target.value))} placeholder="Cooldown min" className="px-3 py-2 rounded-lg qb-subpanel font-mono tabular-nums" />
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setConditions([...conditions, { field: 'confidence', op: 'gte', value: '60' }])}
            className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3" /> Add Condition
          </button>
          {conditions.map((c, idx) => (
            <div key={idx} className="grid grid-cols-4 gap-2">
              <select value={c.field} onChange={(e) => { const n = [...conditions]; n[idx].field = e.target.value; setConditions(n); }} className="px-2 py-1.5 rounded qb-subpanel font-mono">
                <option value="confidence">confidence</option>
                <option value="direction">direction</option>
                <option value="exchange">exchange</option>
                <option value="symbol">symbol</option>
                <option value="timeframe">timeframe</option>
              </select>
              <select value={c.op} onChange={(e) => { const n = [...conditions]; n[idx].op = e.target.value as TelegramEventRuleCondition['op']; setConditions(n); }} className="px-2 py-1.5 rounded qb-subpanel font-mono">
                <option value="eq">=</option>
                <option value="neq">!=</option>
                <option value="gte">&gt;=</option>
                <option value="lte">&lt;=</option>
                <option value="in">in</option>
              </select>
              <input value={c.value} onChange={(e) => { const n = [...conditions]; n[idx].value = e.target.value; setConditions(n); }} className="px-2 py-1.5 rounded qb-subpanel font-mono" />
              <button type="button" onClick={() => setConditions(conditions.filter((_, i) => i !== idx))} className="text-rose-500 qb-subpanel rounded">Remove</button>
            </div>
          ))}
        </div>

        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description (e.g. Route high-confidence BTC TP1 hits to VIP channel only)"
          className="w-full px-3 py-2 rounded-lg qb-subpanel"
        />

        {destinations.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[#64748B] dark:text-[#94A3B8] mr-1">Target Channels (empty = all):</span>
            {destinations.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => toggleDest(d.id)}
                className={`px-2 py-0.5 rounded font-mono border transition-colors ${
                  selectedDestIds.includes(d.id)
                    ? 'qb-badge-bull border-emerald-500/40'
                    : 'qb-subpanel text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                {d.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2">
          {editingRuleId && (
            <button type="button" onClick={resetForm} className="px-3.5 py-2 rounded-lg qb-subpanel font-medium">
              Cancel Edit
            </button>
          )}
          <button type="button" disabled={!name.trim()} onClick={createRule} className="px-4 py-2 rounded-lg qb-btn-primary font-medium">
            {editingRuleId ? 'Save Rule Changes' : 'Create Automation Rule'}
          </button>
        </div>
      </div>

      <div className="rounded-xl qb-panel divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08]">
        {rules.length === 0 ? (
          <div className="p-6 text-center text-[#64748B]">No custom rules defined. Verified trade events use global + destination + coin policies.</div>
        ) : rules.map((r) => (
          <div key={r.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded qb-subpanel">{r.eventType} → {r.actionType}</span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${r.enabled ? 'qb-badge-bull' : 'qb-badge-neutral'}`}>{r.enabled ? 'ACTIVE' : 'DISABLED'}</span>
              </div>
              {r.description ? (
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">{r.description}</div>
              ) : null}
              <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                {r.conditionLogic} · Coins: {r.coinFilterMode} · Channels: {r.destinationIds?.length || 'All'} · Runs: {r.executionCount} · Cooldown: {r.cooldownMin}m
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => startEditRule(r)} className="px-2.5 py-1 rounded qb-subpanel">Edit</button>
              <button type="button" onClick={() => toggleRule(r)} className="px-2.5 py-1 rounded qb-subpanel">{r.enabled ? 'Disable' : 'Enable'}</button>
              <button type="button" onClick={() => deleteRule(r.id)} className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl qb-panel p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-500" />
          <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Global Safety, Cooldown &amp; Retry Settings</h4>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="space-y-1"><span className="text-[#64748B]">Default Cooldown (m)</span><input type="number" value={defaultCooldown} onChange={(e) => setDefaultCooldown(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono tabular-nums" /></label>
          <label className="space-y-1"><span className="text-[#64748B]">Dedup Window (m)</span><input type="number" value={defaultDedup} onChange={(e) => setDefaultDedup(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono tabular-nums" /></label>
          <label className="space-y-1"><span className="text-[#64748B]">Max Retry Attempts</span><input type="number" value={maxRetries} onChange={(e) => setMaxRetries(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono tabular-nums" /></label>
          <label className="space-y-1"><span className="text-[#64748B]">Base Backoff (sec)</span><input type="number" value={backoffSec} onChange={(e) => setBackoffSec(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono tabular-nums" /></label>
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={saveGlobalSafety} className="px-4 py-2 rounded-lg qb-btn-primary font-medium">
            Save Safety Settings
          </button>
        </div>
      </div>
    </div>
  );
};
