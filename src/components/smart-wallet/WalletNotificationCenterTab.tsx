import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import {
  ALL_MONITOR_EVENT_TYPES,
  type NotificationConnectionDto,
  type NotificationDeliveryDto,
  type NotificationRuleDto,
} from '../../types/smartWalletPro.ts';

export const WalletNotificationCenterTab: React.FC = () => {
  const { getToken } = useAuth();
  const [connections, setConnections] = useState<NotificationConnectionDto[]>([]);
  const [rules, setRules] = useState<NotificationRuleDto[]>([]);
  const [deliveries, setDeliveries] = useState<NotificationDeliveryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add connection form
  const [channelType, setChannelType] = useState<'discord' | 'telegram' | 'email'>('discord');
  const [connName, setConnName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [savingConn, setSavingConn] = useState(false);

  // Add rule form
  const [ruleConnId, setRuleConnId] = useState<string>('');
  const [ruleWallet, setRuleWallet] = useState('');
  const [ruleMinUsd, setRuleMinUsd] = useState<number>(10_000);
  const [ruleMinScore, setRuleMinScore] = useState<number>(50);
  const [ruleFrequency, setRuleFrequency] = useState<'instant' | 'daily_digest'>('instant');
  const [ruleEvents, setRuleEvents] = useState<string[]>([
    'LARGE_PURCHASE',
    'EXCHANGE_DEPOSIT',
    'MULTI_WALLET_CONFLUENCE',
  ]);
  const [savingRule, setSavingRule] = useState(false);

  const authHeaders = useCallback(async () => {
    const token = await getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [getToken]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders();
      const [cRes, rRes, dRes] = await Promise.all([
        siteFetch('/api/smart-wallet/notifications/connections', { headers }),
        siteFetch('/api/smart-wallet/notifications/rules', { headers }),
        siteFetch('/api/smart-wallet/notifications/deliveries', { headers }),
      ]);
      if (cRes.ok) {
        const j = await cRes.json();
        const list = Array.isArray(j.connections) ? j.connections : [];
        setConnections(list);
        if (!ruleConnId && list.length > 0) setRuleConnId(String(list[0].id));
      }
      if (rRes.ok) {
        const j = await rRes.json();
        setRules(Array.isArray(j.rules) ? j.rules : []);
      }
      if (dRes.ok) {
        const j = await dRes.json();
        setDeliveries(Array.isArray(j.deliveries) ? j.deliveries : []);
      }
    } finally {
      setLoading(false);
    }
  }, [authHeaders, ruleConnId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConn(true);
    setBanner(null);
    try {
      const res = await siteFetch('/api/smart-wallet/notifications/connections', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          channelType,
          name: connName,
          webhookUrl,
          botToken,
          chatId,
          emailAddress,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save connection.');
      setConnName('');
      setWebhookUrl('');
      setBotToken('');
      setChatId('');
      setEmailAddress('');
      setBanner({ type: 'ok', text: `Encrypted ${channelType.toUpperCase()} channel "${json.name}" saved.` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSavingConn(false);
    }
  };

  const handleTest = async (id: number) => {
    setBanner(null);
    const res = await siteFetch(`/api/smart-wallet/notifications/connections/${id}/test`, {
      method: 'POST',
      headers: await authHeaders(),
    });
    const json = await res.json();
    setBanner({ type: json.ok ? 'ok' : 'err', text: json.message || 'Test completed.' });
    await loadAll();
  };

  const handleDeleteConn = async (id: number) => {
    await siteFetch(`/api/smart-wallet/notifications/connections/${id}`, {
      method: 'DELETE',
      headers: await authHeaders(),
    });
    await loadAll();
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleConnId) return;
    setSavingRule(true);
    setBanner(null);
    try {
      const res = await siteFetch('/api/smart-wallet/notifications/rules', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          connectionId: Number(ruleConnId),
          walletAddress: ruleWallet.trim() || null,
          events: ruleEvents,
          minUsdValue: ruleMinUsd,
          minIntelScore: ruleMinScore,
          frequency: ruleFrequency,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not create rule.');
      setRuleWallet('');
      setBanner({ type: 'ok', text: 'Routing rule saved.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Rule creation failed.' });
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (id: number) => {
    await siteFetch(`/api/smart-wallet/notifications/rules/${id}`, {
      method: 'DELETE',
      headers: await authHeaders(),
    });
    await loadAll();
  };

  const toggleEvent = (ev: string) => {
    setRuleEvents((prev) =>
      prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Bell className="h-4 w-4 text-sky-400" />
          Module 11 · Personal Wallet Notification Center
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
          <Lock className="h-3.5 w-3.5 text-emerald-400" />
          Private to your account. Discord webhooks, Telegram bot tokens, and email destinations are encrypted at rest and never returned in raw form.
        </p>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            banner.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Connect Channel */}
        <form onSubmit={handleAddConnection} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-sky-300">
            1. Add Alert Destination
          </div>
          <div className="flex gap-2">
            {([
              ['discord', 'Discord', MessageSquare],
              ['telegram', 'Telegram', Send],
              ['email', 'Email', Mail],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setChannelType(id)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium ${
                  channelType === id
                    ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            value={connName}
            onChange={(e) => setConnName(e.target.value)}
            placeholder="Channel name (e.g. Alpha Whale Desk)"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
          />
          {channelType === 'discord' && (
            <input
              type="url"
              required
              autoComplete="off"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://discord.com/api/webhooks/..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
          )}
          {channelType === 'telegram' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="password"
                required
                autoComplete="off"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder="BotFather Token"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                required
                autoComplete="off"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="Chat ID or @channel"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
            </div>
          )}
          {channelType === 'email' && (
            <input
              type="email"
              required
              value={emailAddress}
              onChange={(e) => setEmailAddress(e.target.value)}
              placeholder="alerts@yourdomain.com"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
          )}
          <button
            type="submit"
            disabled={savingConn}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {savingConn ? 'Encrypting & Saving...' : 'Save Secure Destination'}
          </button>
        </form>

        {/* Add Routing Rule */}
        <form onSubmit={handleAddRule} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
            2. Create Wallet-to-Channel Rule
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              value={ruleConnId}
              onChange={(e) => setRuleConnId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="">Select destination...</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.channelType})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={ruleWallet}
              onChange={(e) => setRuleWallet(e.target.value)}
              placeholder="Specific wallet (blank = all)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min={0}
              value={ruleMinUsd}
              onChange={(e) => setRuleMinUsd(Number(e.target.value || 0))}
              placeholder="Min USD"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={ruleMinScore}
              onChange={(e) => setRuleMinScore(Number(e.target.value || 0))}
              placeholder="Min Score"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            />
            <select
              value={ruleFrequency}
              onChange={(e) => setRuleFrequency(e.target.value as 'instant' | 'daily_digest')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
            >
              <option value="instant">Instant</option>
              <option value="daily_digest">Daily Digest</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {ALL_MONITOR_EVENT_TYPES.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => toggleEvent(ev.id)}
                className={`rounded border px-2 py-0.5 text-[10px] ${
                  ruleEvents.includes(ev.id)
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                {ev.label}
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={savingRule || !ruleConnId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> Save Routing Rule
          </button>
        </form>
      </div>

      {/* Saved Connections */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
          Connected Channels ({connections.length})
        </div>
        {loading ? (
          <div className="text-xs text-slate-400">Loading your channels...</div>
        ) : connections.length === 0 ? (
          <div className="text-xs text-slate-500">No notification channels configured yet.</div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {connections.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <span className="uppercase text-[10px] text-sky-300">{c.channelType}</span>
                    {c.name}
                    {c.isVerified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-500">{c.secretPreview}</div>
                  {c.lastError && <div className="text-[10px] text-rose-400">{c.lastError}</div>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => handleTest(c.id)}
                    className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-200 hover:bg-sky-500/20"
                  >
                    Test
                  </button>
                  <button
                    onClick={() => handleDeleteConn(c.id)}
                    className="rounded border border-rose-500/30 p-1 text-rose-300 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Active Rules & Deliveries */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
            Active Routing Rules ({rules.length})
          </div>
          {rules.length === 0 ? (
            <div className="text-xs text-slate-500">No routing rules yet.</div>
          ) : (
            rules.map((r) => (
              <div key={r.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs">
                <div>
                  <div className="font-semibold text-white">
                    {r.connectionName} · <span className="text-sky-300">{r.frequency}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {r.walletAddress ? `Wallet ${r.walletAddress.slice(0, 8)}…` : 'All monitored wallets'} · ≥${r.minUsdValue.toLocaleString()} · Score ≥{r.minIntelScore}
                  </div>
                  <div className="mt-1 text-[10px] text-emerald-300">{r.events.join(', ')}</div>
                </div>
                <button onClick={() => handleDeleteRule(r.id)} className="text-rose-300 hover:text-rose-200">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
            Recent Delivery History ({deliveries.length})
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {deliveries.length === 0 ? (
              <div className="text-xs text-slate-500">No notifications sent yet.</div>
            ) : (
              deliveries.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
                  <div className="min-w-0">
                    <span className={`mr-1.5 font-semibold uppercase ${d.status === 'sent' ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {d.status}
                    </span>
                    <span className="text-slate-200">{d.summary || d.eventType}</span>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-500">{d.createdAt.slice(5, 16).replace('T', ' ')}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
