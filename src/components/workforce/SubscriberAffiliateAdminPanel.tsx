import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { fmtUsd } from '../enterprise/erpApi.ts';
import { formatTimestamp } from '../../utils/format.ts';

interface AffiliateConfigDto {
  isEnabled: boolean;
  commissionPctPro: number;
  commissionPctVip: number;
  recurringEnabled: boolean;
  refereeBonusDays: number;
  referrerBonusDays: number;
  minPayoutUsd: number;
  holdDays: number;
  attributionDays: number;
  autoApproveCommissions: boolean;
  allowWalletToSubscription: boolean;
  tierRules: Array<{ paidCount: number; freeDays: number; label: string }>;
}

interface AdminSubscriberOverview {
  config: AffiliateConfigDto;
  totals: {
    totalClicks: number;
    totalSignups: number;
    totalSalesUsd: number;
    totalPendingCommissionUsd: number;
    totalAvailableUsd: number;
    totalReservedHoldUsd: number;
    totalLifetimeEarnedUsd: number;
    totalLifetimePaidUsd: number;
    totalAppliedToSubUsd: number;
    pendingCommissionsCount: number;
    pendingPayoutsCount: number;
  };
  wallets: Array<{
    userId: number;
    email: string;
    displayName: string;
    referralCode: string;
    packageSlug: string;
    linkClicks: number;
    signupsCount: number;
    paidConversionsCount: number;
    pendingCommissionUsd: number;
    availableUsd: number;
    reservedHoldUsd: number;
    totalSalesUsd: number;
    lifetimeEarnedUsd: number;
    lifetimePaidUsd: number;
    lifetimeAppliedToSubUsd: number;
  }>;
  pendingCommissions: Array<{
    ledgerId: number;
    userId: number;
    userEmail: string;
    userName: string;
    amountUsd: number;
    referenceId: string;
    note: string;
    createdAt: string;
  }>;
  payouts: Array<{
    id: number;
    userId: number;
    userEmail: string;
    userName: string;
    amountUsd: number;
    payoutMethod: string;
    payoutAddress: string;
    note: string;
    status: string;
    txReference: string;
    adminNote: string;
    processedByEmail: string;
    createdAt: string;
  }>;
  ledger: Array<{
    id: number;
    userId: number;
    userEmail: string;
    entryType: string;
    amountUsd: number;
    availableAfterUsd: number;
    status: string;
    note: string;
    actorEmail: string;
    createdAt: string;
  }>;
}

export interface SubscriberAffiliateAdminPanelProps {
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const INPUT =
  'w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition disabled:opacity-50';

export const SubscriberAffiliateAdminPanel: React.FC<SubscriberAffiliateAdminPanelProps> = ({
  onNotify,
}) => {
  const { getToken } = useAuth();
  const [data, setData] = useState<AdminSubscriberOverview | null>(null);
  const [cfg, setCfg] = useState<AffiliateConfigDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);

