import type { EmailDesignConfigDto, EmailTemplateDto, EmailThemePreset } from '../../src/types/mail.ts';

export const DEFAULT_EMAIL_DESIGN_CONFIG: Omit<EmailDesignConfigDto, 'updatedAt'> = {
  themePreset: 'obsidian',
  brandName: 'Qubrix Quantitative Terminal',
  brandTagline: 'Institutional Trading Intelligence · Zorted Labs',
  logoText: 'Q',
  accentColor: '#0EA5E9',
  headerStyle: 'band',
  defaultCtaLabel: 'Open Qubrix Terminal',
  footerText: 'Qubrix Quantitative Terminal · Engineered by Zorted Labs.',
  companyAddress: 'Zorted Labs · Global Digital Desk',
  supportEmail: '',
  websiteUrl: '',
  telegramUrl: '',
  includeRiskDisclaimer: true,
  includeUnsubscribe: true,
};

export interface ThemePalette {
  id: EmailThemePreset;
  name: string;
  outerBg: string;
  cardBg: string;
  cardBorder: string;
  headerBg: string;
  headerBorder: string;
  titleColor: string;
  bodyColor: string;
  mutedColor: string;
  eyebrowColor: string;
  panelBg: string;
  panelBorder: string;
  footerBg: string;
  footerBorder: string;
  ctaText: string;
  highlightBg: string;
  highlightText: string;
  badgeBg: string;
  badgeText: string;
  defaultAccent: string;
}

export const EMAIL_THEME_PALETTES: Record<EmailThemePreset, ThemePalette> = {
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Quant',
    outerBg: '#06090F',
    cardBg: '#0B1019',
    cardBorder: 'rgba(255,255,255,0.10)',
    headerBg: '#080C14',
    headerBorder: 'rgba(255,255,255,0.08)',
    titleColor: '#F8FAFC',
    bodyColor: '#CBD5E1',
    mutedColor: '#94A3B8',
    eyebrowColor: '#38BDF8',
    panelBg: '#070B12',
    panelBorder: 'rgba(56,189,248,0.28)',
    footerBg: '#080C14',
    footerBorder: 'rgba(255,255,255,0.06)',
    ctaText: '#FFFFFF',
    highlightBg: '#0D1726',
    highlightText: '#E2E8F0',
    badgeBg: 'rgba(14,165,233,0.16)',
    badgeText: '#7DD3FC',
    defaultAccent: '#0EA5E9',
  },
  executive: {
    id: 'executive',
    name: 'Executive Light',
    outerBg: '#F1F5F9',
    cardBg: '#FFFFFF',
    cardBorder: '#E2E8F0',
    headerBg: '#0F172A',
    headerBorder: '#1E293B',
    titleColor: '#FFFFFF',
    bodyColor: '#334155',
    mutedColor: '#64748B',
    eyebrowColor: '#38BDF8',
    panelBg: '#F8FAFC',
    panelBorder: '#CBD5E1',
    footerBg: '#F8FAFC',
    footerBorder: '#E2E8F0',
    ctaText: '#FFFFFF',
    highlightBg: '#F0F9FF',
    highlightText: '#0F172A',
    badgeBg: '#E0F2FE',
    badgeText: '#0369A1',
    defaultAccent: '#0284C7',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Signal',
    outerBg: '#050B08',
    cardBg: '#0A130F',
    cardBorder: 'rgba(16,185,129,0.20)',
    headerBg: '#07100C',
    headerBorder: 'rgba(16,185,129,0.18)',
    titleColor: '#ECFDF5',
    bodyColor: '#CBD5E1',
    mutedColor: '#94A3B8',
    eyebrowColor: '#34D399',
    panelBg: '#06120D',
    panelBorder: 'rgba(16,185,129,0.32)',
    footerBg: '#070E0B',
    footerBorder: 'rgba(255,255,255,0.06)',
    ctaText: '#042F2E',
    highlightBg: '#0A1F17',
    highlightText: '#ECFDF5',
    badgeBg: 'rgba(16,185,129,0.18)',
    badgeText: '#6EE7B7',
    defaultAccent: '#10B981',
  },
  royal: {
    id: 'royal',
    name: 'Royal VIP',
    outerBg: '#070612',
    cardBg: '#0F0D1F',
    cardBorder: 'rgba(245,158,11,0.26)',
    headerBg: '#0B0918',
    headerBorder: 'rgba(245,158,11,0.22)',
    titleColor: '#FEF3C7',
    bodyColor: '#CBD5E1',
    mutedColor: '#94A3B8',
    eyebrowColor: '#FBBF24',
    panelBg: '#120E24',
    panelBorder: 'rgba(245,158,11,0.30)',
    footerBg: '#090714',
    footerBorder: 'rgba(255,255,255,0.06)',
    ctaText: '#111827',
    highlightBg: '#1A142D',
    highlightText: '#FDE68A',
    badgeBg: 'rgba(245,158,11,0.18)',
    badgeText: '#FCD34D',
    defaultAccent: '#F59E0B',
  },
};

