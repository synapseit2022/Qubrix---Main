import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Menu,
  Moon,
  RefreshCw,
  Send,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { QubrixLogo } from './QubrixLogo.tsx';
import { QubiCompanionWidget } from './QubiCompanionWidget.tsx';
import type { AgencyWhiteLabelConfigDto } from '../types/agency.ts';
import { QX_EASE, usePageSeo } from './publicSite/MotionPrimitives.tsx';
import {
  FOOTER_COLUMNS,
  MAIN_NAV_GROUPS,
  type PublicPageContext,
  type PublicPageId,
  type PublicShowcaseData,
} from './publicSite/publicSiteData.ts';
import { PublicHomeAndProductPages } from './publicSite/PublicHomeAndProductPages.tsx';
import { PublicCommercialAndCommunityPages } from './publicSite/PublicCommercialAndCommunityPages.tsx';
import { PublicLegalAndTrustPages } from './publicSite/PublicLegalAndTrustPages.tsx';

export type { PublicPageId, PublicShowcaseData };

interface CustomerViewerPagesProps {
  onOpenAuth: (opts?: {
    mode?: 'signin' | 'signup' | 'buy';
    plan?: 'pro' | 'vip';
    focusCoupon?: boolean;
  }) => void;
  onOpenAgencyPortal?: (tab?: 'login' | 'register') => void;
  inviteActiveLabel?: string | null;
  couponActiveLabel?: string | null;
  licenseActiveLabel?: string | null;
  whiteLabelPartner?: AgencyWhiteLabelConfigDto | null;
}

const HOME_AND_PRODUCT_IDS = new Set<PublicPageId>([
  'home',
  'about',
  'features',
  'crypto',
  'alpha',
  'stocks',
  'ai_quant',
  'markets',
  'signals',
]);

const LEGAL_AND_TRUST_IDS = new Set<PublicPageId>([
  'security',
  'disclaimer',
  'terms',
  'privacy',
  'refund',
]);

