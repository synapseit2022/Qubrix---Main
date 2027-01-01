import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  GraduationCap,
  Handshake,
  Headphones,
  Mail,
  Newspaper,
  Search,
  Send,
  Tag,
  Users,
} from 'lucide-react';
import {
  ACADEMY_TRACKS,
  BLOG_POSTS,
  FAQ_ITEMS,
  RESEARCH_PAPERS,
  type PublicPageContext,
  type PublicPageId,
} from './publicSiteData.ts';
import { PublicCareersPortal } from './PublicCareersPortal.tsx';

interface CommercialPagesProps {
  pageId: Extract<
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
  >;
  ctx: PublicPageContext;
}

const FEATURE_ROWS: Array<{ key: string; label: string }> = [
  { key: 'stockTerminal', label: 'Equities & Macro Intelligence' },
  { key: 'alphaExplorer', label: 'Alpha Zone & Discovery' },
  { key: 'aiAssistant', label: 'Quant Research Workbench' },
  { key: 'paperTrading', label: 'Paper Trading Simulation Ledger' },
  { key: 'advancedCharts', label: 'Advanced VPVR & Charting' },
  { key: 'apiKeyVault', label: 'Encrypted Read-Only Key Vault' },
  { key: 'pdfPocketbook', label: 'Exportable Research PDFs' },
];

