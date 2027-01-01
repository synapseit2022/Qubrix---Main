import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  Gift,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  Ticket,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { CANONICAL_FEATURES, PackageSlug, SubscriptionPackageDto } from '../types/access.ts';
import type { PaymentRailsCatalogDto } from '../types/management.ts';
import { formatTimestamp } from '../utils/format.ts';
import { SubscriberAffiliateDashboard } from './SubscriberAffiliateDashboard.tsx';

interface PackagesViewProps {
  onOpenAdmin?: () => void;
}

interface ReferralSummaryDto {
  referralCode: string;
  referralBonusDays: number;
  referredByUserId: number | null;
  subscriptionExpiresAt: string | null;
  referredMembersCount: number;
  referredMembers: Array<{
    id: number;
    label: string;
    packageSlug: string;
    joinedAt: string;
  }>;
  payments: Array<{
    id: number;
    invoiceNumber?: string;
    packageSlug: string;
    billingCycle: string;
    paymentMethod: string;
    paymentChannel?: string;
    network?: string;
    senderWalletOrPayer?: string;
    proofNote?: string;
    rejectionReason?: string;
    amountUsd: number;
    txOrSessionRef: string;
    status: string;
    grantedUntil: string | null;
    createdAt: string;
  }>;
}

const DEFAULT_PKG_RANK: Record<string, number> = { free: 1, pro: 2, vip: 3 };
function getPackageRank(slug: string, packages: SubscriptionPackageDto[]): number {
  const matched = packages.find((p) => p.slug === slug);
  if (matched && typeof matched.sortOrder === 'number') return matched.sortOrder;
  return DEFAULT_PKG_RANK[slug] ?? 2;
}
const PENDING_REF_STORAGE_KEY = 'qubrix_pending_referral_code_v1';

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
    );
  } catch {
    return false;
  }
}

