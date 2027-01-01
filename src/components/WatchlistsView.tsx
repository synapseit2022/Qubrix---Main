import React, { useEffect, useState } from 'react';
import { Bell, Plus, Trash2, CheckCheck, Sliders, LogIn } from 'lucide-react';
import {
  CoinSummaryQuant,
  DEFAULT_SIGNAL_WEIGHTS,
  SignalWeights,
  StockAssetSummary,
} from '../types/quant.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { formatPct, formatPrice, getSignalStyles } from '../utils/format.ts';
import { getDisplaySignal } from '../utils/signalMode.ts';
import { formatAlertRuleSummary } from './PriceAlertModal.tsx';

interface WatchlistRecord {
  id: number;
  name: string;
  description: string;
  items: Array<{
    id: number;
    symbol: string;
    pair: string;
    exchange: string;
    assetClass?: 'crypto' | 'stock';
  }>;
}

interface AlertRecord {
  id: number;
  symbol: string;
  assetClass?: 'crypto' | 'stock';
  conditionType: string;
  threshold: number;
  timeframe: string;
  isActive: boolean;
  triggeredAt: string | null;
  lastCheckedValue: number | null;
}

interface NotificationRecord {
  id: number;
  symbol: string;
  title: string;
  message: string;
  severity: string;
  isRead: boolean;
  createdAt: string;
}

interface WatchlistsViewProps {
  summaries: CoinSummaryQuant[];
  stockSummaries?: StockAssetSummary[];
  longOnlyMode?: boolean;
  onSelectCoin: (sym: string) => void;
  onSelectStock?: (sym: string) => void;
  onRefreshWatchlistsParent: () => void;
  onWeightsUpdated: () => void;
}

