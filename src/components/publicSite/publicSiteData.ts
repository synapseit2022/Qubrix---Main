import type { PaymentRailsCatalogDto } from '../../types/management.ts';
import type { AgencyWhiteLabelConfigDto } from '../../types/agency.ts';

export type PublicPageId =
  | 'home'
  | 'about'
  | 'features'
  | 'crypto'
  | 'alpha'
  | 'stocks'
  | 'ai_quant'
  | 'markets'
  | 'signals'
  | 'vip'
  | 'plans'
  | 'affiliate'
  | 'partnerships'
  | 'academy'
  | 'research'
  | 'blog'
  | 'contact'
  | 'faq'
  | 'security'
  | 'disclaimer'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'careers';

export interface PublicShowcaseData {
  generatedAt: number;
  versionTag: string;
  shippedCount: number;
  market: {
    overallSentiment: string;
    trackedAssets: number;
    bullishCount: number;
    topCrypto: Array<{
      symbol: string;
      name: string;
      price: number;
      change24hPct: number;
      signalLabel: string;
      signalScore: number;
    }>;
  };
  alpha: {
    totalTokens: number;
    binanceCount: number;
    bybitCount: number;
    topAlpha: Array<{
      symbol: string;
      name: string;
      venue: string;
      price: number;
      change24hPct: number;
      volume24hUsd: number;
    }>;
  };
  accuracy: {
    cryptoDirectionalAccPct: number | null;
    cryptoGradedCount: number;
    alphaDirectionalAccPct: number | null;
    alphaGradedCount: number;
  };
  packages: Array<{
    slug: string;
    name: string;
    tagline: string;
    priceLabel: string;
    dailyAiLimit: number;
    targetAudience: string;
    isActive: boolean;
    features: Record<string, boolean>;
  }>;
  supportedRailsSummary: string[];
  railsCatalog?: PaymentRailsCatalogDto;
}

export interface PublicPageContext {
  showcase: PublicShowcaseData | null;
  loading: boolean;
  onRefresh: () => void;
  onNavigate: (page: PublicPageId) => void;
  onOpenAuth: (opts?: {
    mode?: 'signin' | 'signup' | 'buy';
    plan?: 'pro' | 'vip';
    focusCoupon?: boolean;
  }) => void;
  onOpenAgencyPortal?: (tab?: 'login' | 'register') => void;
  whiteLabelPartner?: AgencyWhiteLabelConfigDto | null;
}

export interface NavGroupItem {
  id: PublicPageId;
  label: string;
  shortDesc?: string;
  children?: Array<{ id: PublicPageId; label: string; desc: string }>;
}

export const MAIN_NAV_GROUPS: NavGroupItem[] = [
  { id: 'home', label: 'Home' },
  {
    id: 'features',
    label: 'Platform',
    children: [
      { id: 'features', label: 'Platform Overview', desc: 'Complete Qubrix intelligence ecosystem' },
      { id: 'ai_quant', label: 'AI & Quantitative Research', desc: 'Models, validation & research prototypes' },
      { id: 'signals', label: 'Signals & Analysis', desc: 'Structural levels & conflict guardrails' },
      { id: 'security', label: 'Security & Technology', desc: 'AES-256-GCM vault & architecture' },
    ],
  },
  {
    id: 'markets',
    label: 'Market Intelligence',
    children: [
      { id: 'markets', label: 'Live Market Preview', desc: 'Public market snapshot & demo charts' },
      { id: 'crypto', label: 'Crypto Market Intelligence', desc: 'Spot, perpetuals, SMC & order flow' },
      { id: 'stocks', label: 'Stock & ETF Intelligence', desc: 'US equities, macro & earnings gates' },
    ],
  },
  { id: 'alpha', label: 'Alpha Zone' },
  {
    id: 'research',
    label: 'Research',
    children: [
      { id: 'research', label: 'Research & Insights', desc: 'Publications, reports & commentary' },
      { id: 'academy', label: 'Qubrix Academy', desc: 'Quantitative finance & trading guides' },
      { id: 'blog', label: 'Updates & Notes', desc: 'Platform releases & announcements' },
    ],
  },
  {
    id: 'plans',
    label: 'Pricing',
    children: [
      { id: 'plans', label: 'Pricing & Membership', desc: 'Starter, Pro Quant & VIP Institutional' },
      { id: 'vip', label: 'VIP Membership', desc: 'Community rooms & priority desk access' },
    ],
  },
  {
    id: 'about',
    label: 'About',
    children: [
      { id: 'about', label: 'About Qubrix', desc: 'Zorted Labs vision & philosophy' },
      { id: 'partnerships', label: 'Partnerships & Affiliates', desc: 'Universities, desks & reseller keys' },
      { id: 'contact', label: 'Contact & Support', desc: 'Direct enquiries & business desk' },
      { id: 'faq', label: 'FAQ', desc: 'General, technical & billing answers' },
      { id: 'careers', label: 'Careers', desc: 'Join Zorted Labs engineering' },
    ],
  },
];