export const PackagesView: React.FC<PackagesViewProps> = ({ onOpenAdmin }) => {
  const { user, getToken } = useAuth();
  const { session, isAdmin, isAppTester, redeemCoupon, redeemLicenseKey, submitUpgradeRequest, refreshAccess } =
    useAccessControl();

  const [couponInput, setCouponInput] = useState('');
  const [couponSubmitting, setCouponSubmitting] = useState(false);
  const [licenseInput, setLicenseInput] = useState('');
  const [licenseSubmitting, setLicenseSubmitting] = useState(false);
  const [couponHintTier, setCouponHintTier] = useState<PackageSlug | null>(null);
  const couponInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedSlug, setSelectedSlug] = useState<PackageSlug | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Phase 4 + Multi-Rail Crypto & Manual Payment Checkout Modal State
  const [checkoutTarget, setCheckoutTarget] = useState<SubscriptionPackageDto | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [checkoutTab, setCheckoutTab] = useState<'crypto' | 'manual' | 'stripe'>('crypto');
  const [railsCatalog, setRailsCatalog] = useState<PaymentRailsCatalogDto | null>(null);
  const [selectedRailId, setSelectedRailId] = useState<string>('usdc_evm');
  const [usdcTreasury, setUsdcTreasury] = useState<string>('0x742d35Cc6634C0532925a3b844Bc454e4438f44e');
  const [usdcAmountUsd, setUsdcAmountUsd] = useState<number | null>(null);
  const [paymentRefInput, setPaymentRefInput] = useState('');
  const [senderNameOrWallet, setSenderNameOrWallet] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [copiedDest, setCopiedDest] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  // Phase 4: Referral Partner State
  const [referralSummary, setReferralSummary] = useState<ReferralSummaryDto | null>(null);
  const [referralCodeInput, setReferralCodeInput] = useState(() => {
    try {
      return localStorage.getItem(PENDING_REF_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [referralApplying, setReferralApplying] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const loadReferralSummary = useCallback(async () => {
    if (!user) return;
    try {
      const token = await getToken();
      if (!token) return;
      const [res, railsRes] = await Promise.all([
        siteFetch('/api/referrals/me', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        siteFetch('/api/billing/rails', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (res.ok) {
        const json = (await res.json()) as ReferralSummaryDto;
        setReferralSummary(json);
      }
      if (railsRes.ok) {
        const railsJson = (await railsRes.json()) as PaymentRailsCatalogDto;
        setRailsCatalog(railsJson);
      }
    } catch {
      // non-fatal
    }
  }, [user, getToken]);

  useEffect(() => {
    loadReferralSummary();
  }, [loadReferralSummary]);

  if (!session) {
    return (
      <div className="p-8 rounded-xl qb-panel text-center text-xs text-slate-500 dark:text-slate-400">
        Loading subscription packages...
      </div>
    );
  }

  const packages = session.packages;
  const currentSlug = session.package.slug;
  const pendingReq = session.upgradeRequests.find((r) => r.status === 'pending');
  const couponHistory = session.couponRedemptions || [];
  const expiresAt = referralSummary?.subscriptionExpiresAt || session.user.subscriptionExpiresAt;

  const focusCouponBarForTier = (slug: PackageSlug) => {
    setCouponHintTier(slug);
    setFeedback(null);
    couponInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      couponInputRef.current?.focus();
    }, 180);
  };

  const cryptoGatewayEnabled =
    railsCatalog?.switches?.cryptoEnabled !== false && (railsCatalog?.cryptoRails?.length ?? 0) > 0;
  const manualGatewayEnabled =
    railsCatalog?.switches?.manualEnabled !== false &&
    ((railsCatalog?.manualRails?.length ?? 0) > 0 || (railsCatalog?.manualLinks?.length ?? 0) > 0);
  const stripeGatewayEnabled =
    (railsCatalog?.switches?.stripeEnabled !== false && Boolean(railsCatalog?.stripeEnabled)) ||
    (railsCatalog?.switches?.automaticLinksEnabled !== false &&
      (railsCatalog?.automaticLinks?.length ?? 0) > 0);

  const openSelfServeCheckout = async (pkg: SubscriptionPackageDto) => {
    setCheckoutTarget(pkg);
    setPaymentRefInput('');
    setSenderNameOrWallet('');
    setProofNote('');
    const initialTab: 'crypto' | 'manual' | 'stripe' = cryptoGatewayEnabled
      ? 'crypto'
      : manualGatewayEnabled
      ? 'manual'
      : 'stripe';
    setCheckoutTab(initialTab);
    setSelectedRailId(
      initialTab === 'crypto'
        ? railsCatalog?.cryptoRails?.[0]?.id || 'usdc_evm'
        : railsCatalog?.manualRails?.[0]?.id || 'bank_wire'
    );
    setFeedback(null);
    const parsedMonthly = Number(String(pkg.priceLabel || '').replace(/,/g, '').replace(/[^0-9.]/g, ''));
    const parsedAnnual = Number(String(pkg.annualPriceLabel || '').replace(/,/g, '').replace(/[^0-9.]/g, ''));
    if (billingCycle === 'annual' && Number.isFinite(parsedAnnual) && parsedAnnual > 0) {
      setUsdcAmountUsd(parsedAnnual);
    } else if (billingCycle === 'annual' && Number.isFinite(parsedMonthly) && parsedMonthly > 0) {
      setUsdcAmountUsd(parsedMonthly * 10);
    } else if (Number.isFinite(parsedMonthly) && parsedMonthly > 0) {
      setUsdcAmountUsd(parsedMonthly);
    }
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          targetPackageSlug: pkg.slug,
          billingCycle,
          provider: 'usdc',
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.treasuryAddress) setUsdcTreasury(json.treasuryAddress);
        if (typeof json.amountUsd === 'number') setUsdcAmountUsd(json.amountUsd);
      }
    } catch {
      // ignore quote preload failure
    }
  };

  const activeRailList =
    checkoutTab === 'crypto'
      ? cryptoGatewayEnabled
        ? railsCatalog?.cryptoRails ?? []
        : []
      : checkoutTab === 'manual'
      ? railsCatalog?.switches?.manualEnabled !== false
        ? railsCatalog?.manualRails ?? []
        : []
      : [];

  const activeRail =
    activeRailList.find((r) => r.id === selectedRailId) || activeRailList[0] || null;

  const computedDueUsd =
    usdcAmountUsd != null
      ? billingCycle === 'annual'
        ? usdcAmountUsd * 10
        : usdcAmountUsd
      : checkoutTarget?.slug === 'vip'
      ? billingCycle === 'annual'
        ? 990
        : 99
      : billingCycle === 'annual'
      ? 290
      : 29;

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutTarget) return;
    setCheckoutBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required to complete checkout.');

      const provider =
        checkoutTab === 'stripe'
          ? 'stripe'
          : checkoutTab === 'manual'
          ? 'manual_transfer'
          : selectedRailId === 'usdc_evm'
          ? 'usdc'
          : 'crypto_manual';

      const payload: Record<string, unknown> = {
        targetPackageSlug: checkoutTarget.slug,
        billingCycle,
        provider,
        railId: activeRail?.id || selectedRailId,
        senderNameOrWallet: senderNameOrWallet.trim(),
        proofNote: proofNote.trim(),
      };
      if (checkoutTab === 'crypto') {
        payload.txHash = paymentRefInput.trim();
      } else if (checkoutTab === 'manual') {
        payload.referenceCode = paymentRefInput.trim();
      }

      const res = await siteFetch('/api/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Checkout failed (${res.status})`);
      }
      if (json.mode === 'stripe_redirect' && json.checkoutUrl) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      if (json.treasuryAddress) setUsdcTreasury(json.treasuryAddress);
      if (typeof json.amountUsd === 'number') setUsdcAmountUsd(json.amountUsd);
      setFeedback({
        type: 'ok',
        text: json.message || 'Payment reference logged for verification and tier activation.',
      });
      setCheckoutTarget(null);
      setPaymentRefInput('');
      setSenderNameOrWallet('');
      setProofNote('');
      await Promise.all([refreshAccess(), loadReferralSummary()]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to process checkout.',
      });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleRedeemCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setFeedback({ type: 'err', text: 'Please enter an access coupon code.' });
      return;
    }
    setCouponSubmitting(true);
    setFeedback(null);
    const res = await redeemCoupon(code);
    setCouponSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Could not redeem coupon code.' });
      return;
    }
    setCouponInput('');
    setCouponHintTier(null);
    setFeedback({
      type: 'ok',
      text: res.message || `Coupon ${code} activated on your account.`,
    });
  };

  const handleRequestUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await submitUpgradeRequest(selectedSlug, note.trim());
    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Could not submit request.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `Upgrade request for ${selectedSlug.toUpperCase()} sent to the Administrator.`,
    });
    setSelectedSlug(null);
    setNote('');
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = referralCodeInput.trim().toUpperCase();
    if (!code) return;
    setReferralApplying(true);
    setFeedback(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sign in required.');
      const res = await siteFetch('/api/referrals/apply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Unable to claim referral code.');
      }
      try {
        localStorage.removeItem(PENDING_REF_STORAGE_KEY);
      } catch {
        // ignore
      }
      if (json.summary) setReferralSummary(json.summary);
      await refreshAccess();
      setFeedback({
        type: 'ok',
        text: `Referral code ${code} claimed! +${json.bonusDaysGranted ?? 7} days Pro bonus unlocked on your account.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to apply referral code.',
      });
    } finally {
      setReferralApplying(false);
    }
  };

  const referralShareUrl =
    typeof window !== 'undefined' && referralSummary?.referralCode
      ? `${window.location.origin}/?ref=${encodeURIComponent(referralSummary.referralCode)}`
      : '';

  const renderTierActionArea = (pkg: SubscriptionPackageDto, isCurrent: boolean) => {
    const isRecommended = pkg.slug === 'pro';
    const isHigherThanCurrent =
      getPackageRank(pkg.slug, packages) > getPackageRank(currentSlug, packages);

    if (isAdmin) {
      return (
        <div className="py-2.5 px-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-emerald-500/25 text-xs font-mono text-emerald-700 dark:text-emerald-300 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Admin Bypass Active (Full Access)
        </div>
      );
    }

    if (isAppTester) {
      return (
        <div className="py-2.5 px-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-indigo-400/35 text-xs font-mono text-indigo-700 dark:text-indigo-300 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          AppTester Role Active (All Non-Admin Modules)
        </div>
      );
    }

    if (isCurrent) {
      return (
        <div className="w-full py-2.5 px-4 rounded-lg bg-sky-50 dark:bg-[#080C14] border border-sky-400/35 text-center text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center justify-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Current Active Plan
        </div>
      );
    }

    if (!pkg.isActive) {
      return (
        <div className="w-full py-2.5 px-4 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-center text-xs text-slate-500">
          Temporarily Unavailable
        </div>
      );
    }

    if (pkg.slug === 'free' && !isHigherThanCurrent) {
      return (
        <div className="w-full py-2.5 px-4 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-center text-xs text-slate-500 dark:text-slate-400">
          Included in Your Higher Tier
        </div>
      );
    }

    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => openSelfServeCheckout(pkg)}
          className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            isRecommended
              ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 shadow-lg shadow-sky-500/20'
              : pkg.slug === 'vip'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:from-amber-400 hover:to-orange-400 font-bold'
              : 'bg-slate-900 dark:bg-white/[0.08] text-white dark:text-slate-100 hover:bg-slate-800 dark:hover:bg-white/[0.14]'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5 shrink-0" />
          <span>Instant Upgrade ({pkg.name})</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => focusCouponBarForTier(pkg.slug)}
            className="py-2 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#080C14] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.05] text-[11px] font-medium transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Ticket className="w-3 h-3 shrink-0" />
            Coupon Code
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedSlug(pkg.slug);
              setFeedback(null);
            }}
            className="py-2 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#080C14] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.05] text-[11px] font-medium transition-colors whitespace-nowrap"
          >
            Admin Approval
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Account Membership</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">{session.user.email}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-600 dark:text-emerald-300 font-medium">
              Instant Checkout, Coupon &amp; Referral Activation
            </span>
          </div>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Layers className="w-5 h-5 text-sky-500 dark:text-sky-400" />
            Subscription Packages, Billing &amp; Partner Program
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            Unlock Pro Trader or VIP Institutional access via Stripe, on-chain USDC settlement, Admin coupon codes, or referral partner rewards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-xs font-mono tabular-nums">
            <div className="text-slate-500 dark:text-slate-400 text-[11px]">Active Package</div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold flex items-center gap-1.5 mt-0.5">
              {isAdmin ? <Crown className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" /> : null}
              <span>
                {isAdmin
                  ? 'Admin Full Access (VIP)'
                  : isAppTester
                  ? 'AppTester (All Features Except Admin)'
                  : session.package.name}
              </span>
            </div>
          </div>

          {expiresAt && !isAdmin && (
            <div className="px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-xs font-mono tabular-nums">
              <div className="text-slate-500 dark:text-slate-400 text-[11px]">Plan Valid Until</div>
              <div className="text-emerald-600 dark:text-emerald-300 font-semibold mt-0.5">
                {new Date(expiresAt).toLocaleDateString()}
              </div>
            </div>
          )}

          <div className="px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-xs font-mono tabular-nums">
            <div className="text-slate-500 dark:text-slate-400 text-[11px]">24H AI Quota</div>
            <div className="text-sky-600 dark:text-sky-300 font-semibold mt-0.5">
              {isAdmin
                ? 'Unlimited'
                : isAppTester
                ? `${session.dailyAiUsed} / ${session.dailyAiLimit} (AppTester)`
                : `${session.dailyAiUsed} / ${session.dailyAiLimit} calls`}
            </div>
          </div>

          {isAdmin && onOpenAdmin && (
            <button
              onClick={onOpenAdmin}
              className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 transition-all whitespace-nowrap shrink-0"
            >
              Manage Coupons &amp; Tiers
            </button>
          )}

          <button
            onClick={() => {
              refreshAccess();
              loadReferralSummary();
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0"
          >
            Sync Plan
          </button>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            onClick={() => setFeedback(null)}
            className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Coupon Code Instant Tier Activation Bar */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel border border-sky-400/35 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-sky-500 dark:text-sky-400" />
              Activate Tier Access with Coupon Code
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {couponHintTier
                ? `Enter your ${couponHintTier.toUpperCase()} coupon code provided by the website administrator to upgrade immediately.`
                : 'Have a Pro or VIP access coupon code from your workspace administrator? Enter it below to unlock features immediately.'}
            </p>
          </div>
          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-300 hover:text-sky-500"
            >
              <Tag className="w-3.5 h-3.5" />
              Create Coupon Codes in Admin →
            </button>
          )}
        </div>

        <form onSubmit={handleRedeemCoupon} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Tag className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={couponInputRef}
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder={
                couponHintTier
                  ? `Enter ${couponHintTier.toUpperCase()} coupon code`
                  : 'Enter coupon code'
              }
              aria-label="Access coupon code"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.14] text-xs font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-sky-400/75"
            />
          </div>
          <button
            type="submit"
            disabled={couponSubmitting || isAdmin}
            title={isAdmin ? 'Admin accounts already have full VIP access' : 'Redeem coupon code'}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-4 h-4" />
            {couponSubmitting ? 'Activating...' : 'Apply Coupon Code'}
          </button>
        </form>

        {/* Agency License Key Activation Divider */}
        <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] space-y-2.5">
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
              Activate Agency Partner License Key
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Purchased a license key from an authorized marketing agency or reseller? Redeem it here for instant tier access.
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!licenseInput.trim()) return;
              setLicenseSubmitting(true);
              setFeedback(null);
              const res = await redeemLicenseKey(licenseInput);
              setLicenseSubmitting(false);
              if (res.ok) {
                setLicenseInput('');
                setFeedback({ type: 'ok', text: res.message || 'License key activated!' });
                await loadReferralSummary();
              } else {
                setFeedback({ type: 'err', text: res.error || 'Failed to activate license key.' });
              }
            }}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
          >
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={licenseInput}
                onChange={(e) => setLicenseInput(e.target.value.toUpperCase())}
                placeholder="Enter agency license key"
                aria-label="Agency license key"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.14] text-xs font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-emerald-400/75"
              />
            </div>
            <button
              type="submit"
              disabled={licenseSubmitting || isAdmin}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              {licenseSubmitting ? 'Redeeming...' : 'Activate License Key'}
            </button>
          </form>
        </div>
      </section>

      {/* Tier Cards */}
      <div
        className={`grid grid-cols-1 gap-5 items-stretch ${
          packages.length >= 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-3'
        }`}
      >
        {packages.map((pkg) => {
          const isCurrent = !isAdmin && !isAppTester && currentSlug === pkg.slug;
          const enabledCount = CANONICAL_FEATURES.filter((f) => pkg.features[f.key]).length;
          const isVip = pkg.slug === 'vip';
          const isPro = pkg.slug === 'pro';
          const isRecommended = isPro;

          return (
            <article
              key={pkg.slug}
              className={`relative p-6 rounded-xl flex flex-col justify-between gap-6 border transition-colors ${
                isRecommended
                  ? 'bg-sky-50/70 dark:bg-[#0C1628] border-sky-400/60 shadow-xl shadow-sky-900/10 dark:shadow-sky-950/35'
                  : isVip
                  ? 'bg-amber-50/50 dark:bg-[#0B111E] border-amber-400/45'
                  : isCurrent
                  ? 'bg-white dark:bg-[#0D1524] border-sky-400/45'
                  : 'qb-panel border-slate-200 dark:border-white/[0.08]'
              }`}
            >
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold tracking-wide ${
                        isRecommended
                          ? 'text-sky-600 dark:text-sky-300'
                          : isVip
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isRecommended
                        ? 'Recommended · Most Popular'
                        : isVip
                        ? 'Institutional Full Suite'
                        : 'Baseline Access'}
                    </span>
                    {isCurrent && (
                      <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                        Active
                      </span>
                    )}
                  </div>

                  <h3 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    {isVip && <Crown className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />}
                    <span>{pkg.name}</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{pkg.targetAudience}</p>
                </div>

                <div className="pb-4 border-b border-slate-200 dark:border-white/[0.07] space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-3xl font-display font-bold text-slate-900 dark:text-slate-50 font-mono tabular-nums">
                      {pkg.priceLabel}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {pkg.slug === 'free' ? 'Free Account' : 'Card · USDC · Coupon'}
                    </span>
                  </div>
                  {(() => {
                    const m = Number(String(pkg.priceLabel || '').replace(/,/g, '').replace(/[^0-9.]/g, ''));
                    const customA = Number(String(pkg.annualPriceLabel || '').replace(/,/g, '').replace(/[^0-9.]/g, ''));
                    if (pkg.slug === 'free' || (m <= 0 && customA <= 0)) {
                      return (
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {pkg.annualPriceLabel?.trim() || '$0 / yr'} · No card required
                        </div>
                      );
                    }
                    const effectiveAnnual = customA > 0 ? customA : m * 10;
                    const displayAnnual =
                      customA > 0 && pkg.annualPriceLabel?.trim()
                        ? pkg.annualPriceLabel.trim()
                        : `$${effectiveAnnual.toLocaleString()}/yr`;
                    const savingsPct =
                      m > 0 ? Math.max(0, Math.round(((m * 12 - effectiveAnnual) / (m * 12)) * 100)) : 0;
                    return (
                      <div className="text-[11px] font-mono tabular-nums text-sky-600 dark:text-sky-300/90">
                        Annual: {displayAnnual}
                        {savingsPct > 0 ? ` · Save ${savingsPct}%` : ''}
                      </div>
                    );
                  })()}
                  <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">{pkg.tagline}</p>
                </div>

                <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-white/[0.07] rounded-lg bg-white/90 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07] text-xs font-mono tabular-nums">
                  <div className="p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">Daily AI Quota</div>
                    <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
                      {pkg.dailyAiLimit} calls / day
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">Terminal Modules</div>
                    <div className="text-sky-600 dark:text-sky-300 font-semibold mt-0.5">
                      {enabledCount} / {CANONICAL_FEATURES.length} unlocked
                    </div>
                  </div>
                </div>

                <ul className="space-y-2">
                  {CANONICAL_FEATURES.map((feat) => {
                    const included = Boolean(pkg.features[feat.key]);
                    return (
                      <li
                        key={feat.key}
                        className={`flex items-center justify-between gap-2 text-xs ${
                          included ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {included ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
                          )}
                          <span className="truncate">{feat.label}</span>
                        </span>
                        <span className="font-mono text-[11px] shrink-0">
                          {included ? 'Included' : 'Locked'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-white/[0.07]">
                {renderTierActionArea(pkg, isCurrent)}
              </div>
            </article>
          );
        })}
      </div>

      {/* Multi-Rail Self-Serve Checkout Modal (Crypto Multi-Chain / Manual Payment / Stripe) */}
      {checkoutTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Subscription Checkout"
          onClick={() => setCheckoutTarget(null)}
        >
          <form
            onSubmit={handleCheckoutSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl qb-panel-elevated border border-slate-200 dark:border-white/[0.12] overflow-hidden shadow-2xl my-6"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                  Upgrade to {checkoutTarget.name} ·{' '}
                  <span className="font-mono text-emerald-600 dark:text-emerald-300 tabular-nums">
                    ${computedDueUsd.toFixed(2)} USD
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Select Monthly or Annual cycle, then pay via Crypto Transfer, Manual Wire/Bank/Wise/Zelle, or Card.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Cycle Selector */}
              <div className="grid grid-cols-2 gap-2">
                {(['monthly', 'annual'] as const).map((cycle) => (
                  <button
                    key={cycle}
                    type="button"
                    onClick={() => setBillingCycle(cycle)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      billingCycle === cycle
                        ? 'border-sky-400/50 bg-sky-500/12 text-slate-900 dark:text-slate-50'
                        : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <div className="text-xs font-semibold capitalize">{cycle} Plan</div>
                    <div className="text-[11px] font-mono text-sky-600 dark:text-sky-300 mt-0.5">
                      {cycle === 'annual' ? '2 Months Free (10× Monthly)' : '30-Day Rolling Access'}
                    </div>
                  </button>
                ))}
              </div>

              {/* 3 Checkout Category Tabs */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!cryptoGatewayEnabled}
                  onClick={() => {
                    if (!cryptoGatewayEnabled) return;
                    setCheckoutTab('crypto');
                    setSelectedRailId(railsCatalog?.cryptoRails?.[0]?.id || 'usdc_evm');
                    setPaymentRefInput('');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-semibold transition-colors ${
                    !cryptoGatewayEnabled
                      ? 'border-white/[0.06] bg-white/[0.02] text-slate-500 opacity-50 cursor-not-allowed'
                      : checkoutTab === 'crypto'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5 shrink-0" />
                  <span>Crypto Transfer{!cryptoGatewayEnabled ? ' (Off)' : ''}</span>
                </button>
                <button
                  type="button"
                  disabled={!manualGatewayEnabled}
                  onClick={() => {
                    if (!manualGatewayEnabled) return;
                    setCheckoutTab('manual');
                    setSelectedRailId(railsCatalog?.manualRails?.[0]?.id || 'bank_wire');
                    setPaymentRefInput('');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-semibold transition-colors ${
                    !manualGatewayEnabled
                      ? 'border-white/[0.06] bg-white/[0.02] text-slate-500 opacity-50 cursor-not-allowed'
                      : checkoutTab === 'manual'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>Manual Payment{!manualGatewayEnabled ? ' (Off)' : ''}</span>
                </button>
                <button
                  type="button"
                  disabled={!stripeGatewayEnabled}
                  onClick={() => {
                    if (!stripeGatewayEnabled) return;
                    setCheckoutTab('stripe');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-semibold transition-colors ${
                    !stripeGatewayEnabled
                      ? 'border-white/[0.06] bg-white/[0.02] text-slate-500 opacity-50 cursor-not-allowed'
                      : checkoutTab === 'stripe'
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span>Card / Links{!stripeGatewayEnabled ? ' (Off)' : ''}</span>
                </button>
              </div>

              {checkoutTab !== 'stripe' ? (
                activeRailList.length === 0 ? (
                  <div className="p-4 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs text-amber-200">
                    This payment category is currently turned off or has no active wallets/accounts configured by workspace Admin. Choose another payment method or redeem a Coupon Code.
                  </div>
                ) : (
                <div className="space-y-3">
                  {/* Rail Selector Buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {activeRailList.map((rail) => (
                      <button
                        key={rail.id}
                        type="button"
                        onClick={() => {
                          setSelectedRailId(rail.id);
                          setPaymentRefInput('');
                        }}
                        className={`p-2 rounded-lg border text-left transition-colors ${
                          (activeRail?.id || '') === rail.id
                            ? 'border-sky-500/50 bg-sky-500/10 text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <div className="text-[11px] font-semibold truncate">{rail.assetOrMethod}</div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {rail.network}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Destination / Account Box */}
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {activeRail?.label || 'Payment Gateway'}
                        </span>
                        {activeRail?.autoVerifySupported && (
                          <span className="ml-2 text-[10px] font-mono text-emerald-600 dark:text-emerald-300">
                            · Auto-Verify Supported
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
                        ${computedDueUsd.toFixed(2)} USD
                      </span>
                    </div>

                    {activeRail?.accountName && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                        <span>
                          Beneficiary: <strong className="text-slate-900 dark:text-slate-100">{activeRail.accountName}</strong>
                        </span>
                        {activeRail.routingOrSwift && (
                          <span className="font-mono">{activeRail.routingOrSwift}</span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <div className="flex-1 p-2 rounded bg-white dark:bg-[#0B1019] border border-slate-200 dark:border-white/[0.08] font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                        {activeRail?.destination || usdcTreasury}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const target = activeRail?.destination || usdcTreasury;
                          navigator.clipboard?.writeText(target).catch(() => {});
                          setCopiedDest(true);
                          setTimeout(() => setCopiedDest(false), 1800);
                        }}
                        className="px-2.5 py-2 rounded border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#0B1019] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                      >
                        {copiedDest ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    {activeRail?.instructions && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {activeRail.instructions}
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          {activeRail?.referenceLabel || 'Transaction Hash / Reference *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={paymentRefInput}
                          onChange={(e) => setPaymentRefInput(e.target.value)}
                          placeholder={activeRail?.referenceHint || 'Enter hash or transfer reference...'}
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.12] font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          {checkoutTab === 'manual'
                            ? 'Sender / Account Holder Name *'
                            : 'Sending Wallet Address (Optional)'}
                        </label>
                        <input
                          type="text"
                          required={checkoutTab === 'manual'}
                          value={senderNameOrWallet}
                          onChange={(e) => setSenderNameOrWallet(e.target.value)}
                          placeholder={
                            checkoutTab === 'manual' ? 'Full name on bank/Wise account' : '0x... or wallet label'
                          }
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Transfer Proof / Memo Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={proofNote}
                        onChange={(e) => setProofNote(e.target.value)}
                        placeholder="Exchange/Bank name, transfer timestamp, or memo for Admin verification..."
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>
                </div>
                )
              ) : (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Hosted Stripe Card Checkout ({railsCatalog?.stripeEnabled ? 'Configured' : 'Requires STRIPE_SECRET_KEY'})
                  </div>
                  <p>
                    Redirects cleanly to Stripe Checkout when configured on the server, automatically returning and unlocking {checkoutTarget.name} upon completion.
                  </p>
                </div>
              )}

              {/* Admin-Configured External Automatic & Manual Payment Links */}
              {((checkoutTab === 'stripe' && (railsCatalog?.automaticLinks?.length || 0) > 0) ||
                (checkoutTab === 'manual' && (railsCatalog?.manualLinks?.length || 0) > 0)) && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    <Link2 className="w-3.5 h-3.5 text-sky-500" />
                    <span>
                      {checkoutTab === 'stripe'
                        ? 'Direct Automatic Payment Links'
                        : 'Direct Manual Payment Links'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(checkoutTab === 'stripe'
                      ? railsCatalog?.automaticLinks || []
                      : railsCatalog?.manualLinks || []
                    )
                      .filter((item) => isSafeHttpsUrl(item.url))
                      .map((item) => (
                        <a
                          key={item.id}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B1019] hover:border-sky-500/40 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {item.label}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                              {item.provider}
                            </div>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        </a>
                      ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckoutTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={checkoutBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
                >
                  {checkoutBusy
                    ? 'Submitting...'
                    : checkoutTab === 'stripe'
                    ? 'Continue to Stripe'
                    : checkoutTab === 'manual'
                    ? 'Submit Manual Payment Proof'
                    : 'Submit Crypto Transaction'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Inline Upgrade Request Composer */}
      {selectedSlug && !isAdmin && (
        <form
          onSubmit={handleRequestUpgrade}
          className="p-5 sm:p-6 rounded-xl qb-panel border-sky-400/35 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Request {selectedSlug.toUpperCase()} Access from Administrator
            </h3>
            <button
              type="button"
              onClick={() => setSelectedSlug(null)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Send a request directly to the Admin queue to receive a coupon or direct tier activation.
          </p>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note to administrator..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Approval Request'}
            </button>
          </div>
        </form>
      )}

      {/* Subscriber Affiliate Program (Commissions, Wallet, Milestones, Payouts & Redemption) */}
      <SubscriberAffiliateDashboard
        onAccessRefresh={async () => {
          await refreshAccess();
          await loadReferralSummary();
        }}
        onFeedback={setFeedback}
      />

      {/* Package Comparison Matrix + Redeemed Coupons + Upgrade History + Billing Records */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Effective Permission &amp; Limit Matrix
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reflects live Admin global switches, package rules, coupon unlocks, and per-user overrides on your account.
            </p>
          </div>
          {pendingReq && (
            <span className="text-xs font-mono text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Pending approval: {pendingReq.requestedPackageSlug.toUpperCase()}
            </span>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3.5 font-medium">Feature / Module</th>
                <th className="py-2.5 px-3.5 font-medium">Your Effective Access</th>
                {packages.map((p) => (
                  <th key={p.slug} className="py-2.5 px-3.5 font-medium font-mono">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
              <tr className="bg-slate-50/70 dark:bg-[#080C14]/60">
                <td className="py-2.5 px-3.5 font-sans font-medium text-slate-800 dark:text-slate-200">
                  Daily Gemini AI Query Allowance
                </td>
                <td className="py-2.5 px-3.5 text-sky-600 dark:text-sky-300 font-semibold">
                  {isAdmin ? 'Unlimited' : `${session.dailyAiLimit} / day`}
                </td>
                {packages.map((p) => (
                  <td key={p.slug} className="py-2.5 px-3.5 text-slate-700 dark:text-slate-200">
                    {p.dailyAiLimit} / day
                  </td>
                ))}
              </tr>
              {CANONICAL_FEATURES.map((feat) => {
                const eff = session.features[feat.key];
                return (
                  <tr
                    key={feat.key}
                    className="even:bg-slate-50/50 dark:even:bg-white/[0.022] hover:bg-sky-400/[0.06] transition-colors duration-150"
                  >
                    <td className="py-2.5 px-3.5 font-sans">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{feat.label}</div>
                      <div className="text-[11px] text-slate-500">{feat.category}</div>
                    </td>
                    <td className="py-2.5 px-3.5">
                      <span
                        className={
                          eff?.enabled
                            ? 'text-emerald-600 dark:text-emerald-300 font-semibold'
                            : 'text-rose-600 dark:text-rose-300'
                        }
                      >
                        {eff?.enabled ? 'Unlocked' : 'Locked'}
                      </span>
                      <span className="text-slate-500 ml-2 text-[11px]">({eff?.source})</span>
                    </td>
                    {packages.map((p) => (
                      <td key={p.slug} className="py-2.5 px-3.5">
                        {p.features[feat.key] ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Included</span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {(couponHistory.length > 0 ||
          session.upgradeRequests.length > 0 ||
          (referralSummary?.payments?.length ?? 0) > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
            {couponHistory.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Redeemed Coupon History
                </h4>
                <div className="divide-y divide-slate-200 dark:divide-white/[0.06] rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] text-xs font-mono tabular-nums">
                  {couponHistory.map((item) => (
                    <div
                      key={item.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-300">{item.code}</span>
                        <span className="text-slate-500 dark:text-slate-400 ml-2">
                          → {item.grantedPackageSlug.toUpperCase()}
                        </span>
                      </div>
                      <span className="text-slate-500 text-[11px]">
                        {formatTimestamp(item.redeemedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {session.upgradeRequests.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Your Recent Approval Requests
                </h4>
                <div className="divide-y divide-slate-200 dark:divide-white/[0.06] rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] text-xs">
                  {session.upgradeRequests.map((req) => (
                    <div
                      key={req.id}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {req.requestedPackageSlug.toUpperCase()}
                        </span>
                        {req.note && <span className="text-slate-500 dark:text-slate-400 ml-2">· {req.note}</span>}
                      </div>
                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span
                          className={
                            req.status === 'approved'
                              ? 'text-emerald-600 dark:text-emerald-300'
                              : req.status === 'declined'
                              ? 'text-rose-600 dark:text-rose-300'
                              : 'text-amber-600 dark:text-amber-300'
                          }
                        >
                          {req.status.toUpperCase()}
                        </span>
                        <span className="text-slate-500">{formatTimestamp(req.createdAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {referralSummary && referralSummary.payments.length > 0 && (
              <div className="space-y-2 lg:col-span-2">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Crypto, Manual Payment &amp; Billing History
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.07] text-slate-500 dark:text-slate-400">
                        <th className="py-2 px-3">Invoice</th>
                        <th className="py-2 px-3">Plan</th>
                        <th className="py-2 px-3">Rail / Network</th>
                        <th className="py-2 px-3">Tx Hash / Ref</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                      {referralSummary.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-semibold text-sky-600 dark:text-sky-300">
                            {p.invoiceNumber || `INV-${p.id}`}
                          </td>
                          <td className="py-2 px-3 uppercase">
                            {p.packageSlug} · {p.billingCycle}
                          </td>
                          <td className="py-2 px-3 font-sans">
                            <div className="text-slate-900 dark:text-slate-100 font-medium">
                              {p.paymentChannel || p.paymentMethod.toUpperCase()}
                            </div>
                            {p.network && (
                              <div className="text-[10px] text-slate-500">{p.network}</div>
                            )}
                          </td>
                          <td className="py-2 px-3 max-w-[180px] truncate" title={p.txOrSessionRef}>
                            <div>{p.txOrSessionRef}</div>
                            {p.senderWalletOrPayer && (
                              <div className="text-[10px] text-slate-500 truncate">
                                From: {p.senderWalletOrPayer}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                            ${p.amountUsd.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 font-sans">
                            <span
                              className={`font-semibold uppercase text-[11px] ${
                                p.status === 'completed'
                                  ? 'text-emerald-600 dark:text-emerald-300'
                                  : p.status === 'pending'
                                  ? 'text-amber-600 dark:text-amber-300'
                                  : 'text-rose-600 dark:text-rose-300'
                              }`}
                            >
                              {p.status === 'failed' ? 'REJECTED' : p.status}
                            </span>
                            {p.rejectionReason && (
                              <div className="text-[10px] text-rose-600 dark:text-rose-300 max-w-[180px]">
                                {p.rejectionReason}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right text-[11px] text-slate-500">
                            {formatTimestamp(p.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