export const PublicCommercialAndCommunityPages: React.FC<CommercialPagesProps> = ({
  pageId,
  ctx,
}) => {
  const { showcase, onNavigate, onOpenAuth, onOpenAgencyPortal } = ctx;

  // Pricing billing cycle toggle
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [plansOpenFaq, setPlansOpenFaq] = useState<number | null>(0);

  // Academy interactive guide state
  const [activeTrackId, setActiveTrackId] = useState<string>(ACADEMY_TRACKS[0].id);

  // Research reader state
  const [activePaperId, setActivePaperId] = useState<string>(RESEARCH_PAPERS[0].id);

  // FAQ state
  const [faqCategory, setFaqCategory] = useState<string>('All');
  const [faqQuery, setFaqQuery] = useState<string>('');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Contact / Partnership form state (shared validated real API submission)
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formOrg, setFormOrg] = useState('');
  const [formTopic, setFormTopic] = useState(
    pageId === 'partnerships' || pageId === 'affiliate'
      ? 'Partnerships & White-Label'
      : 'General Inquiry',
  );
  const [formMessage, setFormMessage] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<{
    referenceId: string;
    message: string;
  } | null>(null);

  const faqCategories = useMemo(
    () => ['All', ...Array.from(new Set(FAQ_ITEMS.map((i) => i.category)))],
    [],
  );

  const filteredFaq = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (faqCategory !== 'All' && item.category !== faqCategory) return false;
      if (!q) return true;
      return item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q);
    });
  }, [faqCategory, faqQuery]);

  const handleSubmitForm = async (e: React.FormEvent, defaultTopic?: string) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    const trimmedName = formName.trim();
    const trimmedEmail = formEmail.trim();
    const trimmedMessage = formMessage.trim();
    if (trimmedName.length < 2) {
      setFormError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setFormError('Please provide a valid email address.');
      return;
    }
    if (trimmedMessage.length < 10) {
      setFormError('Please include at least 10 characters in your message.');
      return;
    }
    setFormBusy(true);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          organization: formOrg.trim(),
          topic: defaultTopic || formTopic,
          message: trimmedMessage,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        referenceId?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Unable to submit enquiry.');
      }
      setFormSuccess({
        referenceId: data.referenceId || 'QB-INQ',
        message: data.message || 'Your enquiry has been logged for Zorted Labs review.',
      });
      setFormName('');
      setFormEmail('');
      setFormOrg('');
      setFormMessage('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit enquiry.');
    } finally {
      setFormBusy(false);
    }
  };

  /* ==================== 08. PRICING & MEMBERSHIP ==================== */
  if (pageId === 'plans') {
    const packages =
      showcase?.packages && showcase.packages.length > 0
        ? showcase.packages.filter((p) => p.isActive)
        : [
            {
              slug: 'free',
              name: 'Starter',
              tagline: 'Basic market access, selected analytics and limited research features.',
              priceLabel: 'Configurable',
              dailyAiLimit: 0,
              targetAudience: 'Explorers evaluating Qubrix',
              isActive: true,
              features: {
                stockTerminal: true,
                alphaExplorer: true,
                aiAssistant: true,
                paperTrading: true,
                advancedCharts: false,
                apiKeyVault: false,
                pdfPocketbook: false,
              },
            },
            {
              slug: 'pro',
              name: 'Pro Quant',
              tagline: 'Advanced analytics, expanded forecasting access and research workspace.',
              priceLabel: 'Configurable',
              dailyAiLimit: 0,
              targetAudience: 'Active spot, perpetual & Alpha analysts',
              isActive: true,
              features: {
                stockTerminal: true,
                alphaExplorer: true,
                aiAssistant: true,
                paperTrading: true,
                advancedCharts: true,
                apiKeyVault: true,
                pdfPocketbook: true,
              },
            },
            {
              slug: 'vip',
              name: 'VIP Institutional',
              tagline: 'Advanced research access, expanded analytical tools and priority support.',
              priceLabel: 'Configurable',
              dailyAiLimit: 0,
              targetAudience: 'Research desks & institutional teams',
              isActive: true,
              features: {
                stockTerminal: true,
                alphaExplorer: true,
                aiAssistant: true,
                paperTrading: true,
                advancedCharts: true,
                apiKeyVault: true,
                pdfPocketbook: true,
              },
            },
          ];

    return (
      <div className="space-y-12 pb-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
              Membership Tiers
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
              Pricing &amp; Membership
            </h1>
            <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">
              Live package pricing is configured in Admin settings and synced directly into checkout.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1018] border qx-hairline text-xs">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  billingCycle === 'monthly'
                    ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                    : 'qx-text-muted'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  billingCycle === 'annual'
                    ? 'bg-white dark:bg-[#151E2B] text-slate-900 dark:text-[#F4F7FB] shadow-xs'
                    : 'qx-text-muted'
                }`}
              >
                Yearly
              </button>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth({ mode: 'signup', focusCoupon: true })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border qx-hairline text-xs font-medium text-sky-700 dark:text-[#35D5F2] hover:border-[#35D5F2]/40 whitespace-nowrap"
            >
              <Tag className="w-3.5 h-3.5" /> Redeem Key / Coupon
            </button>
          </div>
        </div>

        {/* Tier Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {packages.map((pkg) => {
            const isVip = pkg.slug === 'vip';
            const isPro = pkg.slug === 'pro';
            const isPaid = isPro || isVip;
            const cycleNote =
              !isPaid
                ? 'Free access tier'
                : billingCycle === 'annual'
                ? 'Annual billing option in checkout'
                : 'Monthly billing option in checkout';
            return (
              <div
                key={pkg.slug}
                className={`rounded-2xl p-6 flex flex-col justify-between space-y-6 ${
                  isPro
                    ? 'qx-surface-elevated border-[#4D8DFF]/45'
                    : 'qx-surface'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {pkg.name}
                    </h2>
                    <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-[#00D084] tabular-nums">
                      {pkg.priceLabel || 'Configurable'}
                    </span>
                  </div>
                  <p className="text-xs qx-text-muted leading-relaxed">{pkg.tagline}</p>
                  <div className="text-[11px] font-mono qx-text-muted border-y qx-hairline py-2.5">
                    {cycleNote}
                    {pkg.dailyAiLimit > 0 ? ` · ${pkg.dailyAiLimit} daily queries` : ''}
                  </div>
                  <ul className="space-y-2 text-xs">
                    {FEATURE_ROWS.map((row) => {
                      const on = Boolean(pkg.features?.[row.key]);
                      return (
                        <li
                          key={row.key}
                          className={`flex items-center gap-2 ${
                            on
                              ? 'text-slate-800 dark:text-[#F4F7FB]'
                              : 'qx-text-muted opacity-50 line-through'
                          }`}
                        >
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              on ? 'text-emerald-600 dark:text-[#00D084]' : 'text-slate-500'
                            }`}
                          />
                          <span>{row.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {isPaid ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuth({ mode: 'buy', plan: isVip ? 'vip' : 'pro' })}
                    className={`qb-tactile w-full py-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 ${
                      isPro
                        ? 'bg-[#00D084] text-[#07090D]'
                        : 'bg-[#4D8DFF] text-white'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Continue to Checkout ({pkg.name})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenAuth({ mode: 'signup' })}
                    className="qb-tactile w-full py-2.5 rounded-lg text-xs font-semibold border qx-hairline bg-white dark:bg-[#0B1018] text-slate-900 dark:text-[#F4F7FB]"
                  >
                    Create Free Account
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Feature Comparison Matrix */}
        <section className="qx-surface rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b qx-hairline">
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              Capability Comparison Matrix
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b qx-hairline bg-slate-50 dark:bg-[#0B1018] qx-text-muted font-mono text-[11px]">
                  <th className="py-3 px-4 font-medium">Capability</th>
                  {packages.map((p) => (
                    <th key={p.slug} className="py-3 px-4 text-center font-medium">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y qx-hairline">
                {FEATURE_ROWS.map((row) => (
                  <tr key={row.key}>
                    <td className="py-3 px-4 text-slate-800 dark:text-[#F4F7FB]">{row.label}</td>
                    {packages.map((p) => (
                      <td key={p.slug} className="py-3 px-4 text-center font-mono">
                        {p.features?.[row.key] ? (
                          <span className="text-emerald-700 dark:text-[#00D084]">Included</span>
                        ) : (
                          <span className="qx-text-muted">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Pricing FAQ Preview */}
        <section className="space-y-3">
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
            Subscription Questions
          </h2>
          <div className="space-y-2">
            {FAQ_ITEMS.filter((i) => i.category.includes('Billing') || i.category.includes('VIP')).map(
              (item, idx) => {
                const open = plansOpenFaq === idx;
                return (
                  <div key={item.q} className="qx-surface rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setPlansOpenFaq(open ? null : idx)}
                      aria-expanded={open}
                      className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left"
                    >
                      <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-[#F4F7FB]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 qx-text-muted shrink-0 transition-transform ${
                          open ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {open && (
                      <div className="px-5 pb-4 text-xs qx-text-muted leading-relaxed border-t qx-hairline pt-3">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              },
            )}
          </div>
        </section>
      </div>
    );
  }

  /* ==================== VIP MEMBERSHIP ==================== */
  if (pageId === 'vip') {
    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
            Priority Research Tier
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            VIP Institutional Membership
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Expanded daily research quotas, structured community briefings across Telegram and Discord voice rooms, and priority onboarding support for desks and committed analysts.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { icon: Send, title: 'Analyst Alert Feeds', desc: 'Structured Telegram briefing notifications for key multi-timeframe and Alpha liquidity events.' },
            { icon: Headphones, title: 'Discord Voice Rooms', desc: 'Interactive market review sessions examining macro context, structure, and risk levels.' },
            { icon: Users, title: 'Priority Desk Support', desc: 'Expedited onboarding for multi-rail settlement, team seats, and read-only API setup.' },
          ].map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="qx-surface rounded-xl p-6 space-y-2.5">
                <Icon className="w-4 h-4 text-[#4D8DFF]" />
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {c.title}
                </h2>
                <p className="text-xs qx-text-muted leading-relaxed">{c.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onOpenAuth({ mode: 'buy', plan: 'vip' })}
            className="qb-tactile px-5 py-2.5 rounded-lg bg-[#00D084] text-[#07090D] text-xs font-bold"
          >
            Continue to VIP Checkout
          </button>
          <button
            type="button"
            onClick={() => onNavigate('plans')}
            className="qb-tactile px-5 py-2.5 rounded-lg border qx-hairline bg-white dark:bg-[#101722] text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]"
          >
            Compare All Tiers
          </button>
        </div>
      </div>
    );
  }

  /* ==================== 09. QUBRIX ACADEMY ==================== */
  if (pageId === 'academy') {
    const activeTrack =
      ACADEMY_TRACKS.find((t) => t.id === activeTrackId) ?? ACADEMY_TRACKS[0];

    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF]">
            Educational Curriculum
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Qubrix Academy
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Guides covering quantitative finance principles, market structure, multi-timeframe alignment, Alpha liquidity risk, and fixed-fractional sizing.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {ACADEMY_TRACKS.map((track) => {
              const active = track.id === activeTrack.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => setActiveTrackId(track.id)}
                  className={`w-full text-left rounded-xl p-4 border transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#151E2B] border-[#4D8DFF]/55'
                      : 'qx-surface hover:border-[#4D8DFF]/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono qx-text-muted">
                    <span className="text-sky-700 dark:text-[#35D5F2]">{track.category}</span>
                    <span>{track.duration}</span>
                  </div>
                  <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB] mt-1">
                    {track.title}
                  </div>
                </button>
              );
            })}
          </div>

          <article className="lg:col-span-7 qx-surface rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono qx-text-muted border-b qx-hairline pb-4">
              <BookOpen className="w-3.5 h-3.5 text-[#4D8DFF]" />
              <span>{activeTrack.category}</span>
              <span aria-hidden="true">·</span>
              <span>{activeTrack.level}</span>
              <span aria-hidden="true">·</span>
              <span>{activeTrack.duration}</span>
            </div>
            <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              {activeTrack.title}
            </h2>
            <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">{activeTrack.summary}</p>
            <div className="space-y-2.5 pt-1">
              {activeTrack.takeaways.map((point) => (
                <div
                  key={point}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B1018] border qx-hairline flex items-start gap-2.5 text-xs text-slate-800 dark:text-[#F4F7FB]"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#00D084] shrink-0 mt-0.5" />
                  <span>{point}</span>
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>
    );
  }

  /* ==================== 10. RESEARCH & INSIGHTS ==================== */
  if (pageId === 'research') {
    const activePaper =
      RESEARCH_PAPERS.find((p) => p.id === activePaperId) ?? RESEARCH_PAPERS[0];

    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
            Zorted Labs Publications
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Research &amp; Insights
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Editorial reports examining calibration across market regimes, volatility compression patterns, and cross-asset equity linkages.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {RESEARCH_PAPERS.map((paper) => {
              const selected = paper.id === activePaper.id;
              return (
                <button
                  key={paper.id}
                  type="button"
                  onClick={() => setActivePaperId(paper.id)}
                  className={`w-full text-left rounded-xl p-4 space-y-1.5 border transition-colors ${
                    selected
                      ? 'bg-white dark:bg-[#151E2B] border-[#4D8DFF]/55'
                      : 'qx-surface hover:border-[#4D8DFF]/30'
                  }`}
                >
                  <div className="text-[11px] font-mono qx-text-muted">
                    <span className="text-[#4D8DFF]">{paper.tag}</span> · {paper.date} · {paper.readTime}
                  </div>
                  <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                    {paper.title}
                  </div>
                </button>
              );
            })}
          </div>

          <article className="lg:col-span-7 qx-surface rounded-2xl p-6 sm:p-8 space-y-4">
            <div className="text-xs font-mono qx-text-muted border-b qx-hairline pb-4">
              {activePaper.tag} · {activePaper.date} · {activePaper.readTime}
            </div>
            <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              {activePaper.title}
            </h2>
            <p className="text-sm font-medium text-slate-800 dark:text-[#F4F7FB] leading-relaxed">
              {activePaper.abstract}
            </p>
            <div className="space-y-3.5 text-xs sm:text-sm qx-text-muted leading-relaxed pt-2">
              {activePaper.body.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
          </article>
        </div>
      </div>
    );
  }

  /* ==================== BLOG / UPDATES ==================== */
  if (pageId === 'blog') {
    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF] flex items-center gap-2">
            <Newspaper className="w-3.5 h-3.5" />
            <span>Platform Updates</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Updates &amp; Engineering Notes
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Release summaries and technical architecture notes from Zorted Labs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {BLOG_POSTS.map((post) => (
            <article key={post.id} className="qx-surface rounded-2xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="text-[11px] font-mono qx-text-muted">
                  <span className="text-sky-700 dark:text-[#35D5F2]">{post.badge}</span> · {post.date}
                </div>
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB] leading-snug">
                  {post.title}
                </h2>
                <p className="text-xs qx-text-muted leading-relaxed">{post.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('features')}
                className="text-xs font-semibold text-sky-700 dark:text-[#35D5F2] hover:underline inline-flex items-center gap-1"
              >
                Explore Platform <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </article>
          ))}
        </div>
      </div>
    );
  }

  /* ==================== 12. PARTNERSHIPS & AFFILIATES ==================== */
  if (pageId === 'partnerships' || pageId === 'affiliate') {
    return (
      <div className="space-y-10 pb-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
            Collaboration &amp; Distribution
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
            Partnerships &amp; Affiliate Programme
          </h1>
          <p className="text-sm sm:text-base qx-text-muted leading-relaxed">
            Partner with Zorted Labs across university finance societies, trading communities, research collaborations, technology integrations, and agency licensing.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: GraduationCap, title: 'University Partnerships', desc: 'Academic seats and empirical coursework access for quantitative finance clubs.' },
            { icon: Users, title: 'Financial Communities', desc: 'Structured community plans and optional co-branded storefront deployments.' },
            { icon: Handshake, title: 'Research Collaborations', desc: 'Joint studies on multi-asset forecasting and market microstructure.' },
            { icon: Building2, title: 'Institutional Enquiries', desc: 'Bulk team licensing, SSO discussion, and dedicated onboarding support.' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="qx-surface rounded-xl p-5 space-y-2">
                <Icon className="w-4 h-4 text-[#4D8DFF]" />
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {item.title}
                </h2>
                <p className="text-xs qx-text-muted leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 qx-surface rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              Partner &amp; Agency Portal
            </h2>
            <p className="text-xs qx-text-muted leading-relaxed">
              Approved partners receive access to the Zorted Labs Agency Portal to manage referral attribution, license key allocations, and optional white-label settings.
            </p>
            {onOpenAgencyPortal && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAgencyPortal('register')}
                  className="qb-tactile inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#00D084] text-[#07090D] text-xs font-bold"
                >
                  <Briefcase className="w-3.5 h-3.5" /> Register Partner Account
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAgencyPortal('login')}
                  className="px-4 py-2 rounded-lg border qx-hairline text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]"
                >
                  Partner Sign In
                </button>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => handleSubmitForm(e, 'Partnerships & Affiliates')}
            className="lg:col-span-7 qx-surface rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              Partnership Application / Enquiry
            </h2>
            {formError && (
              <div className="px-3.5 py-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-200">
                {formError}
              </div>
            )}
            {formSuccess && (
              <div className="px-4 py-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200">
                Reference <span className="font-mono font-bold">{formSuccess.referenceId}</span> — {formSuccess.message}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Full Name *"
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
              <input
                type="email"
                required
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="Work Email *"
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
            </div>
            <input
              type="text"
              value={formOrg}
              onChange={(e) => setFormOrg(e.target.value)}
              placeholder="Organization, University or Community"
              className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
            />
            <textarea
              required
              rows={3}
              value={formMessage}
              onChange={(e) => setFormMessage(e.target.value)}
              placeholder="Briefly describe your audience, research goals, or partnership proposal..."
              className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
            />
            <button
              type="submit"
              disabled={formBusy}
              className="qb-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#4D8DFF] text-white text-xs font-semibold disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {formBusy ? 'Submitting...' : 'Submit Partnership Enquiry'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  /* ==================== 13. CONTACT & FAQ ==================== */
  if (pageId === 'contact') {
    return (
      <div className="space-y-12 pb-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
                Contact &amp; Support
              </div>
              <h1 className="text-3xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
                Contact Zorted Labs
              </h1>
              <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">
                Reach out for general enquiries, subscription billing support, institutional licensing, or privacy requests.
              </p>
            </div>
            <div className="qx-surface rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#4D8DFF] shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-[#F4F7FB]">Support Desk</div>
                  <div className="font-mono qx-text-muted">support@zortedlabs.com</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Handshake className="w-4 h-4 text-[#4D8DFF] shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-[#F4F7FB]">Business &amp; Partnerships</div>
                  <div className="font-mono qx-text-muted">partners@zortedlabs.com</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-[#4D8DFF] shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-[#F4F7FB]">Legal &amp; Privacy</div>
                  <div className="font-mono qx-text-muted">legal@zortedlabs.com</div>
                </div>
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => handleSubmitForm(e)}
            className="lg:col-span-7 qx-surface rounded-2xl p-6 sm:p-8 space-y-4"
          >
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
              Send an Enquiry
            </h2>
            {formError && (
              <div className="px-3.5 py-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-200">
                {formError}
              </div>
            )}
            {formSuccess && (
              <div className="px-4 py-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200">
                Reference <span className="font-mono font-bold">{formSuccess.referenceId}</span> — {formSuccess.message}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 block text-xs">
                <span className="font-medium qx-text-muted">Full Name *</span>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
                />
              </label>
              <label className="space-y-1 block text-xs">
                <span className="font-medium qx-text-muted">Email Address *</span>
                <input
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 block text-xs">
                <span className="font-medium qx-text-muted">Topic</span>
                <select
                  value={formTopic}
                  onChange={(e) => setFormTopic(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
                >
                  <option value="General Inquiry">General Enquiry</option>
                  <option value="Technical Support">Technical Support</option>
                  <option value="Billing & Subscriptions">Billing &amp; Subscriptions</option>
                  <option value="Partnerships & White-Label">Partnerships &amp; Institutional</option>
                  <option value="Security & Privacy">Security &amp; Privacy</option>
                </select>
              </label>
              <label className="space-y-1 block text-xs">
                <span className="font-medium qx-text-muted">Organization (Optional)</span>
                <input
                  type="text"
                  value={formOrg}
                  onChange={(e) => setFormOrg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
                />
              </label>
            </div>
            <label className="space-y-1 block text-xs">
              <span className="font-medium qx-text-muted">Message *</span>
              <textarea
                required
                rows={4}
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
            </label>
            <button
              type="submit"
              disabled={formBusy}
              className="qb-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#00D084] text-[#07090D] text-xs font-bold disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {formBusy ? 'Submitting...' : 'Submit Enquiry'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  /* ==================== FAQ ==================== */
  if (pageId === 'faq') {
    return (
      <div className="space-y-6 pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF]">
              Frequently Asked Questions
            </div>
            <h1 className="text-3xl font-display font-extrabold text-slate-900 dark:text-[#F4F7FB]">
              Support &amp; Methodology FAQ
            </h1>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 qx-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder="Search questions..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border qx-hairline bg-white dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {faqCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setFaqCategory(cat);
                setOpenFaqIdx(0);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                faqCategory === cat
                  ? 'border-[#4D8DFF]/50 bg-[#4D8DFF]/10 text-[#2563EB] dark:text-[#4D8DFF]'
                  : 'qx-hairline qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {filteredFaq.map((item, idx) => {
            const expanded = openFaqIdx === idx;
            return (
              <div key={item.q} className="qx-surface rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(expanded ? null : idx)}
                  aria-expanded={expanded}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left"
                >
                  <div>
                    <div className="text-[11px] font-mono text-sky-700 dark:text-[#35D5F2] mb-0.5">
                      {item.category}
                    </div>
                    <div className="text-xs sm:text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {item.q}
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 qx-text-muted shrink-0 transition-transform ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <div className="px-5 pb-4 pt-2 border-t qx-hairline text-xs sm:text-sm qx-text-muted leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
          {filteredFaq.length === 0 && (
            <div className="qx-surface rounded-xl p-6 text-center text-xs qx-text-muted">
              No questions match your search. Visit Contact to reach Zorted Labs directly.
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ==================== CAREERS ==================== */
  return <PublicCareersPortal />;
};