export const FOOTER_COLUMNS: Array<{
  heading: string;
  links: Array<{ id: PublicPageId; label: string }>;
}> = [
  {
    heading: 'Company',
    links: [
      { id: 'about', label: 'About Us' },
      { id: 'contact', label: 'Contact Us' },
      { id: 'partnerships', label: 'Partnerships' },
      { id: 'affiliate', label: 'Affiliate Programme' },
      { id: 'careers', label: 'Careers' },
    ],
  },
  {
    heading: 'Products',
    links: [
      { id: 'features', label: 'Platform Features' },
      { id: 'crypto', label: 'Crypto Intelligence' },
      { id: 'alpha', label: 'Alpha Zone' },
      { id: 'stocks', label: 'Stock & ETF Intelligence' },
      { id: 'markets', label: 'Live Market Preview' },
      { id: 'plans', label: 'Pricing & Subscription' },
    ],
  },
  {
    heading: 'Resources',
    links: [
      { id: 'academy', label: 'Qubrix Academy' },
      { id: 'research', label: 'Research & Insights' },
      { id: 'blog', label: 'Blog / News' },
      { id: 'signals', label: 'Trading Signals' },
      { id: 'vip', label: 'VIP Membership' },
      { id: 'faq', label: 'FAQ' },
    ],
  },
  {
    heading: 'Legal & Trust',
    links: [
      { id: 'security', label: 'Security & Technology' },
      { id: 'terms', label: 'Terms & Conditions' },
      { id: 'privacy', label: 'Privacy Policy' },
      { id: 'disclaimer', label: 'Risk Disclosure' },
      { id: 'refund', label: 'Refund & Cancellation' },
    ],
  },
];