const PAGE_SEO: Record<PublicPageId, { title: string; label: string; desc: string }> = {
  home: {
    title: 'Qubrix — Quantitative Market Intelligence by Zorted Labs',
    label: 'Home',
    desc: 'Institutional-grade quantitative market intelligence, multi-timeframe crypto and equity research, Alpha Zone discovery, and disciplined risk analytics by Zorted Labs.',
  },
  about: {
    title: 'About Qubrix — Zorted Labs Research Philosophy',
    label: 'About Us',
    desc: 'Meet Zorted Labs, the quantitative engineering company behind Qubrix. Our mission, research philosophy, and commitment to analytical rigor.',
  },
  features: {
    title: 'Platform Features — Qubrix Quantitative Ecosystem',
    label: 'Platform Overview',
    desc: 'Explore the complete Qubrix ecosystem: multi-timeframe consensus, VPVR structural levels, Alpha scanners, equity forecasting, and closed-loop validation.',
  },
  crypto: {
    title: 'Crypto Market Intelligence — Qubrix',
    label: 'Crypto Market Intelligence',
    desc: 'Spot and perpetual futures analytics, liquidity structure, funding context, and volatility compression monitoring across major crypto markets.',
  },
  alpha: {
    title: 'Alpha Zone Discovery — Qubrix',
    label: 'Alpha Zone',
    desc: 'Structured discovery and catalyst monitoring for Binance Alpha and Bybit Innovation tokens with liquidity floors and risk guardrails.',
  },
  stocks: {
    title: 'Stock & ETF Intelligence — Qubrix',
    label: 'Stock & ETF Intelligence',
    desc: 'Session-scaled US equities and ETF research incorporating macro regime alignment, earnings windows, and illustrative technical structure.',
  },
  ai_quant: {
    title: 'AI & Quantitative Research — Qubrix',
    label: 'AI & Quant Research',
    desc: 'Architecture overview of Qubrix quantitative models, closed-loop calibration, production pipelines, and active research prototypes.',
  },
  markets: {
    title: 'Live Market Preview — Qubrix',
    label: 'Live Market Preview',
    desc: 'Inspect live public exchange snapshots, interactive illustrative forecast cones, and structural market indicators powered by Qubrix.',
  },
  signals: {
    title: 'Trading Signals & Analysis — Qubrix',
    label: 'Signals & Analysis',
    desc: 'Understand how Qubrix structures multi-timeframe confluence, VPVR target levels, invalidation boundaries, and WAIT conflict guardrails.',
  },
  vip: {
    title: 'VIP Membership — Qubrix Institutional Desk',
    label: 'VIP Membership',
    desc: 'Private Telegram alerts, Discord voice market sessions, expanded AI research quotas, and priority analyst briefings for dedicated desks.',
  },
  plans: {
    title: 'Pricing & Membership — Qubrix',
    label: 'Pricing & Membership',
    desc: 'Compare Starter, Pro Quant, and VIP Institutional memberships, feature entitlements, and supported crypto, card, and manual settlement rails.',
  },
  affiliate: {
    title: 'Affiliate Programme — Qubrix Partners',
    label: 'Affiliate Programme',
    desc: 'Earn recurring commissions introducing quantitative traders and communities to Qubrix with transparent partner attribution.',
  },
  partnerships: {
    title: 'Partnerships & White-Label — Qubrix',
    label: 'Partnerships',
    desc: 'Institutional, university, creator, and white-label licensing partnerships powered by Zorted Labs quantitative infrastructure.',
  },
  academy: {
    title: 'Qubrix Academy — Quantitative Research Guides',
    label: 'Qubrix Academy',
    desc: 'Structured educational guides covering VPVR structure, multi-timeframe alignment, Alpha liquidity guards, and fractional risk sizing.',
  },
  research: {
    title: 'Research & Insights — Qubrix Publications',
    label: 'Research & Insights',
    desc: 'Quantitative methodology papers, volatility compression studies, and cross-asset macro commentary from Zorted Labs.',
  },
  blog: {
    title: 'Updates & Notes — Qubrix',
    label: 'Updates & Notes',
    desc: 'Product releases, engineering architecture notes, and market intelligence updates from the Qubrix team.',
  },
  contact: {
    title: 'Contact & Support — Qubrix',
    label: 'Contact Us',
    desc: 'Submit product, billing, institutional partnership, or security inquiries directly to the Zorted Labs desk.',
  },
  faq: {
    title: 'FAQ — Qubrix Help & Documentation',
    label: 'FAQ',
    desc: 'Frequently asked questions about Qubrix market feeds, accuracy grading, billing rails, VIP access, and security architecture.',
  },
  security: {
    title: 'Security & Technology Architecture — Qubrix',
    label: 'Security & Technology',
    desc: 'Zero-trust server authentication, AES-256-GCM credential encryption, isolated PostgreSQL persistence, and rate-limited APIs.',
  },
  disclaimer: {
    title: 'Disclaimer & Risk Disclosure — Qubrix',
    label: 'Risk Disclosure',
    desc: 'Important regulatory notice and quantitative risk disclosure for Qubrix educational and informational analytics.',
  },
  terms: {
    title: 'Terms & Conditions — Qubrix',
    label: 'Terms & Conditions',
    desc: 'Master service agreement governing access, licensing, payments, and acceptable use of Qubrix software.',
  },
  privacy: {
    title: 'Privacy Policy — Qubrix',
    label: 'Privacy Policy',
    desc: 'How Zorted Labs collects, protects, processes, and retains account and workspace information.',
  },
  refund: {
    title: 'Refund & Cancellation Policy — Qubrix',
    label: 'Refund Policy',
    desc: 'Subscription cancellation terms, digital entitlement eligibility, and cryptocurrency transfer refund guidance.',
  },
  careers: {
    title: 'Careers — Zorted Labs',
    label: 'Careers',
    desc: 'Explore quantitative research, systems engineering, and fintech design opportunities at Zorted Labs.',
  },
};

