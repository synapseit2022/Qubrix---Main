import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  Send,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { erpRequest, fmtUsd } from '../enterprise/erpApi.ts';
import { SubscriberAffiliateAdminPanel } from './SubscriberAffiliateAdminPanel.tsx';

interface WalletRow {
  agencyId: number;
  agencyName: string;
  contactEmail: string;
  status: string;
  currency: string;
  availableUsd: number;
  pendingHoldUsd: number;
  lifetimeEarnedUsd: number;
  lifetimePaidUsd: number;
  updatedAt: string | null;
}

interface LedgerRow {
  id: number;
  agencyId: number;
  agencyName: string;
  entryType: string;
  amountUsd: number;
  balanceAfterUsd: number;
  holdAfterUsd: number;
  referenceType: string;
  referenceId: string;
  note: string;
  actorEmail: string;
  createdAt: string;
}

interface PayoutRequestRow {
  id: number;
  agencyId: number;
  agencyName: string;
  amountUsd: number;
  payoutMethod: string;
  payoutAddress: string;
  note: string;
  status: string;
  txReference: string;
  adminNote: string;
  processedByEmail: string;
  createdAt: string;
}

interface WalletOverview {
  totals: {
    totalAvailableUsd: number;
    totalPendingHoldUsd: number;
    totalLifetimeEarnedUsd: number;
    totalLifetimePaidUsd: number;
    pendingRequestsCount: number;
  };
  wallets: WalletRow[];
  ledger: LedgerRow[];
  payoutRequests: PayoutRequestRow[];
}

export interface AffiliateWalletLedgerPanelProps {
  companyId: number;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const INPUT =
  'w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition disabled:opacity-50';

export const AffiliateWalletLedgerPanel: React.FC<AffiliateWalletLedgerPanelProps> = ({
  companyId,
  isAdmin,
  onNotify,
}) => {
  const { getToken } = useAuth();
  const [programTab, setProgramTab] = useState<'agency' | 'subscribers'>('subscribers');
  const [data, setData] = useState<WalletOverview | null>(null);
  const [loading, setLoading] = useState(false);

  // Credit/adjustment form
  const [creditAgencyId, setCreditAgencyId] = useState('');
  const [creditAmount, setCreditAmount] = useState('');
  const [creditType, setCreditType] = useState<'commission_credit' | 'adjustment_credit' | 'refund_clawback'>('commission_credit');
  const [creditNote, setCreditNote] = useState('');

  // Payout request form
  const [payAgencyId, setPayAgencyId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'usdc' | 'bank' | 'wise'>('usdc');
  const [payAddress, setPayAddress] = useState('');
  const [txRefs, setTxRefs] = useState<Record<number, string>>({});

  // Apply wallet to subscription form (Module 07.2)
  const [subAgencyId, setSubAgencyId] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subPackage, setSubPackage] = useState<'pro' | 'vip'>('pro');
  const [subDays, setSubDays] = useState('30');
  const [subAmount, setSubAmount] = useState('');

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res = await erpRequest<WalletOverview>(getToken, companyId, '/affiliates/wallets');
      setData(res);
      if (res.wallets.length > 0) {
        const firstId = String(res.wallets[0].agencyId);
        setCreditAgencyId((prev) =>
          res.wallets.some((w) => String(w.agencyId) === prev) ? prev : firstId
        );
        setPayAgencyId((prev) =>
          res.wallets.some((w) => String(w.agencyId) === prev) ? prev : firstId
        );
        setSubAgencyId((prev) =>
          res.wallets.some((w) => String(w.agencyId) === prev) ? prev : firstId
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load affiliate wallets', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, companyId, isAdmin, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/affiliates/wallets/credit', {
        method: 'POST',
        body: JSON.stringify({
          agencyId: Number(creditAgencyId),
          amountUsd: Number(creditAmount),
          entryType: creditType,
          note: creditNote,
        }),
      });
      setCreditAmount('');
      setCreditNote('');
      onNotify('Atomic wallet ledger entry recorded.');
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Wallet update failed', 'err');
    }
  };

