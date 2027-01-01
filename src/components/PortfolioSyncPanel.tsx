import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  KeyRound,
  Link2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ExchangeConnectionDto } from '../types/quant.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { formatPrice, formatTimestamp } from '../utils/format.ts';

interface PortfolioSyncPanelProps {
  onSelectCoin?: (symbol: string) => void;
  onSelectStock?: (symbol: string) => void;
}

export function PortfolioSyncPanel({
  onSelectCoin,
  onSelectStock,
}: PortfolioSyncPanelProps) {
  const { user, getToken } = useAuth();
  const [connections, setConnections] = useState<ExchangeConnectionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [provider, setProvider] = useState<'binance' | 'bybit' | 'alpaca'>('binance');
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [isTestnet, setIsTestnet] = useState(false);

  const loadConnections = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/portfolio/connections', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { connections?: ExchangeConnectionDto[] };
        setConnections(Array.isArray(json.connections) ? json.connections : []);
      }
    } catch {
      // ignore non-critical
    } finally {
      setLoading(false);
    }
  }, [user, getToken]);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!apiKey.trim() || !apiSecret.trim()) {
      setFeedback({ type: 'err', text: 'Provide both Read-Only API Key and API Secret.' });
      return;
    }
    setSubmitting(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/portfolio/connections', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provider,
          label: label.trim() || `${provider.toUpperCase()} Read-Only`,
          apiKey: apiKey.trim(),
          apiSecret: apiSecret.trim(),
          isTestnet,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || 'Could not link exchange account.' });
        return;
      }
      setApiKey('');
      setApiSecret('');
      setLabel('');
      await loadConnections();
      setFeedback({
        type: 'ok',
        text: json.error
          ? `Saved connection, sync notice: ${json.error}`
          : `Linked ${provider.toUpperCase()} read-only portfolio & synced live balances.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async (id: number) => {
    setSyncingId(id);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch(`/api/portfolio/connections/${id}/sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.connection) {
        setConnections((prev) =>
          prev.map((c) => (c.id === id ? (json.connection as ExchangeConnectionDto) : c))
        );
      }
      if (!res.ok || json.ok === false) {
        setFeedback({ type: 'err', text: json.error || 'Sync failed for this connection.' });
      } else {
        setFeedback({ type: 'ok', text: 'Portfolio balances refreshed against live exchange feeds.' });
      }
    } finally {
      setSyncingId(null);
    }
  };

  const handleDelete = async (id: number) => {
    const token = await getToken();
    if (!token) return;
    const res = await siteFetch(`/api/portfolio/connections/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setConnections((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const totalEquityUsd = connections.reduce((acc, c) => acc + (c.totalEquityUsd || 0), 0);
  const totalUnrealizedPnl = connections.reduce((acc, c) => acc + (c.unrealizedPnlUsd || 0), 0);

  return (
    <div className="space-y-6">
      {/* Portfolio Sync Summary */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Encrypted Read-Only Exchange &amp; Broker Portfolio Sync
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Aggregate Spot &amp; Equity holdings from Binance, Bybit V5, and Alpaca Markets alongside live Qubrix MTF Consensus signals.
            </p>
          </div>
          <button
            type="button"
            onClick={loadConnections}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Linked Accounts</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {connections.length}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Combined Portfolio Equity</div>
            <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              ${totalEquityUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Unrealized Open PnL</div>
            <div
              className={`mt-1 text-base font-mono tabular-nums font-semibold ${
                totalUnrealizedPnl >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {totalUnrealizedPnl >= 0 ? '+' : ''}${totalUnrealizedPnl.toFixed(2)}
            </div>
          </div>
        </div>
      </section>

      {/* Link Read-Only Account Form */}
      <form onSubmit={handleConnect} className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Link Read-Only Exchange / Broker API
          </h4>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            AES-256-GCM Encrypted · Read-Only Only (No Trade/Withdrawal Scope)
          </span>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Provider</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'binance' | 'bybit' | 'alpaca')}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100 font-mono"
            >
              <option value="binance">Binance Spot</option>
              <option value="bybit">Bybit V5 Unified</option>
              <option value="alpaca">Alpaca Equities</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Account Label</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g., Main Desk Vault"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Read-Only API Key</label>
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste public key..."
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">API Secret</label>
            <input
              type="password"
              autoComplete="off"
              value={apiSecret}
              onChange={(e) => setApiSecret(e.target.value)}
              placeholder="Encrypted server-side..."
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex flex-col justify-between">
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 mt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={isTestnet}
                onChange={(e) => setIsTestnet(e.target.checked)}
                className="accent-sky-500 rounded"
              />
              {provider === 'alpaca' ? 'Paper Trading Endpoint' : 'Use Exchange Testnet'}
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-600 to-indigo-600 text-xs font-semibold text-white hover:from-sky-500 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {submitting ? 'Encrypting & Syncing...' : 'Connect & Sync'}
            </button>
          </div>
        </div>
      </form>

      {/* Connected Accounts & Holdings Overlay */}
      {connections.length === 0 ? (
        <div className="p-8 rounded-xl qb-panel text-center text-xs text-slate-500 dark:text-slate-400">
          No external accounts linked yet. Add a read-only Binance, Bybit, or Alpaca API key above to monitor live holdings with Qubrix MTF consensus tags.
        </div>
      ) : (
        <div className="space-y-4">
          {connections.map((conn) => (
            <section key={conn.id} className="rounded-xl qb-panel overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {conn.label}
                    </span>
                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded border border-slate-300 dark:border-white/[0.12] text-slate-600 dark:text-slate-300">
                      {conn.provider} {conn.isTestnet ? '· PAPER/TESTNET' : '· LIVE'}
                    </span>
                    <span
                      className={`font-mono text-[10px] uppercase ${
                        conn.lastSyncStatus === 'ok'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : conn.lastSyncStatus === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {conn.lastSyncStatus.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    Equity: ${conn.totalEquityUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })} · Last Sync:{' '}
                    {conn.lastSyncedAt ? formatTimestamp(conn.lastSyncedAt) : 'Never'}
                    {conn.lastSyncError ? ` · Error: ${conn.lastSyncError}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSync(conn.id)}
                    disabled={syncingId === conn.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 text-xs font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingId === conn.id ? 'animate-spin' : ''}`} />
                    Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(conn.id)}
                    aria-label={`Unlink ${conn.label}`}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {conn.holdings.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Asset</th>
                        <th className="py-2.5 px-4 font-medium text-right">Quantity</th>
                        <th className="py-2.5 px-4 font-medium text-right">Live Price</th>
                        <th className="py-2.5 px-4 font-medium text-right">USD Value</th>
                        <th className="py-2.5 px-4 font-medium text-right">Unrealized PnL</th>
                        <th className="py-2.5 px-4 font-medium">Qubrix MTF Consensus</th>
                        <th className="py-2.5 px-4 font-medium text-right">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                      {conn.holdings.map((h) => (
                        <tr
                          key={`${conn.id}-${h.symbol}-${h.assetClass}`}
                          className="even:bg-slate-50/70 dark:even:bg-white/[0.02] hover:bg-sky-500/[0.05]"
                        >
                          <td className="py-2.5 px-4 font-sans font-semibold text-slate-900 dark:text-slate-100">
                            {h.symbol}{' '}
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              {h.assetClass}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">
                            {h.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">
                            {h.currentPrice ? formatPrice(h.currentPrice) : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-semibold text-slate-900 dark:text-slate-100">
                            ${h.usdValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-semibold ${
                              h.unrealizedPnlUsd == null
                                ? 'text-slate-400'
                                : h.unrealizedPnlUsd >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {h.unrealizedPnlUsd == null
                              ? '—'
                              : `${h.unrealizedPnlUsd >= 0 ? '+' : ''}$${h.unrealizedPnlUsd.toFixed(2)}`}
                          </td>
                          <td className="py-2.5 px-4 font-sans">
                            {h.consensusAction ? (
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  h.consensusAction === 'LONG'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : h.consensusAction === 'SHORT'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-amber-600 dark:text-amber-300'
                                }`}
                              >
                                {h.consensusAction}
                                {h.consensusHeadline ? ` · ${h.consensusHeadline}` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400">Not Tracked</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                h.assetClass === 'stock'
                                  ? onSelectStock?.(h.symbol)
                                  : onSelectCoin?.(h.symbol)
                              }
                              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-300 hover:underline font-sans text-xs"
                            >
                              Open <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