function getInitialPage(): PublicPageId {
  if (typeof window === 'undefined') return 'home';
  const param = new URLSearchParams(window.location.search).get('page');
  if (param && Object.prototype.hasOwnProperty.call(PAGE_SEO, param)) {
    return param as PublicPageId;
  }
  return 'home';
}

export const CustomerViewerPages: React.FC<CustomerViewerPagesProps> = ({
  onOpenAuth,
  onOpenAgencyPortal,
  inviteActiveLabel,
  couponActiveLabel,
  licenseActiveLabel,
  whiteLabelPartner,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [activePage, setActivePage] = useState<PublicPageId>(getInitialPage);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [scrolled, setScrolled] = useState<boolean>(false);
  const [showTop, setShowTop] = useState<boolean>(false);
  const [showcase, setShowcase] = useState<PublicShowcaseData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Footer Newsletter Subscription State
  const [newsEmail, setNewsEmail] = useState<string>('');
  const [newsBusy, setNewsBusy] = useState<boolean>(false);
  const [newsErr, setNewsErr] = useState<string | null>(null);
  const [newsDoneRef, setNewsDoneRef] = useState<string | null>(null);

  const navRef = useRef<HTMLElement | null>(null);

  const seo = PAGE_SEO[activePage];
  usePageSeo(seo.title, seo.desc);

  const fetchShowcase = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch('/api/public/showcase');
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = (await res.json()) as PublicShowcaseData;
          setShowcase(data);
          if ((data.market?.topCrypto?.length ?? 0) > 0 || attempt > 0) {
            return;
          }
        } catch (err) {
          lastErr = err;
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
      if (lastErr) throw lastErr;
    } catch {
      setLoadError('Live exchange snapshot temporarily unavailable. Core platform preview active.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchShowcase();
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 24);
      setShowTop(y > 480);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const navigatePage = (nextPage: PublicPageId) => {
    setActivePage(nextPage);
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newsEmail.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setNewsErr('Enter a valid email address.');
      return;
    }
    setNewsBusy(true);
    setNewsErr(null);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Newsletter Subscriber',
          email: cleaned,
          topic: 'Newsletter Subscription',
          message: 'Subscribe to Qubrix research notes and platform updates.',
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        referenceId?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `Unable to subscribe (HTTP ${res.status}).`);
      }
      setNewsDoneRef(json.referenceId || 'CONFIRMED');
      setNewsEmail('');
    } catch (err) {
      setNewsErr(
        err instanceof Error ? err.message : 'Subscription service temporarily unavailable.',
      );
    } finally {
      setNewsBusy(false);
    }
  };

  const versionTag = showcase?.versionTag || 'v3.8';
  const trackedCrypto = showcase?.market.trackedAssets ?? 0;
  const alphaTotal = showcase?.alpha.totalTokens ?? 0;
  const cryptoAcc =
    showcase?.accuracy.cryptoDirectionalAccPct !== null &&
    showcase?.accuracy.cryptoDirectionalAccPct !== undefined
      ? `${showcase.accuracy.cryptoDirectionalAccPct.toFixed(1)}%`
      : 'Calibrating';

  const pageCtx: PublicPageContext = {
    showcase,
    loading,
    onRefresh: () => void fetchShowcase(),
    onNavigate: navigatePage,
    onOpenAuth,
    onOpenAgencyPortal,
    whiteLabelPartner,
  };

  const isGroupActive = (group: (typeof MAIN_NAV_GROUPS)[number]) =>
    group.id === activePage || Boolean(group.children?.some((c) => c.id === activePage));

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen qx-canvas flex flex-col overflow-x-clip">
        {/* Institutional Sticky Top Navigation */}
        <header
          className={`sticky top-0 z-40 transition-colors duration-300 border-b ${
            scrolled
              ? 'bg-[#F6F8FB]/95 dark:bg-[#07090D]/92 border-slate-200 dark:border-white/[0.1] backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.45)]'
              : 'bg-[#F6F8FB]/80 dark:bg-[#07090D]/72 border-transparent backdrop-blur-sm'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            {/* Left: Clean Brand Lockup */}
            <div className="flex items-center shrink-0">
              {whiteLabelPartner?.enabled ? (
                <button
                  type="button"
                  onClick={() => navigatePage('home')}
                  className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
                >
                  {whiteLabelPartner.logoUrl && /^https?:\/\//i.test(whiteLabelPartner.logoUrl) ? (
                    <img
                      src={whiteLabelPartner.logoUrl}
                      alt={whiteLabelPartner.brandName}
                      className="w-8 h-8 rounded-lg object-cover border qx-hairline shrink-0"
                    />
                  ) : (
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-bold text-slate-950 text-xs shrink-0"
                      style={{ backgroundColor: whiteLabelPartner.accentColor || '#4D8DFF' }}
                    >
                      {whiteLabelPartner.brandName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <span className="text-sm font-display font-bold tracking-tight text-[#0B111A] dark:text-[#F4F7FB]">
                    {whiteLabelPartner.brandName}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigatePage('home')}
                  className="flex items-center gap-2 text-left group whitespace-nowrap shrink-0"
                  aria-label="Qubrix Home"
                >
                  <QubrixLogo variant="mark" className="[&>svg]:w-8 [&>svg]:h-8" />
                  <span className="text-[15px] font-display font-extrabold tracking-[0.06em] text-[#0B111A] dark:text-[#F4F7FB]">
                    QUBRIX
                  </span>
                </button>
              )}
            </div>

            {/* Center: 7-Group Single-Line Navigation with Animated Underline */}
            <nav
              ref={navRef}
              aria-label="Public website navigation"
              className="hidden lg:flex items-center gap-1"
            >
              {MAIN_NAV_GROUPS.map((group) => {
                const active = isGroupActive(group);
                const isOpen = openDropdown === group.id;
                const hasChildren = Boolean(group.children && group.children.length > 0);
                return (
                  <div
                    key={group.id}
                    className="relative"
                    onMouseEnter={() => {
                      if (hasChildren) setOpenDropdown(group.id);
                    }}
                    onMouseLeave={() => {
                      if (hasChildren) setOpenDropdown((cur) => (cur === group.id ? null : cur));
                    }}
                  >
                    <button
                      type="button"
                      aria-expanded={hasChildren ? isOpen : undefined}
                      onClick={() => {
                        if (!hasChildren) {
                          navigatePage(group.id);
                        } else if (isOpen) {
                          navigatePage(group.id);
                        } else {
                          setOpenDropdown(group.id);
                        }
                      }}
                      className={`relative inline-flex items-center gap-1 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'text-[#0B111A] dark:text-[#F4F7FB] font-semibold'
                          : 'qx-text-muted hover:text-[#0B111A] dark:hover:text-[#F4F7FB]'
                      }`}
                    >
                      <span>{group.label}</span>
                      {hasChildren && (
                        <ChevronDown
                          className={`w-3 h-3 opacity-60 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      )}
                      {active && (
                        <motion.span
                          layoutId="qx-nav-underline"
                          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          className="absolute left-3 right-3 bottom-0.5 h-[2px] rounded-full bg-[#2563EB] dark:bg-[#4D8DFF]"
                        />
                      )}
                    </button>

                    <AnimatePresence>
                      {hasChildren && isOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.985 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.985 }}
                          transition={{ duration: 0.16, ease: QX_EASE }}
                          className="absolute left-0 top-full pt-2 w-72 z-50"
                        >
                          <div className="qx-surface rounded-xl p-1.5 shadow-2xl border border-slate-200/90 dark:border-white/[0.11] bg-white dark:bg-[#0E141F]">
                            {group.children!.map((child) => {
                              const childActive = activePage === child.id;
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => navigatePage(child.id)}
                                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors block ${
                                    childActive
                                      ? 'bg-[#2563EB]/10 dark:bg-[#4D8DFF]/15 text-[#2563EB] dark:text-[#35D5F2]'
                                      : 'hover:bg-slate-100 dark:hover:bg-white/[0.05] text-[#0B111A] dark:text-[#F4F7FB]'
                                  }`}
                                >
                                  <div className="text-xs font-semibold">{child.label}</div>
                                  <div className="text-[11px] qx-text-muted mt-0.5 leading-snug">
                                    {child.desc}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </nav>

            {/* Right: Theme Toggle & Account Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                className="p-2 rounded-lg border qx-hairline bg-white/80 dark:bg-[#101722] text-[#4C5A6E] dark:text-[#929EAF] hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors shrink-0"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth({ mode: 'signin' })}
                className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-lg text-xs font-medium qx-text-muted hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors whitespace-nowrap shrink-0"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth({ mode: 'signup' })}
                className="inline-flex items-center px-4 py-2 rounded-lg bg-[#0B111A] dark:bg-[#F4F7FB] text-white dark:text-[#07090D] hover:opacity-90 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0"
              >
                Get Started
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle public navigation menu"
                aria-expanded={mobileMenuOpen}
                className="lg:hidden p-2 rounded-lg border qx-hairline bg-white/80 dark:bg-[#101722] text-[#0B111A] dark:text-[#F4F7FB] shrink-0"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Animated Mobile Navigation Drawer */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.24, ease: QX_EASE }}
                className="lg:hidden overflow-hidden border-t qx-hairline bg-[#F6F8FB] dark:bg-[#0B1018]"
              >
                <div className="max-h-[76vh] overflow-y-auto px-5 py-5 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {MAIN_NAV_GROUPS.map((group) => (
                      <div key={group.id} className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => navigatePage(group.id)}
                          className={`text-xs font-display font-bold ${
                            activePage === group.id
                              ? 'text-[#2563EB] dark:text-[#35D5F2]'
                              : 'text-[#0B111A] dark:text-[#F4F7FB]'
                          }`}
                        >
                          {group.label}
                        </button>
                        {group.children && (
                          <div className="pl-3 border-l qx-hairline space-y-1.5">
                            {group.children.map((child) => (
                              <button
                                key={child.id}
                                type="button"
                                onClick={() => navigatePage(child.id)}
                                className={`block w-full text-left py-0.5 text-xs ${
                                  activePage === child.id
                                    ? 'text-[#2563EB] dark:text-[#35D5F2] font-semibold'
                                    : 'qx-text-muted'
                                }`}
                              >
                                {child.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 border-t qx-hairline flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenAuth({ mode: 'signin' });
                      }}
                      className="text-xs font-semibold text-[#0B111A] dark:text-[#F4F7FB]"
                    >
                      Member Login →
                    </button>
                    {onOpenAgencyPortal && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          onOpenAgencyPortal('login');
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#4D8DFF]"
                      >
                        <Briefcase className="w-3.5 h-3.5" /> Partner Portal
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {/* Active Invite, Coupon, or License Key Banner */}
        {(inviteActiveLabel || couponActiveLabel || licenseActiveLabel) && (
          <div className="bg-[#00D084]/10 border-b border-[#00D084]/25">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#007549] dark:text-[#00D084] font-medium">
                <Tag className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {licenseActiveLabel
                    ? `Partner License Key Ready: ${licenseActiveLabel}`
                    : inviteActiveLabel
                    ? `Invite Active: ${inviteActiveLabel}`
                    : `Coupon Ready: ${couponActiveLabel}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenAuth({ mode: 'signup', focusCoupon: Boolean(couponActiveLabel) })
                }
                className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-[#009C63] dark:bg-[#00D084] text-white dark:text-[#07090D] font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                Activate Access <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Inner-Page Breadcrumb Strip */}
        {activePage !== 'home' && (
          <div className="border-b qx-hairline bg-white/40 dark:bg-[#0B1018]/60">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2 text-[11px] font-mono qx-text-muted">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigatePage('home')}
                  className="hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors"
                >
                  Home
                </button>
                <span className="opacity-40">/</span>
                <span className="text-[#0B111A] dark:text-[#F4F7FB] font-medium">{seo.label}</span>
              </div>
              <span className="hidden sm:inline">Qubrix by Zorted Labs · {versionTag}</span>
            </div>
          </div>
        )}

        {/* Main Content with Smooth Page Transitions */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
          {loadError && (
            <div className="mb-6 px-4 py-2.5 rounded-lg border border-[#F5B942]/30 bg-[#F5B942]/10 text-xs text-[#8A5600] dark:text-[#F5B942] flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchShowcase()}
                className="inline-flex items-center gap-1 font-semibold underline shrink-0"
              >
                <RefreshCw className="w-3 h-3" /> Retry
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: QX_EASE }}
            >
              {HOME_AND_PRODUCT_IDS.has(activePage) ? (
                <PublicHomeAndProductPages
                  pageId={
                    activePage as Extract<
                      PublicPageId,
                      | 'home'
                      | 'about'
                      | 'features'
                      | 'crypto'
                      | 'alpha'
                      | 'stocks'
                      | 'ai_quant'
                      | 'markets'
                      | 'signals'
                    >
                  }
                  ctx={pageCtx}
                />
              ) : LEGAL_AND_TRUST_IDS.has(activePage) ? (
                <PublicLegalAndTrustPages
                  pageId={
                    activePage as Extract<
                      PublicPageId,
                      'security' | 'disclaimer' | 'terms' | 'privacy' | 'refund'
                    >
                  }
                  ctx={pageCtx}
                />
              ) : (
                <PublicCommercialAndCommunityPages
                  pageId={
                    activePage as Extract<
                      PublicPageId,
                      | 'vip'
                      | 'plans'
                      | 'affiliate'
                      | 'partnerships'
                      | 'academy'
                      | 'research'
                      | 'blog'
                      | 'contact'
                      | 'faq'
                      | 'careers'
                    >
                  }
                  ctx={pageCtx}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Guest Qubi Concierge Widget */}
        <QubiCompanionWidget
          mode="guest"
          guestSnapshot={{
            sentiment: showcase?.market.overallSentiment || 'Synchronizing',
            trackedCrypto,
            bullishCount: showcase?.market.bullishCount ?? 0,
            alphaTotal,
            cryptoAcc,
            topCrypto: showcase?.market.topCrypto ?? [],
            topAlpha: showcase?.alpha.topAlpha ?? [],
          }}
          onGuestAction={(act) => {
            if (act === 'signin') {
              onOpenAuth({ mode: 'signin' });
            } else if (act === 'buy') {
              onOpenAuth({ mode: 'buy', plan: 'pro' });
            } else if (act === 'guide') {
              navigatePage('academy');
            } else {
              navigatePage(act);
            }
          }}
        />

        {/* Institutional Back-to-Top Control (left-aligned to stay clear of Qubi widget) */}
        <AnimatePresence>
          {showTop && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.2, ease: QX_EASE }}
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to top"
              className="fixed bottom-6 left-6 z-30 w-10 h-10 rounded-full qx-surface shadow-lg flex items-center justify-center text-[#0B111A] dark:text-[#F4F7FB] hover:border-[#4D8DFF]/50 transition-colors"
            >
              <ArrowUp className="w-4 h-4" />
            </motion.button>
          )}
        </AnimatePresence>

        {/* Institutional Corporate Footer + Newsletter + Required Risk Disclosure */}
        <footer className="border-t qx-hairline bg-[#EEF2F7]/70 dark:bg-[#0B1018]/90 mt-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-10">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-10">
              {/* Brand & Research Dispatch Form */}
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center gap-2.5">
                  <QubrixLogo variant="mark" className="[&>svg]:w-8 [&>svg]:h-8" />
                  <div>
                    <div className="text-sm font-display font-extrabold tracking-[0.06em] text-[#0B111A] dark:text-[#F4F7FB]">
                      QUBRIX
                    </div>
                    <div className="text-[11px] font-mono qx-text-muted">by Zorted Labs</div>
                  </div>
                </div>
                <p className="text-xs qx-text-muted leading-relaxed max-w-sm">
                  Intelligence Beyond the Market. Quantitative research, multi-timeframe structure, Alpha discovery, and risk analytics built for disciplined market participants.
                </p>

                {/* Functional Newsletter Subscription Form */}
                <div className="space-y-2 pt-1 max-w-sm">
                  <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#0B111A] dark:text-[#F4F7FB]">
                    Research Dispatch
                  </div>
                  {newsDoneRef ? (
                    <div className="flex items-start gap-2 text-xs text-[#007549] dark:text-[#00D084] p-2.5 rounded-lg border border-[#00D084]/30 bg-[#00D084]/10">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Subscribed. Reference <span className="font-mono">{newsDoneRef}</span> logged with our desk.
                      </span>
                    </div>
                  ) : (
                    <form onSubmit={handleNewsletterSubmit} className="space-y-1.5" noValidate>
                      <div className="flex items-center gap-2">
                        <input
                          type="email"
                          value={newsEmail}
                          onChange={(e) => {
                            setNewsEmail(e.target.value);
                            if (newsErr) setNewsErr(null);
                          }}
                          placeholder="Enter your email"
                          aria-label="Email address for research updates"
                          className="flex-1 min-w-0 px-3 py-2 rounded-lg text-xs qx-surface text-[#0B111A] dark:text-[#F4F7FB] placeholder:text-[#929EAF] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#4D8DFF]"
                        />
                        <button
                          type="submit"
                          disabled={newsBusy}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] dark:bg-[#4D8DFF] dark:hover:bg-[#3B7DF0] disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                        >
                          <Send className="w-3 h-3" />
                          {newsBusy ? 'Sending…' : 'Join'}
                        </button>
                      </div>
                      {newsErr && (
                        <p className="text-[11px] text-[#D62D4C] dark:text-[#FF647C]">{newsErr}</p>
                      )}
                    </form>
                  )}
                </div>

                {onOpenAgencyPortal && (
                  <button
                    type="button"
                    onClick={() => onOpenAgencyPortal('login')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#4D8DFF] hover:underline"
                  >
                    <Briefcase className="w-3.5 h-3.5" /> Agency Partner Portal →
                  </button>
                )}
              </div>

              {/* Sitemap Columns */}
              {FOOTER_COLUMNS.map((col) => (
                <div key={col.heading} className="space-y-3">
                  <h3 className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#0B111A] dark:text-[#F4F7FB]">
                    {col.heading}
                  </h3>
                  <ul className="space-y-2 text-xs">
                    {col.links.map((link) => (
                      <li key={link.id}>
                        <button
                          type="button"
                          onClick={() => navigatePage(link.id)}
                          className={`text-left transition-colors ${
                            activePage === link.id
                              ? 'text-[#2563EB] dark:text-[#35D5F2] font-semibold'
                              : 'qx-text-muted hover:text-[#0B111A] dark:hover:text-[#F4F7FB]'
                          }`}
                        >
                          {link.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {/* Required Verbatim Risk Disclosure */}
            <div className="pt-6 border-t qx-hairline space-y-4">
              <p className="text-[11px] qx-text-muted leading-relaxed max-w-4xl">
                Qubrix provides market intelligence, analytical tools and research information for educational and informational purposes. Market forecasts and analytical outputs are uncertain and do not guarantee future performance. Nothing on this platform constitutes personalized investment advice.
              </p>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[11px] font-mono qx-text-muted">
                <div>
                  © {new Date().getFullYear()} Zorted Labs · Qubrix ({versionTag})
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <button type="button" onClick={() => navigatePage('security')} className="hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors">
                    Security
                  </button>
                  <button type="button" onClick={() => navigatePage('terms')} className="hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors">
                    Terms
                  </button>
                  <button type="button" onClick={() => navigatePage('privacy')} className="hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors">
                    Privacy
                  </button>
                  <button type="button" onClick={() => navigatePage('disclaimer')} className="hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors">
                    Risk Disclosure
                  </button>
                  <button type="button" onClick={() => navigatePage('refund')} className="hover:text-[#0B111A] dark:hover:text-[#F4F7FB] transition-colors">
                    Refund Policy
                  </button>
                </div>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
};