export const ACADEMY_TRACKS = [
  {
    id: 'vpvr',
    category: 'Market Structure & VPVR',
    level: 'Intermediate',
    duration: '12 min guide',
    title: 'How VPVR Structural Snapping Replaces Arbitrary % Targets',
    summary:
      'Learn why snapping Stop Loss and Take-Profit levels onto real High-Volume Nodes (HVN) and Value Area boundaries avoids liquidity sweeps and improves hit rate.',
    takeaways: [
      'Identify Point of Control (POC), Value Area High (VAH), and Value Area Low (VAL) across 240+ candles.',
      'Place invalidation stops beyond low-volume pockets rather than tight fixed-percentage offsets.',
      'Use TP1 for high-probability de-risking at structural resistance and TP2 for trend extensions.',
    ],
  },
  {
    id: 'mtf',
    category: 'Multi-Timeframe Analysis',
    level: 'Core Workflow',
    duration: '10 min guide',
    title: 'Reading 6-Timeframe Consensus (5m, 15m, 1h, 4h, 12h, 1d)',
    summary:
      'Understand how Qubrix resolves conflicts between short-term scalping impulses and higher-timeframe institutional trend direction before issuing LONG or SHORT setups.',
    takeaways: [
      'Avoid counter-trend traps by verifying HTF (4h/12h/1d) alignment before entering on 15m triggers.',
      'Recognize WAIT / Conflicted states when HTF trend opposes LTF order flow.',
      'Use R:R ratios above 1.8:1 alongside alignment confidence >= 65% for selective execution.',
    ],
  },
  {
    id: 'alpha',
    category: 'Alpha Zone & Liquidity',
    level: 'Specialized',
    duration: '9 min guide',
    title: 'Navigating Binance Alpha & Bybit Innovation Without Thin-Pool Traps',
    summary:
      'Discover how emerging on-chain and innovation zone tokens behave differently from Tier-1 liquidity pairs, and how ST/thin-pool guards protect capital.',
    takeaways: [
      'Distinguish genuine turnover breakouts from artificial single-candle wicks on low-float pairs.',
      'Require 24H volume floors and Longs-Only structural guards when scanning Alpha tokens.',
      'Combine catalyst monitoring (TGE, airdrop, listing momentum) with disciplined ATR-scaled stops.',
    ],
  },
  {
    id: 'risk',
    category: 'Risk & Sizing',
    level: 'Essential',
    duration: '8 min guide',
    title: 'Fixed-Fractional Position Sizing & Kelly-Bounded Capital Protection',
    summary:
      'Turn any Entry and Stop Loss price into an exact USD notional size so losing streaks never jeopardize long-term compounding.',
    takeaways: [
      'Cap single-trade portfolio risk between 0.5% and 2.0% of total trading capital.',
      'Compute position size dynamically as (Account × Risk %) ÷ Stop Distance %.',
      'Practice zero-risk execution inside the Qubrix Paper Trading ledger before committing live funds.',
    ],
  },
];

export const RESEARCH_PAPERS = [
  {
    id: 'closed-loop-calibration',
    tag: 'Methodology',
    date: 'December 2026',
    readTime: '6 min read',
    title: 'Closed-Loop Platt Calibration: Why Separate Models Matter for Major Spot vs. Alpha Zone',
    abstract:
      'Empirical analysis showing why emerging Web3 Alpha tokens require dedicated prior win-rate scaling (`alpha_global`) distinct from deep-liquidity BTC/ETH futures order books.',
    body: [
      'Raw signal scores (-100 to +100) from technical momentum indicators exhibit dramatically different hit rates across asset classes. Deep-liquidity pairs like BTC and ETH respect structural order blocks and mean-revert smoothly around VWAP and VPVR levels, whereas emerging Binance Alpha and Bybit Innovation tokens exhibit fat-tailed breakout distributions.',
      'Qubrix solves this by maintaining isolated closed-loop grading ledgers for Crypto Spot/Perps, Alpha Zone tokens, and US Equities. When historical predictions reach expiry, our evaluation engine logs the realized directional outcome, highest target reached (TP1/TP2), and maximum adverse excursion.',
      'Updated calibration parameters feed directly into subsequent probability bounds (`bullishProb` and `tp1HitProbPct`), ensuring traders inspect empirical odds calibrated to actual recent exchange behavior rather than static textbook assumptions.',
    ],
  },
  {
    id: 'ttm-squeeze-regime',
    tag: 'Volatility Study',
    date: 'December 2026',
    readTime: '5 min read',
    title: 'Bollinger–Keltner Volatility Compression Coils Preceding Cross-Venue Expansion',
    abstract:
      'How monitoring synchronized volatility squeezes alongside derivatives open-interest buildup identifies breakout candidates ahead of volume expansion.',
    body: [
      'Periods of abnormally low realized variance frequently precede directional repricing across perpetual futures markets. When Bollinger Bands contract cleanly inside Keltner Channels, passive liquidity clusters tightly around equilibrium.',
      'By pairing TTM Squeeze detection with Binance & Bybit funding rate neutrality and positive Cumulative Volume Delta (CVD) divergence, Qubrix highlights assets poised for clean impulse expansion before crowded breakout chasing begins.',
    ],
  },
  {
    id: 'equity-crypto-spillover',
    tag: 'Macro & Equities',
    date: 'November 2026',
    readTime: '7 min read',
    title: 'Session-Scaled US Equities Modeling & Cross-Asset Beta Around Major Macro Windows',
    abstract:
      'Aligning 6.5-hour US market session horizons with 24/7 crypto liquidity windows during London–New York overlap hours.',
    body: [
      'Equity benchmarks such as SPY, QQQ, and high-beta AI leaders trade discrete 6.5-hour core sessions punctuated by overnight gaps and quarterly earnings catalysts. Applying naive 24-hour crypto rolling windows to equity candles systematically misprices overnight jump risk.',
      'Qubrix scales equity forecasting horizons to active NYSE/NASDAQ session hours and enforces an automated Earnings Edge Gate when upcoming corporate reports sit inside the active forecast horizon.',
    ],
  },
];

