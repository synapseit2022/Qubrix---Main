import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileText,
  Gift,
  Mail,
  RefreshCw,
  Search,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type { AdminUserRecord } from '../../types/access.ts';
import type { AuthorizedSignatoryDto, LetterheadPadDto } from '../../types/documents.ts';
import type {
  BillingLedgerRecordDto,
  BillingLedgerSummaryDto,
  PreloginCheckoutOrderDto,
} from '../../types/management.ts';
import { exportBillingInvoiceDocx } from '../../utils/docxBuilder.ts';
import { downloadBillingInvoicePdf } from '../../utils/invoicePdf.ts';
import { formatTimestamp } from '../../utils/format.ts';
import { InvoicePreviewModal, type InvoiceSignatoryPayload } from '../LetterheadPreviewSheet.tsx';

interface BillingInvoicesTabProps {
  users: AdminUserRecord[];
  onRefreshAdminOverview?: () => void;
}

export const BillingInvoicesTab: React.FC<BillingInvoicesTabProps> = ({
  users,
  onRefreshAdminOverview,
}) => {
  const { getToken } = useAuth();
  const [summary, setSummary] = useState<BillingLedgerSummaryDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'completed' | 'pending' | 'failed' | 'refunded' | 'void'
  >('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeLetterhead, setActiveLetterhead] = useState<LetterheadPadDto | null>(null);
  const [defaultSignatory, setDefaultSignatory] = useState<AuthorizedSignatoryDto | null>(null);
  const [signatories, setSignatories] = useState<AuthorizedSignatoryDto[]>([]);
  const [previewInvoice, setPreviewInvoice] = useState<BillingLedgerRecordDto | null>(null);
  const [rejectTarget, setRejectTarget] = useState<BillingLedgerRecordDto | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [preloginOrders, setPreloginOrders] = useState<PreloginCheckoutOrderDto[]>([]);
  const [rejectPreloginTarget, setRejectPreloginTarget] = useState<PreloginCheckoutOrderDto | null>(null);
  const [rejectPreloginReason, setRejectPreloginReason] = useState('');

  // Comp grant form
  const [compUserId, setCompUserId] = useState<number | ''>(users[0]?.id ?? '');
  const [compPkg, setCompPkg] = useState<'pro' | 'vip'>('pro');
  const [compDays, setCompDays] = useState(30);
  const [compReason, setCompReason] = useState('VIP trial courtesy extension');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const [res, lhRes, sigRes, preRes] = await Promise.all([
        siteFetch(`/api/admin/billing?status=${statusFilter}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        siteFetch('/api/documents/default-letterhead', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        siteFetch('/api/documents/signatories', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        siteFetch('/api/admin/billing/prelogin-orders', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load billing ledger');
      setSummary(json as BillingLedgerSummaryDto);
      if (lhRes.ok) {
        const lhJson = await lhRes.json();
        setActiveLetterhead((lhJson.letterhead || null) as LetterheadPadDto | null);
        setDefaultSignatory((lhJson.signatory || null) as AuthorizedSignatoryDto | null);
      }
      if (sigRes.ok) {
        const sigJson = await sigRes.json();
        setSignatories((sigJson.signatories || []) as AuthorizedSignatoryDto[]);
      }
      if (preRes.ok) {
        const preJson = await preRes.json();
        setPreloginOrders((preJson.orders || []) as PreloginCheckoutOrderDto[]);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load billing ledger.');
    } finally {
      setLoading(false);
    }
  }, [getToken, statusFilter]);

  const handleSaveInvoiceSignatory = async (
    invoiceId: number,
    payload: InvoiceSignatoryPayload
  ): Promise<BillingLedgerRecordDto> => {
    const token = await getToken();
    const res = await siteFetch(`/api/admin/billing/${invoiceId}/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Failed to assign invoice authorizer.');
    const updatedInvoice = json.invoice as BillingLedgerRecordDto;
    setPreviewInvoice(updatedInvoice);
    setSummary((prev) =>
      prev
        ? {
            ...prev,
            records: prev.records.map((item) =>
              item.id === updatedInvoice.id ? updatedInvoice : item
            ),
          }
        : prev
    );
    setFeedback(
      `${updatedInvoice.invoiceNumber}: assigned authorized signatory ${updatedInvoice.authorizedByName}.`
    );
    return updatedInvoice;
  };

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const handlePreloginOrderReview = async (
    order: PreloginCheckoutOrderDto,
    action: 'approve' | 'reject',
    customReason?: string
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/billing/prelogin-orders/${order.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action,
          reason: customReason?.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Pre-login order review failed');
      setFeedback(
        action === 'approve'
          ? `${order.orderRef}: verified & activation/login email dispatched to ${order.buyerEmail}.`
          : `${order.orderRef}: rejected.`
      );
      setRejectPreloginTarget(null);
      setRejectPreloginReason('');
      await loadBilling();
      onRefreshAdminOverview?.();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update pre-login order.');
    } finally {
      setBusy(false);
    }
  };

  const handleBillingAction = async (
    rec: BillingLedgerRecordDto,
    action: 'approve' | 'reject' | 'refund' | 'void',
    customReason?: string
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/billing/${rec.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action,
          reason:
            customReason?.trim() ||
            (action === 'refund'
              ? 'Refunded via Admin Billing Ledger'
              : action === 'reject'
              ? 'Payment proof could not be verified'
              : undefined),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Action failed');
      setFeedback(
        action === 'approve'
          ? `${rec.invoiceNumber}: verified & subscription activated.`
          : action === 'reject'
          ? `${rec.invoiceNumber}: rejected (${customReason?.trim() || 'verification failed'}).`
          : `${rec.invoiceNumber}: marked as ${action}.`
      );
      setRejectTarget(null);
      setRejectReason('');
      await loadBilling();
      onRefreshAdminOverview?.();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update billing record.');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantComp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compUserId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/billing/comp-grant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          userId: Number(compUserId),
          packageSlug: compPkg,
          days: compDays,
          reason: compReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Comp grant failed');
      setFeedback(`Granted ${compDays} days of ${compPkg.toUpperCase()} access.`);
      await loadBilling();
      onRefreshAdminOverview?.();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to grant comp days.');
    } finally {
      setBusy(false);
    }
  };

  const filtered = (summary?.records || []).filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      r.invoiceNumber.toLowerCase().includes(q) ||
      r.userEmail.toLowerCase().includes(q) ||
      r.txOrSessionRef.toLowerCase().includes(q) ||
      r.paymentMethod.toLowerCase().includes(q) ||
      (r.paymentChannel || '').toLowerCase().includes(q) ||
      (r.senderWalletOrPayer || '').toLowerCase().includes(q)
    );
  });

  const pendingQueue = (summary?.records || []).filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            Billing Ledger, Crypto &amp; Manual Verification &amp; PDF Invoices
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verify Multi-Chain Crypto (USDC/USDT/SOL/BTC/ETH) and Manual Bank/Wise/Zelle transfers, issue refunds, grant comp days, and export PDF/DOCX invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Invoice #, email, tx hash, sender..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending Review</option>
            <option value="completed">Completed</option>
            <option value="failed">Rejected / Failed</option>
            <option value="refunded">Refunded</option>
            <option value="void">Void</option>
          </select>
          <button
            type="button"
            onClick={loadBilling}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-700 dark:text-sky-200 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pending Verification Queue Highlight */}
      {pendingQueue.length > 0 && (
        <section className="p-4 sm:p-5 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Pending Crypto &amp; Manual Verification Queue ({pendingQueue.length})
            </h4>
            <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
              Review proof before activating paid access
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingQueue.slice(0, 6).map((r) => (
              <div
                key={r.id}
                className="p-3.5 rounded-lg bg-white dark:bg-[#080C14] border border-amber-500/25 flex flex-col justify-between gap-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-sky-600 dark:text-sky-300">
                      {r.invoiceNumber} · ${r.amountUsd.toFixed(2)} USD
                    </div>
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {r.userEmail} → {r.packageSlug.toUpperCase()} ({r.billingCycle})
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      Rail: {r.paymentChannel || r.paymentMethod.toUpperCase()}
                      {r.network ? ` (${r.network})` : ''}
                    </div>
                    {r.senderWalletOrPayer && (
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        Sender: {r.senderWalletOrPayer}
                      </div>
                    )}
                    <div className="text-[11px] font-mono text-slate-700 dark:text-slate-200 break-all mt-0.5">
                      Ref: {r.txOrSessionRef}
                    </div>
                    {r.proofNote && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 italic">
                        &ldquo;{r.proofNote}&rdquo;
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.06]">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRejectTarget(r);
                      setRejectReason('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleBillingAction(r, 'approve')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-500"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify &amp; Activate
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pre-Login Buy Package & Payment Link Orders */}
      {preloginOrders.length > 0 && (
        <section className="p-4 sm:p-5 rounded-xl qb-panel border border-sky-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Zap className="w-4 h-4 text-sky-500" />
              Pre-Login Buy Package &amp; Link Orders ({preloginOrders.length})
            </h4>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Approve manual transfers to issue activation &amp; email login instructions
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3">Order Ref</th>
                  <th className="py-2 px-3">Buyer</th>
                  <th className="py-2 px-3">Package &amp; Gateway</th>
                  <th className="py-2 px-3">Tx / Ref</th>
                  <th className="py-2 px-3">Email Dispatch</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                {preloginOrders.slice(0, 25).map((ord) => (
                  <tr key={ord.id} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                    <td className="py-2 px-3 font-mono">
                      <div className="font-semibold text-sky-600 dark:text-sky-300">{ord.orderRef}</div>
                      <div className="text-[10px] text-slate-500">${ord.amountUsd.toFixed(2)} USD</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{ord.buyerEmail}</div>
                      {ord.buyerName && (
                        <div className="text-[10px] text-slate-500">{ord.buyerName}</div>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-mono uppercase text-slate-800 dark:text-slate-200">
                        {ord.packageSlug} · {ord.billingCycle}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {ord.paymentChannel} ({ord.paymentMode})
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] max-w-[160px] truncate" title={ord.txOrSessionRef}>
                      {ord.txOrSessionRef || '—'}
                      {ord.issuedCouponCode && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-300">
                          Code: {ord.issuedCouponCode}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                        <Mail className="w-3 h-3 text-sky-500 shrink-0" />
                        {ord.emailDispatchStatus === 'login_details_sent'
                          ? 'Login Details Sent'
                          : ord.emailDispatchStatus === 'manual_confirmation_sent'
                          ? 'Manual Confirmation Sent'
                          : ord.emailDispatchStatus === 'smtp_skipped'
                          ? 'SMTP Not Configured'
                          : ord.emailDispatchStatus}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono uppercase text-[11px]">
                      <span
                        className={
                          ord.status === 'completed'
                            ? 'text-emerald-600 dark:text-emerald-300 font-semibold'
                            : ord.status === 'pending'
                            ? 'text-amber-600 dark:text-amber-300 font-semibold'
                            : 'text-rose-600 dark:text-rose-300 font-semibold'
                        }
                      >
                        {ord.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap space-x-1.5">
                      {ord.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePreloginOrderReview(ord, 'approve')}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold hover:bg-emerald-500"
                          >
                            Verify &amp; Email Login
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRejectPreloginTarget(ord);
                              setRejectPreloginReason('');
                            }}
                            className="px-2 py-1 rounded border border-rose-500/35 bg-rose-500/10 text-[10px] font-semibold text-rose-700 dark:text-rose-300"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-mono">
                          {ord.updatedAt ? formatTimestamp(ord.updatedAt) : 'Reviewed'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px bg-slate-200 dark:bg-white/[0.06] rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08]">
          <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
            <div className="text-[11px] text-slate-500">Gross Volume</div>
            <div className="text-xl font-mono font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              ${summary.grossVolumeUsd.toFixed(2)}
            </div>
          </div>
          <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
            <div className="text-[11px] text-slate-500">Net Collected</div>
            <div className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
              ${summary.netCollectedUsd.toFixed(2)}
            </div>
          </div>
          <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
            <div className="text-[11px] text-slate-500">Refunded Total</div>
            <div className="text-xl font-mono font-bold text-rose-600 dark:text-rose-300 tabular-nums">
              ${summary.refundedUsd.toFixed(2)}
            </div>
          </div>
          <div className="p-4 bg-white dark:bg-[#080C14] space-y-1">
            <div className="text-[11px] text-slate-500">Pending Verification</div>
            <div className="text-xl font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums">
              {summary.pendingCount}
            </div>
          </div>
        </div>
      )}

      {/* Grant Complimentary Access */}
      <form onSubmit={handleGrantComp} className="p-4 rounded-xl qb-panel flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 mr-1">
          <Gift className="w-4 h-4 text-emerald-500" />
          Comp Grant / Extend Access:
        </div>
        <select
          value={compUserId}
          onChange={(e) => setCompUserId(e.target.value ? Number(e.target.value) : '')}
          className="px-2.5 py-1.5 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 max-w-xs"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.email} ({u.packageSlug.toUpperCase()})
            </option>
          ))}
        </select>
        <select
          value={compPkg}
          onChange={(e) => setCompPkg(e.target.value as 'pro' | 'vip')}
          className="px-2.5 py-1.5 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
        >
          <option value="pro">Pro Trader</option>
          <option value="vip">VIP Institutional</option>
        </select>
        <input
          type="number"
          min={1}
          max={3650}
          value={compDays}
          onChange={(e) => setCompDays(Number(e.target.value))}
          className="w-20 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
          title="Days to add"
        />
        <input
          type="text"
          value={compReason}
          onChange={(e) => setCompReason(e.target.value)}
          placeholder="Reason / note..."
          className="flex-1 min-w-[160px] px-2.5 py-1.5 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={busy || !compUserId}
          className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap"
        >
          Grant Access
        </button>
      </form>

      {/* Payments Table */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3">Invoice / Ref</th>
                <th className="py-2.5 px-3">Member / Sender</th>
                <th className="py-2.5 px-3">Plan &amp; Payment Rail</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 font-sans">
                    No billing transactions match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-sky-600 dark:text-sky-300">{r.invoiceNumber}</div>
                      {r.txOrSessionRef && (
                        <div className="text-[10px] text-slate-500 max-w-[160px] truncate" title={r.txOrSessionRef}>
                          {r.txOrSessionRef}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-sans">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.userEmail}</div>
                      {r.senderWalletOrPayer && (
                        <div className="text-[10px] font-mono text-slate-500 max-w-[180px] truncate">
                          From: {r.senderWalletOrPayer}
                        </div>
                      )}
                      {r.proofNote && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 max-w-[180px] truncate" title={r.proofNote}>
                          Note: {r.proofNote}
                        </div>
                      )}
                      {r.agencyName && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-300">
                          Agency: {r.agencyName}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="uppercase">
                        {r.packageSlug} · {r.billingCycle} · {r.paymentMethod}
                      </div>
                      {(r.paymentChannel || r.network) && (
                        <div className="text-[10px] font-sans text-slate-600 dark:text-slate-300">
                          {r.paymentChannel}
                          {r.network ? ` (${r.network})` : ''}
                        </div>
                      )}
                      {r.authorizedByName && (
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">
                          Auth: {r.authorizedByName}
                          {r.authorizedByEmployeeCode ? ` (${r.authorizedByEmployeeCode})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      ${r.amountUsd.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 font-sans">
                      <span
                        className={`uppercase font-semibold ${
                          r.status === 'completed'
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : r.status === 'refunded' || r.status === 'failed'
                            ? 'text-rose-600 dark:text-rose-300'
                            : r.status === 'pending'
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-slate-400'
                        }`}
                      >
                        {r.status === 'failed' ? 'rejected' : r.status}
                      </span>
                      {r.rejectionReason && (
                        <div className="text-[10px] text-rose-600 dark:text-rose-300 max-w-[150px] truncate" title={r.rejectionReason}>
                          {r.rejectionReason}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                      {formatTimestamp(r.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap font-sans">
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[10px] font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20"
                        title="Preview Executive Invoice & Assign Authorizer"
                      >
                        <Eye className="w-3 h-3" />
                        Preview / Sign
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadBillingInvoicePdf(r, activeLetterhead, defaultSignatory)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-[10px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        title="Download Executive PDF Invoice"
                      >
                        <Download className="w-3 h-3" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => exportBillingInvoiceDocx(r, activeLetterhead || undefined, defaultSignatory)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-[10px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        title="Download Word (.docx) Invoice"
                      >
                        <FileText className="w-3 h-3" />
                        DOCX
                      </button>
                      {r.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleBillingAction(r, 'approve')}
                            className="px-2 py-1 rounded border border-emerald-500/35 bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            Verify &amp; Activate
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRejectTarget(r);
                              setRejectReason('');
                            }}
                            className="px-2 py-1 rounded border border-rose-500/35 bg-rose-500/10 text-[10px] font-semibold text-rose-700 dark:text-rose-300"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {r.status === 'completed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleBillingAction(r, 'refund')}
                          className="px-2 py-1 rounded border border-rose-500/35 bg-rose-500/10 text-[10px] font-semibold text-rose-700 dark:text-rose-300"
                        >
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reject Pending Payment Reason Dialog */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setRejectTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl qb-panel-elevated border border-rose-500/35 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Reject Payment {rejectTarget.invoiceNumber}
              </h4>
              <button type="button" onClick={() => setRejectTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Provide a clear reason (shown to member {rejectTarget.userEmail} on their billing ledger).
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Transaction hash not found on TRON explorer / amount mismatch"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleBillingAction(rejectTarget, 'reject', rejectReason)}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-50"
              >
                {busy ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Pre-Login Order Dialog */}
      {rejectPreloginTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setRejectPreloginTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl qb-panel-elevated border border-rose-500/35 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Reject Pre-Login Order {rejectPreloginTarget.orderRef}
              </h4>
              <button type="button" onClick={() => setRejectPreloginTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Provide a clear reason (recorded for buyer {rejectPreloginTarget.buyerEmail}).
            </p>
            <textarea
              rows={3}
              value={rejectPreloginReason}
              onChange={(e) => setRejectPreloginReason(e.target.value)}
              placeholder="e.g. Manual transfer reference did not arrive or amount mismatch"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectPreloginTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  handlePreloginOrderReview(rejectPreloginTarget, 'reject', rejectPreloginReason)
                }
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-50"
              >
                {busy ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      <InvoicePreviewModal
        record={previewInvoice}
        letterhead={activeLetterhead}
        signatories={signatories}
        fallbackSignatory={defaultSignatory}
        canEditSignatory={true}
        onSaveSignatory={handleSaveInvoiceSignatory}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
};

