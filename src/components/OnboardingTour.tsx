import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Compass,
  Download,
  Navigation,
  Radar,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';

export const ONBOARDING_TOUR_STORAGE_KEY = 'qubrix_onboarding_tour_v1';

export type OnboardingTourStatus = 'not_started' | 'in_progress' | 'completed' | 'dismissed';

export interface OnboardingTourPersistedState {
  status: OnboardingTourStatus;
  stepIndex: number;
  updatedAt: number;
}

export type TourTargetTab =
  | 'overview'
  | 'explorer'
  | 'alpha_explorer'
  | 'alpha_predictor'
  | 'alpha_radar'
  | 'scanner'
  | 'features'
  | 'pocketbook';

export interface TourStepDefinition {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  tips: string[];
  targetSelector: string;
  fallbackSelector?: string;
  requiredTab?: TourTargetTab;
  icon: React.ComponentType<{ className?: string }>;
}

export const ONBOARDING_TOUR_STEPS: TourStepDefinition[] = [
  {
    id: 'workspace-sidebar',
    title: 'Welcome to Qubrix Terminal',
    subtitle: 'Dedicated Crypto, Alpha & Stock Menu Bars',
    description:
      'Your sidebar separates Market Pulse, Crypto (with Coin Details & embedded 12-horizon Predictions), Alpha Zone (Alpha Explorer, Predictor & Long Radar), and Equities & Macro for Stocks.',
    tips: [
      'Click any coin or Coin Details & Predictions to see charts, SMC, and all 12-horizon forecasts in one place.',
      'Access Package plans, Settings, or Admin Control in the lower menu groups.',
    ],
    targetSelector: '[data-tour="sidebar-nav"]',
    fallbackSelector: '[data-tour="mobile-menu-btn"]',
    requiredTab: 'overview',
    icon: Sparkles,
  },
  {
    id: 'browser-nav-switch',
    title: 'Browser-Like Navigation Switch',
    subtitle: 'Home, Back, Forward & Visited Pages',
    description:
      'Step smoothly through every visited page, coin chart, and Admin sub-panel using the upper navigation switch—synchronized with your browser history and URL hashes.',
    tips: [
      'Use Back & Forward buttons or click the step counter (1/N) to jump to any visited page.',
      'Browser Back/Forward buttons and mouse side buttons stay synced automatically.',
    ],
    targetSelector: '[data-tour="nav-switch"]',
    icon: Navigation,
  },
  {
    id: 'market-overview',
    title: 'Market Overview & Macro Regime',
    subtitle: 'Binance + Bybit Volume & Sentiment Pulse',
    description:
      'Track aggregate 24H spot & perpetual volume, bullish/neutral/bearish market breadth, BTC/ETH dominance, and the live Fear & Greed regime gauge.',
    tips: [
      'Click any mover or forecast card to open its full chart, Smart Money breakdown, and 12-horizon predictions.',
      'Use quick-jump buttons for Whale & On-Chain Flows or Coin Predictions.',
    ],
    targetSelector: '[data-tour="overview-hero"]',
    fallbackSelector: '[data-tour="nav-overview"]',
    requiredTab: 'overview',
    icon: Compass,
  },
  {
    id: 'live-explorer',
    title: 'Crypto Explorer',
    subtitle: 'Multi-Filter Spot & Perp Screener',
    description:
      'Under the Crypto menu bar, screen hundreds of live Binance and Bybit pairs by price tier ($1, $10, $100, custom range), exchange, RSI zones, 24H move, and deterministic quant signals.',
    tips: [
      'Press "/" anywhere on the table to focus symbol search instantly.',
      'Star coins to add to Watchlists or switch straight to Alpha Explorer in the Alpha Zone bar.',
    ],
    targetSelector: '[data-tour="explorer-toolbar"]',
    fallbackSelector: '[data-tour="nav-explorer"]',
    requiredTab: 'explorer',
    icon: BarChart3,
  },
  {
    id: 'alpha-predictor',
    title: 'Alpha Price Predictor, Long Radar & Goal Accuracy',
    subtitle: 'Binance Alpha & Bybit Open API Forecasts',
    description:
      'Track Alpha Market Updates (advancing %, chain rotation, TGE/Airdrops), scan ranked breakout setups on Alpha Long Radar, and audit every closed call inside Alpha Goal Accuracy.',
    tips: [
      'Open Alpha Long Radar for live ranked bullish setups with Entry, TP1, TP2, and SL guardrails.',
      'Check Alpha Goal Accuracy in the Alpha Zone bar to inspect live TP1 hit rate and alpha_global ML calibration.',
    ],
    targetSelector: '[data-tour="nav-alpha_predictor"]',
    fallbackSelector: '[data-tour="sidebar-nav"]',
    requiredTab: 'alpha_predictor',
    icon: Sparkles,
  },
  {
    id: 'ai-market-scanner',
    title: 'AI Market Scanner & Alerts',
    subtitle: 'Multi-Factor Confluence & Audio Chimes',
    description:
      'Surface TTM Volatility Squeezes, RSI Divergences, and Smart Money sweeps with 24H performance, volume, and market-cap segment filters—paired with real-time price alerts.',
    tips: [
      'Arm persistent Price, RSI, MACD, or forecast alerts from the top bell icon.',
      'Longs-Only mode cleanly hides bearish short setups across every panel.',
    ],
    targetSelector: '[data-tour="scanner-controls"]',
    fallbackSelector: '[data-tour="nav-scanner"]',
    requiredTab: 'scanner',
    icon: Radar,
  },
  {
    id: 'feature-switchboard',
    title: 'Feature Switchboard & Controls',
    subtitle: 'Customize Your Active Terminal Modules',
    description:
      'Turn individual Qubrix modules ON or OFF locally from Account & Plan -> Feature Switchboard, while Admins control global availability across packages and members.',
    tips: [
      'Toggle AI Reports, Short Signals, Auto-Check, and Audio Chimes in one switchboard.',
      'Restart this guided tour anytime from Settings or Qubrix Pocketbook.',
    ],
    targetSelector: '[data-tour="nav-features"]',
    fallbackSelector: '[data-tour="alerts-trigger"]',
    requiredTab: 'features',
    icon: SlidersHorizontal,
  },
  {
    id: 'qubrix-pocketbook',
    title: 'Qubrix Pocketbook & PDF Manual',
    subtitle: 'Dynamic Visual Manual & Presentation Plan',
    description:
      'Open Qubrix Pocketbook anytime for an illustrated guide to every feature, live UI screenshots, step-by-step instructions, and a 1-click PDF Showcase Deck.',
    tips: [
      'Download Complete Manual, Client Pitch Plan, or Trader Field Guide PDFs.',
      'Includes live UI screen previews populated with real-time market numbers.',
    ],
    targetSelector: '[data-tour="nav-pocketbook"]',
    fallbackSelector: '[data-tour="sidebar-nav"]',
    requiredTab: 'pocketbook',
    icon: BookOpen,
  },
];

