import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { QubrixLogo } from './QubrixLogo.tsx';
import { QubrixLoginLoader } from './QubrixLoginLoader.tsx';
import { LoginWelcomeSplash } from './LoginWelcomeSplash.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { useSiteAccess } from '../context/SiteAccessContext.tsx';

export const PersonalPasswordGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const { session, applySessionPayload, refreshAccess } = useAccessControl();
  const {
    isPersonalUnlocked,
    lockCode,
    setupPersonalPassword,
    verifyPersonalPassword,
  } = useSiteAccess();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [welcomeVariant, setWelcomeVariant] = useState<'first' | 'returning' | null>(null);

  const isConfigured = Boolean(
    session?.user?.personalPasswordConfigured && lockCode !== 'PERSONAL_PASSWORD_SETUP_REQUIRED'
  );

  if (isPersonalUnlocked && isConfigured) {
    return (
      <>
        {children}
        {welcomeVariant && (
          <LoginWelcomeSplash
            displayName={session?.user?.displayName || user?.displayName}
            email={session?.user?.email || user?.email}
            isNewUser={welcomeVariant === 'first'}
            onDone={() => setWelcomeVariant(null)}
          />
        )}
      </>
    );
  }

  const needsSetup = !isConfigured;
  const lockedUntilIso = session?.user?.personalPasswordLockedUntil;
  const isTemporarilyLocked = Boolean(
    lockedUntilIso && new Date(lockedUntilIso).getTime() > Date.now()
  );

  const roleLabel = (session?.user?.role || 'member').toUpperCase();
  const accountEmail = session?.user?.email || user?.email || 'Verified Account';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmed = password.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your personal security password.');
      return;
    }

    if (needsSetup) {
      if (trimmed.length < 8) {
        setErrorMsg('Personal security password must be at least 8 characters long.');
        return;
      }
      if (trimmed !== confirmPassword.trim()) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await setupPersonalPassword(trimmed);
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not save personal security password.');
        await refreshAccess();
        return;
      }
      setWelcomeVariant('first');
      if (res.session) {
        applySessionPayload(res.session);
      } else {
        await refreshAccess();
      }
      setPassword('');
      setConfirmPassword('');
      return;
    }

    setSubmitting(true);
    const res = await verifyPersonalPassword(trimmed);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Incorrect personal security password.');
      if (res.code === 'PERSONAL_PASSWORD_LOCKED' || res.code === 'PERSONAL_PASSWORD_SETUP_REQUIRED') {
        await refreshAccess();
      }
      return;
    }
    setWelcomeVariant('returning');
    if (res.session) {
      applySessionPayload(res.session);
    }
    setPassword('');
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#06090F] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 sm:p-6 qb-atmosphere relative overflow-hidden">
      <QubrixLoginLoader
        visible={submitting}
        label={needsSetup ? 'Securing Your Account' : 'Unlocking Workspace'}
        sublabel={
          needsSetup
            ? 'Encrypting personal security key...'
            : 'Verifying salted scrypt credentials...'
        }
      />
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B1019]/95 shadow-2xl shadow-slate-900/10 dark:shadow-black/80 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between gap-3">
          <QubrixLogo variant="compact" />
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono font-semibold ${
              needsSetup
                ? 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            }`}
          >
            {needsSetup ? (
              <>
                <KeyRound className="w-3 h-3" />
                MANDATORY SETUP
              </>
            ) : (
              <>
                <Lock className="w-3 h-3" />
                PERSONAL LOCK
              </>
            )}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
              <div className="min-w-0">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Signed in · {roleLabel}
                </div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {accountEmail}
                </div>
              </div>
              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.08] shrink-0"
              >
                <LogOut className="w-3 h-3" />
                Switch
              </button>
            </div>

            <h1 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2 pt-1">
              {needsSetup ? (
                <>
                  <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
                  Set Your Personal Password
                </>
              ) : (
                <>
                  <Lock className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
                  Unlock Your Workspace
                </>
              )}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {needsSetup
                ? 'Every member and administrator must create a unique personal security password (minimum 8 characters) before accessing live market intelligence, portfolios, or controls.'
                : 'Enter your personal security password to unlock your Qubrix terminal session. This key belongs exclusively to your account.'}
            </p>
          </div>

          {isTemporarilyLocked && !needsSetup && lockedUntilIso && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Account unlock temporarily paused until{' '}
                <span className="font-mono font-semibold">
                  {new Date(lockedUntilIso).toLocaleTimeString()}
                </span>{' '}
                after repeated failed attempts. Contact an administrator if you need immediate unlock.
              </span>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label
                htmlFor="personal-security-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {needsSetup ? 'Create Personal Security Password' : 'Personal Security Password'}
              </label>
              <div className="relative">
                <input
                  id="personal-security-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    needsSetup ? 'Min 8 characters (letters, numbers, symbols)' : 'Enter your personal password'
                  }
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label
                  htmlFor="personal-security-password-confirm"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm Personal Password
                </label>
                <input
                  id="personal-security-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your personal password"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400/70"
                />
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-sm font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 shadow-lg shadow-sky-500/15 transition-all flex items-center justify-center gap-2"
          >
            {needsSetup ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Securing Account...' : 'Save Personal Password & Enter'}
              </>
            ) : (
              <>
                <Unlock className="w-4 h-4" />
                {submitting ? 'Verifying...' : 'Unlock My Terminal'}
              </>
            )}
          </button>

          <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Mandatory Per-Account Security</span>
            <span className="font-mono">Salted Scrypt Verified</span>
          </div>
        </form>
      </div>
    </div>
  );
};
