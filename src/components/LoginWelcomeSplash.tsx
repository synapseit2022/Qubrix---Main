import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QubrixLogo } from './QubrixLogo.tsx';
import { useLanguage } from '../context/LanguageContext.tsx';
import { useBranding } from '../context/BrandingContext.tsx';

interface LoginWelcomeSplashProps {
  /** Raw display name from user profile / session (preferred). */
  displayName?: string | null;
  /** Fallback email if displayName is empty. */
  email?: string | null;
  /** True when user just completed first-time setup, false when returning. */
  isNewUser?: boolean;
  /** Called once the splash finishes exiting so it unmounts completely. */
  onDone: () => void;
}

/**
 * Extracts a clean, natural first name for the welcome headline.
 * Avoids awkward numbers, domain suffixes, or "Hello, User".
 */
function extractFriendlyFirstName(
  displayName?: string | null,
  email?: string | null
): string {
  const cleanedDisplay = (displayName || '').trim();
  if (cleanedDisplay) {
    const firstWord = cleanedDisplay.split(/\s+/)[0].replace(/[^A-Za-zÀ-ÿ'-]/g, '');
    if (firstWord.length >= 2) {
      return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
    }
  }

  const cleanedEmail = (email || '').trim();
  if (cleanedEmail && cleanedEmail.includes('@')) {
    const local = cleanedEmail.split('@')[0];
    const parts = local.split(/[._\-+\d]+/).filter((seg) => seg.length >= 2);
    if (parts.length > 0) {
      const seg = parts[0];
      return seg.charAt(0).toUpperCase() + seg.slice(1).toLowerCase();
    }
  }

  return '';
}

const DISPLAY_MS = 4500;
const EXIT_MS = 380;

/**
 * Full-screen ~4.5s choreographed welcome experience shown once right after
 * authentication & personal password verification succeed.
 * Strictly uses GPU-composited transform/opacity keyframes and mounts over the
 * active workspace so data loads in parallel with zero added delay.
 */
export const LoginWelcomeSplash: React.FC<LoginWelcomeSplashProps> = ({
  displayName,
  email,
  isNewUser = false,
  onDone,
}) => {
  const { t } = useLanguage();
  const { branding } = useBranding();
  const [exiting, setExiting] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const onDoneRef = useRef(onDone);
  const finishedRef = useRef(false);
  const skipTimerRef = useRef<number | null>(null);
  onDoneRef.current = onDone;

  const firstName = useMemo(
    () => extractFriendlyFirstName(displayName, email),
    [displayName, email]
  );

  const greetingLabel = useMemo(() => {
    if (isNewUser) return t.passwordSecured;
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return t.goodMorning;
    if (hour >= 12 && hour < 17) return t.goodAfternoon;
    if (hour >= 17 && hour < 22) return t.goodEvening;
    return t.welcomeOnline;
  }, [isNewUser, t]);

  const stages = useMemo(
    () =>
      isNewUser
        ? [t.passwordSecured, t.settingUpWorkspace, t.everythingReady]
        : [t.identityConfirmed, t.preparingWorkspace, t.everythingReady],
    [isNewUser, t]
  );
  const headline = firstName ? `${t.hello}, ${firstName}` : t.hello;
  const subline = isNewUser ? t.welcomeFirst : t.welcomeBack;

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const hold = reduced ? 1800 : DISPLAY_MS;
    const exitDur = reduced ? 140 : EXIT_MS;

    const stageTimer1 = window.setTimeout(() => setStageIndex(1), Math.round(hold * 0.36));
    const stageTimer2 = window.setTimeout(() => setStageIndex(2), Math.round(hold * 0.74));

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, hold);

    const doneTimer = window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onDoneRef.current();
      }
    }, hold + exitDur);

    return () => {
      window.clearTimeout(stageTimer1);
      window.clearTimeout(stageTimer2);
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      if (skipTimerRef.current !== null) {
        window.clearTimeout(skipTimerRef.current);
      }
    };
  }, []);

  const handleSkip = () => {
    if (finishedRef.current) return;
    setExiting(true);
    if (skipTimerRef.current !== null) return;
    skipTimerRef.current = window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onDoneRef.current();
      }
    }, 220);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`${headline}. ${subline}`}
      onClick={handleSkip}
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center px-6 cursor-pointer select-none overflow-hidden bg-[#06090F] text-slate-50 qb-welcome-root ${
        exiting ? 'qb-welcome-exit' : ''
      }`}
    >
      {/* Architectural hairline grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(229,185,110,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(229,185,110,0.05) 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          maskImage:
            'radial-gradient(ellipse 72% 64% at 50% 48%, rgba(0,0,0,0.95) 0%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 72% 64% at 50% 48%, rgba(0,0,0,0.95) 0%, transparent 100%)',
        }}
      />

      {/* Slowly drifting dual radial wash (GPU transform & opacity only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 qb-welcome-glow"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(56,189,248,0.16) 0%, rgba(16,185,129,0.06) 34%, transparent 66%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 qb-welcome-glow-gold"
        style={{
          background:
            'radial-gradient(circle at 52% 54%, rgba(229,185,110,0.09) 0%, transparent 48%)',
        }}
      />

      {/* Repeating concentric horizon ripple rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[min(64vw,440px)] aspect-square rounded-full border border-sky-400/20 qb-welcome-ring"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[min(64vw,440px)] aspect-square rounded-full border border-amber-300/15 qb-welcome-ring-delay"
      />

      {/* Main Focal Content */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-2xl w-full">
        {/* Orbiting Emblem */}
        <div className="qb-welcome-mark mb-7 relative w-28 h-28 flex items-center justify-center">
          {/* Outer clockwise precision arc */}
          <svg
            viewBox="0 0 112 112"
            className="absolute inset-0 w-full h-full qb-welcome-orbit-cw"
            aria-hidden="true"
          >
            <circle
              cx="56"
              cy="56"
              r="52"
              fill="none"
              stroke="rgba(148,163,184,0.14)"
              strokeWidth="1"
            />
            <circle
              cx="56"
              cy="56"
              r="52"
              fill="none"
              stroke="#38BDF8"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="64 264"
            />
            <circle
              cx="56"
              cy="56"
              r="52"
              fill="none"
              stroke="#E5B96E"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeDasharray="24 304"
              strokeDashoffset="-164"
            />
          </svg>

          {/* Inner counter-rotating dashed ring */}
          <svg
            viewBox="0 0 112 112"
            className="absolute inset-0 w-full h-full qb-welcome-orbit-ccw"
            aria-hidden="true"
          >
            <circle
              cx="56"
              cy="56"
              r="42"
              fill="none"
              stroke="rgba(229,185,110,0.22)"
              strokeWidth="1"
              strokeDasharray="3 9"
            />
          </svg>

          {/* Core Hex Emblem + Drawn Check */}
          <div className="relative flex items-center justify-center w-16 h-16 rounded-2xl border border-white/[0.14] bg-[#0B1220] qb-welcome-core-float">
            <svg
              viewBox="0 0 44 44"
              fill="none"
              className="w-9 h-9"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="qb-wel-grad" x1="6" y1="4" x2="38" y2="40" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="55%" stopColor="#E5B96E" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              <path
                d="M22 4.5L36.5 12.8V28.6L22 36.9L7.5 28.6V12.8L22 4.5Z"
                stroke="url(#qb-wel-grad)"
                strokeWidth="1.9"
                strokeLinejoin="round"
                fill="rgba(56,189,248,0.08)"
                className="qb-welcome-hex"
              />
              <path
                d="M15.5 22.2L20.1 26.8L29.2 17.4"
                stroke="#F8FAFC"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="qb-welcome-check"
              />
            </svg>
          </div>
        </div>

        {/* Quiet unboxed kicker */}
        <div className="qb-welcome-kicker flex items-center gap-2 text-xs font-medium tracking-[0.16em] uppercase text-sky-300/90 mb-3">
          <span>{greetingLabel}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-slate-400">{branding.brandName || 'Qubrix'}</span>
        </div>

        {/* Primary Display Greeting with gentle shimmer */}
        <h1
          className="qb-welcome-title font-display font-bold tracking-tight text-balance leading-[1.08]"
          style={{ fontSize: 'clamp(2.35rem, 5.6vw, 4.5rem)' }}
        >
          <span className="bg-gradient-to-r from-slate-50 via-sky-200 to-amber-100 bg-[length:200%_100%] bg-clip-text text-transparent qb-welcome-shimmer">
            {headline}
          </span>
          <span className="text-sky-400">.</span>
        </h1>

        {/* Hairline animated sweep underline */}
        <div
          aria-hidden="true"
          className="qb-welcome-line mt-5 h-px w-36 origin-center bg-gradient-to-r from-transparent via-sky-400/85 to-transparent"
        />

        {/* Welcome / Welcome back subline */}
        <p className="qb-welcome-sub mt-4 text-sm sm:text-base text-slate-300/90 font-normal tracking-[0.01em] max-w-md text-balance">
          {subline}
        </p>

        {/* Smooth 3-step live transition line */}
        <div className="qb-welcome-track mt-7 h-5 flex items-center justify-center overflow-hidden">
          <span
            key={stageIndex}
            className="qb-welcome-stage text-xs font-medium tracking-wide text-slate-400"
          >
            {stages[stageIndex]}
          </span>
        </div>

        {/* Minimal compositor-only 4.5s progress rail */}
        <div
          aria-hidden="true"
          className="qb-welcome-track mt-3 w-52 h-[2px] rounded-full bg-white/[0.1] overflow-hidden"
        >
          <div
            className="h-full w-full origin-left bg-gradient-to-r from-sky-400 via-amber-200 to-emerald-400 qb-welcome-progress"
            style={{ animationDuration: `${DISPLAY_MS}ms` }}
          />
        </div>
      </div>

      {/* Subtle corner brand & instant skip affordance */}
      <div className="pointer-events-none absolute bottom-7 inset-x-0 flex items-center justify-between px-6 sm:px-10 max-w-6xl mx-auto w-full opacity-75">
        <div className="hidden sm:block scale-90 origin-left opacity-80">
          <QubrixLogo variant="compact" />
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleSkip();
          }}
          className="pointer-events-auto ml-auto text-[11px] font-medium text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 px-2.5 py-1.5"
        >
          {t.skipEnter}
        </button>
      </div>
    </div>
  );
};