  const [txRefs, setTxRefs] = useState<Record<number, string>>({});
  const [adjEmail, setAdjEmail] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjMode, setAdjMode] = useState<'credit' | 'debit'>('credit');
  const [adjNote, setAdjNote] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/admin/subscriber-affiliates', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to load subscriber affiliate program.');
      setData(json as AdminSubscriberOverview);
      setCfg((json as AdminSubscriberOverview).config);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load subscriber affiliates', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg) return;
    setSavingCfg(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/admin/subscriber-affiliates/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(cfg),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to save affiliate config.');
      onNotify('Subscriber affiliate program settings saved.');
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save settings', 'err');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleReviewCommission = async (ledgerId: number, decision: 'approve' | 'reject') => {
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch(`/api/admin/subscriber-affiliates/commissions/${ledgerId}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Commission review failed.');
      onNotify(`Commission #${ledgerId} ${decision === 'approve' ? 'approved to available balance' : 'rejected'}.`);
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not review commission', 'err');
    }
  };

  const handleProcessPayout = async (
    payoutId: number,
    decision: 'under_review' | 'approved' | 'rejected' | 'paid'
  ) => {
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch(`/api/admin/subscriber-affiliates/payouts/${payoutId}/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          decision,
          txReference: txRefs[payoutId] || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Payout action failed.');
      onNotify(
        decision === 'paid'
          ? `Payout #${payoutId} marked paid.`
          : decision === 'rejected'
          ? `Payout #${payoutId} rejected & hold returned.`
          : `Payout #${payoutId} set to ${decision.replace('_', ' ')}.`
      );
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not process payout', 'err');
    }
  };

  const handleAdjustWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/admin/subscriber-affiliates/adjust', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userEmail: adjEmail.trim(),
          amountUsd: Number(adjAmount),
          mode: adjMode,
          note: adjNote.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Adjustment failed.');
      onNotify(`Wallet ${adjMode} posted for ${adjEmail.trim()}.`);
      setAdjAmount('');
      setAdjNote('');
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not adjust wallet', 'err');
    }
  };

  const t = data?.totals;

  return (
    <div className="space-y-4">
      {/* KPI Totals */}
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <Users className="w-4 h-4 text-emerald-500" /> Subscriber Affiliate Program Controls
            </h3>
            <p className="text-[11px] text-slate-500">
              Configure commission percentages, approve pending earnings, settle member payouts, and audit every wallet mutation.
            </p>
          </div>
          <button type="button" onClick={loadData} className={BTN_SEC}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {[
            { label: 'Clicks', val: t ? String(t.totalClicks) : '—', cls: '' },
            { label: 'Signups', val: t ? String(t.totalSignups) : '—', cls: '' },
            { label: 'Ref Sales', val: t ? fmtUsd(t.totalSalesUsd) : '—', cls: 'text-sky-600 dark:text-sky-300' },
            { label: 'Pending Comm.', val: t ? fmtUsd(t.totalPendingCommissionUsd) : '—', cls: 'text-amber-600 dark:text-amber-300' },
            { label: 'Available', val: t ? fmtUsd(t.totalAvailableUsd) : '—', cls: 'text-emerald-600 dark:text-emerald-300' },
            { label: 'Reserved Hold', val: t ? fmtUsd(t.totalReservedHoldUsd) : '—', cls: '' },
            { label: 'Paid Out', val: t ? fmtUsd(t.totalLifetimePaidUsd) : '—', cls: 'text-cyan-600 dark:text-cyan-300' },
            { label: 'Used for Sub', val: t ? fmtUsd(t.totalAppliedToSubUsd) : '—', cls: '' },
          ].map((k) => (
            <div key={k.label} className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-2.5">
              <div className="text-[10px] uppercase text-slate-500">{k.label}</div>
              <div className={`text-sm font-bold font-mono tabular-nums ${k.cls}`}>{k.val}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Program Settings + Manual Adjustment */}
      <div className="grid lg:grid-cols-3 gap-4">
        <form onSubmit={handleSaveConfig} className={`${CARD} lg:col-span-2 space-y-3`}>
          <h4 className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Settings2 className="w-3.5 h-3.5" /> Program Rates &amp; Rules
          </h4>
          {cfg && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="text-[11px] space-y-1">
                  <span className="text-slate-500">Pro Comm. %</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="80"
                    className={INPUT}
                    value={cfg.commissionPctPro}
                    onChange={(e) => setCfg({ ...cfg, commissionPctPro: Number(e.target.value) })}
                  />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="text-slate-500">VIP Comm. %</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="80"
                    className={INPUT}
                    value={cfg.commissionPctVip}
                    onChange={(e) => setCfg({ ...cfg, commissionPctVip: Number(e.target.value) })}
                  />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="text-slate-500">Min Payout ($)</span>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    className={INPUT}
                    value={cfg.minPayoutUsd}
                    onChange={(e) => setCfg({ ...cfg, minPayoutUsd: Number(e.target.value) })}
                  />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="text-slate-500">Attribution Days</span>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    className={INPUT}
                    value={cfg.attributionDays}
                    onChange={(e) => setCfg({ ...cfg, attributionDays: Number(e.target.value) })}
                  />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="text-slate-500">Invitee Bonus Days</span>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    className={INPUT}
                    value={cfg.refereeBonusDays}
                    onChange={(e) => setCfg({ ...cfg, refereeBonusDays: Number(e.target.value) })}
                  />
                </label>
                <label className="text-[11px] space-y-1">
                  <span className="text-slate-500">Referrer Bonus Days</span>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    className={INPUT}
                    value={cfg.referrerBonusDays}
                    onChange={(e) => setCfg({ ...cfg, referrerBonusDays: Number(e.target.value) })}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-4 text-xs pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.isEnabled}
                    onChange={(e) => setCfg({ ...cfg, isEnabled: e.target.checked })}
                  />
                  Program Enabled
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.recurringEnabled}
                    onChange={(e) => setCfg({ ...cfg, recurringEnabled: e.target.checked })}
                  />
                  Recurring Commissions
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.autoApproveCommissions}
                    onChange={(e) => setCfg({ ...cfg, autoApproveCommissions: e.target.checked })}
                  />
                  Auto-Approve Commissions
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.allowWalletToSubscription}
                    onChange={(e) => setCfg({ ...cfg, allowWalletToSubscription: e.target.checked })}
                  />
                  Allow Balance → Subscription
                </label>
              </div>
              <button type="submit" disabled={savingCfg} className={BTN}>
                <Save className="w-3.5 h-3.5" /> {savingCfg ? 'Saving...' : 'Save Program Rules'}
              </button>
            </>
          )}
        </form>

        <form onSubmit={handleAdjustWallet} className={`${CARD} space-y-2.5`}>
          <h4 className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5" /> Manual Wallet Adjustment
          </h4>
          <input
            type="email"
            className={INPUT}
            placeholder="Subscriber email"
            value={adjEmail}
            onChange={(e) => setAdjEmail(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              className={INPUT}
              value={adjMode}
              onChange={(e) => setAdjMode(e.target.value === 'debit' ? 'debit' : 'credit')}
            >
              <option value="credit">Credit (+)</option>
              <option value="debit">Debit (-)</option>
            </select>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className={INPUT}
              placeholder="Amount USD"
              value={adjAmount}
              onChange={(e) => setAdjAmount(e.target.value)}
              required
            />
          </div>
          <input
            type="text"
            className={INPUT}
            placeholder="Reason / note"
            value={adjNote}
            onChange={(e) => setAdjNote(e.target.value)}
          />
          <button type="submit" className={BTN}>
            <Plus className="w-3.5 h-3.5" /> Post Adjustment
          </button>
        </form>
      </div>

      {/* Pending Commission Approvals */}
      <section className={`${CARD} space-y-2.5`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">
          Pending Commission Approvals ({data?.pendingCommissions.length ?? 0})
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-slate-500">
                <th className="py-2 pr-3">Referrer</th>
                <th className="py-2 pr-3">Note</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
              {(data?.pendingCommissions || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-slate-500">
                    No pending commissions awaiting approval.
                  </td>
                </tr>
              ) : (
                (data?.pendingCommissions || []).map((c) => (
                  <tr key={c.ledgerId}>
                    <td className="py-2 pr-3">
                      <div className="font-semibold">{c.userEmail}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{formatTimestamp(c.createdAt)}</div>
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{c.note}</td>
                    <td className="py-2 pr-3 text-right font-mono font-bold text-amber-600 dark:text-amber-300">
                      {fmtUsd(c.amountUsd)}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => handleReviewCommission(c.ledgerId, 'approve')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewCommission(c.ledgerId, 'reject')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-semibold"
                      >
                        <XCircle className="w-3 h-3" /> Reject
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payout Queue */}
      <section className={`${CARD} space-y-2.5`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">
          Subscriber Payout Requests ({data?.payouts.length ?? 0})
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-slate-500">
                <th className="py-2 pr-3">Subscriber</th>
                <th className="py-2 pr-3">Method & Destination</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Tx / Ref</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
              {(data?.payouts || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-500">
                    No subscriber payout requests yet.
                  </td>
                </tr>
              ) : (
                (data?.payouts || []).map((p) => {
                  const finalized = p.status === 'paid' || p.status === 'rejected';
                  return (
                    <tr key={p.id}>
                      <td className="py-2 pr-3">
                        <div className="font-semibold">#{p.id} · {p.userEmail}</div>
                        <div className="text-[10px] text-slate-500 font-mono">{formatTimestamp(p.createdAt)}</div>
                      </td>
                      <td className="py-2 pr-3">
                        <div className="uppercase font-semibold text-[11px]">{p.payoutMethod}</div>
                        <div className="font-mono text-[11px] text-slate-500 truncate max-w-[200px]">
                          {p.payoutAddress}
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-right font-mono font-bold">{fmtUsd(p.amountUsd)}</td>
                      <td className="py-2 pr-3 uppercase text-[10px] font-semibold">{p.status.replace('_', ' ')}</td>
                      <td className="py-2 pr-3">
                        {finalized ? (
                          <span className="font-mono text-[11px] text-slate-500">{p.txReference || '—'}</span>
                        ) : (
                          <input
                            type="text"
                            className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#06090F] w-28"
                            placeholder="Tx hash / ref"
                            value={txRefs[p.id] ?? p.txReference ?? ''}
                            onChange={(e) => setTxRefs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                          />
                        )}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap space-x-1">
                        {!finalized && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleProcessPayout(p.id, 'approved')}
                              className="px-2 py-1 rounded border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleProcessPayout(p.id, 'paid')}
                              className="px-2 py-1 rounded bg-cyan-600 text-white text-[10px] font-semibold"
                            >
                              Mark Paid
                            </button>
                            <button
                              type="button"
                              onClick={() => handleProcessPayout(p.id, 'rejected')}
                              className="px-2 py-1 rounded bg-rose-600/90 text-white text-[10px] font-semibold"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Subscriber Wallets */}
      <section className={`${CARD} space-y-2.5`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">
          Active Subscriber Wallets ({data?.wallets.length ?? 0})
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-slate-500">
                <th className="py-2 pr-3">Subscriber</th>
                <th className="py-2 pr-3 text-right">Clicks</th>
                <th className="py-2 pr-3 text-right">Signups</th>
                <th className="py-2 pr-3 text-right">Paid</th>
                <th className="py-2 pr-3 text-right">Pending</th>
                <th className="py-2 pr-3 text-right">Available</th>
                <th className="py-2 pr-3 text-right">Hold</th>
                <th className="py-2 text-right">Paid Out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
              {(data?.wallets || []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-4 text-center text-slate-500">
                    No subscriber affiliate wallets yet.
                  </td>
                </tr>
              ) : (
                (data?.wallets || []).map((w) => (
                  <tr key={w.userId}>
                    <td className="py-2 pr-3">
                      <div className="font-semibold">{w.email}</div>
                      <div className="text-[10px] font-mono text-slate-500">{w.referralCode} · {w.packageSlug.toUpperCase()}</div>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{w.linkClicks}</td>
                    <td className="py-2 pr-3 text-right font-mono">{w.signupsCount}</td>
                    <td className="py-2 pr-3 text-right font-mono">{w.paidConversionsCount}</td>
                    <td className="py-2 pr-3 text-right font-mono text-amber-600 dark:text-amber-300">{fmtUsd(w.pendingCommissionUsd)}</td>
                    <td className="py-2 pr-3 text-right font-mono text-emerald-600 dark:text-emerald-300">{fmtUsd(w.availableUsd)}</td>
                    <td className="py-2 pr-3 text-right font-mono">{fmtUsd(w.reservedHoldUsd)}</td>
                    <td className="py-2 text-right font-mono text-cyan-600 dark:text-cyan-300">{fmtUsd(w.lifetimePaidUsd)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
