import React, { Suspense, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { lazyWithRetry } from '../utils/lazyWithRetry.ts';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Ticket,
  UserPlus,
  Wrench,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { useAgencyAuth } from '../context/AgencyAuthContext.tsx';
const CustomerViewerPages = lazyWithRetry(() =>
  import('./CustomerViewerPages.tsx').then((m) => ({ default: m.CustomerViewerPages }))
);
const PreloginCheckoutPanel = lazyWithRetry(() =>
  import('./PreloginCheckoutPanel.tsx').then((m) => ({ default: m.PreloginCheckoutPanel }))
);
const AgencyAuthPanel = lazyWithRetry(() =>
  import('./AgencyAuthPanel.tsx').then((m) => ({ default: m.AgencyAuthPanel }))
);
import { QubrixLogo } from './QubrixLogo.tsx';
import { QubrixLoginLoader } from './QubrixLoginLoader.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import type { SupportedLanguage } from '../i18n/translations.ts';

type AuthMode = 'signin' | 'signup' | 'buy' | 'reset' | 'agency';

function mapFirebaseAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  if (msg.includes('auth/unauthorized-domain')) {
    return `Webapp domain "${host}" is not yet authorized in Firebase Console (Authentication -> Settings -> Authorized domains). Add "${host}" there for Google Sign-In, or sign in with Email & Password below.`;
  }
  if (msg.includes('auth/popup-blocked')) {
    return 'Sign-in popup was blocked by your browser or standalone Webapp window. Allow popups for this site or use Email & Password sign-in below.';
  }
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in your Firebase Console (Authentication -> Sign-in method -> Email/Password). Use Google Sign-In or enable Email/Password in Firebase Console.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (msg.includes('auth/user-not-found')) {
    return 'No Firebase account found with this email. Switch to Create Account to register.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password should be at least 6 characters long.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in window was closed before completing authentication.';
  }
  if (msg.includes('auth/network-request-failed')) {
    return 'Network error contacting Firebase Authentication. Check your connection and try again.';
  }
  if (msg.includes('auth/too-many-requests')) {
    return 'Too many temporary authentication attempts. Wait a moment and try again.';
  }
  return msg.replace(/^Firebase:\s*/i, '');
}

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: 'Enter password', color: 'bg-slate-700' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Strong', color: 'bg-sky-500' };
  return { score: 4, label: 'Strong+', color: 'bg-emerald-500' };
}

function parseInitialAuthParams(): {
  openAuth: boolean;
  mode: AuthMode;
  plan: 'pro' | 'vip';
  email: string;
  orderRef: string;
  promoCode: string;
  checkoutSuccess: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      openAuth: false,
      mode: 'signin',
      plan: 'pro',
      email: '',
      orderRef: '',
      promoCode: '',
      checkoutSuccess: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawMode = (params.get('mode') || '').toLowerCase();
  const rawPlan = (params.get('plan') || '').toLowerCase();
  const orderRef = (params.get('orderRef') || '').trim();
  const email = (params.get('email') || '').trim();
  const promoCode = (params.get('promo') || '').trim().toUpperCase();
  const checkoutSuccess = params.get('checkout') === 'success';
  const hasInviteOrCoupon = Boolean(params.get('invite') || params.get('coupon'));

  let mode: AuthMode = 'signin';
  if (
    rawMode === 'buy' ||
    checkoutSuccess ||
    Boolean(promoCode) ||
    Boolean(orderRef && !hasInviteOrCoupon && rawMode !== 'signup' && rawMode !== 'signin')
  ) {
    mode = 'buy';
  } else if (rawMode === 'signup') {
    mode = 'signup';
  } else if (rawMode === 'reset') {
    mode = 'reset';
  }

  const openAuth = Boolean(
    hasInviteOrCoupon ||
      params.get('auth') === '1' ||
      rawMode === 'buy' ||
      rawMode === 'signup' ||
      rawMode === 'signin' ||
      checkoutSuccess ||
      promoCode ||
      orderRef
  );

  return {
    openAuth,
    mode,
    plan: rawPlan === 'vip' ? 'vip' : 'pro',
    email,
    orderRef,
    promoCode,
    checkoutSuccess,
  };
}