export const BLOG_POSTS = [
  {
    id: 'v38-luxury-release',
    badge: 'Product Release',
    date: 'December 2026',
    title: 'Qubrix Release v3.8: Full 6-TF MTF Acceleration, Public Website & Luxury UI',
    summary:
      'Introducing sub-second warm universe caching, faster parallel multi-timeframe radar enrichment, Admin Payment Gateway switches, and the Qubi interactive concierge.',
    highlights: [
      '6-worker parallel MTF radar pool with shared BTC/ETH/macro batch context.',
      'Granular Admin controls to toggle Crypto, Manual, Auto-Link, and Stripe rails live.',
      'Redesigned public website featuring interactive market previews, Academy & full policies.',
    ],
  },
  {
    id: 'alpha-radar-guardrails',
    badge: 'Alpha Intelligence',
    date: 'December 2026',
    title: 'Inside Alpha Long Radar: Why Thin-Pool & ST Protections Are Essential for Innovation Pairs',
    summary:
      'How Zorted Labs hardened Binance Alpha and Bybit Innovation screening with directional guards, structural TP1/TP2 projection, and dedicated Alpha Goal Accuracy grading.',
    highlights: [
      'Live coverage spanning hundreds of Binance Alpha & Bybit Innovation pairs.',
      'Explicit slippage and liquidity floor guards preventing illiquid wick false positives.',
      'Instant handoff from Alpha Explorer into multi-horizon Alpha Predictor & Radar.',
    ],
  },
  {
    id: 'institutional-security-vault',
    badge: 'Engineering',
    date: 'November 2026',
    title: 'Zero-Trust Key Isolation: How AES-256-GCM Protects Read-Only Exchange Connections',
    summary:
      'A closer look at Qubrix infrastructure security across Firebase Authentication, server-side RBAC enforcement, and encrypted read-only portfolio synchronization.',
    highlights: [
      'Per-record initialization vectors and authenticated encryption for stored API keys.',
      'Strict read-only sync scope enforcing zero withdrawal capability.',
      'Full Admin audit trails across membership upgrades, license keys, and manual payouts.',
    ],
  },
];