export function sanitizeHexColor(raw: string | undefined | null, fallback = '#0EA5E9'): string {
  const clean = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  return fallback;
}

export const BUILTIN_EMAIL_TEMPLATES: Omit<EmailTemplateDto, 'id' | 'usageCount' | 'updatedAt'>[] = [
  {
    slug: 'what_is_qubrix_pdf',
    name: 'What Is Qubrix? (+ Platform PDF)',
    category: 'brochure',
    description:
      'Complete platform introduction explaining Qubrix by Zorted Labs with the auto-generated multi-page Platform Overview PDF attached.',
    subject: 'What Is Qubrix? — Inside Our Quantitative Trading Platform (PDF Guide Attached)',
    preheader: 'Your executive overview PDF of Qubrix by Zorted Labs is attached inside.',
    bodyText: `Hello {{name}},

Thank you for your interest in Qubrix Quantitative Terminal by Zorted Labs.

We have attached our official "What Is Qubrix?" Platform Overview PDF directly to this email so you can review our architecture, modules, live subscription tiers, and automated signal workflows at your own pace.

In short, Qubrix replaces scattered charting tabs and noisy social calls with one institutional-grade workspace — uniting multi-timeframe consensus analysis, automated Entry / TP1 / TP2 / SL trade plans, on-chain whale tracking, and 24/7 Telegram signal delivery.

You can also view or download the latest PDF brochure anytime here:
{{pdf_url}}

When you are ready to explore the terminal live, click below to create your workspace or compare subscription plans.`,
    highlights: [
      'Multi-Timeframe Consensus Engine scoring setups across key intervals',
      'Verified LONG/SHORT Trade Plans with Entry, TP1, TP2 & Stop-Loss',
      'Automated 24/7 Telegram Signal Broadcast with threaded hit tracking',
      'Live Subscription Plans, Paper Trading Replay & On-Chain Whale Flows',
    ],
    ctaLabel: 'Launch Qubrix Terminal',
    ctaPath: '/?auth=1',
    themeOverride: 'executive',
    attachQubrixPdf: true,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'invite_subscription',
    name: 'Invitation to Subscribe (Full Pitch)',
    category: 'invitation',
    description:
      'Warm, high-converting invitation encouraging prospects or members to subscribe to Qubrix with optional coupon code.',
    subject: "You're Invited: Unlock Qubrix Quantitative Signals & Pro Terminal Access",
    preheader: 'Join active traders using automated multi-timeframe setups and 24/7 Telegram alerts.',
    bodyText: `Hello {{name}},

You are officially invited to subscribe to Qubrix Quantitative Terminal — built by Zorted Labs for traders who prefer structured, data-backed setups over guesswork.

Instead of spending hours jumping between indicators and groups, Qubrix scans the market continuously, grades confluence across multiple timeframes, and sends exact Entry, TP1, TP2, and Stop-Loss alerts straight to your workspace and Telegram.

Choose the plan that fits your trading style — from starter market intelligence to full institutional tools and automated Telegram signals.

Have a launch invite code? Apply {{coupon_code}} during checkout to unlock your subscriber discount.

Click below to view live subscription packages and activate your seat today.`,
    highlights: [
      'Automated 24/7 signals — no need to keep your laptop open',
      'Exact Entry, TP1, TP2 & Stop-Loss levels on every setup',
      'Smart Money Order Blocks, Liquidity Sweeps & Whale Flow radar',
      'Flexible plans starting from Free Explorer up to Pro & VIP Desks',
    ],
    ctaLabel: 'View Plans & Subscribe Now',
    ctaPath: '/?tab=packages',
    themeOverride: 'emerald',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'promo_limited_offer',
    name: 'Limited-Time Subscription Discount Offer',
    category: 'marketing',
    description:
      'Urgent promotional campaign featuring a discount percentage and promo coupon token to drive fast paid conversions.',
    subject: 'Limited-Time Offer: Save {{discount_pct}} on Qubrix Pro & VIP Plans',
    preheader: 'Use code {{coupon_code}} before this promotional window closes.',
    bodyText: `Hello {{name}},

For a limited window, we are opening a special subscriber discount on Qubrix Quantitative Terminal by Zorted Labs.

Upgrade your account today and save {{discount_pct}} using checkout code: {{coupon_code}}

Every paid plan unlocks high-conviction quantitative modules, live Bull/Bear radar signals, Smart Money analysis, automated alerts, and deeper AI research quotas designed to sharpen your edge in volatile markets.

Redeem your offer inside the Packages tab before the allocation expires.`,
    highlights: [
      'Instant {{discount_pct}} discount with promo code {{coupon_code}}',
      'Full access to Bull/Bear Radar, Short Signals & Smart Money blocks',
      'Automated TP1 / TP2 / SL verification & replay engine',
      'Cancel or switch tiers anytime from your account panel',
    ],
    ctaLabel: 'Claim {{discount_pct}} Discount',
    ctaPath: '/?tab=packages',
    themeOverride: 'emerald',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'vip_institutional_invite',
    name: 'VIP / Institutional Desk Invitation',
    category: 'invitation',
    description:
      'High-trust luxury invitation tailored for funds, desk managers, and high-volume traders.',
    subject: 'Private Invitation: Qubrix VIP Institutional Desk by Zorted Labs',
    preheader: 'Exclusive access to full quantitative modules, priority signals, and executive reports.',
    bodyText: `Dear {{name}},

We would like to extend a private invitation to join the Qubrix VIP Institutional tier — our flagship research and automated signal environment engineered by Zorted Labs.

Built for serious traders, analysts, and small desks, VIP unlocks every quantitative module across our platform with elevated AI research quotas, downloadable PDF briefs, automated multi-channel alerts, and priority onboarding support.

If you would like a walkthrough or a custom desk package tailored to your team, simply reply directly to this message or review our Platform Overview PDF.

We look forward to welcoming your desk.`,
    highlights: [
      'All quantitative desks, Short Signals & AI Research Terminal unlocked',
      'Executive PDF exports, Forecast Calibration & Strategy Replay tools',
      'Priority onboarding, direct support line & custom package options',
      'Enterprise-grade team access & automated Telegram routing',
    ],
    ctaLabel: 'Explore VIP Institutional Access',
    ctaPath: '/?tab=packages',
    themeOverride: 'royal',
    attachQubrixPdf: true,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'free_to_pro_nudge',
    name: 'Free → Paid Upgrade Conversion',
    category: 'marketing',
    description:
      'Lifecycle conversion email targeting Free tier members to upgrade to Pro or custom paid packages.',
    subject: '{{name}}, unlock the full Qubrix edge from your {{package}} workspace',
    preheader: 'See what unlocks when you upgrade beyond the starter tier.',
    bodyText: `Hello {{name}},

We noticed you are exploring Qubrix on the {{package}} plan — we are glad to have you trading with us!

Right now, several of our highest-impact quantitative tools are locked on your current tier. Upgrading gives you live Bull/Bear radar signals, Smart Money order blocks, expanded AI scans, and priority alert delivery so you never miss a confirmed breakout.

Compare plans side by side inside Qubrix and activate your upgrade in under a minute.`,
    highlights: [
      'Higher daily AI Scanner & Market Intelligence limits',
      'Unlock Smart Money Order Blocks, Fair Value Gaps & Short Signals',
      'Access live automated Telegram trade plan delivery',
      'Full Paper Trading Analytics & Signal Replay history',
    ],
    ctaLabel: 'Upgrade My Workspace',
    ctaPath: '/?tab=packages',
    themeOverride: 'obsidian',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'telegram_signals_promo',
    name: '24/7 Telegram Signals Pass Pitch',
    category: 'marketing',
    description:
      'Dedicated marketing template promoting automated Qubrix Telegram alerts (no laptop required).',
    subject: 'Get Qubrix Trade Signals on Telegram 24/7 — No Laptop Needed',
    preheader: 'Receive Entry, TP1, TP2 & SL replies automatically on your phone.',
    bodyText: `Hello {{name}},

Markets move 24 hours a day — you shouldn't have to keep a browser open just to catch high-conviction setups.

With Qubrix Automated Telegram Signals, our cloud engine monitors the markets continuously and posts verified trade plans directly to Telegram, complete with clean chart cards and reply-threaded TP1, TP2, and Stop-Loss updates.

Even better: once a setup hits TP1 or TP2, our system suppresses noisy follow-up stop-loss spam and never sends orphan alerts for unannounced coins.

Activate your access now and start receiving structured setups straight on mobile.`,
    highlights: [
      'Clean mobile-ready trade plan cards with Entry, TP1, TP2 & SL',
      'Threaded replies for every TP1 / TP2 / SL milestone hit',
      'Smart guardrails suppress orphan & post-TP stop-loss noise',
      'Powered by 24/7 cloud automation — works while you sleep',
    ],
    ctaLabel: 'Activate Signal Access',
    ctaPath: '/?tab=packages',
    themeOverride: 'obsidian',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'product_release_update',
    name: 'Product Release & Feature Update',
    category: 'product',
    description:
      'Clean changelog announcement highlighting newly shipped capabilities inside Qubrix.',
    subject: "What's New in Qubrix — Upgraded Signals, Packages & Mail Studio",
    preheader: 'Major quantitative and workflow upgrades are now live in your workspace.',
    bodyText: `Hello {{name}},

We just deployed a new wave of upgrades across Qubrix Quantitative Terminal for your {{package}} account.

Our engineering team has been focused on faster automated signal execution, cleaner mobile alerts, custom subscription flexibility, and richer reporting across the terminal.

Sign in anytime to explore the latest updates firsthand.`,
    highlights: [
      'Upgraded 24/7 cloud signal automation & threaded Telegram hit replies',
      'Strict orphan-alert & post-TP stop-loss noise suppression',
      'Flexible custom subscription packages & instant feature syncing',
      'New dynamic Platform Overview PDF & branded email templates',
    ],
    ctaLabel: 'See What Is New',
    ctaPath: '/',
    themeOverride: 'obsidian',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'winback_inactive',
    name: 'We Miss You — Re-Engagement Offer',
    category: 'retention',
    description:
      'Retention campaign inviting inactive members or past prospects back with fresh features and an optional coupon.',
    subject: 'Come Back to Qubrix — Fresh Upgrades + {{discount_pct}} Welcome-Back Code',
    preheader: 'A lot has shipped since your last visit to Qubrix.',
    bodyText: `Hello {{name}},

It has been a while since we last saw you inside Qubrix Quantitative Terminal, so we wanted to share a quick update.

Since your last visit, we rebuilt our automated signal pipeline, sharpened multi-timeframe confluence scoring, and launched our full Platform Overview guide so you can review everything at a glance.

To welcome you back, use code {{coupon_code}} for {{discount_pct}} off any eligible upgrade tier.`,
    highlights: [
      'Faster automated cloud signal monitoring & cleaner risk tracking',
      'Upgraded On-Chain Whale Flow & Smart Money dashboards',
      'Welcome-back savings with promo code {{coupon_code}}',
    ],
    ctaLabel: 'Return to Qubrix Terminal',
    ctaPath: '/?tab=packages',
    themeOverride: 'royal',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'partner_agency_outreach',
    name: 'Partner / Agency / Affiliate Outreach',
    category: 'partnership',
    description:
      'B2B outreach template for trading educators, YouTubers, Telegram owners, and marketing agencies.',
    subject: 'Partnership Invitation: Earn Recurring Revenue with Qubrix (Zorted Labs)',
    preheader: 'Partner with Qubrix to offer quantitative signals & analytics to your community.',
    bodyText: `Hello {{name}},

I am reaching out from Zorted Labs regarding a strategic partnership around Qubrix Quantitative Terminal.

If you run a trading community, newsletter, education hub, or marketing agency, we would love to equip your audience with Qubrix — featuring automated multi-timeframe crypto signals, institutional analytics, and custom co-branded subscription packages.

I have attached our official "What Is Qubrix?" Platform Overview PDF so you can inspect the full product suite. Reply directly to this email if you would like to discuss partner terms or custom affiliate links.`,
    highlights: [
      'High-retention SaaS platform built for daily active traders',
      'Custom agency tracking links, license keys & payout dashboards',
      'Flexible subscription packages tailored to your community',
      'Dedicated Zorted Labs onboarding & promotional toolkit',
    ],
    ctaLabel: 'Review Platform & Partner Portal',
    ctaPath: '/?auth=1',
    themeOverride: 'executive',
    attachQubrixPdf: true,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'formal_notice',
    name: 'Official Memorandum / Direct Notice',
    category: 'official',
    description:
      'Formal Zorted Labs correspondence for partners, enterprise clients, or account notifications.',
    subject: 'Official Correspondence — Zorted Labs / Qubrix Desk',
    preheader: 'Formal notice from the Qubrix Quantitative Terminal team.',
    bodyText: `Dear {{name}},

Please find our official correspondence regarding your account or recent inquiry with Zorted Labs / Qubrix Quantitative Terminal.

Please retain this email for your records. If you require additional documentation, verification, or direct follow-up, simply reply to this message and our desk will assist you promptly.

Reference Portal: {{app_url}}`,
    highlights: [],
    ctaLabel: 'Visit Official Portal',
    ctaPath: '/',
    themeOverride: 'executive',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
  {
    slug: 'maintenance_notice',
    name: 'Scheduled Platform Maintenance Notice',
    category: 'official',
    description:
      'Clear operational alert notifying members of planned database or feed maintenance.',
    subject: 'Notice: Scheduled Maintenance — Qubrix Quantitative Terminal',
    preheader: 'Brief planned calibration window for market feeds and database stability.',
    bodyText: `Hello {{name}},

Please be advised that Qubrix Quantitative Terminal will undergo a brief scheduled maintenance and data-feed calibration window shortly.

During this window, live chart streams and automated signals may pause momentarily and will resume automatically once health checks confirm normal operation. No action is required on your part.`,
    highlights: [
      'Account data, watchlists & subscriptions remain completely safe',
      'Automated signal engine resumes immediately after calibration',
    ],
    ctaLabel: 'Open Qubrix Status & Terminal',
    ctaPath: '/',
    themeOverride: 'obsidian',
    attachQubrixPdf: false,
    isBuiltin: true,
    isActive: true,
  },
];