  const handleCreatePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/affiliates/payout-requests', {
        method: 'POST',
        body: JSON.stringify({
          agencyId: Number(payAgencyId),
          amountUsd: Number(payAmount),
          payoutMethod: payMethod,
          payoutAddress: payAddress,
        }),
      });
      setPayAmount('');
      setPayAddress('');
      onNotify('Payout request created & funds placed on atomic hold.');
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Payout request blocked', 'err');
    }
  };

  const handleProcess = async (requestId: number, decision: 'approved' | 'paid' | 'rejected') => {
    try {
      await erpRequest(getToken, companyId, `/affiliates/payout-requests/${requestId}/process`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          txReference: txRefs[requestId] || '',
        }),
      });
      onNotify(
        decision === 'paid'
          ? `Payout #${requestId} settled & deducted from hold atomically.`
          : decision === 'rejected'
          ? `Payout #${requestId} rejected & hold released back to available balance.`
          : `Payout #${requestId} approved for settlement.`
      );
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not process payout', 'err');
    }
  };

  const handleApplyToSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpRequest(getToken, companyId, '/affiliates/wallets/apply-subscription', {
        method: 'POST',
        body: JSON.stringify({
          agencyId: Number(subAgencyId),
          memberEmail: subEmail.trim(),
          packageSlug: subPackage,
          durationDays: Number(subDays || 30),
          amountUsd: Number(subAmount),
        }),
      });
      onNotify(`Applied $${Number(subAmount).toFixed(2)} wallet balance to ${subEmail.trim()} (${subPackage.toUpperCase()} +${subDays}d).`);
      setSubAmount('');
      setSubEmail('');
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Subscription wallet adjustment failed', 'err');
    }
  };

  if (!isAdmin) {
    return (
      <div className={`${CARD} text-xs text-amber-700 dark:text-amber-300`}>
        Admin privileges are required to view and manage affiliate financial wallet ledgers.
      </div>
    );
  }

  const t = data?.totals;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setProgramTab('subscribers')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition ${
            programTab === 'subscribers'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
          }`}
        >
          Subscriber Affiliates
        </button>
        <button
          type="button"
          onClick={() => setProgramTab('agency')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition ${
            programTab === 'agency'
              ? 'bg-cyan-600 text-white border-cyan-500'
              : 'border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
          }`}
        >
          Agency Partner Wallets
        </button>
      </div>

      {programTab === 'subscribers' ? (
        <SubscriberAffiliateAdminPanel onNotify={onNotify} />
      ) : (
      <>
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <Wallet className="w-4 h-4 text-cyan-500" /> Affiliate Financial Wallet Ledger
            </h3>
            <p className="text-[11px] text-slate-500">
              Every commission credit, hold, settlement, and rejection runs inside an atomic database transaction with immutable ledger entries.
            </p>
          </div>
          <button type="button" onClick={loadData} className={BTN_SEC}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Available Balance</div>
            <div className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {t ? fmtUsd(t.totalAvailableUsd) : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Pending Hold</div>
            <div className="text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {t ? fmtUsd(t.totalPendingHoldUsd) : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Lifetime Earned</div>
            <div className="text-base font-bold tabular-nums">{t ? fmtUsd(t.totalLifetimeEarnedUsd) : '—'}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Lifetime Paid Out</div>
            <div className="text-base font-bold tabular-nums text-cyan-600 dark:text-cyan-400">
              {t ? fmtUsd(t.totalLifetimePaidUsd) : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Credit, Payout & Subscription Adjustment forms */}
      <div className="grid lg:grid-cols-3 gap-4">
        <form onSubmit={handleCredit} className={`${CARD} space-y-2.5`}>
          <h4 className="text-xs font-bold uppercase text-slate-500">Post Commission / Adjustment</h4>
          <div className="grid sm:grid-cols-2 gap-2">
            <select className={INPUT} value={creditAgencyId} onChange={(e) => setCreditAgencyId(e.target.value)}>
              {!data?.wallets.length && <option value="">No agencies</option>}
              {(data?.wallets || []).map((w) => (
                <option key={w.agencyId} value={w.agencyId}>{w.agencyName}</option>
              ))}
            </select>
            <select className={INPUT} value={creditType} onChange={(e) => setCreditType(e.target.value as typeof creditType)}>
              <option value="commission_credit">Commission Credit (+)</option>
              <option value="adjustment_credit">Bonus / Adjustment (+)</option>
              <option value="refund_clawback">Refund Clawback (-)</option>
            </select>
            <input className={INPUT} type="number" step="0.01" min="0.01" placeholder="Amount (USD)" value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} required />
            <input className={INPUT} placeholder="Memo / reference" value={creditNote} onChange={(e) => setCreditNote(e.target.value)} />
          </div>
          <button type="submit" disabled={!creditAgencyId} className={BTN}>
            <Plus className="w-3.5 h-3.5" /> Record Atomic Entry
          </button>
        </form>

        <form onSubmit={handleCreatePayout} className={`${CARD} space-y-2.5`}>
          <h4 className="text-xs font-bold uppercase text-slate-500">Create Payout Hold Request</h4>
          <div className="grid sm:grid-cols-2 gap-2">
            <select className={INPUT} value={payAgencyId} onChange={(e) => setPayAgencyId(e.target.value)}>
              {!data?.wallets.length && <option value="">No agencies</option>}
              {(data?.wallets || []).map((w) => (
                <option key={w.agencyId} value={w.agencyId}>
                  {w.agencyName} ({fmtUsd(w.availableUsd)} avail)
                </option>
              ))}
            </select>
            <select className={INPUT} value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
              <option value="usdc">USDC</option>
              <option value="bank">Bank Wire</option>
              <option value="wise">Wise</option>
            </select>
            <input className={INPUT} type="number" step="0.01" min="1" placeholder="Amount (USD)" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />
            <input className={INPUT} placeholder="Wallet / Bank / Wise destination" value={payAddress} onChange={(e) => setPayAddress(e.target.value)} required />
          </div>
          <button type="submit" disabled={!payAgencyId} className={BTN}>
            <Send className="w-3.5 h-3.5" /> Place Hold &amp; Queue Request
          </button>
        </form>

        <form onSubmit={handleApplyToSubscription} className={`${CARD} space-y-2.5`}>
          <h4 className="text-xs font-bold uppercase text-slate-500">Apply Balance to Subscription</h4>
          <div className="grid sm:grid-cols-2 gap-2">
            <select className={INPUT} value={subAgencyId} onChange={(e) => setSubAgencyId(e.target.value)}>
              {!data?.wallets.length && <option value="">No agencies</option>}
              {(data?.wallets || []).map((w) => (
                <option key={w.agencyId} value={w.agencyId}>
                  {w.agencyName} ({fmtUsd(w.availableUsd)} avail)
                </option>
              ))}
            </select>
            <input className={INPUT} type="email" placeholder="Member email" value={subEmail} onChange={(e) => setSubEmail(e.target.value)} required />
            <select className={INPUT} value={subPackage} onChange={(e) => setSubPackage(e.target.value as 'pro' | 'vip')}>
              <option value="pro">PRO Plan</option>
              <option value="vip">VIP Plan</option>
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <input className={INPUT} type="number" min="1" max="730" placeholder="Days" value={subDays} onChange={(e) => setSubDays(e.target.value)} required />
              <input className={INPUT} type="number" step="0.01" min="0.01" placeholder="USD" value={subAmount} onChange={(e) => setSubAmount(e.target.value)} required />
            </div>
          </div>
          <button type="submit" disabled={!subAgencyId} className={BTN}>
            <CheckCircle2 className="w-3.5 h-3.5" /> Apply Credit &amp; Extend
          </button>
        </form>
      </div>

      {/* Wallet Balances */}
      <section className={`${CARD} overflow-x-auto space-y-2`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">Partner Wallets ({data?.wallets.length || 0})</h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
              <th className="py-2 pr-3">Partner</th>
              <th className="py-2 pr-3">Available</th>
              <th className="py-2 pr-3">On Hold</th>
              <th className="py-2 pr-3">Lifetime Earned</th>
              <th className="py-2">Lifetime Paid</th>
            </tr>
          </thead>
          <tbody>
            {!data?.wallets.length && (
              <tr><td colSpan={5} className="py-5 text-center text-slate-500">No partner agencies found.</td></tr>
            )}
            {(data?.wallets || []).map((w) => (
              <tr key={w.agencyId} className="border-b border-slate-100 dark:border-white/[0.05]">
                <td className="py-2 pr-3 font-semibold">{w.agencyName}</td>
                <td className="py-2 pr-3 tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">{fmtUsd(w.availableUsd)}</td>
                <td className="py-2 pr-3 tabular-nums text-amber-600 dark:text-amber-400">{fmtUsd(w.pendingHoldUsd)}</td>
                <td className="py-2 pr-3 tabular-nums">{fmtUsd(w.lifetimeEarnedUsd)}</td>
                <td className="py-2 tabular-nums text-cyan-600 dark:text-cyan-400">{fmtUsd(w.lifetimePaidUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Payout Requests Queue */}
      <section className={`${CARD} space-y-2.5`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">
          Payout Approval Queue ({data?.payoutRequests.length || 0})
        </h4>
        {!data?.payoutRequests.length && (
          <p className="text-xs text-slate-500 text-center py-4">No payout requests yet.</p>
        )}
        <div className="space-y-2">
          {(data?.payoutRequests || []).map((p) => {
            const finalized = p.status === 'paid' || p.status === 'rejected';
            return (
              <div key={p.id} className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold">#{p.id} · {p.agencyName}</span>{' '}
                    <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">{fmtUsd(p.amountUsd)}</span>{' '}
                    <span className="text-slate-500">via {p.payoutMethod.toUpperCase()} ({p.payoutAddress})</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${
                    p.status === 'paid'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : p.status === 'rejected'
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}>
                    {p.status}
                  </span>
                </div>
                {p.txReference && <div className="text-[11px] text-slate-500 font-mono">TX Ref: {p.txReference}</div>}
                {!finalized && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      className="flex-1 min-w-[160px] px-2.5 py-1 text-xs rounded bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                      placeholder="TX / settlement reference (optional)"
                      value={txRefs[p.id] || ''}
                      onChange={(e) => setTxRefs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    />
                    {p.status === 'requested' && (
                      <button onClick={() => handleProcess(p.id, 'approved')} className={BTN_SEC}>Approve</button>
                    )}
                    <button onClick={() => handleProcess(p.id, 'paid')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> Mark Paid
                    </button>
                    <button onClick={() => handleProcess(p.id, 'rejected')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold">
                      <XCircle className="w-3 h-3" /> Reject &amp; Release
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Immutable Ledger */}
      <section className={`${CARD} overflow-x-auto space-y-2`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">Immutable Ledger Entries ({data?.ledger.length || 0})</h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
              <th className="py-2 pr-3">Time</th>
              <th className="py-2 pr-3">Partner</th>
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">Amount</th>
              <th className="py-2 pr-3">Avail After</th>
              <th className="py-2 pr-3">Hold After</th>
              <th className="py-2">Note</th>
            </tr>
          </thead>
          <tbody>
            {!data?.ledger.length && (
              <tr><td colSpan={7} className="py-5 text-center text-slate-500">No ledger transactions yet.</td></tr>
            )}
            {(data?.ledger || []).slice(0, 40).map((l) => (
              <tr key={l.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                <td className="py-2 pr-3 text-[10.5px] text-slate-500 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="py-2 pr-3 font-medium">{l.agencyName}</td>
                <td className="py-2 pr-3 font-mono text-[10.5px] uppercase">{l.entryType}</td>
                <td className={`py-2 pr-3 tabular-nums font-bold ${l.amountUsd >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                  {l.amountUsd >= 0 ? '+' : ''}{fmtUsd(l.amountUsd)}
                </td>
                <td className="py-2 pr-3 tabular-nums">{fmtUsd(l.balanceAfterUsd)}</td>
                <td className="py-2 pr-3 tabular-nums">{fmtUsd(l.holdAfterUsd)}</td>
                <td className="py-2 text-slate-500 max-w-[220px] truncate">{l.note || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      </>
      )}
    </div>
  );
};