export function WatchlistsView({
  summaries,
  stockSummaries = [],
  longOnlyMode = false,
  onSelectCoin,
  onSelectStock,
  onRefreshWatchlistsParent,
  onWeightsUpdated,
}: WatchlistsViewProps) {
  const { user, signIn, getToken } = useAuth();
  const { hasFeature } = useAccessControl();
  const cryptoAllowed = hasFeature('crypto_market_suite');
  const stockAllowed = hasFeature('stock_market_suite');

  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [weights, setWeights] = useState<SignalWeights>(DEFAULT_SIGNAL_WEIGHTS);
  const [refreshSec, setRefreshSec] = useState(60);
  const [usageLogs, setUsageLogs] = useState<
    Array<{
      id: number;
      endpoint: string;
      provider: string;
      modelName: string;
      promptTokens: number;
      completionTokens: number;
      estimatedCostUsd: number;
      createdAt: string;
    }>
  >([]);
  const [loading, setLoading] = useState(false);

  // Form states
  const [newListName, setNewListName] = useState('');
  const [addCoinSym, setAddCoinSym] = useState(cryptoAllowed ? 'BTC' : stockSummaries[0]?.symbol || 'NVDA');
  const [selectedListId, setSelectedListId] = useState<number | null>(null);
  const [alertAssetClass, setAlertAssetClass] = useState<'crypto' | 'stock'>(
    cryptoAllowed ? 'crypto' : 'stock'
  );
  const [alertSym, setAlertSym] = useState(cryptoAllowed ? 'BTC' : stockSummaries[0]?.symbol || 'NVDA');
  const [alertCond, setAlertCond] = useState('price_above');
  const [alertThresh, setAlertThresh] = useState('100000');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const loadAll = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };
      const [wlRes, alRes, setRes] = await Promise.all([
        siteFetch('/api/watchlists', { headers }),
        siteFetch('/api/alerts', { headers }),
        siteFetch('/api/settings', { headers }),
      ]);
      if (wlRes.ok) {
        const lists = (await wlRes.json()) as WatchlistRecord[];
        setWatchlists(lists);
        if (lists.length > 0 && !selectedListId) setSelectedListId(lists[0].id);
      }
      if (alRes.ok) {
        const alJson = await alRes.json();
        setAlerts(alJson.alerts || []);
        setNotifications(alJson.notifications || []);
      }
      if (setRes.ok) {
        const sJson = await setRes.json();
        if (sJson.settings?.signalWeights) setWeights(sJson.settings.signalWeights);
        if (sJson.settings?.refreshIntervalSec) setRefreshSec(sJson.settings.refreshIntervalSec);
        setUsageLogs(sJson.usageLogs || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user]);

  useEffect(() => {
    if (!cryptoAllowed && stockAllowed) {
      setAlertAssetClass('stock');
      if (!stockSummaries.some((s) => s.symbol === alertSym)) {
        setAlertSym(stockSummaries[0]?.symbol || 'NVDA');
      }
      if (!stockSummaries.some((s) => s.symbol === addCoinSym)) {
        setAddCoinSym(stockSummaries[0]?.symbol || 'NVDA');
      }
    } else if (cryptoAllowed && !stockAllowed) {
      setAlertAssetClass('crypto');
      if (!summaries.some((s) => s.asset.symbol === alertSym)) {
        setAlertSym(summaries[0]?.asset.symbol || 'BTC');
      }
      if (!summaries.some((s) => s.asset.symbol === addCoinSym)) {
        setAddCoinSym(summaries[0]?.asset.symbol || 'BTC');
      }
    }
  }, [cryptoAllowed, stockAllowed, summaries, stockSummaries, alertSym, addCoinSym]);

  if (!user) {
    return (
      <div className="p-10 rounded-xl qb-panel-elevated max-w-xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-xl border border-sky-400/25 bg-sky-500/10 flex items-center justify-center mx-auto">
          <Bell className="w-6 h-6 text-sky-400" />
        </div>
        <h2 className="text-lg font-semibold text-slate-50">
          Sign In to Persist Watchlists, Alerts & Signal Weights
        </h2>
        <p className="text-sm text-slate-400 leading-relaxed">
          Your watchlists, price/indicator alerts, notification history, and custom quantitative model
          weights are stored securely in Cloud SQL PostgreSQL under your Google account.
        </p>
        <button
          onClick={() => signIn()}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 transition-all"
        >
          <LogIn className="w-4 h-4" />
          Sign In with Google
        </button>
      </div>
    );
  }

  const bySymbol = new Map(summaries.map((s) => [s.asset.symbol, s]));
  const stockBySymbol = new Map(stockSummaries.map((s) => [s.symbol, s]));
  const activeList = watchlists.find((w) => w.id === selectedListId) ?? watchlists[0] ?? null;

  const createWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const token = await getToken();
    const res = await siteFetch('/api/watchlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: newListName.trim() }),
    });
    if (res.ok) {
      const created = await res.json();
      setNewListName('');
      setSelectedListId(created.id);
      await loadAll();
      onRefreshWatchlistsParent();
    }
  };

  const addItemToList = async () => {
    if (!activeList || !addCoinSym) return;
    const isStock = !bySymbol.has(addCoinSym) && stockBySymbol.has(addCoinSym);
    const token = await getToken();
    await siteFetch(`/api/watchlists/${activeList.id}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        symbol: addCoinSym,
        pair: isStock ? `${addCoinSym}/USD` : `${addCoinSym}/USDT`,
        assetClass: isStock ? 'stock' : 'crypto',
      }),
    });
    await loadAll();
    onRefreshWatchlistsParent();
  };

  const removeItemFromList = async (listId: number, sym: string) => {
    const token = await getToken();
    await siteFetch(`/api/watchlists/${listId}/items/${sym}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    await loadAll();
    onRefreshWatchlistsParent();
  };

  const createAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const thresh = Number(alertThresh);
    if (!Number.isFinite(thresh)) return;
    if (alertAssetClass === 'crypto' && !cryptoAllowed) return;
    if (alertAssetClass === 'stock' && !stockAllowed) return;
    const token = await getToken();
    const res = await siteFetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        symbol: alertSym,
        assetClass: alertAssetClass,
        conditionType: alertCond,
        threshold: thresh,
        timeframe: '1h',
      }),
    });
    if (res.ok) {
      await loadAll();
      onRefreshWatchlistsParent();
    }
  };

  const deleteAlert = async (id: number) => {
    const token = await getToken();
    await siteFetch(`/api/alerts/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    await loadAll();
    onRefreshWatchlistsParent();
  };

  const markAllRead = async () => {
    const token = await getToken();
    await siteFetch('/api/notifications/read-all', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    await loadAll();
    onRefreshWatchlistsParent();
  };

  const saveSignalSettings = async () => {
    const token = await getToken();
    const res = await siteFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ signalWeights: weights, refreshIntervalSec: refreshSec }),
    });
    if (res.ok) {
      setSaveMessage('Saved signal weights & refresh cadence.');
      setTimeout(() => setSaveMessage(null), 3000);
      onWeightsUpdated();
    }
  };

  const totalWeight =
    weights.technical +
    weights.structure +
    weights.forecast +
    weights.derivatives +
    weights.volume +
    weights.sentiment;

  return (
    <div className="space-y-6">
      {/* Watchlists Section */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-4 p-5 rounded-xl qb-panel space-y-4">
          <h3 className="text-sm font-semibold text-slate-100">Your Watchlists</h3>
          <form onSubmit={createWatchlist} className="flex gap-2">
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="New watchlist name..."
              className="flex-1 px-3 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Create
            </button>
          </form>

          <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
            {watchlists.map((wl) => (
              <button
                key={wl.id}
                onClick={() => setSelectedListId(wl.id)}
                className={`w-full px-3 py-2.5 text-left text-xs flex items-center justify-between transition-colors ${
                  activeList?.id === wl.id
                    ? 'bg-sky-500/[0.1] text-sky-200 font-semibold'
                    : 'text-slate-300 hover:bg-white/[0.03]'
                }`}
              >
                <span>{wl.name}</span>
                <span className="font-mono tabular-nums text-slate-400">{wl.items.length} assets</span>
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-8 rounded-xl qb-panel overflow-hidden">
          <div className="px-4 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-semibold text-slate-100">
              {activeList ? activeList.name : 'Watchlist Monitor'}
            </div>
            {activeList && (cryptoAllowed || stockAllowed) && (
              <div className="flex items-center gap-2">
                <select
                  value={addCoinSym}
                  onChange={(e) => setAddCoinSym(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-200"
                >
                  {cryptoAllowed &&
                    summaries.map((s) => (
                      <option key={s.asset.symbol} value={s.asset.symbol}>
                        {s.asset.symbol} (Crypto)
                      </option>
                    ))}
                  {stockAllowed &&
                    stockSummaries.map((s) => (
                      <option key={`stock-${s.symbol}`} value={s.symbol}>
                        {s.symbol} (Stock)
                      </option>
                    ))}
                </select>
                <button
                  onClick={addItemToList}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-200 hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
                >
                  Add Asset
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#080C14] text-slate-400">
                  <th className="py-2.5 px-4">Asset</th>
                  <th className="py-2.5 px-4 text-right">Live Price</th>
                  <th className="py-2.5 px-4 text-right">1D / 24H</th>
                  <th className="py-2.5 px-4 text-right">24H Forecast</th>
                  <th className="py-2.5 px-4 text-right">Signal</th>
                  <th className="py-2.5 px-4 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                {loading && watchlists.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400 font-sans">
                      Loading watchlists...
                    </td>
                  </tr>
                ) : !activeList || activeList.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400 font-sans">
                      Add assets above or star coins &amp; stocks in the Explorers to monitor them here.
                    </td>
                  </tr>
                ) : (
                  activeList.items.map((item) => {
                    const isStock = item.assetClass === 'stock' || (!bySymbol.has(item.symbol) && stockBySymbol.has(item.symbol));
                    const liveCrypto = !isStock ? bySymbol.get(item.symbol) : undefined;
                    const liveStock = isStock ? stockBySymbol.get(item.symbol) : undefined;
                    const livePrice = liveStock?.currentPrice ?? liveCrypto?.asset.currentPrice ?? null;
                    const changePct = liveStock?.change1dPct ?? liveCrypto?.asset.change24hPct ?? null;
                    const fc24 = liveStock?.forecast24h ?? liveCrypto?.forecast24h ?? null;
                    const rawSignal = liveStock?.signal ?? liveCrypto?.signal ?? null;
                    const dispSig = rawSignal ? getDisplaySignal(rawSignal, longOnlyMode) : null;
                    const sig = dispSig ? getSignalStyles(dispSig.label) : null;
                    return (
                      <tr
                        key={item.id}
                        onClick={() =>
                          isStock && onSelectStock ? onSelectStock(item.symbol) : onSelectCoin(item.symbol)
                        }
                        className="even:bg-white/[0.022] hover:bg-sky-400/[0.06] cursor-pointer transition-colors duration-150"
                      >
                        <td className="py-2.5 px-4 font-sans font-semibold text-slate-100">
                          {item.symbol}{' '}
                          <span className="text-slate-500 font-normal">
                            · {isStock ? 'STOCK' : item.pair}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-100">
                          {livePrice != null ? formatPrice(livePrice) : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right ${
                            (changePct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {changePct != null ? formatPct(changePct) : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right ${
                            (fc24?.expectedChangePct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {fc24 ? formatPct(fc24.expectedChangePct) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-sans">
                          {dispSig && sig ? (
                            dispSig.suppressedShort ? (
                              <span className="text-[11px] font-mono text-slate-500">Short Off</span>
                            ) : (
                              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${sig.text}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${sig.dot}`} />
                                {dispSig.displayLabel} ({dispSig.score})
                              </span>
                            )
                          ) : (
                            '—'
                          )}
                        </td>
                        <td
                          className="py-2.5 px-4 text-right"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeItemFromList(activeList.id, item.symbol);
                          }}
                        >
                          <button
                            aria-label={`Remove ${item.symbol}`}
                            className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Alerts & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">Quantitative Alert Rules</h3>
            {cryptoAllowed && stockAllowed && stockSummaries.length > 0 && (
              <div className="inline-flex rounded bg-[#06090F] border border-white/[0.1] p-0.5 text-[10px] font-mono">
                <button
                  type="button"
                  onClick={() => {
                    setAlertAssetClass('crypto');
                    setAlertSym(summaries[0]?.asset.symbol || 'BTC');
                  }}
                  className={`px-2 py-0.5 rounded ${
                    alertAssetClass === 'crypto' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                  }`}
                >
                  Crypto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAlertAssetClass('stock');
                    setAlertSym(stockSummaries[0]?.symbol || 'NVDA');
                  }}
                  className={`px-2 py-0.5 rounded ${
                    alertAssetClass === 'stock' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
                  }`}
                >
                  Stocks
                </button>
              </div>
            )}
          </div>
          {(cryptoAllowed || stockAllowed) ? (
            <form onSubmit={createAlert} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <select
                value={alertSym}
                onChange={(e) => setAlertSym(e.target.value)}
                className="px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100"
              >
                {alertAssetClass === 'stock' && stockAllowed
                  ? stockSummaries.map((s) => (
                      <option key={`al-stk-${s.symbol}`} value={s.symbol}>
                        {s.symbol} (Stock)
                      </option>
                    ))
                  : summaries.map((s) => (
                      <option key={`al-cry-${s.asset.symbol}`} value={s.asset.symbol}>
                        {s.asset.symbol}/USDT
                      </option>
                    ))}
              </select>
              <select
                value={alertCond}
                onChange={(e) => setAlertCond(e.target.value)}
                className="px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100"
              >
                <option value="price_above">Price Above ($)</option>
                <option value="price_below">Price Below ($)</option>
                <option value="consensus_flip">Consensus Flip (WAIT &rarr; LONG/SHORT)</option>
                <option value="mtf_consensus">MTF Aligned (&ge; TFs)</option>
                <option value="pct_change_24h">24H Move % &ge;</option>
                <option value="rsi_below">RSI(14) &le;</option>
                <option value="rsi_above">RSI(14) &ge;</option>
                <option value="macd_bull_cross">MACD Bull Cross</option>
                <option value="macd_bear_cross">MACD Bear Cross</option>
                <option value="forecast_threshold">Expected Edge % &ge;</option>
                <option value="signal_change">|Signal Score| &ge;</option>
              </select>
              <input
                type="number"
                step="any"
                value={alertThresh}
                onChange={(e) => setAlertThresh(e.target.value)}
                placeholder="Threshold"
                className="px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 font-mono"
              />
              <button
                type="submit"
                className="px-3 py-1.5 font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 transition-all"
              >
                Add Alert
              </button>
            </form>
          ) : (
            <div className="text-xs text-slate-400">
              Both Crypto and Stock market feeds are disabled on your account.
            </div>
          )}

          <div className="divide-y divide-white/[0.06] max-h-60 overflow-y-auto text-xs">
            {alerts.length === 0 ? (
              <div className="py-6 text-center text-slate-400">No alert rules configured yet.</div>
            ) : (
              alerts.map((al) => (
                <div key={al.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-100">
                      {al.symbol}/{al.assetClass === 'stock' ? 'USD' : 'USDT'}
                    </span>{' '}
                    {al.assetClass === 'stock' && (
                      <span className="text-[10px] font-mono text-sky-400 mr-1">STOCK</span>
                    )}
                    <span className="text-slate-300 font-mono">
                      {formatAlertRuleSummary(al)}
                    </span>
                    <div className="text-[11px] text-slate-500">
                      {al.isActive ? 'Monitoring' : `Triggered ${al.triggeredAt ? new Date(al.triggeredAt).toLocaleString() : ''}`}
                    </div>
                  </div>
                  <button
                    onClick={() => deleteAlert(al.id)}
                    aria-label={`Delete alert ${al.id}`}
                    className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-5 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Triggered Notification Feed</h3>
            <button
              onClick={markAllRead}
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Mark all read
            </button>
          </div>
          <div className="divide-y divide-white/[0.06] max-h-64 overflow-y-auto text-xs">
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-slate-400">
                No triggered alert notifications yet. Active alerts evaluate every 45 seconds.
              </div>
            ) : (
              notifications.map((n) => (
                <div key={n.id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-100">{n.title}</span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-300 whitespace-pre-line font-mono text-[11px] leading-relaxed">
                    {n.message}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Configurable Signal Weights + AI Usage & Cost Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-400" />
              Signal Engine Component Weights
            </h3>
            <span
              className={`text-xs font-mono tabular-nums ${
                totalWeight === 100 ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              Sum: {totalWeight}%
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            {(Object.keys(weights) as Array<keyof SignalWeights>).map((key) => (
              <label key={key} className="block space-y-1">
                <span className="capitalize text-slate-300">{key} (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value)) }))
                  }
                  className="w-full px-2.5 py-1.5 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 font-mono"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span>Auto-Refresh Interval (sec):</span>
              <input
                type="number"
                min={15}
                max={600}
                value={refreshSec}
                onChange={(e) => setRefreshSec(Number(e.target.value))}
                className="w-20 px-2 py-1 bg-[#06090F] border border-white/[0.1] rounded-lg text-slate-100 font-mono"
              />
            </label>
            <button
              onClick={saveSignalSettings}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 transition-all"
            >
              Save Configuration
            </button>
          </div>
          {saveMessage && <div className="text-xs text-emerald-400">{saveMessage}</div>}
        </div>

        <div className="p-5 rounded-xl qb-panel space-y-3">
          <h3 className="text-sm font-semibold text-slate-100">AI Token Consumption & Cost Log</h3>
          <div className="divide-y divide-white/[0.06] max-h-56 overflow-y-auto text-xs font-mono tabular-nums">
            {usageLogs.length === 0 ? (
              <div className="py-8 text-center text-slate-400 font-sans">
                No AI API calls logged under your account yet.
              </div>
            ) : (
              usageLogs.map((u) => (
                <div key={u.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-200">{u.endpoint} · {u.modelName}</div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(u.createdAt).toLocaleString()} · {u.provider}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-200">{u.promptTokens + u.completionTokens} tok</div>
                    <div className="text-[11px] text-sky-300">${u.estimatedCostUsd.toFixed(5)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