export const FAQ_ITEMS = [
  {
    category: 'Platform & Data',
    q: 'What makes Qubrix different from standard charting tools or alert bots?',
    a: 'Qubrix unifies live Binance & Bybit market discovery, dedicated Alpha Zone screening, US Equities forecasting, VPVR-snapped MTF Consensus trade plans (Entry, SL, TP1, TP2), and closed-loop historical accuracy grading inside one platform rather than splitting alerts, charts, and verification across separate tools.',
  },
  {
    category: 'Platform & Data',
    q: 'Do I need to connect exchange API keys to use Qubrix?',
    a: 'No. Market exploration, MTF Radar setups, Alpha Zone screening, 12-horizon ML predictions, Paper Trading, and PDF Pocketbook reports all work immediately without connecting personal exchange keys. Connecting read-only keys is strictly optional for portfolio sync.',
  },
  {
    category: 'Accuracy & Signals',
    q: 'Why can a signal display WAIT or No Setup instead of forcing LONG/SHORT?',
    a: 'If higher timeframes (4h/12h/1d) conflict with short-term momentum, or volatility/liquidity filters fail our Edge Gate, Qubrix deliberately outputs WAIT to protect users from low-conviction chop.',
  },
  {
    category: 'Accuracy & Signals',
    q: 'How are Goal Accuracy percentages computed?',
    a: 'When predictions or radar calls expire at their target horizon, our closed-loop grader evaluates actual exchange OHLCV candles to lock whether directional bias and TP1/TP2 targets were reached, feeding separate accuracy metrics for Crypto Spot and Alpha Zone.',
  },
  {
    category: 'Accuracy & Signals',
    q: 'What do "Graded" and "Hits" mean on the Tabulation Sheet?',
    a: 'Graded counts calls whose target window has completed (or already touched TP1, TP2, or Stop-Loss) and are officially scored against real market candles—Pending calls are excluded until settled. Hits counts how many graded calls reached their primary goal (TP1) or stretch goal (TP2) before hitting Stop-Loss. The sheet shows this as Hits / Graded.',
  },
  {
    category: 'Accuracy & Signals',
    q: 'What is the difference between "ML Calls" and "Radar Calls"?',
    a: 'Radar Calls are directional signals logged by the live Bull/Bear Radar and Alpha Long Radar scanners using multi-timeframe structure. ML Calls are price-idea forecasts logged by the 12-horizon machine learning forecasting engine whenever a directional bias or high conviction score is generated.',
  },
  {
    category: 'Accuracy & Signals',
    q: 'What do TP1, TP2, DIR OK, PENDING, SL, MISS, Avg Locked Return, and the Excel colors mean?',
    a: 'TP1 HIT and TP2 HIT (Green in Excel) mean the call reached its primary or stretch profit target before Stop-Loss. DIR OK (Blue) means price finished in the predicted direction at expiry without reaching TP1. PENDING (Amber) means the call is still active and shows live % progress toward TP1. SL HIT and MISS (Red) mean the call hit Stop-Loss or expired in the wrong direction. Avg Locked Return % averages only finalized, settled calls so live pending prices never skew historical results.',
  },
  {
    category: 'Billing & Crypto Rails',
    q: 'Which payment methods are supported for Pro Quant and VIP Institutional packages?',
    a: 'You can pay using multi-chain Crypto transfers (USDC on Base/Arbitrum/ERC-20, USDT TRC-20/ERC-20/BEP-20, BTC, ETH, SOL), Manual Bank Wire / Wise / Zelle settlement, Automatic Payment Links, Stripe Cards (where enabled), or an instant Agency License Key / Promo Coupon.',
  },
  {
    category: 'Billing & Crypto Rails',
    q: 'How quickly does my account unlock after a Crypto or Manual Bank transfer?',
    a: 'Supported auto-verify USDC transfers unlock automatically once verified. Manual USDT TRC-20/BEP-20 and bank transfers enter our priority Admin Verification Queue and unlock as soon as our treasury desk confirms the transaction hash or reference ID.',
  },
  {
    category: 'VIP & Community',
    q: 'What is included in the VIP Membership & Discord/Telegram community?',
    a: 'VIP Institutional unlocks higher daily AI research quotas, full MTF Consensus plans, priority support, private VIP Telegram alert feeds, live Discord Voice Channel market reviews during London/New York sessions, and VIP analyst desk briefings.',
  },
  {
    category: 'Partnerships & Affiliates',
    q: 'How do the Affiliate Programme and Agency White-Label portals work?',
    a: 'Approved partners receive referral links, recurring commission tracking, optional bulk Pro/VIP License Key minting, and the option to launch a custom co-branded white-label storefront powered by Zorted Labs infrastructure.',
  },
  {
    category: 'Security',
    q: 'How does Qubrix secure my login, personal settings, and exchange keys?',
    a: 'Authentication runs via verified Firebase Identity tokens checked on every backend API call. Optional portfolio sync keys are encrypted with AES-256-GCM at rest, isolated in PostgreSQL, and never require withdrawal permissions.',
  },
  {
    category: 'Security',
    q: 'Does Qubrix provide personalized financial advice or trade on my behalf automatically?',
    a: 'No. Qubrix is a quantitative analytics and research software platform by Zorted Labs. Every forecast, radar level, and risk calculation is probabilistic and educational; you remain solely responsible for every execution decision.',
  },
];