export const TOTAL_TOUR_STEPS = ONBOARDING_TOUR_STEPS.length;

export function readOnboardingTourState(): OnboardingTourPersistedState {
  if (typeof window === 'undefined') {
    return { status: 'not_started', stepIndex: 0, updatedAt: Date.now() };
  }
  try {
    const raw = localStorage.getItem(ONBOARDING_TOUR_STORAGE_KEY);
    if (!raw) {
      return { status: 'not_started', stepIndex: 0, updatedAt: Date.now() };
    }
    const parsed = JSON.parse(raw) as Partial<OnboardingTourPersistedState>;
    const status: OnboardingTourStatus =
      parsed.status === 'completed' ||
      parsed.status === 'dismissed' ||
      parsed.status === 'in_progress'
        ? parsed.status
        : 'not_started';
    const maxStep = Math.max(0, ONBOARDING_TOUR_STEPS.length - 1);
    const stepIndex = Math.max(
      0,
      Math.min(maxStep, Number.isFinite(parsed.stepIndex) ? Math.round(Number(parsed.stepIndex)) : 0)
    );
    return {
      status,
      stepIndex,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch {
    return { status: 'not_started', stepIndex: 0, updatedAt: Date.now() };
  }
}

export function writeOnboardingTourState(next: OnboardingTourPersistedState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ONBOARDING_TOUR_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function resetOnboardingTourState(): OnboardingTourPersistedState {
  const next: OnboardingTourPersistedState = {
    status: 'in_progress',
    stepIndex: 0,
    updatedAt: Date.now(),
  };
  writeOnboardingTourState(next);
  return next;
}

interface OnboardingTourProps {
  enabled: boolean;
  runNonce: number;
  activeTab: string;
  onSwitchTab: (tab: TourTargetTab) => void;
  canAccessTab?: (tab: TourTargetTab) => boolean;
  onDownloadPocketbookPdf?: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  enabled,
  runNonce,
  activeTab,
  onSwitchTab,
  canAccessTab,
  onDownloadPocketbookPdf,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  // Initialize from localStorage on first eligible workspace mount
  useEffect(() => {
    if (!enabled) return;
    const saved = readOnboardingTourState();
    if (saved.status === 'not_started' || saved.status === 'in_progress') {
      setStepIndex(saved.stepIndex);
      setIsOpen(true);
      writeOnboardingTourState({
        status: 'in_progress',
        stepIndex: saved.stepIndex,
        updatedAt: Date.now(),
      });
    }
  }, [enabled]);

  // Explicit restart trigger from Settings or Help
  useEffect(() => {
    if (runNonce <= 0 || !enabled) return;
    const reset = resetOnboardingTourState();
    setStepIndex(reset.stepIndex);
    setIsOpen(true);
  }, [runNonce, enabled]);

  const currentStep = ONBOARDING_TOUR_STEPS[stepIndex] || ONBOARDING_TOUR_STEPS[0];

  // Auto-switch to the step's target panel when allowed
  useEffect(() => {
    if (!isOpen || !enabled || !currentStep.requiredTab) return;
    const allowed = canAccessTab ? canAccessTab(currentStep.requiredTab) : true;
    if (allowed && activeTab !== currentStep.requiredTab) {
      onSwitchTab(currentStep.requiredTab);
    }
  }, [isOpen, enabled, currentStep, activeTab, onSwitchTab, canAccessTab]);

  // Persist current step index whenever step changes while open
  useEffect(() => {
    if (!isOpen) return;
    writeOnboardingTourState({
      status: 'in_progress',
      stepIndex,
      updatedAt: Date.now(),
    });
  }, [isOpen, stepIndex]);

  const measureTarget = useCallback(() => {
    if (!isOpen || typeof document === 'undefined') {
      setTargetRect(null);
      return;
    }

    setViewport({ width: window.innerWidth, height: window.innerHeight });

    let el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
    if ((!el || el.offsetParent === null) && currentStep.fallbackSelector) {
      el = document.querySelector(currentStep.fallbackSelector) as HTMLElement | null;
    }

    if (!el || el.offsetParent === null) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      setTargetRect(null);
      return;
    }

    const pad = 6;
    setTargetRect({
      top: Math.max(4, rect.top - pad),
      left: Math.max(4, rect.left - pad),
      width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
      height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
    });
  }, [isOpen, currentStep]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    measureTarget();
    const timer1 = window.setTimeout(measureTarget, 120);
    const timer2 = window.setTimeout(measureTarget, 340);

    const onUpdate = () => measureTarget();
    window.addEventListener('resize', onUpdate);
    window.addEventListener('scroll', onUpdate, true);
    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('scroll', onUpdate, true);
    };
  }, [isOpen, stepIndex, activeTab, measureTarget]);

  // Scroll target smoothly into view if off-screen when changing steps
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el =
        (document.querySelector(currentStep.targetSelector) as HTMLElement | null) ||
        (currentStep.fallbackSelector
          ? (document.querySelector(currentStep.fallbackSelector) as HTMLElement | null)
          : null);
      if (el && el.offsetParent !== null) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, stepIndex, currentStep]);

  const handleComplete = useCallback(() => {
    writeOnboardingTourState({
      status: 'completed',
      stepIndex: ONBOARDING_TOUR_STEPS.length - 1,
      updatedAt: Date.now(),
    });
    setIsOpen(false);
  }, []);

  const handleDismiss = useCallback(() => {
    writeOnboardingTourState({
      status: 'dismissed',
      stepIndex,
      updatedAt: Date.now(),
    });
    setIsOpen(false);
  }, [stepIndex]);

  const handleNext = useCallback(() => {
    if (stepIndex >= ONBOARDING_TOUR_STEPS.length - 1) {
      handleComplete();
    } else {
      setStepIndex((prev) => Math.min(ONBOARDING_TOUR_STEPS.length - 1, prev + 1));
    }
  }, [stepIndex, handleComplete]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        handleDismiss();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleDismiss, handleNext, handlePrev]);

  const cardStyle = useMemo<React.CSSProperties>(() => {
    const cardW = Math.min(390, Math.max(290, viewport.width - 32));
    const estimatedCardH = 310;
    const margin = 16;

    if (!targetRect) {
      return {
        width: `${cardW}px`,
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
      };
    }

    const spaceBelow = viewport.height - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    const spaceRight = viewport.width - (targetRect.left + targetRect.width);

    let top = margin;
    let left = margin;

    if (spaceBelow >= estimatedCardH + margin) {
      top = targetRect.top + targetRect.height + 14;
      left = Math.max(margin, Math.min(viewport.width - cardW - margin, targetRect.left));
    } else if (spaceAbove >= estimatedCardH + margin) {
      top = Math.max(margin, targetRect.top - estimatedCardH - 14);
      left = Math.max(margin, Math.min(viewport.width - cardW - margin, targetRect.left));
    } else if (spaceRight >= cardW + margin * 2) {
      top = Math.max(margin, Math.min(viewport.height - estimatedCardH - margin, targetRect.top));
      left = targetRect.left + targetRect.width + 14;
    } else {
      top = Math.max(margin, viewport.height - estimatedCardH - margin);
      left = Math.max(margin, Math.min(viewport.width - cardW - margin, targetRect.left));
    }

    return {
      width: `${cardW}px`,
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
    };
  }, [targetRect, viewport]);

  if (!isOpen || !enabled) return null;

  const StepIcon = currentStep.icon;
  const isLast = stepIndex === ONBOARDING_TOUR_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label={`Guided Tour: ${currentStep.title}`}
    >
      {/* Dimmed Backdrop Overlay (4-quadrant spotlight cutout when target is visible) */}
      {targetRect ? (
        <>
          <div
            className="fixed left-0 right-0 top-0 bg-black/70 backdrop-blur-[1px] transition-all duration-200"
            style={{ height: `${Math.max(0, targetRect.top)}px` }}
            onClick={handleDismiss}
          />
          <div
            className="fixed left-0 bg-black/70 backdrop-blur-[1px] transition-all duration-200"
            style={{
              top: `${targetRect.top}px`,
              width: `${Math.max(0, targetRect.left)}px`,
              height: `${targetRect.height}px`,
            }}
            onClick={handleDismiss}
          />
          <div
            className="fixed right-0 bg-black/70 backdrop-blur-[1px] transition-all duration-200"
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.left + targetRect.width}px`,
              height: `${targetRect.height}px`,
            }}
            onClick={handleDismiss}
          />
          <div
            className="fixed left-0 right-0 bottom-0 bg-black/70 backdrop-blur-[1px] transition-all duration-200"
            style={{ top: `${targetRect.top + targetRect.height}px` }}
            onClick={handleDismiss}
          />
          <div
            className="fixed pointer-events-none rounded-xl border-2 border-sky-400 shadow-[0_0_0_1px_rgba(56,189,248,0.45),0_0_28px_rgba(56,189,248,0.28)] transition-all duration-200"
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.left}px`,
              width: `${targetRect.width}px`,
              height: `${targetRect.height}px`,
            }}
          />
        </>
      ) : (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-xs"
          onClick={handleDismiss}
        />
      )}

      {/* Anchored Popover Card */}
      <div
        style={cardStyle}
        className="fixed z-[82] rounded-xl border border-sky-400/35 bg-[#0B1019] shadow-2xl shadow-black/85 overflow-hidden transition-all duration-200"
      >
        <div className="px-4 py-3 border-b border-white/[0.08] bg-[#080C14] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 shrink-0">
              <StepIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-wider text-sky-300 tabular-nums">
                Guided Tour · Step {stepIndex + 1} of {ONBOARDING_TOUR_STEPS.length}
              </div>
              <h3 className="text-sm font-semibold text-slate-50 truncate">{currentStep.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close guided tour"
            title="Close guided tour"
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="text-[11px] font-mono text-slate-400">{currentStep.subtitle}</div>
          <p className="text-xs text-slate-200 leading-relaxed">{currentStep.description}</p>
          <ul className="space-y-1.5 rounded-lg bg-[#080C14] border border-white/[0.07] p-3">
            {currentStep.tips.map((tip) => (
              <li key={tip} className="text-[11px] text-slate-300 flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0 mt-1.5" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>

          {/* Progress Dots */}
          <div className="flex items-center justify-center gap-1.5 pt-1">
            {ONBOARDING_TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Jump to tour step ${idx + 1}: ${s.title}`}
                onClick={() => setStepIndex(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-5 bg-sky-400'
                    : idx < stepIndex
                    ? 'w-2 bg-emerald-400/70'
                    : 'w-2 bg-white/[0.15] hover:bg-white/[0.3]'
                }`}
              />
            ))}
          </div>
          {onDownloadPocketbookPdf && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onDownloadPocketbookPdf}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Qubrix Pocketbook (PDF Manual)</span>
              </button>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-white/[0.08] bg-[#080C14] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleDismiss}
            className="text-xs text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] text-xs font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500 whitespace-nowrap"
            >
              {isLast ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Finish Tour
                </>
              ) : (
                <>
                  Next
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
