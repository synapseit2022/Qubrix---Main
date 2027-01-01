import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  RefreshCw,
  Share2,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../utils/format.ts';

interface AffiliateDashboardDto {
  config: {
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
  };
  referralCode: string;
  referralBonusDays: number;
  referredByUserId: number | null;
  subscriptionExpiresAt: string | null;
  wallet: {
    currency: string;
    pendingCommissionUsd: number;
    availableUsd: number;
    reservedHoldUsd: number;
    totalSalesUsd: number;
    lifetimeEarnedUsd: number;
    lifetimePaidUsd: number;
    lifetimeAppliedToSubUsd: number;
    linkClicks: number;
    signupsCount: number;
    paidConversionsCount: number;
    payoutMethod: string;
    payoutAddress: string;
  };
  plans: Array<{
    slug: 'pro' | 'vip';
    name: string;
    monthlyUsd: number;
    annualUsd: number;
  }>;
  milestones: Array<{
    paidCount: number;
    freeDays: number;
    label: string;
    unlocked: boolean;
  }>;
  nextMilestone: {
    paidCount: number;
    freeDays: number;
    label: string;
    unlocked: boolean;
  } | null;
  referredMembers: Array<{
    id: number;
    label: string;
    packageSlug: string;
    hasPaidConversion: boolean;
    joinedAt: string;
  }>;
  payoutRequests: Array<{
    id: number;
    amountUsd: number;
    payoutMethod: string;
    payoutAddress: string;
    note: string;
    status: string;
    txReference: string;
    adminNote: string;
    processedAt: string | null;
    createdAt: string;
  }>;
  ledger: Array<{
    id: number;
    entryType: string;
    amountUsd: number;
    pendingAfterUsd: number;
    availableAfterUsd: number;
    reservedAfterUsd: number;
    referenceType: string;
    referenceId: string;
    status: string;
    note: string;
    createdAt: string;
  }>;
}

export interface SubscriberAffiliateDashboardProps {
  onAccessRefresh?: () => Promise<void> | void;
  onFeedback?: (fb: { type: 'ok' | 'err'; text: string }) => void;
}

const PENDING_REF_STORAGE_KEY = 'qubrix_pending_referral_code_v1';

const fmtUsd = (n: number) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_CLS: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  under_review: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  approved: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  paid: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  rejected: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  posted: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/25',
};

const ENTRY_LABEL: Record<string, string> = {
  commission_pending: 'Pending Commission',
  commission_approved: 'Commission Approved',
  commission_rejected: 'Commission Declined',
  payout_hold: 'Payout Hold',
  payout_release: 'Payout Released',
  payout_paid: 'Payout Settled',
  subscription_credit: 'Subscription Credit',
  admin_adjustment: 'Adjustment',
  reward_days: 'Milestone Free Days',
};