export const FirebaseAuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    loading: authLoading,
    redirectError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    logout,
  } = useAuth();
  const {
    session,
    loading: accessLoading,
    error: accessError,
    errorCode: accessErrorCode,
    invitePreview,
    pendingCouponCode,
    couponPreview,
    couponPreviewLoading,
    setPendingCouponCode,
    clearPendingCoupon,
    isSuspended,
    refreshAccess,
  } = useAccessControl();
  const {
    whiteLabelPartner,
    pendingLicenseKey,
    licensePreview,
    licensePreviewLoading,
    initialAgencyPortalRequested,
    setPendingLicenseKey,
    clearPendingLicenseKey,
  } = useAgencyAuth();
  const { lang, setLanguage, options: languageOptions, t } = useLanguage();

  const initialParams = useMemo(() => parseInitialAuthParams(), []);

  const [showAuthScreen, setShowAuthScreen] = useState<boolean>(
    initialParams.openAuth || initialAgencyPortalRequested || Boolean(pendingLicenseKey)
  );
  const [mode, setMode] = useState<AuthMode>(
    initialAgencyPortalRequested ? 'agency' : initialParams.mode
  );
  const [agencyTab, setAgencyTab] = useState<'login' | 'register'>('login');
  const [selectedBuyPlan, setSelectedBuyPlan] = useState<'pro' | 'vip'>(initialParams.plan);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(initialParams.email);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showCodesDrawer, setShowCodesDrawer] = useState<boolean>(
    Boolean(pendingCouponCode?.trim() || pendingLicenseKey?.trim())
  );
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (authLoading || (user && accessLoading && !session)) {
    return (
      <div className="min-h-screen bg-[#06090F] text-slate-200">
        <QubrixLoginLoader
          visible
          label="Verifying Identity"
          sublabel="Loading workspace permissions..."
        />
      </div>
    );
  }

  if (user && session && !isSuspended && !session.isAdmin && session.platformSettings?.siteClosed) {
    return (
      <div className="min-h-screen bg-[#06090F] text-slate-100 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/35 bg-[#0A101A] p-6 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between">
            <QubrixLogo variant="compact" />
            <span className="text-[11px] font-mono font-semibold text-rose-400">SITE CLOSED</span>
          </div>
          <div className="space-y-2.5">
            <h1 className="text-lg font-display font-bold text-slate-50 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
              {session.platformSettings.siteClosedTitle || 'Platform Temporarily Closed'}
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              {session.platformSettings.siteClosedMessage ||
                'Qubrix has been temporarily closed by administration. All automated trading signals and alert broadcasts are currently paused.'}
            </p>
            {session.platformSettings.siteClosedEta && (
              <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] text-slate-300 font-mono">
                Estimated Reopen: <span className="text-sky-300 font-semibold">{session.platformSettings.siteClosedEta}</span>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              Account on file: {user.email}
            </p>
          </div>
          <div className="flex items-center gap-2.5 pt-1">
            <button
              onClick={() => refreshAccess()}
              className="flex-1 py-2.5 px-4 rounded-lg border border-white/[0.12] bg-white/[0.04] text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
            >
              Check Status
            </button>
            <button
              onClick={() => logout()}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (user && session && !isSuspended && !session.isAdmin && session.platformSettings?.maintenanceMode) {
    return (
      <div className="min-h-screen bg-[#06090F] text-slate-100 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-[#0A101A] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <QubrixLogo variant="compact" />
            <span className="text-[11px] font-mono font-semibold text-amber-300">MAINTENANCE</span>
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-display font-bold text-slate-50 flex items-center gap-2">
              <Wrench className="w-5 h-5 text-amber-400 shrink-0" />
              Scheduled Maintenance
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              An administrator has temporarily paused access for infrastructure updates. Your account ({user.email}) remains intact.
            </p>
          </div>
          <div className="flex items-center gap-2.5 pt-2">
            <button
              onClick={() => refreshAccess()}
              className="flex-1 py-2.5 px-4 rounded-lg border border-white/[0.12] bg-white/[0.04] text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
            >
              Re-check Status
            </button>
            <button
              onClick={() => logout()}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (user && session && !isSuspended) {
    return <>{children}</>;
  }

  if (user && isSuspended) {
    return (
      <div className="min-h-screen bg-[#06090F] text-slate-100 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#0A101A] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <QubrixLogo variant="compact" />
            <span className="text-[11px] font-mono font-semibold text-rose-400">SUSPENDED</span>
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-display font-bold text-slate-50 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
              Account Access Paused
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              Your account ({user.email}) is currently suspended by an administrator. Contact your workspace admin to restore access or sign in with another account.
            </p>
          </div>
          <div className="flex items-center gap-2.5 pt-2">
            <button
              onClick={() => refreshAccess()}
              className="flex-1 py-2.5 px-4 rounded-lg border border-white/[0.12] bg-white/[0.04] text-xs font-semibold text-slate-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
            >
              Re-check Access
            </button>
            <button
              onClick={() => logout()}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (user && !session && accessError) {
    const isSessionRevoked =
      accessErrorCode === 'SESSION_REVOKED' ||
      accessError.toLowerCase().includes('signed out by an administrator') ||
      accessError.toLowerCase().includes('session_revoked');
    const isDatabaseWaking = accessErrorCode === 'DATABASE_UNAVAILABLE';
    return (
      <div className="min-h-screen bg-[#06090F] text-slate-100 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#0A101A] p-6 space-y-4">
          <QubrixLogo variant="compact" />
          <div className="text-sm font-semibold text-rose-300">{accessError}</div>
          <p className="text-xs text-slate-400 leading-relaxed">
            {isSessionRevoked
              ? 'Your previous login session was reset for security. Sign out once and sign back in to open a fresh session.'
              : isDatabaseWaking
              ? 'Your account is signed in, and the workspace database is finishing startup. Retry synchronization in a few seconds.'
              : 'Click Retry Sync to refresh your session token, or sign out and sign back in.'}
          </p>
          <div className="flex items-center gap-2">
            {!isSessionRevoked && (
              <button
                onClick={() => refreshAccess(true)}
                className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {isDatabaseWaking ? 'Retry Connection' : 'Retry Sync'}
              </button>
            )}
            <button
              onClick={() => logout()}
              className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                isSessionRevoked
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-white/[0.12] text-slate-300'
              }`}
            >
              {isSessionRevoked ? 'Sign Out & Re-Login' : 'Sign Out'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setFeedback(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFeedback({ type: 'err', text: mapFirebaseAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!email.trim()) {
      setFeedback({ type: 'err', text: 'Please enter your email address.' });
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await resetPassword(email);
        setFeedback({
          type: 'ok',
          text: 'Password reset link sent. Check your inbox and spam folder.',
        });
        setSubmitting(false);
        return;
      }

      if (!password || password.length < 6) {
        setFeedback({ type: 'err', text: 'Password must be at least 6 characters.' });
        setSubmitting(false);
        return;
      }

      if (mode === 'signup') {
        await signUpWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setFeedback({ type: 'err', text: mapFirebaseAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAuthFromViewer = (opts?: {
    mode?: 'signin' | 'signup' | 'buy';
    plan?: 'pro' | 'vip';
    focusCoupon?: boolean;
  }) => {
    if (opts?.plan) {
      setSelectedBuyPlan(opts.plan);
    }
    if (opts?.mode) {
      setMode(opts.mode);
    }
    setFeedback(null);
    setShowAuthScreen(true);
    if (opts?.focusCoupon) {
      setShowCodesDrawer(true);
      if (typeof document !== 'undefined') {
        setTimeout(() => {
          const el = document.getElementById('auth-coupon-input');
          el?.focus();
        }, 90);
      }
    }
  };

  if (!showAuthScreen) {
    return (
      <Suspense fallback={<QubrixLoginLoader visible />}>
        <CustomerViewerPages
          onOpenAuth={handleOpenAuthFromViewer}
          onOpenAgencyPortal={(tab = 'login') => {
            setAgencyTab(tab);
            setMode('agency');
            setFeedback(null);
            setShowAuthScreen(true);
          }}
          inviteActiveLabel={
            invitePreview?.valid ? `${invitePreview.assignedPackageName} (${invitePreview.label})` : null
          }
          couponActiveLabel={pendingCouponCode?.trim() ? pendingCouponCode.trim().toUpperCase() : null}
          licenseActiveLabel={pendingLicenseKey?.trim() ? pendingLicenseKey.trim().toUpperCase() : null}
          whiteLabelPartner={whiteLabelPartner}
        />
      </Suspense>
    );
  }

  const strength = getPasswordStrength(password);

  const authModes: Array<{ id: AuthMode; label: string }> = [
    { id: 'signin', label: 'Sign In' },
    { id: 'signup', label: 'Create Account' },
    { id: 'buy', label: 'Buy Plan' },
    { id: 'agency', label: 'Agency' },
    { id: 'reset', label: 'Reset' },
  ];

  const isDiscountPreviewOnAuth = Boolean(couponPreview?.valid && couponPreview.couponType === 'discount');

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[#06090F] text-slate-100 flex items-center justify-center p-4 sm:p-6">
        {/* Subtle Single-Tone Radial Wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(56,189,248,0.08),transparent)]"
        />

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 w-full max-w-[1040px] rounded-2xl border border-white/[0.09] bg-[#0A101A] overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-2xl shadow-black/70"
        >
          {/* Left 4 Columns: Clean Institutional Brand Rail */}
          <aside className="lg:col-span-4 bg-[#070C14] border-b lg:border-b-0 lg:border-r border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between gap-7">
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-3">
                {whiteLabelPartner?.enabled ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center font-display font-bold text-slate-950 text-xs shrink-0"
                      style={{ backgroundColor: whiteLabelPartner.accentColor || '#0EA5E9' }}
                    >
                      {whiteLabelPartner.brandName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="text-sm font-display font-bold text-white truncate">
                      {whiteLabelPartner.brandName}
                    </span>
                  </div>
                ) : (
                  <QubrixLogo variant="compact" />
                )}
                <button
                  type="button"
                  onClick={() => setShowAuthScreen(false)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Overview
                </button>
              </div>

              <div className="space-y-2.5">
                <h1 className="text-xl sm:text-[22px] font-display font-bold text-slate-50 leading-snug text-balance">
                  {whiteLabelPartner?.enabled
                    ? whiteLabelPartner.tagline
                    : 'Sign in, upgrade your plan, or manage partner seats.'}
                </h1>
                <p className="text-xs text-slate-400 leading-relaxed">
                  One unified portal for members, direct plan checkout, and agency partners.
                </p>
              </div>

              {/* Clean Hairline-Divided Value Rows */}
              <div className="divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
                <div className="py-3 flex items-start gap-3">
                  <Zap className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-slate-100">Instant Plan Activation</div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      Card, instant links, or on-chain USDC unlock Pro and VIP automatically by email.
                    </p>
                  </div>
                </div>
                <div className="py-3 flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-slate-100">Auto-Claim on Sign-In</div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      Already paid? Sign in with the same email to link your active plan immediately.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Secondary Switch Actions */}
            <div className="space-y-2.5">
              {mode !== 'buy' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('buy');
                    setFeedback(null);
                  }}
                  className="w-full py-2.5 px-3.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 hover:bg-emerald-500/25 text-emerald-200 text-xs font-semibold transition-colors flex items-center justify-between gap-2"
                >
                  <span className="inline-flex items-center gap-2">
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    Buy Plan
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setFeedback(null);
                  }}
                  className="w-full py-2.5 px-3.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.06] text-slate-200 text-xs font-semibold transition-colors flex items-center justify-between gap-2"
                >
                  <span className="inline-flex items-center gap-2">
                    <LogIn className="w-3.5 h-3.5 shrink-0" />
                    Already a Member? Sign In
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}

              {mode !== 'agency' && (
                <button
                  type="button"
                  onClick={() => {
                    setAgencyTab('login');
                    setMode('agency');
                    setFeedback(null);
                  }}
                  className="w-full py-2 px-3.5 rounded-lg border border-white/[0.09] hover:border-white/[0.18] text-slate-300 hover:text-slate-100 text-xs font-medium transition-colors flex items-center justify-between gap-2"
                >
                  <span className="inline-flex items-center gap-2">
                    <Briefcase className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    Agency Partner Portal
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                </button>
              )}

              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-1">
                <Lock className="w-3 h-3 shrink-0" />
                <span>Protected authentication &amp; billing</span>
              </div>
            </div>
          </aside>

          {/* Right 8 Columns: Clean Tabbed Workspace */}
          <div className="lg:col-span-8 p-6 sm:p-8 flex flex-col justify-start space-y-5 bg-[#0A101A]">
            {invitePreview && (
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  invitePreview.valid
                    ? 'border-emerald-500/30 bg-emerald-500/[0.07] text-emerald-200'
                    : 'border-amber-500/30 bg-amber-500/[0.07] text-amber-200'
                }`}
              >
                <Ticket className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  {invitePreview.valid ? (
                    <>
                      <div className="font-semibold">
                        Invite ready — {invitePreview.assignedPackageName} Package
                      </div>
                      <div className="text-[11px] opacity-85 mt-0.5">
                        {invitePreview.label} · Sign in or create an account to activate.
                      </div>
                    </>
                  ) : (
                    <div>{invitePreview.reason || 'Invite link is invalid or expired.'}</div>
                  )}
                </div>
              </div>
            )}

            {/* Clean Underline Navigation Tabs */}
            <div
              role="tablist"
              aria-label="Account and Checkout Navigation"
              className="flex items-center gap-1 border-b border-white/[0.09] overflow-x-auto"
            >
              {authModes.map((item) => {
                const active = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setMode(item.id);
                      setFeedback(null);
                    }}
                    className={`relative px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active ? 'text-slate-50' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <motion.span
                        layoutId="auth-mode-underline"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className={`absolute bottom-0 left-0 right-0 h-0.5 ${
                          item.id === 'buy'
                            ? 'bg-emerald-400'
                            : item.id === 'agency'
                            ? 'bg-indigo-400'
                            : 'bg-sky-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait">
              {mode === 'agency' ? (
                <motion.div
                  key={`auth-agency-${agencyTab}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                >
                  <Suspense fallback={<div className="py-10 text-center text-xs text-slate-400">Loading partner portal...</div>}>
                    <AgencyAuthPanel
                      initialTab={agencyTab}
                      onBackToMemberAuth={() => setMode('signin')}
                    />
                  </Suspense>
                </motion.div>
              ) : mode === 'buy' ? (
                <motion.div
                  key="auth-buy"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                >
                  <Suspense fallback={<div className="py-10 text-center text-xs text-slate-400">Loading checkout...</div>}>
                    <PreloginCheckoutPanel
                      initialPlan={selectedBuyPlan}
                      initialEmail={email}
                      initialOrderRef={initialParams.orderRef}
                      initialCheckoutSuccess={initialParams.checkoutSuccess}
                      initialPromoCode={initialParams.promoCode}
                      onProceedToAuth={({ email: buyerEmail, couponCode, mode: targetMode }) => {
                        if (buyerEmail) setEmail(buyerEmail);
                        if (couponCode) {
                          setPendingCouponCode(couponCode);
                          setShowCodesDrawer(true);
                        }
                        setMode(targetMode);
                        setFeedback({
                          type: 'ok',
                          text: couponCode
                            ? `Activation coupon ${couponCode} is ready. Sign in or create your account with ${buyerEmail} to enter.`
                            : `Sign in or create your account using ${buyerEmail} to enter the terminal.`,
                        });
                      }}
                    />
                  </Suspense>
                </motion.div>
              ) : (
                <motion.div
                  key={`auth-form-${mode}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4 max-w-lg"
                >
                  <div className="space-y-1">
                    <h2 className="text-lg font-display font-bold text-slate-50">
                      {mode === 'signin'
                        ? 'Sign In to Qubrix'
                        : mode === 'signup'
                        ? 'Create Your Account'
                        : 'Reset Password'}
                    </h2>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {mode === 'reset'
                        ? 'Enter your email address and we will send a password reset link.'
                        : 'Access live market streams, predictive signals, and your subscription workspace.'}
                    </p>
                  </div>

                  {mode !== 'reset' && (
                    <>
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={submitting}
                        className="w-full py-2.5 px-4 rounded-lg bg-slate-50 text-slate-950 hover:bg-white disabled:opacity-50 text-xs font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                      >
                        <LogIn className="w-4 h-4" />
                        Continue with Google
                      </button>

                      <div className="flex items-center gap-3 text-[11px] text-slate-500">
                        <div className="h-px flex-1 bg-white/[0.08]" />
                        <span>or use email and password</span>
                        <div className="h-px flex-1 bg-white/[0.08]" />
                      </div>
                    </>
                  )}

                  <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                    {mode === 'signup' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">{t.fullName}</label>
                          <input
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Your name"
                            className="w-full px-3.5 py-2.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70 transition-colors"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                            <Globe className="w-3.5 h-3.5 text-sky-400" />
                            {t.preferredLanguage}
                          </label>
                          <select
                            aria-label={t.preferredLanguage}
                            value={lang}
                            onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                            className="w-full px-3 py-2.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 focus:outline-none focus:border-sky-400/70 transition-colors"
                          >
                            {languageOptions.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.nativeName} ({opt.name})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70 transition-colors"
                        />
                      </div>
                    </div>

                    {mode !== 'reset' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-xs font-medium text-slate-300">Password</label>
                          {mode === 'signin' && (
                            <button
                              type="button"
                              onClick={() => {
                                setMode('reset');
                                setFeedback(null);
                              }}
                              className="text-[11px] text-sky-400 hover:text-sky-300"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70 transition-colors"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((p) => !p)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                          >
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        {mode === 'signup' && password.length > 0 && (
                          <div className="space-y-1 pt-0.5">
                            <div className="grid grid-cols-4 gap-1.5">
                              {[1, 2, 3, 4].map((idx) => (
                                <div
                                  key={idx}
                                  className={`h-1 rounded-full transition-colors duration-300 ${
                                    strength.score >= idx ? strength.color : 'bg-white/[0.08]'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-mono">
                              <span className="text-slate-500">Password strength</span>
                              <span className="text-slate-300">{strength.label}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Collapsible Access Coupon & Partner License Key Drawer */}
                    {mode !== 'reset' && (
                      <div className="pt-1 border-t border-white/[0.07]">
                        <button
                          type="button"
                          onClick={() => setShowCodesDrawer((prev) => !prev)}
                          className="w-full py-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-400 hover:text-slate-200 transition-colors"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5 text-slate-500" />
                            Have an access coupon or partner license key?
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${showCodesDrawer ? 'rotate-180' : ''}`}
                          />
                        </button>

                        <AnimatePresence initial={false}>
                          {showCodesDrawer && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.18 }}
                              className="overflow-hidden"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5">
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <label
                                      htmlFor="auth-coupon-input"
                                      className="text-[11px] text-slate-300"
                                    >
                                      Coupon Code
                                    </label>
                                    {pendingCouponCode && (
                                      <button
                                        type="button"
                                        onClick={clearPendingCoupon}
                                        className="text-[10px] text-slate-400 hover:text-slate-200"
                                      >
                                        Clear
                                      </button>
                                    )}
                                  </div>
                                  <input
                                    id="auth-coupon-input"
                                    type="text"
                                    value={pendingCouponCode}
                                    onChange={(e) => setPendingCouponCode(e.target.value)}
                                    placeholder="Enter coupon code"
                                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono uppercase text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                                  />
                                  {pendingCouponCode.trim().length >= 3 && (
                                    <div className="text-[11px]">
                                      {couponPreviewLoading ? (
                                        <span className="text-slate-400">Checking code...</span>
                                      ) : isDiscountPreviewOnAuth ? (
                                        <button
                                          type="button"
                                          onClick={() => setMode('buy')}
                                          className="text-emerald-300 hover:underline text-left flex items-center gap-1"
                                        >
                                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                                          {couponPreview?.discountPct}% off checkout code — Apply in Buy Plan
                                        </button>
                                      ) : couponPreview?.valid ? (
                                        <span className="text-emerald-300 flex items-center gap-1">
                                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                                          Unlocks {couponPreview.targetPackageName}
                                        </span>
                                      ) : couponPreview ? (
                                        <span className="text-amber-300 flex items-center gap-1">
                                          <AlertCircle className="w-3 h-3 shrink-0" />
                                          {couponPreview.reason || 'Invalid coupon.'}
                                        </span>
                                      ) : null}
                                    </div>
                                  )}
                                </div>

                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <label
                                      htmlFor="auth-license-input"
                                      className="text-[11px] text-slate-300"
                                    >
                                      Partner License Key
                                    </label>
                                    {pendingLicenseKey && (
                                      <button
                                        type="button"
                                        onClick={clearPendingLicenseKey}
                                        className="text-[10px] text-slate-400 hover:text-slate-200"
                                      >
                                        Clear
                                      </button>
                                    )}
                                  </div>
                                  <input
                                    id="auth-license-input"
                                    type="text"
                                    value={pendingLicenseKey}
                                    onChange={(e) => setPendingLicenseKey(e.target.value)}
                                    placeholder="Enter license key"
                                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs font-mono uppercase text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                                  />
                                  {pendingLicenseKey.trim().length >= 6 && (
                                    <div className="text-[11px]">
                                      {licensePreviewLoading ? (
                                        <span className="text-slate-400">Verifying key...</span>
                                      ) : licensePreview?.valid ? (
                                        <span className="text-emerald-300 flex items-center gap-1">
                                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                                          {licensePreview.agencyName} · {licensePreview.packageSlug?.toUpperCase()} ({licensePreview.durationDays}d)
                                        </span>
                                      ) : licensePreview ? (
                                        <span className="text-amber-300 flex items-center gap-1">
                                          <AlertCircle className="w-3 h-3 shrink-0" />
                                          {licensePreview.reason || 'Invalid license key.'}
                                        </span>
                                      ) : null}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    {Boolean(feedback || redirectError) && (
                      <div
                        role="alert"
                        className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                          feedback?.type === 'ok'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                            : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                        }`}
                      >
                        {feedback?.type === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span>{feedback?.text || mapFirebaseAuthError(redirectError)}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                    >
                      {mode === 'signup' ? (
                        <>
                          <UserPlus className="w-4 h-4" />
                          {submitting ? 'Creating Account...' : 'Create Account'}
                        </>
                      ) : mode === 'reset' ? (
                        <>
                          <Mail className="w-4 h-4" />
                          {submitting ? 'Sending Link...' : 'Send Reset Email'}
                        </>
                      ) : (
                        <>
                          <LogIn className="w-4 h-4" />
                          {submitting ? 'Signing In...' : 'Sign In'}
                        </>
                      )}
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
        <QubrixLoginLoader
          visible={submitting}
          label={
            mode === 'signup'
              ? 'Creating Your Account'
              : mode === 'reset'
              ? 'Sending Reset Link'
              : 'Signing In'
          }
          sublabel={
            mode === 'signup'
              ? 'Provisioning encrypted workspace access...'
              : mode === 'reset'
              ? 'Dispatching password recovery email...'
              : 'Verifying password credentials...'
          }
        />
      </div>
    </MotionConfig>
  );
};
