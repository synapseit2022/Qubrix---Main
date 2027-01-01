import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  Link2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Tag,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type { ConfiguredPaymentLinkDto, SubscriptionPackageDto } from '../types/access.ts';
import type { PaymentRailsCatalogDto, PreloginCheckoutOrderDto } from '../types/management.ts';

interface PreloginCheckoutPanelProps {
  initialPlan?: 'pro' | 'vip';
  initialEmail?: string;
  initialOrderRef?: string;
  initialCheckoutSuccess?: boolean;
  initialPromoCode?: string;
  onProceedToAuth: (opts: {
    email: string;
    couponCode?: string;
    mode: 'signin' | 'signup';
  }) => void;
}

type GatewayCategory = 'crypto' | 'auto' | 'manual';

interface AppliedPromoPreview {
  code: string;
  label: string;
  discountPct: number;
  appliesToPackage: 'all' | 'pro' | 'vip';
  originalAmountUsd: number;
  discountAmountUsd: number;
  finalAmountUsd: number;
}

function isSafeHttpsLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
    );
  } catch {
    return false;
  }
}

function formatUsd(val: number): string {
  return `$${Number(val || 0).toFixed(2)}`;
}

export const PreloginCheckoutPanel: React.FC<PreloginCheckoutPanelProps> = ({
  initialPlan = 'pro',
  initialEmail = '',
  initialOrderRef = '',
  initialCheckoutSuccess = false,
  initialPromoCode = '',
  onProceedToAuth,
}) => {
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [packages, setPackages] = useState<SubscriptionPackageDto[]>([]);
  const [rails, setRails] = useState<PaymentRailsCatalogDto | null>(null);

  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'vip'>(initialPlan);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState(initialEmail);

  // Billing Discount Coupon State
  const [promoInput, setPromoInput] = useState(initialPromoCode);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromoPreview | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  const [gatewayTab, setGatewayTab] = useState<GatewayCategory>('crypto');
  const [selectedCryptoRailId, setSelectedCryptoRailId] = useState('usdc_evm');
  const [selectedManualType, setSelectedManualType] = useState<'link' | 'rail'>('rail');
  const [selectedManualRailId, setSelectedManualRailId] = useState('bank_wire');
  const [selectedManualLinkId, setSelectedManualLinkId] = useState('');
  const [selectedAutoLinkId, setSelectedAutoLinkId] = useState('');

  const [txOrRefInput, setTxOrRefInput] = useState('');
  const [senderOrWallet, setSenderOrWallet] = useState('');
  const [proofNote, setProofNote] = useState('');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [activeOrder, setActiveOrder] = useState<PreloginCheckoutOrderDto | null>(null);
  const [pendingAutoUrl, setPendingAutoUrl] = useState<string | null>(null);
  const [autoReceiptInput, setAutoReceiptInput] = useState('');

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const res = await siteFetch('/api/public/checkout-catalog');
      if (!res.ok) throw new Error('Unable to load checkout catalog.');
      const json = (await res.json()) as {
        packages?: SubscriptionPackageDto[];
        rails?: PaymentRailsCatalogDto;
      };
      if (Array.isArray(json.packages)) setPackages(json.packages);
      if (json.rails) {
        setRails(json.rails);
        if (json.rails.cryptoRails?.length) {
          setSelectedCryptoRailId((prev) =>
            json.rails!.cryptoRails.some((r) => r.id === prev) ? prev : json.rails!.cryptoRails[0].id
          );
        }
        if (json.rails.manualRails?.length) {
          setSelectedManualRailId((prev) =>
            json.rails!.manualRails.some((r) => r.id === prev) ? prev : json.rails!.manualRails[0].id
          );
        }
        if (json.rails.automaticLinks?.length) {
          setSelectedAutoLinkId((prev) =>
            json.rails!.automaticLinks!.some((l) => l.id === prev) ? prev : json.rails!.automaticLinks![0].id
          );
        }
        if (json.rails.manualLinks?.length) {
          setSelectedManualLinkId((prev) =>
            json.rails!.manualLinks!.some((l) => l.id === prev) ? prev : json.rails!.manualLinks![0].id
          );
          setSelectedManualType('link');
        }
        const cryptoAvail =
          json.rails.switches?.cryptoEnabled !== false && json.rails.cryptoRails.length > 0;
        const autoAvail =
          json.rails.switches?.automaticLinksEnabled !== false &&
          ((json.rails.automaticLinks?.length ?? 0) > 0 || Boolean(json.rails.stripeEnabled));
        const manualAvail =
          json.rails.switches?.manualEnabled !== false &&
          (json.rails.manualRails.length > 0 || (json.rails.manualLinks?.length ?? 0) > 0);
        setGatewayTab((prev) => {
          if (prev === 'auto' && autoAvail) return prev;
          if (prev === 'crypto' && cryptoAvail) return prev;
          if (prev === 'manual' && manualAvail) return prev;
          if (autoAvail) return 'auto';
          if (cryptoAvail) return 'crypto';
          if (manualAvail) return 'manual';
          return prev;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load payment gateways.');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const verifyPromoCode = useCallback(
    async (rawCode: string, plan: 'pro' | 'vip', cycle: 'monthly' | 'annual', silent = false) => {
      const normalized = rawCode.trim().toUpperCase().replace(/\s+/g, '-');
      if (!normalized) {
        setAppliedPromo(null);
        setPromoError(null);
        return;
      }
      if (!silent) {
        setPromoLoading(true);
        setPromoError(null);
      }
      try {
        const res = await siteFetch(
          `/api/coupons/preview/${encodeURIComponent(normalized)}?packageSlug=${plan}&billingCycle=${cycle}`
        );
        const json = (await res.json().catch(() => ({}))) as {
          valid?: boolean;
          code?: string;
          label?: string;
          couponType?: 'access' | 'discount';
          discountPct?: number;
          appliesToPackage?: 'all' | 'pro' | 'vip';
          originalAmountUsd?: number;
          discountAmountUsd?: number;
          finalAmountUsd?: number;
          reason?: string;
        };
        if (!res.ok || !json.valid) {
          setAppliedPromo(null);
          setPromoError(json.reason || `Code "${normalized}" is not valid for this plan.`);
          return;
        }
        if (json.couponType !== 'discount' || !json.discountPct) {
          setAppliedPromo(null);
          setPromoError(
            `${json.code || normalized} is a free tier access pass. Redeem it inside Sign In / Create Account instead.`
          );
          return;
        }
        setAppliedPromo({
          code: json.code || normalized,
          label: json.label || `${json.discountPct}% Off Promo`,
          discountPct: json.discountPct,
          appliesToPackage: json.appliesToPackage || 'all',
          originalAmountUsd: Number(json.originalAmountUsd || 0),
          discountAmountUsd: Number(json.discountAmountUsd || 0),
          finalAmountUsd: Number(json.finalAmountUsd || 0),
        });
        setPromoError(null);
        setPromoInput(json.code || normalized);
      } catch {
        setPromoError('Unable to verify coupon right now. Try again shortly.');
      } finally {
        if (!silent) setPromoLoading(false);
      }
    },
    []
  );

  // Re-verify applied promo whenever user switches plan or billing cycle
  useEffect(() => {
    if (appliedPromo?.code) {
      verifyPromoCode(appliedPromo.code, selectedPlan, billingCycle, true);
    }
  }, [selectedPlan, billingCycle]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-apply initialPromoCode if provided via URL query
  useEffect(() => {
    if (initialPromoCode.trim()) {
      verifyPromoCode(initialPromoCode, initialPlan, 'monthly', false);
    }
  }, [initialPromoCode, initialPlan, verifyPromoCode]);

  const checkOrderStatus = useCallback(
    async (orderRefToCheck: string, emailToCheck: string) => {
      if (!orderRefToCheck.trim() || !emailToCheck.trim()) return;
      setStatusLoading(true);
      try {
        const res = await siteFetch(
          `/api/public/checkout/status?orderRef=${encodeURIComponent(orderRefToCheck.trim())}&email=${encodeURIComponent(emailToCheck.trim())}`
        );
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.order) {
          setActiveOrder(json.order as PreloginCheckoutOrderDto);
          if (json.order.status === 'completed') {
            setInfoMsg(
              `Order ${json.order.orderRef} is verified and active. Login details have been sent to ${json.order.buyerEmail}.`
            );
          }
        }
      } catch {
        // non-fatal
      } finally {
        setStatusLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (initialOrderRef && initialEmail) {
      checkOrderStatus(initialOrderRef, initialEmail);
    } else if (initialCheckoutSuccess) {
      setInfoMsg(
        'Checkout completed. Sign in or check your inbox for your Qubrix login details and activation email.'
      );
    }
  }, [initialOrderRef, initialEmail, initialCheckoutSuccess, checkOrderStatus]);

  const planDetails = useMemo(() => {
    const proPkg = packages.find((p) => p.slug === 'pro');
    const vipPkg = packages.find((p) => p.slug === 'vip');
    const parsePrice = (raw: string | undefined, fallback: number) => {
      const n = Number(String(raw || '').replace(/[^0-9.]/g, ''));
      return Number.isFinite(n) && n > 0 ? n : fallback;
    };
    const proMonthly = parsePrice(proPkg?.priceLabel, 49);
    const vipMonthly = parsePrice(vipPkg?.priceLabel, 149);
    return {
      pro: {
        name: proPkg?.name || 'Pro Trader',
        tagline: proPkg?.tagline || 'Bull/Bear Radar, Coin Intelligence & Full Exports',
        monthly: proMonthly,
        annual: proMonthly * 10,
      },
      vip: {
        name: vipPkg?.name || 'VIP Institutional',
        tagline: vipPkg?.tagline || 'Full AI Research Terminal, Backtesting & Priority',
        monthly: vipMonthly,
        annual: vipMonthly * 10,
      },
    };
  }, [packages]);

  const baseListUsd =
    billingCycle === 'annual'
      ? planDetails[selectedPlan].annual
      : planDetails[selectedPlan].monthly;

  const promoDiscountUsd = appliedPromo ? appliedPromo.discountAmountUsd : 0;
  const currentDueUsd = appliedPromo ? appliedPromo.finalAmountUsd : baseListUsd;

  const cryptoGatewayActive =
    rails?.switches?.cryptoEnabled !== false && (rails?.cryptoRails?.length ?? 0) > 0;
  const autoGatewayActive =
    rails?.switches?.automaticLinksEnabled !== false &&
    ((rails?.automaticLinks?.length ?? 0) > 0 || Boolean(rails?.stripeEnabled));
  const manualGatewayActive =
    rails?.switches?.manualEnabled !== false &&
    ((rails?.manualRails?.length ?? 0) > 0 || (rails?.manualLinks?.length ?? 0) > 0);
  const allGatewaysPaused =
    !catalogLoading &&
    Boolean(rails) &&
    !cryptoGatewayActive &&
    !autoGatewayActive &&
    !manualGatewayActive;

  const activeCryptoRail =
    rails?.cryptoRails?.find((r) => r.id === selectedCryptoRailId) || rails?.cryptoRails?.[0] || null;
  const activeManualRail =
    rails?.manualRails?.find((r) => r.id === selectedManualRailId) || rails?.manualRails?.[0] || null;
  const automaticLinks = rails?.automaticLinks ?? [];
  const manualLinks = rails?.manualLinks ?? [];
  const activeAutoLink: ConfiguredPaymentLinkDto | null =
    automaticLinks.find((l) => l.id === selectedAutoLinkId) || automaticLinks[0] || null;
  const activeManualLink: ConfiguredPaymentLinkDto | null =
    manualLinks.find((l) => l.id === selectedManualLinkId) || manualLinks[0] || null;

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleApplyPromo = (e?: React.FormEvent, explicitCode?: string) => {
    if (e) e.preventDefault();
    const target = explicitCode !== undefined ? explicitCode : promoInput;
    verifyPromoCode(target, selectedPlan, billingCycle, false);
  };

  const handleClearPromo = () => {
    setPromoInput('');
    setAppliedPromo(null);
    setPromoError(null);
  };

  const handleSubmitCheckout = async (
    overrideMode?: 'crypto' | 'stripe' | 'auto_link' | 'manual_link' | 'manual_transfer'
  ) => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (!buyerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(buyerEmail.trim())) {
      setErrorMsg('Enter a valid email address to receive your confirmation and login details.');
      return;
    }

    const modeToUse =
      overrideMode ||
      (gatewayTab === 'crypto'
        ? 'crypto'
        : gatewayTab === 'auto'
        ? activeAutoLink
          ? 'auto_link'
          : 'stripe'
        : selectedManualType === 'link' && activeManualLink
        ? 'manual_link'
        : 'manual_transfer');

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        buyerEmail: buyerEmail.trim(),
        buyerName: buyerName.trim(),
        packageSlug: selectedPlan,
        billingCycle,
        mode: modeToUse,
        senderNameOrWallet: senderOrWallet.trim() || buyerName.trim(),
        proofNote: proofNote.trim(),
        ...(appliedPromo?.code ? { couponCode: appliedPromo.code } : {}),
      };

      if (modeToUse === 'crypto') {
        payload.railId = activeCryptoRail?.id || selectedCryptoRailId;
        payload.txHash = txOrRefInput.trim();
      } else if (modeToUse === 'manual_link') {
        payload.linkId = activeManualLink?.id;
        payload.referenceCode = txOrRefInput.trim();
      } else if (modeToUse === 'manual_transfer') {
        payload.railId = activeManualRail?.id || selectedManualRailId;
        payload.referenceCode = txOrRefInput.trim();
      } else if (modeToUse === 'auto_link') {
        payload.linkId = activeAutoLink?.id;
      }

      const res = await siteFetch('/api/public/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Checkout request failed (${res.status}).`);
      }

      if (json.order) {
        setActiveOrder(json.order as PreloginCheckoutOrderDto);
      }
      if (json.mode === 'stripe_redirect' && json.checkoutUrl && isSafeHttpsLink(json.checkoutUrl)) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      if (json.mode === 'auto_link_redirect' && json.checkoutUrl && isSafeHttpsLink(json.checkoutUrl)) {
        setPendingAutoUrl(json.checkoutUrl);
        setInfoMsg(
          json.message ||
            'Payment link prepared. Complete checkout in the new tab, then return here or watch your email.'
        );
        return;
      }

      setInfoMsg(json.message || 'Payment processed cleanly.');
      setTxOrRefInput('');
      setProofNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAutoLinkRef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await siteFetch('/api/public/checkout/auto-link/submit-ref', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderRef: activeOrder.orderRef,
          buyerEmail: activeOrder.buyerEmail,
          referenceCode: autoReceiptInput.trim(),
          payerName: buyerName.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || 'Failed to submit receipt reference.');
      }
      if (json.order) setActiveOrder(json.order as PreloginCheckoutOrderDto);
      setInfoMsg(json.message || 'Payment receipt recorded and confirmation email sent.');
      setAutoReceiptInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record receipt.');
    } finally {
      setBusy(false);
    }
  };

  // Order Confirmation / Receipt Screen
  if (activeOrder) {
    const isDone = activeOrder.status === 'completed';
    const isRejected = activeOrder.status === 'rejected';
    const hasSavings = Number(activeOrder.discountAmountUsd || 0) > 0;
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="space-y-4"
      >
        <div
          className={`p-5 rounded-xl border space-y-4 ${
            isDone
              ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
              : isRejected
              ? 'border-rose-500/35 bg-rose-500/[0.06]'
              : 'border-white/[0.1] bg-[#090F1A]'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium">
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Mail className="w-4 h-4 text-sky-400 shrink-0" />
                )}
                <span className={isDone ? 'text-emerald-300' : isRejected ? 'text-rose-300' : 'text-sky-300'}>
                  {isDone
                    ? 'Package activated & login details sent'
                    : isRejected
                    ? 'Payment verification declined'
                    : activeOrder.paymentMode === 'auto_link' && !activeOrder.txOrSessionRef
                    ? 'Awaiting payment completion'
                    : 'Confirmation email sent · pending review'}
                </span>
              </div>
              <div className="text-base font-display font-bold text-slate-50">
                Order {activeOrder.orderRef}
              </div>
              <div className="text-xs text-slate-400">
                {activeOrder.packageSlug.toUpperCase()} Plan · {activeOrder.billingCycle === 'annual' ? 'Annual' : 'Monthly'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-lg font-mono font-bold text-slate-50 tabular-nums">
                {formatUsd(activeOrder.amountUsd)}
              </div>
              {hasSavings && (
                <div className="text-[11px] font-mono text-emerald-300 tabular-nums">
                  Saved {formatUsd(activeOrder.discountAmountUsd || 0)} ({activeOrder.discountPct}% off)
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/[0.08] text-xs">
            <div>
              <div className="text-[11px] text-slate-400">Buyer Email</div>
              <div className="font-mono text-slate-100 truncate mt-0.5">{activeOrder.buyerEmail}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Payment Channel</div>
              <div className="text-slate-100 truncate mt-0.5">{activeOrder.paymentChannel}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Email Dispatch</div>
              <div className="text-emerald-300 mt-0.5">
                {activeOrder.emailDispatchStatus === 'login_details_sent'
                  ? 'Login details & pass emailed'
                  : activeOrder.emailDispatchStatus === 'confirmation_sent'
                  ? 'Manual confirmation emailed'
                  : activeOrder.emailDispatchStatus === 'smtp_unconfigured'
                  ? 'Saved (email pending setup)'
                  : 'Queued'}
              </div>
            </div>
            {hasSavings && (
              <div>
                <div className="text-[11px] text-slate-400">Promo Code Applied</div>
                <div className="font-mono text-emerald-300 mt-0.5">
                  {activeOrder.couponCode} (list {formatUsd(activeOrder.originalAmountUsd || 0)})
                </div>
              </div>
            )}
            {activeOrder.issuedCouponCode && (
              <div className="sm:col-span-2 pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-slate-400">Activation Pass</div>
                  <div className="font-mono font-semibold text-amber-300 mt-0.5">
                    {activeOrder.issuedCouponCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('coupon', activeOrder.issuedCouponCode)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.08]"
                >
                  {copiedKey === 'coupon' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'coupon' ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>

          {activeOrder.emailDispatchNote && (
            <p className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-white/[0.06]">
              {activeOrder.emailDispatchNote}
            </p>
          )}
        </div>

        {!isDone && pendingAutoUrl && (
          <div className="p-4 rounded-xl bg-[#090F1A] border border-white/[0.09] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-semibold text-slate-100">
                1. Complete checkout in your payment provider
              </div>
              <a
                href={pendingAutoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Payment Link
              </a>
            </div>

            <div className="pt-3 border-t border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  2. Already paid? Check status or paste your receipt reference:
                </span>
                <button
                  type="button"
                  disabled={statusLoading}
                  onClick={() => checkOrderStatus(activeOrder.orderRef, activeOrder.buyerEmail)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.12] text-[11px] text-slate-200 hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${statusLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
              <form onSubmit={handleSubmitAutoLinkRef} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={autoReceiptInput}
                  onChange={(e) => setAutoReceiptInput(e.target.value)}
                  placeholder="Receipt or transaction ID"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                />
                <button
                  type="submit"
                  disabled={busy || autoReceiptInput.trim().length < 4}
                  className="px-3.5 py-2 rounded-lg border border-sky-400/40 bg-sky-500/15 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  {busy ? 'Confirming...' : 'Confirm Receipt'}
                </button>
              </form>
            </div>
          </div>
        )}

        {(errorMsg || infoMsg) && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-start gap-2 ${
              errorMsg
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            }`}
          >
            {errorMsg ? <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
            <span>{errorMsg || infoMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setActiveOrder(null);
              setPendingAutoUrl(null);
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className="px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs text-slate-300 hover:text-white hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            Buy Another Plan
          </button>

          <button
            type="button"
            onClick={() =>
              onProceedToAuth({
                email: activeOrder.buyerEmail,
                couponCode: activeOrder.issuedCouponCode || undefined,
                mode: 'signup',
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
          >
            <span>{isDone ? 'Continue to Account' : 'Proceed to Sign In'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Plan Selection Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-50">
            Select Your Plan
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Select a plan and billing cycle to continue to payment.
          </p>
        </div>
        <div className="inline-flex items-center p-0.5 rounded-lg bg-[#070B12] border border-white/[0.09]">
          {(['monthly', 'annual'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setBillingCycle(c)}
              className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                billingCycle === c
                  ? 'bg-[#162235] text-slate-50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {c === 'annual' ? 'Annual · Save 17%' : 'Monthly'}
            </button>
          ))}
        </div>
      </div>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(['pro', 'vip'] as const).map((slug) => {
          const isSelected = selectedPlan === slug;
          const info = planDetails[slug];
          const listPrice = billingCycle === 'annual' ? info.annual : info.monthly;
          const discountedPrice =
            appliedPromo && (appliedPromo.appliesToPackage === 'all' || appliedPromo.appliesToPackage === slug)
              ? Number(Math.max(0, listPrice - (listPrice * appliedPromo.discountPct) / 100).toFixed(2))
              : null;
          return (
            <button
              key={slug}
              type="button"
              onClick={() => setSelectedPlan(slug)}
              className={`p-4 rounded-xl border text-left transition-colors ${
                isSelected
                  ? 'border-sky-400/55 bg-[#101A2B]'
                  : 'border-white/[0.08] bg-[#080D16] hover:border-white/[0.16]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-display font-bold text-slate-50 flex items-center gap-2">
                    <span>{info.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {info.tagline}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {discountedPrice !== null ? (
                    <>
                      <div className="text-[11px] font-mono text-slate-500 line-through tabular-nums">
                        {formatUsd(listPrice)}
                      </div>
                      <div className="text-base font-mono font-bold text-emerald-300 tabular-nums">
                        {formatUsd(discountedPrice)}
                      </div>
                    </>
                  ) : (
                    <div className="text-base font-mono font-bold text-slate-50 tabular-nums">
                      {formatUsd(listPrice)}
                    </div>
                  )}
                  <div className="text-[10px] font-mono text-slate-400">
                    per {billingCycle === 'annual' ? 'year' : 'month'}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Promo Code Module */}
      <div className="p-3.5 rounded-xl border border-white/[0.09] bg-[#080D16] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="checkout-promo-input"
            className="text-xs font-medium text-slate-200 flex items-center gap-1.5"
          >
            <Tag className="w-3.5 h-3.5 text-emerald-400" />
            Promo / Discount Coupon (optional)
          </label>
        </div>

        <form onSubmit={handleApplyPromo} className="flex items-center gap-2">
          <input
            id="checkout-promo-input"
            type="text"
            value={promoInput}
            onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
            placeholder="Enter coupon code"
            maxLength={32}
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono uppercase text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/60"
          />
          {appliedPromo ? (
            <button
              type="button"
              onClick={handleClearPromo}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-white/[0.14] text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              Remove
            </button>
          ) : (
            <button
              type="submit"
              disabled={promoLoading || promoInput.trim().length < 3}
              className="px-4 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {promoLoading ? 'Checking...' : 'Apply'}
            </button>
          )}
        </form>

        {appliedPromo && (
          <div className="flex items-center justify-between gap-2 text-xs text-emerald-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              {appliedPromo.code} applied — {appliedPromo.discountPct}% off ({appliedPromo.label})
            </span>
            <span className="font-mono tabular-nums font-semibold shrink-0">
              −{formatUsd(appliedPromo.discountAmountUsd)}
            </span>
          </div>
        )}
        {promoError && (
          <div className="flex items-center gap-1.5 text-xs text-amber-300">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{promoError}</span>
          </div>
        )}
      </div>

      {/* Buyer Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-300 mb-1">Full Name</label>
          <input
            type="text"
            value={buyerName}
            onChange={(e) => setBuyerName(e.target.value)}
            placeholder="Alex Trader"
            className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-300 mb-1">
            Delivery Email <span className="text-sky-400">*</span>
          </label>
          <input
            type="email"
            required
            value={buyerEmail}
            onChange={(e) => setBuyerEmail(e.target.value)}
            placeholder="you@domain.com"
            className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
          />
        </div>
      </div>

      {/* Payment Method Underline Switcher */}
      {currentDueUsd <= 0 && appliedPromo ? (
        <div className="p-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.08] text-xs text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            {appliedPromo.code} covers 100% of this plan ({formatUsd(currentDueUsd)} due). No payment method is required — click below to activate immediately.
          </span>
        </div>
      ) : allGatewaysPaused ? (
        <div className="p-4 rounded-xl bg-amber-500/[0.08] border border-amber-500/35 text-xs text-amber-200 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Online payment gateways are currently paused. You can still sign up with a free access coupon or invite code.
          </span>
        </div>
      ) : (
        <div className="border-b border-white/[0.09] flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'auto' as const, label: 'Card & Instant Links', icon: Zap, enabled: autoGatewayActive || catalogLoading },
            { id: 'crypto' as const, label: 'Crypto Wallet', icon: Wallet, enabled: cryptoGatewayActive || catalogLoading },
            { id: 'manual' as const, label: 'Bank & Manual', icon: Landmark, enabled: manualGatewayActive || catalogLoading },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = gatewayTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={!tab.enabled}
                onClick={() => {
                  if (!tab.enabled) return;
                  setGatewayTab(tab.id);
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`relative px-3.5 py-2.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  !tab.enabled
                    ? 'text-slate-600 cursor-not-allowed'
                    : active
                    ? 'text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {tab.label}
                  {!tab.enabled ? ' (Off)' : ''}
                </span>
                {active && tab.enabled && (
                  <motion.span
                    layoutId="checkout-gateway-underline"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-400"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Gateway Body */}
      {!(currentDueUsd <= 0 && appliedPromo) && (
      <AnimatePresence mode="wait">
        {gatewayTab === 'crypto' && (
          <motion.div
            key="crypto-gateway"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(rails?.cryptoRails ?? []).map((rail) => {
                const active = activeCryptoRail?.id === rail.id;
                return (
                  <button
                    key={rail.id}
                    type="button"
                    onClick={() => setSelectedCryptoRailId(rail.id)}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-sky-400/50 bg-[#101A2B] text-slate-100'
                        : 'border-white/[0.08] bg-[#080D16] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-[11px] font-semibold truncate">{rail.assetOrMethod}</div>
                    <div className="text-[10px] font-mono truncate opacity-80 mt-0.5">{rail.network}</div>
                  </button>
                );
              })}
            </div>

            {activeCryptoRail && (
              <div className="p-3.5 rounded-xl bg-[#080D16] border border-white/[0.08] space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">{activeCryptoRail.label}</span>
                  <span className="font-mono text-xs text-emerald-300 font-semibold tabular-nums">
                    Send {formatUsd(currentDueUsd)} USD
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.08]">
                  <code className="text-[11px] font-mono text-sky-300 break-all">
                    {activeCryptoRail.destination}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('treasury', activeCryptoRail.destination)}
                    className="p-1.5 rounded hover:bg-white/[0.08] text-slate-300 shrink-0"
                    title="Copy wallet address"
                  >
                    {copiedKey === 'treasury' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {activeCryptoRail.autoVerifySupported
                    ? 'On-chain USDC EVM transfers verify automatically and immediately email your login pass.'
                    : activeCryptoRail.instructions}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">
                      {activeCryptoRail.referenceLabel}
                    </label>
                    <input
                      type="text"
                      value={txOrRefInput}
                      onChange={(e) => setTxOrRefInput(e.target.value)}
                      placeholder={activeCryptoRail.referenceHint}
                      className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">
                      Sender Wallet (Optional)
                    </label>
                    <input
                      type="text"
                      value={senderOrWallet}
                      onChange={(e) => setSenderOrWallet(e.target.value)}
                      placeholder="0x... or wallet label"
                      className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                    />
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {gatewayTab === 'auto' && (
          <motion.div
            key="auto-gateway"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-2.5"
          >
            <div className="p-3.5 rounded-xl bg-[#080D16] border border-white/[0.08] space-y-2.5 text-xs">
              {automaticLinks.length > 0 ? (
                <div className="space-y-2">
                  {automaticLinks.map((lnk) => {
                    const active = activeAutoLink?.id === lnk.id;
                    return (
                      <button
                        key={lnk.id}
                        type="button"
                        onClick={() => setSelectedAutoLinkId(lnk.id)}
                        className={`w-full p-2.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 ${
                          active
                            ? 'border-sky-400/50 bg-[#101A2B] text-slate-100'
                            : 'border-white/[0.08] bg-[#06090F] text-slate-300 hover:border-white/[0.16]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{lnk.label}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {lnk.provider}
                            {lnk.instructions ? ` · ${lnk.instructions}` : ''}
                          </div>
                        </div>
                        <Link2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">
                  {catalogLoading
                    ? 'Loading instant payment options...'
                    : 'Use Stripe Card below, or switch to Crypto Wallet / Bank & Manual.'}
                </div>
              )}

              {rails?.stripeEnabled && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSubmitCheckout('stripe')}
                  className="w-full py-2.5 px-3 rounded-lg border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-100 font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Pay {formatUsd(currentDueUsd)} with Card / Apple Pay</span>
                </button>
              )}
            </div>
          </motion.div>
        )}

        {gatewayTab === 'manual' && (
          <motion.div
            key="manual-gateway"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-3"
          >
            <div className="p-3.5 rounded-xl bg-[#080D16] border border-white/[0.08] space-y-3 text-xs">
              {manualLinks.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-300">Payment Links</div>
                  {manualLinks.map((lnk) => {
                    const active = selectedManualType === 'link' && activeManualLink?.id === lnk.id;
                    return (
                      <div
                        key={lnk.id}
                        onClick={() => {
                          setSelectedManualType('link');
                          setSelectedManualLinkId(lnk.id);
                        }}
                        className={`p-2.5 rounded-lg border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                          active
                            ? 'border-sky-400/50 bg-[#101A2B] text-slate-100'
                            : 'border-white/[0.08] bg-[#06090F] text-slate-300 hover:border-white/[0.16]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{lnk.label}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {lnk.provider}
                            {lnk.instructions ? ` · ${lnk.instructions}` : ''}
                          </div>
                        </div>
                        {isSafeHttpsLink(lnk.url) && (
                          <a
                            href={lnk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/[0.14] text-[11px] font-medium text-slate-100 hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Open
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-300">Direct Transfer Details</div>
                <div className="grid grid-cols-2 gap-2">
                  {(rails?.manualRails ?? []).map((rail) => {
                    const active = selectedManualType === 'rail' && activeManualRail?.id === rail.id;
                    return (
                      <button
                        key={rail.id}
                        type="button"
                        onClick={() => {
                          setSelectedManualType('rail');
                          setSelectedManualRailId(rail.id);
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-sky-400/50 bg-[#101A2B] text-slate-100'
                            : 'border-white/[0.08] bg-[#06090F] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-[11px] font-semibold truncate">{rail.label}</div>
                        <div className="text-[10px] font-mono truncate opacity-80 mt-0.5">{rail.assetOrMethod}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedManualType === 'rail' && activeManualRail && (
                <div className="p-2.5 rounded-lg bg-[#06090F] border border-white/[0.07] space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-sky-300">{activeManualRail.destination}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('manualDest', activeManualRail.destination)}
                      className="text-slate-400 hover:text-white inline-flex items-center gap-1"
                    >
                      {copiedKey === 'manualDest' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  {activeManualRail.routingOrSwift && (
                    <div className="text-[10px] font-mono text-slate-400">
                      {activeManualRail.accountName} · {activeManualRail.routingOrSwift}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-400">{activeManualRail.instructions}</div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Payer / Account Holder *
                  </label>
                  <input
                    type="text"
                    value={senderOrWallet}
                    onChange={(e) => setSenderOrWallet(e.target.value)}
                    placeholder={buyerName || 'Full name on transfer'}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Receipt / Reference ID *
                  </label>
                  <input
                    type="text"
                    value={txOrRefInput}
                    onChange={(e) => setTxOrRefInput(e.target.value)}
                    placeholder="WIRE-9941 / Receipt #"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                  />
                </div>
              </div>

              <input
                type="text"
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                placeholder="Optional note (bank memo or transfer timestamp)"
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      )}

      {/* Itemized Order Summary */}
      <div className="pt-3 border-t border-white/[0.08] space-y-1.5 text-xs">
        <div className="flex items-center justify-between text-slate-400">
          <span>
            {planDetails[selectedPlan].name} ({billingCycle === 'annual' ? '12 months' : '1 month'})
          </span>
          <span className="font-mono tabular-nums">{formatUsd(baseListUsd)}</span>
        </div>
        {appliedPromo && promoDiscountUsd > 0 && (
          <div className="flex items-center justify-between text-emerald-300">
            <span>
              Promo {appliedPromo.code} (−{appliedPromo.discountPct}%)
            </span>
            <span className="font-mono tabular-nums">−{formatUsd(promoDiscountUsd)}</span>
          </div>
        )}
        <div className="flex items-center justify-between text-slate-50 font-semibold pt-1.5 border-t border-white/[0.06]">
          <span className="text-sm font-display">Total Due Today</span>
          <span className="text-base font-mono tabular-nums">{formatUsd(currentDueUsd)}</span>
        </div>
      </div>

      {(errorMsg || infoMsg) && (
        <div
          role="alert"
          className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-start gap-2 ${
            errorMsg
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
          }`}
        >
          {errorMsg ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{errorMsg || infoMsg}</span>
        </div>
      )}

      {/* Checkout Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Prices &amp; discounts verified server-side</span>
        </div>

        <button
          type="button"
          disabled={
            busy ||
            (!(currentDueUsd <= 0 && appliedPromo) &&
              (allGatewaysPaused ||
                (gatewayTab === 'crypto' && !activeCryptoRail) ||
                (gatewayTab === 'auto' && !activeAutoLink && !rails?.stripeEnabled) ||
                (gatewayTab === 'manual' && !activeManualRail && !activeManualLink)))
          }
          onClick={() => handleSubmitCheckout()}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
        >
          <span>
            {busy
              ? 'Processing...'
              : currentDueUsd <= 0 && appliedPromo
              ? `Activate Free Plan (${formatUsd(0)})`
              : gatewayTab === 'auto'
              ? activeAutoLink
                ? `Continue to ${activeAutoLink.label} (${formatUsd(currentDueUsd)})`
                : `Pay ${formatUsd(currentDueUsd)} with Card`
              : gatewayTab === 'crypto'
              ? `Verify Payment (${formatUsd(currentDueUsd)})`
              : `Submit Payment (${formatUsd(currentDueUsd)})`}
          </span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