export const SubscriberAffiliateDashboard: React.FC<SubscriberAffiliateDashboardProps> = ({
  onAccessRefresh,
  onFeedback,
}) => {
  const { user, getToken } = useAuth();
  const [data, setData] = useState<AffiliateDashboardDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [localMsg, setLocalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [copiedRef, setCopiedRef] = useState(false);
  const [refCodeInput, setRefCodeInput] = useState('');
  const [refApplying, setRefApplying] = useState(false);

  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'usdc' | 'bank' | 'wise' | 'bkash' | 'nagad'>('usdc');
  const [payoutAddress, setPayoutAddress] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [payoutBusy, setPayoutBusy] = useState(false);

  const [redeemPkg, setRedeemPkg] = useState<'pro' | 'vip'>('pro');
  const [redeemCycle, setRedeemCycle] = useState<'monthly' | 'annual'>('monthly');
  const [redeemBusy, setRedeemBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<'referrals' | 'payouts' | 'ledger'>('referrals');

  const notify = useCallback(
    (type: 'ok' | 'err', text: string) => {
      setLocalMsg({ type, text });
      onFeedback?.({ type, text });
    },
    [onFeedback]
  );

  const loadDashboard = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/affiliate/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Could not load affiliate dashboard.');
      }
      const json = (await res.json()) as AffiliateDashboardDto;
      setData(json);
      if (json.wallet.payoutAddress) {
        setPayoutAddress((prev) => prev || json.wallet.payoutAddress);
      }
      if (
        json.wallet.payoutMethod &&
        ['usdc', 'bank', 'wise', 'bkash', 'nagad'].includes(json.wallet.payoutMethod)
      ) {
        setPayoutMethod(json.wallet.payoutMethod as typeof payoutMethod);
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to load affiliate data.');
    } finally {
      setLoading(false);
    }
  }, [user, getToken, notify]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PENDING_REF_STORAGE_KEY);
      if (saved && saved.trim()) {
        setRefCodeInput(saved.trim().toUpperCase());
      }
    } catch {
      // ignore storage issues
    }
  }, []);

  const shareUrl =
    data?.referralCode && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${data.referralCode}`
      : '';

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refCodeInput.trim()) return;
    setRefApplying(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/referrals/apply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: refCodeInput.trim().toUpperCase() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not claim referral code.');
      try {
        localStorage.removeItem(PENDING_REF_STORAGE_KEY);
      } catch {
        // ignore
      }
      setRefCodeInput('');
      notify(
        'ok',
        `Partner code claimed! +${Number(json.bonusDaysGranted ?? data?.config.refereeBonusDays ?? 7)} bonus Pro days activated.`
      );
      await loadDashboard();
      await onAccessRefresh?.();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Referral code failed.');
    } finally {
      setRefApplying(false);
    }
  };

  const handlePayoutRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setPayoutBusy(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/affiliate/payout-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amountUsd: Number(payoutAmount),
          payoutMethod,
          payoutAddress: payoutAddress.trim(),
          note: payoutNote.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Payout request failed.');
      setPayoutAmount('');
      setPayoutNote('');
      if (json.dashboard) setData(json.dashboard);
      else await loadDashboard();
      notify('ok', `Payout request submitted and reserved for admin review.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not submit payout request.');
    } finally {
      setPayoutBusy(false);
    }
  };

  const handleRedeemSubscription = async () => {
    if (!data) return;
    setRedeemBusy(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/affiliate/redeem-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          packageSlug: redeemPkg,
          billingCycle: redeemCycle,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not apply wallet balance.');
      if (json.dashboard) setData(json.dashboard);
      else await loadDashboard();
      await onAccessRefresh?.();
      notify(
        'ok',
        `Applied ${fmtUsd(json.amountUsd)} from your affiliate wallet to ${String(json.packageSlug || redeemPkg).toUpperCase()} (${redeemCycle}).`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Redemption failed.');
    } finally {
      setRedeemBusy(false);
    }
  };

  const selectedPlan = data?.plans.find((p) => p.slug === redeemPkg);
  const selectedPlanCost =
    redeemCycle === 'annual' ? selectedPlan?.annualUsd ?? 0 : selectedPlan?.monthlyUsd ?? 0;
  const canAffordSelected =
    Boolean(data?.config.allowWalletToSubscription) &&
    selectedPlanCost > 0 &&
    (data?.wallet.availableUsd ?? 0) >= selectedPlanCost;

  const shareText = encodeURIComponent(
    `Join me on Qubrix for institutional crypto signals, Shariah screening & market analytics — claim bonus Pro days with my partner link: ${shareUrl}`
  );

  const progressPct = (() => {
    if (!data?.nextMilestone) return 100;
    const paid = data.wallet.paidConversionsCount;
    return Math.max(0, Math.min(100, Math.round((paid / Math.max(1, data.nextMilestone.paidCount)) * 100)));
  })();

  return (
    <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-white/[0.07] pb-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Gift className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            Subscriber Affiliate Program
            {data && !data.config.isEnabled && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded border bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30">
                Paused
              </span>
            )}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            Earn{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {data ? `${data.config.commissionPctPro}%` : '—'} on Pro
            </strong>{' '}
            and{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {data ? `${data.config.commissionPctVip}%` : '—'} on VIP
            </strong>
            {data?.config.recurringEnabled ? ' recurring cash commissions' : ' on first paid orders'}, plus{' '}
            {data?.config.referrerBonusDays ?? 14} bonus Pro days per invitee ({data?.config.refereeBonusDays ?? 7}d for your invitee).
            Approved earnings can be withdrawn or applied directly to your subscription.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {localMsg && (
        <div
          className={`px-3.5 py-2.5 rounded-lg text-xs border flex items-center justify-between gap-2 ${
            localMsg.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{localMsg.text}</span>
          <button
            type="button"
            onClick={() => setLocalMsg(null)}
            className="text-[11px] opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {[
          { label: 'Link Clicks', value: data ? String(data.wallet.linkClicks) : '—', cls: '' },
          { label: 'Signups', value: data ? String(data.wallet.signupsCount) : '—', cls: '' },
          { label: 'Paid Converts', value: data ? String(data.wallet.paidConversionsCount) : '—', cls: 'text-sky-600 dark:text-sky-300' },
          { label: 'Pending Comm.', value: data ? fmtUsd(data.wallet.pendingCommissionUsd) : '—', cls: 'text-amber-600 dark:text-amber-300' },
          { label: 'Available Bal.', value: data ? fmtUsd(data.wallet.availableUsd) : '—', cls: 'text-emerald-600 dark:text-emerald-300' },
          { label: 'Reserved Hold', value: data ? fmtUsd(data.wallet.reservedHoldUsd) : '—', cls: 'text-slate-600 dark:text-slate-300' },
          { label: 'Paid Out', value: data ? fmtUsd(data.wallet.lifetimePaidUsd) : '—', cls: 'text-cyan-600 dark:text-cyan-300' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]"
          >
            <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {kpi.label}
            </div>
            <div className={`text-sm sm:text-base font-bold font-mono tabular-nums mt-0.5 ${kpi.cls || 'text-slate-900 dark:text-slate-100'}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Share Link + Claim Partner Code */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5 text-sky-500" />
              Your Personal Affiliate Link
            </span>
            {data?.referralCode && (
              <span className="font-mono font-bold text-sky-600 dark:text-sky-300">
                {data.referralCode}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl || 'Loading partner link...'}
              aria-label="Your affiliate link"
              className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-200 dark:border-white/[0.1] font-mono text-xs text-slate-700 dark:text-slate-200"
            />
            <button
              type="button"
              disabled={!shareUrl}
              onClick={() => {
                navigator.clipboard?.writeText(shareUrl).catch(() => {});
                setCopiedRef(true);
                setTimeout(() => setCopiedRef(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/15 border border-sky-400/35 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
            >
              {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedRef ? 'Copied' : 'Copy'}
            </button>
          </div>
          {shareUrl && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-500">Quick share:</span>
              <a
                href={`https://twitter.com/intent/tweet?text=${shareText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                X / Twitter
              </a>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${shareText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                Telegram
              </a>
              <a
                href={`https://wa.me/?text=${shareText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                WhatsApp
              </a>
              <span className="ml-auto font-mono text-emerald-600 dark:text-emerald-300">
                Bonus Days: +{data?.referralBonusDays ?? 0}d
              </span>
            </div>
          )}
        </div>

        <form
          onSubmit={handleApplyReferral}
          className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-3"
        >
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            {data?.referredByUserId
              ? 'Partner Referral Bonus Claimed'
              : `Have a Partner Code? Claim +${data?.config.refereeBonusDays ?? 7}d Pro Bonus`}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              disabled={Boolean(data?.referredByUserId) || refApplying}
              value={refCodeInput}
              onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
              placeholder={
                data?.referredByUserId
                  ? 'Partner code already linked to your account'
                  : 'Enter code (e.g. QB-REF-XXXXXX)'
              }
              aria-label="Claim referral code"
              className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] font-mono text-xs uppercase text-slate-900 dark:text-slate-100 disabled:opacity-55"
            />
            <button
              type="submit"
              disabled={Boolean(data?.referredByUserId) || refApplying || !refCodeInput.trim()}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {refApplying ? 'Claiming...' : `Claim +${data?.config.refereeBonusDays ?? 7}d`}
            </button>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Self-referrals are blocked automatically. Referral sales attributed for {data?.config.attributionDays ?? 30} days.
          </div>
        </form>
      </div>

      {/* Milestone Progress */}
      {data && data.milestones.length > 0 && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amber-500" />
              Milestone Free-Day Rewards
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {data.nextMilestone
                ? `${data.wallet.paidConversionsCount} / ${data.nextMilestone.paidCount} paid referrals to unlock +${data.nextMilestone.freeDays} free days`
                : 'All configured milestone tiers unlocked!'}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {data.milestones.map((m) => (
              <div
                key={m.paidCount}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                  m.unlocked
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-[#0B1019] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400'
                }`}
              >
                {m.unlocked ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3 opacity-60" />}
                <span>{m.label}</span>
                <span className="font-mono font-semibold">+{m.freeDays}d</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Action Row: Redeem for Subscription + Request Payout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Use Balance for Subscription */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
              Use Balance for Subscription
            </h4>
            <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-300">
              Avail: {data ? fmtUsd(data.wallet.availableUsd) : '—'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Instantly extend your Pro or VIP plan using your approved affiliate wallet balance (priced from live plans).
          </p>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Target plan"
              value={redeemPkg}
              onChange={(e) => setRedeemPkg(e.target.value === 'vip' ? 'vip' : 'pro')}
              className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
            >
              {(data?.plans || [
                { slug: 'pro', name: 'Pro Trader', monthlyUsd: 0, annualUsd: 0 },
                { slug: 'vip', name: 'VIP Desk', monthlyUsd: 0, annualUsd: 0 },
              ]).map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Billing cycle"
              value={redeemCycle}
              onChange={(e) => setRedeemCycle(e.target.value === 'annual' ? 'annual' : 'monthly')}
              className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="monthly">Monthly (+30 days)</option>
              <option value="annual">Annual (+365 days)</option>
            </select>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-200 dark:border-white/[0.07]">
            <span className="text-slate-500">Live plan cost:</span>
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {selectedPlanCost > 0 ? fmtUsd(selectedPlanCost) : '—'}
            </span>
          </div>
          <button
            type="button"
            disabled={!canAffordSelected || redeemBusy}
            onClick={handleRedeemSubscription}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold disabled:opacity-45 transition"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            {redeemBusy
              ? 'Applying...'
              : !data?.config.allowWalletToSubscription
              ? 'Redemption Paused by Admin'
              : canAffordSelected
              ? `Pay ${fmtUsd(selectedPlanCost)} from Wallet`
              : `Need ${fmtUsd(Math.max(0, selectedPlanCost - (data?.wallet.availableUsd ?? 0)))} More Approved Balance`}
          </button>
        </div>

        {/* Request Payout */}
        <form
          onSubmit={handlePayoutRequest}
          className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-emerald-500" />
              Request Cash Payout
            </h4>
            <span className="text-[11px] font-mono text-slate-500">
              Min: {data ? fmtUsd(data.config.minPayoutUsd) : '—'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min={data?.config.minPayoutUsd ?? 1}
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              placeholder={`Amount (min $${data?.config.minPayoutUsd ?? 25})`}
              aria-label="Payout amount USD"
              required
              className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-slate-100"
            />
            <select
              aria-label="Payout method"
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value as typeof payoutMethod)}
              className="px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="usdc">USDC (Wallet)</option>
              <option value="wise">Wise</option>
              <option value="bank">Bank Transfer</option>
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
            </select>
          </div>
          <input
            type="text"
            value={payoutAddress}
            onChange={(e) => setPayoutAddress(e.target.value)}
            placeholder="Wallet address, Wise email, bank IBAN, or bKash/Nagad number"
            aria-label="Payout destination address"
            required
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={payoutNote}
            onChange={(e) => setPayoutNote(e.target.value)}
            placeholder="Optional note / network (e.g. Base, Arbitrum, TRC20)"
            aria-label="Payout note"
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={
              payoutBusy ||
              !data?.config.isEnabled ||
              (data?.wallet.availableUsd ?? 0) < (data?.config.minPayoutUsd ?? 25)
            }
            className="w-full px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-45 transition"
          >
            {payoutBusy ? 'Submitting...' : 'Submit Payout Request'}
          </button>
        </form>
      </div>

      {/* Tabs: Referrals | Payout History | Wallet Ledger */}
      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] overflow-hidden">
        <div className="flex flex-wrap items-center gap-1 px-3 py-2 bg-slate-50 dark:bg-[#080C14] border-b border-slate-200 dark:border-white/[0.08]">
          {[
            { id: 'referrals', label: `Referred Traders (${data?.referredMembers.length ?? 0})`, icon: Users },
            { id: 'payouts', label: `Payout History (${data?.payoutRequests.length ?? 0})`, icon: Wallet },
            { id: 'ledger', label: `Wallet Ledger (${data?.ledger.length ?? 0})`, icon: Clock },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  active
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-200 border border-sky-400/35'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.05] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'referrals' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.07] text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3.5 font-medium">Trader</th>
                  <th className="py-2 px-3.5 font-medium">Plan</th>
                  <th className="py-2 px-3.5 font-medium">Status</th>
                  <th className="py-2 px-3.5 font-medium text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                {(data?.referredMembers || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No referred traders yet. Share your personal link above to start earning commissions.
                    </td>
                  </tr>
                ) : (
                  (data?.referredMembers || []).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2 px-3.5 font-medium text-slate-800 dark:text-slate-200">{m.label}</td>
                      <td className="py-2 px-3.5 font-mono uppercase">{m.packageSlug}</td>
                      <td className="py-2 px-3.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${
                            m.hasPaidConversion
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
                          }`}
                        >
                          {m.hasPaidConversion ? 'Paid Customer' : 'Signed Up'}
                        </span>
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono text-[11px] text-slate-500">
                        {formatTimestamp(m.joinedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'payouts' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.07] text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3.5 font-medium">ID</th>
                  <th className="py-2 px-3.5 font-medium">Method & Destination</th>
                  <th className="py-2 px-3.5 font-medium text-right">Amount</th>
                  <th className="py-2 px-3.5 font-medium">Status</th>
                  <th className="py-2 px-3.5 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                {(data?.payoutRequests || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No payout requests submitted yet.
                    </td>
                  </tr>
                ) : (
                  (data?.payoutRequests || []).map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-3.5 font-mono">#{p.id}</td>
                      <td className="py-2 px-3.5">
                        <div className="font-semibold uppercase text-[11px]">{p.payoutMethod}</div>
                        <div className="font-mono text-[11px] text-slate-500 truncate max-w-[240px]">
                          {p.payoutAddress}
                        </div>
                        {p.txReference && (
                          <div className="font-mono text-[10px] text-cyan-600 dark:text-cyan-300">
                            Tx: {p.txReference}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono font-semibold tabular-nums">
                        {fmtUsd(p.amountUsd)}
                      </td>
                      <td className="py-2 px-3.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold uppercase ${
                            STATUS_CLS[p.status] || STATUS_CLS.posted
                          }`}
                        >
                          {p.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono text-[11px] text-slate-500">
                        {formatTimestamp(p.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'ledger' && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.07] text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3.5 font-medium">Event</th>
                  <th className="py-2 px-3.5 font-medium">Details</th>
                  <th className="py-2 px-3.5 font-medium text-right">Amount</th>
                  <th className="py-2 px-3.5 font-medium text-right">Available After</th>
                  <th className="py-2 px-3.5 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                {(data?.ledger || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      Your wallet ledger is empty until a referral converts or earns a reward.
                    </td>
                  </tr>
                ) : (
                  (data?.ledger || []).map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 px-3.5 whitespace-nowrap">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {ENTRY_LABEL[l.entryType] || l.entryType}
                        </span>
                        {l.entryType === 'commission_pending' && (
                          <span
                            className={`ml-1.5 inline-block px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase ${
                              STATUS_CLS[l.status] || STATUS_CLS.posted
                            }`}
                          >
                            {l.status}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3.5 text-slate-600 dark:text-slate-300 max-w-[300px]">
                        {l.note}
                      </td>
                      <td
                        className={`py-2 px-3.5 text-right font-mono font-semibold tabular-nums ${
                          l.amountUsd > 0
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : l.amountUsd < 0
                            ? 'text-rose-600 dark:text-rose-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {l.entryType === 'reward_days'
                          ? 'Free Days'
                          : `${l.amountUsd > 0 ? '+' : ''}${fmtUsd(l.amountUsd)}`}
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {fmtUsd(l.availableAfterUsd)}
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {formatTimestamp(l.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
};
