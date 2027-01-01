import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  Check,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  History,
  Layers,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type {
  FullWalletProfileResponse,
  PaginatedWalletTransactionsResponse,
} from '../../types/smartWalletPro.ts';
import {
  downloadWalletProfileCsv,
  downloadWalletProfileDocx,
  downloadWalletProfileJson,
  downloadWalletProfilePdf,
  downloadWalletProfileXlsx,
} from '../../utils/walletProfileReportExport.ts';

interface Props {
  address: string;
  chain?: string;
  onClose: () => void;
  onOpenGraph?: (address: string, chain: string) => void;
}

type InnerTab = 'overview' | 'positions' | 'transactions' | 'timeline' | 'relationships';

function fmtUsd(val: number): string {
  const v = Number(val || 0);
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtPrice(val: number): string {
  const v = Number(val || 0);
  if (!v || !Number.isFinite(v)) return '-';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(3)}`;
}

export const WalletIntelligenceProfileModal: React.FC<Props> = ({
  address,
  chain,
  onClose,
  onOpenGraph,
}) => {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<InnerTab>('overview');
  const [profile, setProfile] = useState<FullWalletProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Server-side paginated transactions
  const [txData, setTxData] = useState<PaginatedWalletTransactionsResponse | null>(null);
  const [txPage, setTxPage] = useState(1);
  const [txType, setTxType] = useState('all');
  const [txSearch, setTxSearch] = useState('');
  const [txLoading, setTxLoading] = useState(false);

  const authHeaders = useCallback(async () => {
    const token = await getToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [getToken]);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = chain ? `?chain=${encodeURIComponent(chain)}` : '';
      const res = await siteFetch(`/api/smart-wallet/wallets/${encodeURIComponent(address)}/profile${qs}`, {
        headers: await authHeaders(),
      });
      if (!res.ok) throw new Error('Wallet dossier could not be loaded.');
      setProfile((await res.json()) as FullWalletProfileResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load error.');
    } finally {
      setLoading(false);
    }
  }, [address, authHeaders, chain]);

  const loadTransactions = useCallback(async () => {
    setTxLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(txPage), pageSize: '15' });
      if (chain) qs.set('chain', chain);
      if (txType !== 'all') qs.set('txType', txType);
      if (txSearch.trim()) qs.set('search', txSearch.trim());
      const res = await siteFetch(
        `/api/smart-wallet/wallets/${encodeURIComponent(address)}/transactions?${qs.toString()}`,
        { headers: await authHeaders() }
      );
      if (res.ok) setTxData((await res.json()) as PaginatedWalletTransactionsResponse);
    } finally {
      setTxLoading(false);
    }
  }, [address, authHeaders, chain, txPage, txSearch, txType]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (tab === 'transactions') loadTransactions();
  }, [loadTransactions, tab]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleToggleMonitor = async () => {
    if (!profile) return;
    const isMon = profile.wallet.isMonitored;
    const method = isMon ? 'DELETE' : 'POST';
    const url = isMon
      ? `/api/smart-wallet/wallets/${encodeURIComponent(profile.wallet.address)}/monitor?chain=${encodeURIComponent(profile.wallet.chain)}`
      : `/api/smart-wallet/wallets/${encodeURIComponent(profile.wallet.address)}/monitor`;
    const res = await siteFetch(url, {
      method,
      headers: await authHeaders(),
      ...(method === 'POST' ? { body: JSON.stringify({ chain: profile.wallet.chain }) } : {}),
    });
    if (res.ok) await loadProfile();
  };

  const modalContent = (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
                Module 08 · Wallet Intelligence Dossier
              </span>
              {profile && (
                <>
                  <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {profile.wallet.confidenceLevel} Confidence
                  </span>
                  <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                    {profile.wallet.dataCompleteness}
                  </span>
                </>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-sm font-semibold text-white">{address}</span>
              <button
                onClick={handleCopy}
                className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:text-white"
                title="Copy address"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              {profile && (
                <a
                  href={profile.wallet.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-slate-700"
                >
                  Explorer <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            {profile && (
              <div className="mt-1 text-[11px] text-slate-400">
                {profile.wallet.chain.toUpperCase()} · {profile.wallet.primaryClassification} · Age {profile.wallet.walletAgeDays}d · Last active {profile.wallet.lastActiveAt.slice(0, 10)}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {profile && (
              <>
                <button
                  onClick={handleToggleMonitor}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    profile.wallet.isMonitored
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 bg-slate-800 text-slate-300'
                  }`}
                >
                  {profile.wallet.isMonitored ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                  {profile.wallet.isMonitored ? 'Monitoring' : 'Paused'}
                </button>

                {onOpenGraph && (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenGraph(profile.wallet.address, profile.wallet.chain);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    Trace Graph
                  </button>
                )}

                <div className="relative">
                  <button
                    onClick={() => setExportOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Wallet Report
                  </button>
                  {exportOpen && (
                    <div className="absolute right-0 top-9 z-20 w-44 overflow-hidden rounded-lg border border-slate-700 bg-slate-950 shadow-xl">
                      {[
                        ['PDF Dossier', () => downloadWalletProfilePdf(profile)],
                        ['Excel (.xlsx)', () => downloadWalletProfileXlsx(profile)],
                        ['Word (.docx)', () => downloadWalletProfileDocx(profile)],
                        ['CSV Positions', () => downloadWalletProfileCsv(profile)],
                        ['JSON Raw Data', () => downloadWalletProfileJson(profile)],
                      ].map(([label, fn]) => (
                        <button
                          key={label as string}
                          onClick={() => {
                            setExportOpen(false);
                            (fn as () => void)();
                          }}
                          className="block w-full px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                        >
                          {label as string}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
            <button onClick={onClose} className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sub-nav */}
        <div className="flex flex-wrap gap-1 border-b border-slate-800 bg-slate-950/40 px-5 py-2">
          {([
            ['overview', 'Overview', ShieldAlert],
            ['positions', `FIFO Positions (${profile?.positions.length || 0})`, Layers],
            ['transactions', 'Transaction History', History],
            ['timeline', 'Activity Timeline', History],
            ['relationships', `Linked Wallets (${profile?.relationships.length || 0})`, GitBranch],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                tab === id ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Loading wallet intelligence dossier...</div>
          ) : error || !profile ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
              {error || 'Wallet profile unavailable.'}
            </div>
          ) : tab === 'overview' ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Intel Score</div>
                  <div className="mt-1 text-xl font-bold text-sky-400">{profile.wallet.intelligenceScore.toFixed(1)}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[10px] uppercase text-slate-400">FIFO Realized PnL</div>
                  <div className={`mt-1 text-xl font-bold ${profile.wallet.realizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {fmtUsd(profile.wallet.realizedPnlUsd)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Unrealized PnL</div>
                  <div className="mt-1 text-xl font-bold text-indigo-300">{fmtUsd(profile.wallet.unrealizedPnlUsd)}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Win Rate</div>
                  <div className="mt-1 text-xl font-bold text-white">{profile.wallet.winRatePct.toFixed(1)}%</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[10px] uppercase text-slate-400">Avg Hold Time</div>
                  <div className="mt-1 text-xl font-bold text-amber-300">{profile.wallet.avgHoldingHours.toFixed(1)}h</div>
                </div>
              </div>

              {profile.reputation && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-white">Transparent 6-Factor Score Breakdown</div>
                  <p className="text-[11px] text-slate-400">{profile.reputation.scoreRationale}</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {[
                      ['Repeat Profitable Early Entries (25%)', profile.reputation.scoreRepeatEarly],
                      ['Early Entry Timing (20%)', profile.reputation.scoreEarlyTiming],
                      ['Realized Profitability (20%)', profile.reputation.scoreRealizedProfit],
                      ['Risk-Adjusted Returns (15%)', profile.reputation.scoreRiskAdjusted],
                      ['Consistency Across Tokens (10%)', profile.reputation.scoreConsistency],
                      ['Data Transparency & Quality (10%)', profile.reputation.scoreTransparency],
                    ].map(([label, val]) => (
                      <div key={label as string}>
                        <div className="flex justify-between text-[11px] text-slate-300">
                          <span>{label as string}</span>
                          <span className="font-mono">{Number(val).toFixed(1)}</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded bg-slate-800">
                          <div
                            className="h-full bg-gradient-to-r from-sky-500 to-emerald-400"
                            style={{ width: `${Math.min(100, Math.max(2, Number(val)))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Previous Profit History by Coin */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Previous Profit History by Coin (Buy / Sell Dates &amp; PnL)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Shows each coin bought/sold by this wallet, entry &amp; exit prices, dates, realized &amp; unrealized profit/loss, and ROI %.
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400">
                    {(profile.coinProfitSummary || []).length} coin(s)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-950/80 text-[10px] uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Coin</th>
                        <th className="px-3 py-2">First Buy</th>
                        <th className="px-3 py-2">Last / Sell</th>
                        <th className="px-3 py-2 text-right">Avg Buy</th>
                        <th className="px-3 py-2 text-right">Avg Sell / Now</th>
                        <th className="px-3 py-2 text-right">Buy USD</th>
                        <th className="px-3 py-2 text-right">Sell USD</th>
                        <th className="px-3 py-2 text-right">Realized PnL</th>
                        <th className="px-3 py-2 text-right">Unrealized</th>
                        <th className="px-3 py-2 text-right">ROI %</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {(profile.coinProfitSummary || []).length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-4 py-5 text-center text-slate-400">
                            No coin-level buy/sell profit history recorded yet.
                          </td>
                        </tr>
                      ) : (
                        (profile.coinProfitSummary || []).map((c) => (
                          <tr key={c.tokenSymbol} className="hover:bg-slate-800/40">
                            <td className="px-3 py-2 font-semibold text-white">
                              {c.tokenSymbol}
                              {c.wasEarlyEntry && (
                                <span className="ml-1 text-[9px] font-semibold uppercase text-emerald-300">
                                  EARLY
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-400">{c.firstBuyDate.slice(0, 10)}</td>
                            <td className="px-3 py-2 font-mono text-slate-400">{c.lastActivityDate.slice(0, 10)}</td>
                            <td className="px-3 py-2 text-right font-mono text-slate-200">{fmtPrice(c.avgBuyPriceUsd)}</td>
                            <td className="px-3 py-2 text-right font-mono text-slate-200">
                              {c.avgSellPriceUsd > 0 ? fmtPrice(c.avgSellPriceUsd) : fmtPrice(c.currentPriceUsd)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{fmtUsd(c.totalBuyUsd)}</td>
                            <td className="px-3 py-2 text-right font-mono">{fmtUsd(c.totalSellUsd)}</td>
                            <td className={`px-3 py-2 text-right font-mono font-semibold ${c.realizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                              {fmtUsd(c.realizedPnlUsd)}
                            </td>
                            <td className={`px-3 py-2 text-right font-mono ${c.unrealizedPnlUsd >= 0 ? 'text-indigo-300' : 'text-rose-300'}`}>
                              {fmtUsd(c.unrealizedPnlUsd)}
                            </td>
                            <td className={`px-3 py-2 text-right font-mono ${c.roiPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                              {c.roiPct >= 0 ? '+' : ''}
                              {c.roiPct.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2 uppercase text-[10px] text-slate-300">{c.status}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Recent Buy / Sell Trade Ledger */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Recent Buy / Sell / Transfer History
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Chronological ledger of dated buy, sell, deposit, withdrawal, and transfer events.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('transactions')}
                    className="text-[11px] font-medium text-sky-300 hover:underline"
                  >
                    Open Full Paginated Ledger →
                  </button>
                </div>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-950/80 text-[10px] uppercase text-slate-400 sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Date / Time</th>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">Coin</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                        <th className="px-3 py-2 text-right">Unit Price</th>
                        <th className="px-3 py-2 text-right">USD Value</th>
                        <th className="px-3 py-2">Tag</th>
                        <th className="px-3 py-2 text-right">Tx</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {(profile.tradeHistory || []).length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-5 text-center text-slate-400">
                            No dated buy/sell transactions recorded yet.
                          </td>
                        </tr>
                      ) : (
                        (profile.tradeHistory || []).slice(0, 30).map((tx) => {
                          const actionColor =
                            tx.txType === 'buy'
                              ? 'text-emerald-300'
                              : tx.txType === 'sell'
                              ? 'text-rose-300'
                              : tx.txType === 'exchange_inflow'
                              ? 'text-amber-300'
                              : 'text-sky-300';
                          return (
                            <tr key={tx.id} className="hover:bg-slate-800/40">
                              <td className="px-3 py-1.5 font-mono text-slate-400 whitespace-nowrap">
                                {tx.blockTimestamp.slice(0, 16).replace('T', ' ')}
                              </td>
                              <td className={`px-3 py-1.5 font-semibold uppercase text-[10px] ${actionColor}`}>
                                {tx.txType.replace(/_/g, ' ')}
                              </td>
                              <td className="px-3 py-1.5 font-semibold text-white">{tx.tokenSymbol}</td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-200">
                                {tx.tokenAmount.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono text-slate-300">
                                {fmtPrice(tx.pricePerTokenUsd)}
                              </td>
                              <td className="px-3 py-1.5 text-right font-mono text-white">
                                {fmtUsd(tx.usdValue)}
                              </td>
                              <td className="px-3 py-1.5 text-[10px] text-slate-400">
                                {tx.isEarlyEntry
                                  ? 'Early Entry'
                                  : tx.isPeakExit
                                  ? 'Peak Exit'
                                  : tx.exchangeTag || '-'}
                              </td>
                              <td className="px-3 py-1.5 text-right">
                                <a
                                  href={tx.explorerTxUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-sky-300 hover:underline"
                                >
                                  View
                                </a>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-[11px] text-amber-200/90 space-y-1">
                <div className="font-semibold text-amber-300">Data Coverage & Methodology Limitations</div>
                {profile.limitations.map((l) => (
                  <div key={l}>• {l}</div>
                ))}
              </div>
            </>
          ) : tab === 'positions' ? (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/70 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Token</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Cost Basis</th>
                    <th className="px-3 py-2 text-right">Proceeds</th>
                    <th className="px-3 py-2 text-right">Realized (FIFO)</th>
                    <th className="px-3 py-2 text-right">Unrealized</th>
                    <th className="px-3 py-2 text-right">ROI %</th>
                    <th className="px-3 py-2 text-right">MFE / MAE</th>
                    <th className="px-3 py-2 text-right">Hold (h)</th>
                    <th className="px-3 py-2">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {profile.positions.map((p) => (
                    <tr key={p.tokenSymbol} className="hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-semibold text-white">
                        {p.tokenSymbol}
                        <span className="ml-1 text-[10px] uppercase text-slate-500">{p.exchange}</span>
                      </td>
                      <td className="px-3 py-2 uppercase text-[10px] text-slate-300">{p.status}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmtUsd(p.totalCostBasisUsd)}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmtUsd(p.totalProceedsUsd)}</td>
                      <td className={`px-3 py-2 text-right font-mono ${p.realizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {fmtUsd(p.realizedPnlUsd)}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono ${p.unrealizedPnlUsd >= 0 ? 'text-indigo-300' : 'text-rose-300'}`}>
                        {fmtUsd(p.unrealizedPnlUsd)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{p.roiPct.toFixed(1)}%</td>
                      <td className="px-3 py-2 text-right font-mono text-[11px]">
                        <span className="text-emerald-300">+{p.maxFavorableExcursionPct.toFixed(0)}%</span> /{' '}
                        <span className="text-rose-300">{p.maxAdverseExcursionPct.toFixed(0)}%</span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{p.holdingDurationHours.toFixed(1)}</td>
                      <td className="px-3 py-2 text-[10px] text-slate-400">{p.dataStatus}</td>
                    </tr>
                  ))}
                  {profile.positions.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center text-slate-400">
                        No FIFO token positions observed yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : tab === 'transactions' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="search"
                    value={txSearch}
                    onChange={(e) => {
                      setTxPage(1);
                      setTxSearch(e.target.value);
                    }}
                    placeholder="Search tx hash, token, exchange..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2 text-xs text-white"
                  />
                </div>
                <select
                  value={txType}
                  onChange={(e) => {
                    setTxPage(1);
                    setTxType(e.target.value);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="all">All Types</option>
                  <option value="buy">Buy</option>
                  <option value="sell">Sell</option>
                  <option value="transfer">Transfer</option>
                  <option value="exchange_inflow">Exchange Inflow</option>
                  <option value="exchange_outflow">Exchange Outflow</option>
                </select>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/70 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Time</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Token</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2 text-right">USD Value</th>
                      <th className="px-3 py-2">Source</th>
                      <th className="px-3 py-2 text-right">Tx</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {txLoading ? (
                      <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">Loading transactions...</td></tr>
                    ) : (txData?.items || []).map((tx) => (
                      <tr key={tx.id}>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-400">{tx.blockTimestamp.slice(0, 16).replace('T', ' ')}</td>
                        <td className="px-3 py-2 uppercase text-[10px] text-sky-300">{tx.txType.replace(/_/g, ' ')}</td>
                        <td className="px-3 py-2 font-semibold text-white">{tx.tokenSymbol}</td>
                        <td className="px-3 py-2 text-right font-mono">{tx.tokenAmount.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                        <td className="px-3 py-2 text-right font-mono">{fmtUsd(tx.usdValue)}</td>
                        <td className="px-3 py-2 text-[10px] text-slate-400">{tx.source}</td>
                        <td className="px-3 py-2 text-right">
                          <a href={tx.explorerTxUrl} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">
                            View
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {txData && (
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Page {txData.page} of {txData.totalPages} ({txData.total} records)</span>
                  <div className="flex gap-2">
                    <button
                      disabled={txPage <= 1}
                      onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                      className="rounded border border-slate-700 px-2.5 py-1 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      disabled={txPage >= txData.totalPages}
                      onClick={() => setTxPage((p) => p + 1)}
                      className="rounded border border-slate-700 px-2.5 py-1 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'timeline' ? (
            <div className="space-y-2">
              {profile.timeline.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-sky-300">{item.kind}</span>
                      {item.title}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">{item.detail}</div>
                  </div>
                  <div className="text-right text-[11px]">
                    <div className="font-mono text-slate-200">{fmtUsd(item.usdValue)}</div>
                    <div className="text-slate-500">{item.timestamp.slice(0, 16).replace('T', ' ')}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
                Linked addresses reflect observed on-chain transfers or co-accumulation behavior — NOT confirmed common ownership.
              </div>
              {profile.relationships.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs">
                  <div>
                    <div className="font-mono text-sky-300">
                      {r.sourceWallet.slice(0, 8)}… ↔ {r.targetWallet.slice(0, 8)}…
                    </div>
                    <div className="text-[11px] text-slate-400">{r.edgeType.replace(/_/g, ' ')} · {r.tokenSymbol} · {r.interactionCount} interactions</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-white">{fmtUsd(r.totalUsdMoved)}</div>
                    <div className="text-[10px] text-emerald-300">{r.confidenceLabel} confidence</div>
                  </div>
                </div>
              ))}
              {profile.relationships.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-400">No linked wallets recorded yet for this address.</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
