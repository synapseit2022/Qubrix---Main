import type { FeatureControlDto, PackageSlug, SubscriptionPackageDto } from '../types/access.ts';
import type {
  AlphaMarketOverview,
  CoinSummaryQuant,
  GlobalMarketOverview,
  PaperTradeRecord,
  StockMarketOverview,
} from '../types/quant.ts';

export type PocketbookPreset = 'full' | 'pitch' | 'trader' | 'academy';
export type PocketbookTheme = 'editorial_light' | 'terminal_dark';
export type PocketbookSubTab = 'academy' | 'showcase' | 'howto' | 'pdf_studio';
export type PocketbookJacketStyle =
  | 'sapphire_hardcover'
  | 'obsidian_vault'
  | 'ivory_press'
  | 'emerald_desk';

export interface PocketbookJacketMeta {
  id: PocketbookJacketStyle;
  name: string;
  subtitle: string;
  swatchHex: string;
  accentHex: string;
  lightAccentHex: string;
  darkAccentHex: string;
  accentRgb: [number, number, number];
  lightAccentRgb: [number, number, number];
  darkAccentRgb: [number, number, number];
  badgeFillRgb: [number, number, number];
  spineSoftRgb: [number, number, number];
  spineCss: string;
  foilBadgeTextClass: string;
}

export const DEFAULT_JACKET_STYLE: PocketbookJacketStyle = 'sapphire_hardcover';

export const POCKETBOOK_JACKET_THEMES: PocketbookJacketMeta[] = [
  {
    id: 'sapphire_hardcover',
    name: 'Sapphire Hardcover',
    subtitle: 'Midnight navy cloth & sky foil',
    swatchHex: '#0EA5E9',
    accentHex: '#38BDF8',
    lightAccentHex: '#0369A1',
    darkAccentHex: '#38BDF8',
    accentRgb: [2, 132, 199],
    lightAccentRgb: [3, 105, 161],
    darkAccentRgb: [56, 189, 248],
    badgeFillRgb: [2, 132, 199],
    spineSoftRgb: [15, 32, 66],
    spineCss: 'linear-gradient(175deg, #0F2042 0%, #091326 60%, #050914 100%)',
    foilBadgeTextClass: '!text-sky-300',
  },
  {
    id: 'obsidian_vault',
    name: 'Obsidian Vault',
    subtitle: 'Graphite slate & indigo platinum',
    swatchHex: '#6366F1',
    accentHex: '#818CF8',
    lightAccentHex: '#4338CA',
    darkAccentHex: '#A5B4FC',
    accentRgb: [99, 102, 241],
    lightAccentRgb: [67, 56, 202],
    darkAccentRgb: [165, 180, 252],
    badgeFillRgb: [79, 70, 229],
    spineSoftRgb: [24, 24, 37],
    spineCss: 'linear-gradient(175deg, #1E1E2E 0%, #11131D 62%, #07080D 100%)',
    foilBadgeTextClass: '!text-indigo-300',
  },
  {
    id: 'ivory_press',
    name: 'Archival Amber',
    subtitle: 'Warm espresso buckram & gold',
    swatchHex: '#D97706',
    accentHex: '#F59E0B',
    lightAccentHex: '#B45309',
    darkAccentHex: '#FBBF24',
    accentRgb: [217, 119, 6],
    lightAccentRgb: [180, 83, 9],
    darkAccentRgb: [251, 191, 36],
    badgeFillRgb: [180, 83, 9],
    spineSoftRgb: [45, 29, 14],
    spineCss: 'linear-gradient(175deg, #2D1D0E 0%, #1C1208 62%, #0E0904 100%)',
    foilBadgeTextClass: '!text-amber-300',
  },
  {
    id: 'emerald_desk',
    name: 'Emerald Desk',
    subtitle: 'Deep forest linen & mint crest',
    swatchHex: '#10B981',
    accentHex: '#34D399',
    lightAccentHex: '#047857',
    darkAccentHex: '#34D399',
    accentRgb: [5, 150, 105],
    lightAccentRgb: [4, 120, 87],
    darkAccentRgb: [52, 211, 153],
    badgeFillRgb: [5, 150, 105],
    spineSoftRgb: [9, 44, 34],
    spineCss: 'linear-gradient(175deg, #092C22 0%, #071F18 62%, #04110D 100%)',
    foilBadgeTextClass: '!text-emerald-300',
  },
];

export function getPocketbookJacketTheme(
  style: PocketbookJacketStyle = DEFAULT_JACKET_STYLE
): PocketbookJacketMeta {
  return (
    POCKETBOOK_JACKET_THEMES.find((t) => t.id === style) ?? POCKETBOOK_JACKET_THEMES[0]
  );
}

export type WatermarkPreset =
  | 'none'
  | 'client_nda'
  | 'internal_only'
  | 'draft_preview'
  | 'custom';

export type WatermarkDensity = 'subtle' | 'standard' | 'bold';
export type WatermarkPlacement = 'diagonal' | 'tiled' | 'diagonal_and_footer';

export interface WatermarkConfig {
  preset: WatermarkPreset;
  customText: string;
  density: WatermarkDensity;
  placement: WatermarkPlacement;
}

export const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  preset: 'none',
  customText: 'QUBRIX EDITION — [CLIENT NAME]',
  density: 'standard',
  placement: 'diagonal_and_footer',
};

export function getWatermarkOpacity(density: WatermarkDensity): number {
  if (density === 'subtle') return 0.06;
  if (density === 'bold') return 0.16;
  return 0.1;
}

export function resolveSecurityWatermarkText(
  config: WatermarkConfig,
  preparedFor?: string
): string {
  if (!config || config.preset === 'none') return '';
  const clientLabel = (preparedFor || '').trim().toUpperCase();

  let raw = '';
  switch (config.preset) {
    case 'client_nda':
      raw = clientLabel ? `PRIVATE & NDA PROTECTED — ${clientLabel}` : 'PRIVATE & NDA PROTECTED';
      break;
    case 'internal_only':
      raw = 'INTERNAL ZORTED LABS — DO NOT CIRCULATE';
      break;
    case 'draft_preview':
      raw = clientLabel ? `REVIEW DRAFT — ${clientLabel}` : 'REVIEW DRAFT EDITION';
      break;
    case 'custom': {
      const fallbackToken = clientLabel || 'QUBRIX EDITION';
      raw = (config.customText || '').trim() || `QUBRIX EDITION — ${fallbackToken}`;
      raw = raw
        .replace(/\[CLIENT NAME\]/gi, fallbackToken)
        .replace(/\{CLIENT\}/gi, fallbackToken);
      break;
    }
    default:
      raw = '';
  }

  return raw.slice(0, 96);
}

export interface PocketbookLiveContext {
  overview: GlobalMarketOverview | null;
  summaries: CoinSummaryQuant[];
  alphaOverview: AlphaMarketOverview | null;
  stockOverview: StockMarketOverview | null;
  paperTrades: PaperTradeRecord[];
  packages: SubscriptionPackageDto[];
  features: FeatureControlDto[];
  versionTag?: string;
}

export interface ManualLiveSnapshotMetrics {
  trackedCryptoCount: number;
  trackedStockCount: number;
  alphaTotalCount: number;
  binanceAlphaCount: number;
  bybitAlphaCount: number;
  topAlphaSymbol: string | null;
  topAlphaChangePct: number | null;
  btcPrice: number | null;
  btcChange24hPct: number | null;
  ethPrice: number | null;
  solPrice: number | null;
  totalVolume24hUsd: number | null;
  fearGreedValue: number | null;
  fearGreedLabel: string;
  bullishBreadthPct: number;
  paperTradesCount: number;
  activePackageCount: number;
  featureCount: number;
}

export type ScreenPreviewKind =
  | 'onboarding_portal'
  | 'overview_pulse'
  | 'scanner_terminal'
  | 'quant_smc'
  | 'coin_details_decoder'
  | 'radar_accuracy'
  | 'whale_liquidation'
  | 'alpha_predictor'
  | 'alpha_long_radar'
  | 'equities_macro'
  | 'paper_switchboard'
  | 'backtest_lab'
  | 'enterprise_suite';

export interface ManualModuleChapter {
  id: string;
  chapterNum: string;
  title: string;
  menuGroup: string;
  tabTarget: string;
  tagline: string;
  whatItIs: string;
  howToUseSteps: string[];
  keyCapabilities: string[];
  screenKind: ScreenPreviewKind;
  screenCaption: string;
  audienceTags: Array<'trader' | 'pitch' | 'admin'>;
  bestFor?: string;
  dataSources?: string;
  routePath?: string;
  proTip?: string;
}

export interface ManualRoadmapPlanItem {
  phase: string;
  horizon: string;
  title: string;
  summary: string;
  deliverables: string[];
}

export interface ManualQuantPillar {
  name: string;
  weight: string;
  range: string;
  summary: string;
}

export interface ManualGlossaryItem {
  term: string;
  category: string;
  definition: string;
}

export interface ManualPersonaItem {
  role: string;
  focus: string;
  primaryDesks: string;
  outcome: string;
}

export interface ManualBasicSetupItem {
  num: string;
  title: string;
  where: string;
  summary: string;
  tip: string;
}

export interface ManualNavDirectoryGroup {
  group: string;
  accent: string;
  audience: string;
  routes: string[];
  purpose: string;
}

export interface ManualWebsiteSpecRow {
  layer: string;
  stack: string;
  endpointsOrModules: string;
  guarantee: string;
}

export interface QubrixPocketbookBlueprint {
  preset: PocketbookPreset;
  theme: PocketbookTheme;
  preparedFor: string;
  versionTag: string;
  metrics: ManualLiveSnapshotMetrics;
  chapters: ManualModuleChapter[];
  quickStartSteps: Array<{
    step: string;
    title: string;
    detail: string;
    targetTab: string;
  }>;
  showcasePlans: ManualRoadmapPlanItem[];
  quantPillars: ManualQuantPillar[];
  glossaryTerms: ManualGlossaryItem[];
  packagesSummary: Array<{
    slug: PackageSlug;
    name: string;
    priceLabel: string;
    targetAudience: string;
    dailyAiLimit: number;
    tagline: string;
  }>;
}

export function extractLiveSnapshotMetrics(ctx: PocketbookLiveContext): ManualLiveSnapshotMetrics {
  const btc = ctx.summaries.find((c) => c.asset.symbol === 'BTC');
  const eth = ctx.summaries.find((c) => c.asset.symbol === 'ETH');
  const sol = ctx.summaries.find((c) => c.asset.symbol === 'SOL');

  const greenCount = ctx.summaries.filter((c) => c.asset.change24hPct > 0).length;
  const bullishBreadthPct =
    ctx.summaries.length > 0 ? Math.round((greenCount / ctx.summaries.length) * 100) : 52;

  const alphaTokens = ctx.alphaOverview?.tokens ?? [];
  const topAlpha =
    [...alphaTokens]
      .filter((t) => t.volume24hUsd >= 50_000)
      .sort((a, b) => b.change24hPct - a.change24hPct)[0] ?? alphaTokens[0];

  return {
    trackedCryptoCount: ctx.summaries.length,
    trackedStockCount: ctx.stockOverview?.trackedStocksCount ?? 0,
    alphaTotalCount: ctx.alphaOverview?.totalCount ?? alphaTokens.length,
    binanceAlphaCount: ctx.alphaOverview?.binanceAlphaCount ?? 0,
    bybitAlphaCount: ctx.alphaOverview?.bybitAlphaCount ?? 0,
    topAlphaSymbol: topAlpha?.symbol ?? null,
    topAlphaChangePct: topAlpha ? Number(topAlpha.change24hPct.toFixed(1)) : null,
    btcPrice: btc?.asset.currentPrice ?? null,
    btcChange24hPct: btc ? Number(btc.asset.change24hPct.toFixed(2)) : null,
    ethPrice: eth?.asset.currentPrice ?? null,
    solPrice: sol?.asset.currentPrice ?? null,
    totalVolume24hUsd: ctx.overview?.totalVolume24hUsd ?? null,
    fearGreedValue: ctx.overview?.fearGreedIndex?.value ?? null,
    fearGreedLabel: ctx.overview?.fearGreedIndex?.classification ?? 'Neutral',
    bullishBreadthPct,
    paperTradesCount: ctx.paperTrades.length,
    activePackageCount: ctx.packages.length || 3,
    featureCount: ctx.features.length || 16,
  };
}

export const QUBRIX_USER_PERSONAS: ManualPersonaItem[] = [
  {
    role: 'Retail & Alpha Traders',
    focus: 'Daily Crypto, Alpha Zone & Equities Setups',
    primaryDesks: 'Overview, Coin Details, Alpha Long Radar, Alpha Predictor',
    outcome: 'Filter noise, inspect Entry/TP1/TP2/SL bands, and practice risk-free via Paper Journal.',
  },
  {
    role: 'Quant Research Desks',
    focus: 'Multi-Timeframe Structure, SMC/VPVR & Audited Hit Rates',
    primaryDesks: 'Bull/Bear Radar, Goal Accuracy, Backtesting Lab',
    outcome: 'Evaluate setups with Entry/TP1/TP2/SL bands and verify statistical edge on settled candles.',
  },
  {
    role: 'Enterprise Teams & Agencies',
    focus: 'Client Reporting, Payroll, Official Docs & Team Collaboration',
    primaryDesks: 'Business OS, HRM Payroll, Letterhead Studio, Employee Chat',
    outcome: 'Coordinate OKRs/SOPs, issue sealed .docx/PDF letters, and track partner referrals.',
  },
  {
    role: 'Platform Admins & Support',
    focus: '4-Role RBAC, Payment Verification, Feature Kill-Switches',
    primaryDesks: 'Admin Control, Feature Switchboard, Version & Upgrades, Support Desk',
    outcome: 'Approve manual/crypto checkouts, override per-user limits, and publish live changelogs.',
  },
];

export const QUBRIX_BASIC_SETUP_GUIDE: ManualBasicSetupItem[] = [
  {
    num: 'B1',
    title: 'Explore Public Customer Showcase Portal',
    where: '4 Public Pages: Showcase / Desks / Pricing & Checkout / FAQ',
    summary:
      'Before even signing in, prospective traders can browse live market previews, platform desks, subscription tiers, and security guarantees across 4 clean frontend viewer pages.',
    tip: 'Share the Showcase route directly with clients or investors as a live product walkthrough.',
  },
  {
    num: 'B2',
    title: 'Authenticate via Firebase Auth & Role Routing',
    where: 'Sign In / Create Account / Session Persistence',
    summary:
      'Sessions use secure Firebase ID tokens paired with server-side RBAC checks (Member, Support, AppTester, Admin) so personal watchlists, paper trades, and API limits sync everywhere.',
    tip: 'Use Account -> Settings anytime to rotate password or test Web Audio chimes.',
  },
  {
    num: 'B3',
    title: 'Master Command Palette (Ctrl+K), Theme & Audio',
    where: 'Global Header Bar & Footer Controls',
    summary:
      'Press Ctrl+K / Cmd+K anywhere to jump to BTC, NVDA, any Alpha token, or any desk tab in under a second. Toggle Light/Dark themes and subtle Web Audio feedback without interrupting focus.',
    tip: 'Enable Longs-Only global guard in header or Switchboard if you trade spot accounts exclusively.',
  },
  {
    num: 'B4',
    title: 'Customize Workspace via Self-Serve Switchboard',
    where: 'Account & Plan -> Feature Switchboard',
    summary:
      'Hide desks you do not need (such as Equities or Backtesting) locally without losing data. Global admin kill-switches remain authoritative for maintenance safety.',
    tip: 'Switchboard preserves clean separation between Crypto, Alpha Zone, and Equities & Macro.',
  },
  {
    num: 'B5',
    title: 'Install Offline PWA & Configure Smart Alerts',
    where: 'Browser Install Prompt + Portfolio -> Watchlists & Alerts',
    summary:
      'Install Qubrix as a desktop or mobile Progressive Web App with cached telemetry, and wire Telegram, Discord, or browser push rules for price crosses and Radar conviction alerts.',
    tip: 'Export weekly Pocketbook snapshots or Paper CSV trails with built-in formula-injection safety.',
  },
];

export const QUBRIX_WEBSITE_NAV_ATLAS: ManualNavDirectoryGroup[] = [
  {
    group: '01 · Market Pulse',
    accent: 'Cyan / Slate',
    audience: 'All Members',
    routes: ['Overview (?tab=overview)', 'AI Market Scanner (?tab=scanner)', 'AI Terminal (?tab=terminal)'],
    purpose: 'Macro breadth, Fear & Greed, live Alpha/Equity spotlight cards, and AI thesis synthesis.',
  },
  {
    group: '02 · Crypto',
    accent: 'Sky / Cobalt',
    audience: 'Crypto Traders',
    routes: [
      'Crypto Explorer (explorer)',
      'Coin Details & All 12 Predictions (coin)',
      'Split Desk (multichart)',
      'Bull / Bear Radar (bullbear)',
      'On-Chain & Whale Flow (onchain)',
      'Goal Accuracy (accuracy)',
    ],
    purpose: 'Spot/Perp discovery, SMC charting, 12-horizon forecasts, whale liquidations, and goal audits.',
  },
  {
    group: '02B · Top Gainer & Buyer Wallet Scanner',
    accent: 'Emerald / Sky',
    audience: 'Whale & Smart Money Desks',
    routes: [
      'Smart Wallet Intelligence (smart_wallet_intel)',
      'Gainer & Buyer Scanner (gainer_wallets)',
      'Next 1–7D Top Forecast (gainer_forecast_7d)',
      'Whale & Exchange Alerts (whale_flow_alerts)',
      'High-Conviction Confluence (gainer_confluence)',
    ],
    purpose: 'CoinMarketCap gainers strictly filtered to Binance & Bybit, 6-module Smart Wallet Intelligence DB (12 PostgreSQL tables), early buyer discovery, multi-wallet radar, exchange flows, and 1–7D confluence forecasts.',
  },
  {
    group: '03 · Alpha Zone',
    accent: 'Amber / Gold',
    audience: 'Web3 Alpha Desks',
    routes: [
      'Alpha Explorer (alpha_explorer)',
      'Alpha Price Predictor (alpha_predictor)',
      'Alpha Long Radar (alpha_radar)',
      'Alpha Goal Accuracy (alpha_accuracy)',
    ],
    purpose: 'Binance Alpha & Bybit Innovation tokens with multi-source price verification, Long Radar, and alpha_global ML.',
  },
  {
    group: '04 · Equities & Macro',
    accent: 'Emerald / Forest',
    audience: 'Stock & Macro Traders',
    routes: [
      'Stock Explorer (stocks_explorer)',
      'Equity Intelligence (stock_detail)',
      'Stock Accuracy (stock_accuracy)',
    ],
    purpose: 'Isolated US stocks, ETFs (SPY/QQQ), earnings catalysts, and dedicated stock settlement audits.',
  },
  {
    group: '05 · Portfolio & Validation',
    accent: 'Indigo / Teal',
    audience: 'Systematic Traders',
    routes: [
      'Watchlists & Alerts (watchlists)',
      'Paper Journal / Portfolio Sync (paper)',
      'Backtesting Lab (backtesting)',
    ],
    purpose: 'Alert channels, risk-free 50% TP1 scale-outs, and walk-forward historical testing.',
  },
  {
    group: '06 · Account & Plan',
    accent: 'Violet / Indigo',
    audience: 'Subscribers',
    routes: [
      'Packages & Multi-Chain Checkout (packages)',
      'Feature Switchboard (features)',
      'Help & Support (help)',
      'Questionnaires (questionnaires)',
      'Qubrix Pocketbook (pocketbook)',
      'Settings (settings)',
      'Version & Upgrades (version)',
    ],
    purpose: 'Plans, Stripe/Crypto/Manual checkout, self-serve module toggles, live Pocketbook PDF, and rollout tracker.',
  },
  {
    group: '07 · Business OS',
    accent: 'Rose / Amber',
    audience: 'Staff & Leadership',
    routes: [
      'Business OS & OKRs (bos)',
      'HRM & Payroll Ledger (hrm)',
      'Official Letters & Seals (letters)',
      'Employee Chat (chat)',
    ],
    purpose: 'Internal operations, employee shifts & payroll, signed .docx/PDF letterheads, and real-time team rooms.',
  },
  {
    group: '08 · Operations & Admin',
    accent: 'Crimson / Dark',
    audience: 'Support & Admin',
    routes: [
      'Support Desk (support)',
      'Partners, Billing CRM & Mailer (growth)',
      'Admin Control & Pending Queue (admin)',
    ],
    purpose: '4-role RBAC enforcement, manual/crypto payment approvals, per-user limits, and SMTP broadcast tools.',
  },
];

export const QUBRIX_WEBSITE_ARCHITECTURE_SPECS: ManualWebsiteSpecRow[] = [
  {
    layer: 'Public Showcase Portal',
    stack: '4 Frontend Viewer Pages (Showcase, Live Desks, Plans & Checkout, Security FAQ)',
    endpointsOrModules: 'CustomerViewerPages.tsx + live /api/public/showcase summary telemetry',
    guarantee: 'Instant non-gated preview of live crypto/alpha/stock data, version status, and checkout rails.',
  },
  {
    layer: 'Frontend Terminal & Charts',
    stack: 'React 18 + TypeScript + Vite + Tailwind CSS + Lightweight Charts',
    endpointsOrModules: 'Custom Drawing Tools Engine (Fib, Trendline, Ray, Long/Short Box), Split Desk, Ctrl+K',
    guarantee: 'Dual editorial light & obsidian dark palettes with tabular-nums precision and zero horizontal overflow.',
  },
  {
    layer: 'Quant & Forecasting Core',
    stack: 'Node.js / Express + TypeScript (server/quant/*)',
    endpointsOrModules: '6-Pillar Engine, SMC (BOS/CHoCH/OB/FVG), VPVR, 12-Horizon Conformal ML & alpha_global',
    guarantee: 'Deterministic reproducibility + self-correcting error calibration on settled outcomes.',
  },
  {
    layer: 'Multi-Source Live Data Feeds',
    stack: 'Binance Spot/Perp + Binance Alpha + Bybit V5 + DexScreener + GeckoTerminal',
    endpointsOrModules: 'reconcileAlphaPriceReadings(), flash-wick sanitizer, >3.5x collision blocker, Stock feeds',
    guarantee: 'Verified spot quotes prioritizing live USDT/USDC books and DEX fallback before rendering.',
  },
  {
    layer: 'Payments & Access Control',
    stack: 'Stripe Fiat + Base USDC + Multi-Chain Crypto + Manual Admin Queue + 4-Role RBAC',
    endpointsOrModules: 'PackagesView, Admin Manual Verification, Feature Switchboard, AES-256-GCM Key Vault',
    guarantee: 'Atomic server-side entitlement checks, TXID audit history, and per-user AI quota throttling.',
  },
];

export const QUBRIX_PAYMENT_RAILS = [
  {
    rail: 'Stripe Card / Apple Pay',
    settlement: 'Instant Webhook',
    assets: 'USD / Global Cards',
    flow: 'Redirect to Stripe Checkout -> signed webhook upgrades Free/Pro/VIP tier & issues receipt.',
  },
  {
    rail: 'Base USDC On-Chain',
    settlement: 'Automated EVM Check',
    assets: 'USDC on Base L2',
    flow: 'Transfer exact USDC invoice amount -> paste TX hash -> on-chain RPC verifies confirmation & amount.',
  },
  {
    rail: 'Multi-Chain Crypto Manual',
    settlement: 'TXID + Proof Review',
    assets: 'USDT (TRC20/ERC20/BEP20), BTC, ETH, SOL',
    flow: 'Copy treasury wallet + memo -> submit TXID & screenshot -> Admin approves in Checkout Queue.',
  },
  {
    rail: 'Manual Bank / OTC Transfer',
    settlement: 'Admin Verification Queue',
    assets: 'Wire / Local Transfer / Partner Invoice',
    flow: 'Submit payment reference note & proof inside Packages checkout -> Admin grants instant activation.',
  },
];

export const QUBRIX_MANUAL_CHAPTERS: ManualModuleChapter[] = [
  {
    id: 'day0-basics-portal',
    chapterNum: '01',
    title: 'Day-0 Basics, Customer Showcase Portal & UI Navigation',
    menuGroup: 'Getting Started',
    tabTarget: 'overview',
    tagline: 'From your first visit on the 4-page Customer Portal to Ctrl+K mastery, themes, and PWA install.',
    whatItIs:
      'Explains Qubrix from square one: how public visitors inspect the 4-page Customer Showcase Portal before signup, how accounts unlock personalized watchlists and limits, how sidebar workspaces stay isolated across Crypto, Alpha Zone, and Equities, and how Ctrl+K, Audio Chimes, and Dark/Light themes work.',
    howToUseSteps: [
      'Explore the 4 public Customer Viewer pages (Platform Showcase, Live Desks, Pricing & Checkout, Security FAQ) or click Sign In.',
      'Use the left sidebar groups—Market Pulse, Crypto, Alpha Zone, Equities & Macro, Portfolio, Account—to move between isolated asset classes.',
      'Press Ctrl+K (or Cmd+K) anywhere to search any coin, Alpha token, US stock, or module in under a second.',
    ],
    keyCapabilities: [
      'Clean 4-page Customer Showcase Portal for instant visitor & investor tours',
      'Instant Dark / Light editorial theme toggle, subtle Web Audio alerts & Offline PWA install',
      'Global Longs-Only switch and per-user Feature Switchboard customization',
    ],
    screenKind: 'onboarding_portal',
    screenCaption: 'Screen Preview: Public Customer Showcase Portal, Auth Entry & Ctrl+K Command Palette',
    audienceTags: ['trader', 'pitch', 'admin'],
    bestFor: 'First-time visitors, team onboarding, and prospective subscribers evaluating the website',
    dataSources: 'Public Showcase API + Firebase Auth + Local UI Preferences + PWA Service Worker',
    routePath: '/ (Showcase Portal) & Ctrl+K Palette',
    proTip: 'Press Ctrl+K then type "radar" or "BTC" to navigate cleanly without touching the sidebar.',
  },
  {
    id: 'market-overview-pulse',
    chapterNum: '02',
    title: 'Executive Overview & Live Alpha Pulse',
    menuGroup: 'Market Pulse',
    tabTarget: 'overview',
    tagline: 'Real-time macro regime, Fear & Greed, Binance/Bybit breadth, and Alpha spotlight.',
    whatItIs:
      'Your command home screen unifying spot & perpetual turnover, advancing/declining market breadth, Fear & Greed sentiment, Top Crypto & US Equity movers, and a live Alpha Pulse strip from Binance Alpha & Bybit Innovation.',
    howToUseSteps: [
      'Check the top regime strip to confirm whether market breadth favors risk-on longs or defensive waiting.',
      'Click any coin, stock, or Alpha mover card to jump straight into Coin Details, Equity Intelligence, or Alpha Price Predictor.',
      'Use Quick Action shortcuts in the overview header to open Whale Flows, Bull / Bear Radar, or Alpha Long Radar.',
    ],
    keyCapabilities: [
      'Live WebSocket & auto-sync market ticker across top Binance & Bybit pairs',
      'Market Breadth gauge, Fear & Greed index, BTC dominance & Equities preview',
      '1-click Alpha Pulse cards & top crypto/equity mover spotlights',
    ],
    screenKind: 'overview_pulse',
    screenCaption: 'Screen Preview: Executive Overview with Live Regime Metrics & Alpha Pulse',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Daily morning market orientation across Crypto, Alpha, and US Equities in 60 seconds',
    dataSources: 'Binance 24hr Ticker, Alternative.me F&G Index, Alpha Overview & Equities Feed',
    routePath: 'Sidebar -> Market Pulse -> Overview (?tab=overview)',
    proTip: 'Wait for Market Breadth above 55% before sizing up breakout continuation longs.',
  },
  {
    id: 'ai-scanner-terminal',
    chapterNum: '03',
    title: 'AI Market Scanner & Quant Research Terminal',
    menuGroup: 'Market Pulse',
    tabTarget: 'scanner',
    tagline: 'Multi-factor setup scanner paired with structured AI thesis synthesis.',
    whatItIs:
      'Combines a multi-factor market scanner (filtering RSI extremes, 24h momentum, volume spikes, market-cap tiers, and multi-timeframe consensus) with an interactive AI Terminal generating catalyst briefs and structured trade plans.',
    howToUseSteps: [
      'Open Market Pulse -> AI Market Scanner and select preset filters (Breakouts, Oversold Rebounds, High Volume).',
      'Save custom filter presets locally and sort candidates by 6-pillar conviction score.',
      'Launch AI Terminal to ask quant questions backed by live price, SMC zones, funding, and catalyst context.',
    ],
    keyCapabilities: [
      'Multi-factor screening across 24H range, volume thresholds, RSI & cap segments',
      'Custom MTF consensus filtering across 15m, 1h, 4h, and 1d horizons',
      'Tier-governed AI Research Terminal with daily quota tracking per subscription tier',
    ],
    screenKind: 'scanner_terminal',
    screenCaption: 'Screen Preview: Multi-Factor AI Market Scanner & Research Terminal',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Discovering asymmetric setups matching custom technical + quant thresholds',
    dataSources: '6-Pillar Consensus Engine + Server-Side Gemini Quant Research Proxy',
    routePath: 'Sidebar -> Market Pulse -> AI Market Scanner / AI Terminal',
    proTip: 'Save your favorite MTF + RSI preset in Scanner so every session starts pre-filtered.',
  },
  {
    id: 'crypto-explorer-screener',
    chapterNum: '04',
    title: 'Crypto Explorer (Binance & Bybit Spot/Perp Screener)',
    menuGroup: 'Crypto',
    tabTarget: 'explorer',
    tagline: 'Dedicated spot & perpetual directory organized by price band, volume, and momentum.',
    whatItIs:
      'Qubrix cleanly separates standard spot/perpetual markets from early-stage Alpha tokens and US Equities. Crypto Explorer covers hundreds of liquid Binance & Bybit pairs segmented by price tiers, liquidity depth, and 24H performance.',
    howToUseSteps: [
      'Open Crypto -> Crypto Explorer to browse tracked Binance & Bybit liquid markets.',
      'Filter by Price Tier, Trend Direction, or Search ticker using instant client-side indexing.',
      'Click any asset row to open full Coin Details & Predictions with interactive SMC charting.',
    ],
    keyCapabilities: [
      'Instant filtering across 150+ liquid Crypto spot and perpetual tickers',
      'Price-band segmentation, RSI heat indicators, and 24H turnover sorting',
      '1-click jump to Coin Details, Split Desk, or Watchlist alerts',
    ],
    screenKind: 'quant_smc',
    screenCaption: 'Screen Preview: Crypto Explorer Multi-Venue Market Screener',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Fast liquid spot/perp asset discovery without Alpha micro-cap clutter',
    dataSources: 'Binance Spot/Futures + Bybit V5 Linear & Spot Tickers',
    routePath: 'Sidebar -> Crypto -> Crypto Explorer (?tab=explorer)',
    proTip: 'Sort by 24H Turnover first to confirm genuine institutional participation on movers.',
  },
  {
    id: 'quant-smc-scanner',
    chapterNum: '05',
    title: 'Coin Details, SMC Zones & All 12-Horizon Price Predictions',
    menuGroup: 'Crypto',
    tabTarget: 'coin',
    tagline: 'Unified Coin Details desk combining SMC charts, drawing tools, and all 12-horizon ML predictions.',
    whatItIs:
      'Every crypto Price Prediction now lives directly inside Coin Details & Predictions: 12-horizon forecasts (15m to 30d), 40-bar trajectory cones, canonical Entry/TP1/TP2/SL plans, 24H odds, Smart Money Order Blocks, VPVR Volume Profile, and custom chart drawing tools.',
    howToUseSteps: [
      'Open Crypto -> Coin Details & Predictions (or click any coin anywhere in Qubrix) to view live candlesticks.',
      'Toggle SMC overlays (BOS, CHoCH, Order Blocks, FVG), VPVR Volume Profile, or interactive Chart Drawing Tools.',
      'Inspect the embedded All 12-Horizon Price Predictions matrix, canonical Trade Plan, and graded accuracy history.',
    ],
    keyCapabilities: [
      'All 12-horizon Price Predictions embedded inside Coin Details (15m–30d + 40-bar cone)',
      '6-Pillar deterministic quant score, MTF consensus & Volume Profile (POC/VAH/VAL)',
      'Custom Chart Drawing Engine (Trendlines, Fibonacci, Rays, Long/Short Position Boxes)',
    ],
    screenKind: 'quant_smc',
    screenCaption: 'Screen Preview: Coin Details Desk with SMC, VPVR & All 12-Horizon Predictions',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Deep single-asset analysis combining technical drawings, SMC structure, and ML forecasts',
    dataSources: 'Live OHLCV Candles + SMC Detector + Conformal 12-Horizon ML Engine',
    routePath: 'Sidebar -> Crypto -> Coin Details & Predictions (?tab=coin)',
    proTip: 'Use the Long/Short Position drawing box alongside canonical SL/TP2 levels before paper logging.',
  },
  {
    id: 'split-desk-multichart',
    chapterNum: '06',
    title: 'Split Desk Dual-Chart Workspace',
    menuGroup: 'Crypto',
    tabTarget: 'multichart',
    tagline: 'Side-by-side synchronized multi-chart terminal for correlated pair & beta execution.',
    whatItIs:
      'Lets traders watch two independent crypto assets or two timeframes of the same coin side-by-side in one viewport—ideal for monitoring BTC macro structure alongside altcoin beta breakouts without flipping tabs.',
    howToUseSteps: [
      'Open Crypto -> Split Desk from the navigation sidebar.',
      'Assign Left Pane (e.g., BTCUSDT 15m/1h) and Right Pane (e.g., SOLUSDT or target altcoin).',
      'Compare relative strength, EMA/SMC reactions, and sync directional timing before entering trades.',
    ],
    keyCapabilities: [
      'Dual responsive chart canvases with independent asset & timeframe selectors',
      'Real-time WebSocket candle updates on both panes simultaneously',
      'Seamless handoff from Split Desk back into Coin Details & Paper Journal',
    ],
    screenKind: 'quant_smc',
    screenCaption: 'Screen Preview: Split Desk Synchronized Dual-Pane Chart Terminal',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Intraday leaders-vs-laggards comparison and multi-timeframe confirmation',
    dataSources: 'Dual WebSocket Candle Streams + Shared SMC Overlay Engine',
    routePath: 'Sidebar -> Crypto -> Split Desk (?tab=multichart)',
    proTip: 'Keep BTC on the left pane at 15m whenever trading high-beta altcoin breakouts on the right.',
  },
  {
    id: 'bull-bear-radar',
    chapterNum: '07',
    title: 'Bull / Bear Radar & Setup Alerts',
    menuGroup: 'Crypto',
    tabTarget: 'bullbear',
    tagline: 'Automated directional conviction scanner ranking live Bullish & Bearish setups by Risk-Reward.',
    whatItIs:
      'Continuously scores tracked crypto pairs to surface high-conviction Bullish Long and Bearish Short setups—automatically emitting canonical Entry ranges, Stop Loss, TP1, TP2, Risk-Reward ratios, and narrative drivers.',
    howToUseSteps: [
      'Open Crypto -> Bull / Bear Radar to scan current high-probability market setups.',
      'Enable the Longs-Only toggle in the header if you want spot-safe bullish setups only.',
      'Click Predict to inspect the chart, Paper Trial to log a $1K simulated trade, or Alert to monitor triggers.',
    ],
    keyCapabilities: [
      'Real-time ranking of Bullish & Bearish setups with explicit Risk/Reward multiples',
      'Global Longs-Only protection hiding short signals for spot-only portfolios',
      'Automated archival of every qualified call straight into the Goal Accuracy ledger',
    ],
    screenKind: 'radar_accuracy',
    screenCaption: 'Screen Preview: Bull / Bear Radar Live Directional Setup Cards',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Catching top-ranked crypto directional setups without manually opening 100 charts',
    dataSources: '6-Pillar Consensus Engine + MTF Regime Filter',
    routePath: 'Sidebar -> Crypto -> Bull / Bear Radar (?tab=bullbear)',
    proTip: 'Filter for Risk/Reward >= 2.0x and aligned 1h/4h momentum for cleaner follow-through.',
  },
  {
    id: 'onchain-whale-flow',
    chapterNum: '08',
    title: 'On-Chain Whale Flow & Liquidation Heatmaps',
    menuGroup: 'Crypto',
    tabTarget: 'onchain',
    tagline: 'Smart-money exchange netflows, large wallet accumulation, and leveraged liquidation clusters.',
    whatItIs:
      'Tracks institutional wallet behavior and derivatives squeeze zones—highlighting abnormal exchange inflows/outflows, perpetual open-interest spikes, funding skew, and price magnets where leveraged longs or shorts face liquidation.',
    howToUseSteps: [
      'Open Crypto -> On-Chain & Whale Flow before entering breakout trades to check derivatives crowding.',
      'Inspect net exchange outflow vs inflow trends to identify quiet spot accumulation.',
      'Cross-reference liquidation clusters with SMC Order Blocks so your TP1 sits just inside liquidity sweeps.',
    ],
    keyCapabilities: [
      'Real-time derivatives Open Interest, Long/Short skew & funding extreme telemetry',
      'Liquidation magnet cluster estimation highlighting stop-hunt risk zones',
      'Whale flow sentiment scoring integrated alongside Coin Details thesis',
    ],
    screenKind: 'whale_liquidation',
    screenCaption: 'Screen Preview: On-Chain Whale Flow & Leveraged Liquidation Cluster Monitor',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Avoiding crowded retail longs before squeezes and spotting institutional accumulation',
    dataSources: 'Exchange Futures Open Interest, Funding Feeds & Large Trade Aggregations',
    routePath: 'Sidebar -> Crypto -> On-Chain & Whale Flow (?tab=onchain)',
    proTip: 'Extreme positive funding + rising OI into resistance often precedes a sharp long liquidation wick.',
  },
  {
    id: 'radar-accuracy-validation',
    chapterNum: '09',
    title: 'Crypto Goal Accuracy & Audited Settlement Reports',
    menuGroup: 'Crypto',
    tabTarget: 'accuracy',
    tagline: 'Audited TP1/TP2 win-rate ledger, candle settlement proof, and PDF audit exports.',
    whatItIs:
      'Every qualified Crypto Bull/Bear Radar signal is logged timestamps-first and settled strictly against live historical 1D/2D/3D exchange candlesticks so traders can audit true win rate, profit factor, average R-multiple, and download institutional PDFs.',
    howToUseSteps: [
      'Open Crypto -> Goal Accuracy to inspect Pending, TP1 Hit, TP2 Hit, Stopped, and Expired statuses.',
      'Filter by timeframe horizon, side, or minimum conviction to isolate strongest historical expectancy.',
      'Export Detailed PDF (Chapters 01–04), Short Executive Summary PDF, CSV, or JSON audit logs.',
    ],
    keyCapabilities: [
      'Tamper-resistant candle-verified settlement ledger with zero hindsight editing',
      'Institutional Goal Accuracy PDF generator (multi-chapter full audit & executive digest)',
      'Per-asset hit rate, profit factor, and expectancy attribution scorecards',
    ],
    screenKind: 'radar_accuracy',
    screenCaption: 'Screen Preview: Audited Crypto Goal Accuracy Scorecard & Candle Settlement Ledger',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Verifying quantitative edge mathematically and sharing audited track records',
    dataSources: 'SQLite Signal Ledger + Historical Exchange OHLCV Settlement Verifier',
    routePath: 'Sidebar -> Crypto -> Goal Accuracy (?tab=accuracy)',
    proTip: 'Check TP1 Hit Rate vs Profit Factor—high win rate only compounds when average winner > average loser.',
  },
  {
    id: 'explorer-alpha-predictor',
    chapterNum: '11',
    title: 'Alpha Explorer (Binance Alpha & Bybit Innovation)',
    menuGroup: 'Alpha Zone',
    tabTarget: 'alpha_explorer',
    tagline: 'Live discovery directory for Binance Alpha (TGE/Airdrop) & Bybit Innovation Zone pairs.',
    whatItIs:
      'Aggregates live Open API feeds from Binance Alpha and Bybit Innovation into a dedicated Alpha Zone Explorer—surfacing early-stage tokens across BSC, Solana, Base, and Ethereum with TGE/Airdrop catalysts, liquidity depth, FDV ratios, and verified prices.',
    howToUseSteps: [
      'Open Alpha Zone -> Alpha Explorer from the dedicated sidebar menu.',
      'Filter by venue (Binance Alpha vs Bybit Alpha), blockchain network, or Hot / TGE / Airdrop / CEX Listed tags.',
      'Click Predict on any token card to inspect verified pricing and 7-horizon trajectories.',
    ],
    keyCapabilities: [
      'Dual Open API aggregation tracking 280+ emerging Binance Alpha & Bybit pairs',
      'Multi-source live price verification (Binance Alpha, Bybit Mid, DexScreener, GeckoTerminal)',
      'Catalyst tag screening & 1-click routing into Alpha Price Predictor or Alpha Long Radar',
    ],
    screenKind: 'alpha_predictor',
    screenCaption: 'Screen Preview: Binance Alpha & Bybit Innovation Live Explorer',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Spotting early-stage chain rotations, TGE launches, and high-turnover Alpha listings',
    dataSources: 'Binance Alpha Open API + Bybit Innovation + DexScreener + GeckoTerminal',
    routePath: 'Sidebar -> Alpha Zone -> Alpha Explorer (?tab=alpha_explorer)',
    proTip: 'Watch Pool Liquidity alongside FDV to avoid illiquid thin-book spikes.',
  },
  {
    id: 'alpha-price-predictor',
    chapterNum: '12',
    title: 'Alpha Price Predictor & Live Alpha Market Update',
    menuGroup: 'Alpha Zone',
    tabTarget: 'alpha_predictor',
    tagline: 'Verified Open API OHLCV forecasting (15m–7D) with sub-cent micro-cap precision.',
    whatItIs:
      'Fetches up to 300 real candlesticks per Alpha token—combining Binance Alpha USDT/USDC books, Bybit V5, DexScreener USD pairs, GeckoTerminal DEX fallback klines, flash-wick sanitization, and sub-cent decimal formatting—to produce 7-horizon forecast cones and Entry/TP1/TP2/SL plans.',
    howToUseSteps: [
      'Read the top Live Alpha Market Update strip for sector breadth, top gainer, and turnover velocity.',
      'Inspect the verified Spot Price badge (showing USDT/USDC/DEX source quorum) and Forecast Cone chart.',
      'Review support/resistance levels and "Where Is This Going?" thesis, then run a 1-click $1K Paper Trial.',
    ],
    keyCapabilities: [
      'Multi-source spot verification prioritizing live USDT/USDC exchange trades over stale proxies',
      'Flash-wick candle sanitizer + GeckoTerminal DEX fallback for brand-new listings',
      '7-horizon trajectory targets (15m–7d) with sub-cent micro-cap precision formatting',
    ],
    screenKind: 'alpha_predictor',
    screenCaption: 'Screen Preview: Verified Alpha Market Update & Multi-Horizon Price Predictor',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Answering "Where is this Alpha token heading next?" with verified live pricing',
    dataSources: 'verifyAlphaTokenLivePrice() + Flash-Wick Sanitizer + Conformal Trajectory Engine',
    routePath: 'Sidebar -> Alpha Zone -> Alpha Price Predictor (?tab=alpha_predictor)',
    proTip: 'Check the Price Source Verification strip on ultra-low-cap tokens before placing market orders.',
  },
  {
    id: 'alpha-long-radar',
    chapterNum: '13',
    title: 'Alpha Long Radar (Trajectory & Envelope Desk)',
    menuGroup: 'Alpha Zone',
    tabTarget: 'alpha_radar',
    tagline: 'Dedicated bullish Alpha screener with Focused Setup Spotlight, Trajectory Ruler & elevated cards.',
    whatItIs:
      'Ranks Binance Alpha & Bybit Innovation bullish setups by Long Conviction, Momentum, Volume, Pool Liquidity, and Risk/Reward. Features a Focused Setup Spotlight, Trajectory Envelope Ruler (SL -> Entry -> Spot -> TP1 -> TP2), interactive glowing Setup Cards & Desk Table views, and PDF/CSV/MD exports.',
    howToUseSteps: [
      'Open Alpha Zone -> Alpha Long Radar and select Setup Tiers (Breakout Leader, Accumulation Watch, Early Momentum).',
      'Click or keyboard-focus any elevated Token Card to update the Focused Setup Spotlight & Trajectory Envelope Ruler.',
      'Click Run Live Prediction, 1-click Paper Long, Set Alert, or Export clean PDF/CSV/Markdown briefings.',
    ],
    keyCapabilities: [
      'Focused Setup Spotlight + interactive Trajectory Envelope Ruler visualizing Entry/SL/TP1/TP2',
      'Elevated interactive Cards & High-Density Desk Table views with ST / Thin-Pool risk guard',
      'Quick Chain Rotation bar (BSC, Solana, Base, ETH) & instant PDF/CSV/MD setup exports',
    ],
    screenKind: 'alpha_long_radar',
    screenCaption: 'Screen Preview: Alpha Long Radar Focused Spotlight, Envelope Ruler & Setup Cards',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Finding the highest-conviction bullish Alpha longs with clear SL/TP2 geometry',
    dataSources: 'classifyAlphaLongCandidates() + Live Alpha Liquidity & Momentum Feeds',
    routePath: 'Sidebar -> Alpha Zone -> Alpha Long Radar (?tab=alpha_radar)',
    proTip: 'Keep "Hide ST / Thin" checked when filtering for cleaner, institutional-grade Alpha liquidity.',
  },
  {
    id: 'alpha-goal-accuracy',
    chapterNum: '14',
    title: 'Alpha Goal Accuracy & alpha_global ML Calibration',
    menuGroup: 'Alpha Zone',
    tabTarget: 'alpha_accuracy',
    tagline: 'Dedicated Alpha TP1/TP2 settlement scorecard powered by closed-loop alpha_global ML learning.',
    whatItIs:
      'Exclusively audits Alpha Zone predictions (separate from Crypto & Stocks) and feeds settled outcomes directly into Qubrix’s `alpha_global` online calibration layer—measuring directional accuracy, quantile coverage, TP1/TP2 hit rates, and adaptive confidence bands.',
    howToUseSteps: [
      'Open Alpha Zone -> Alpha Goal Accuracy to verify historical Alpha Predictor & Radar calls.',
      'Inspect calibration bias, confidence interval coverage, and per-venue hit rates (Binance Alpha vs Bybit Alpha).',
      'Review Pending vs Settled trades and export Alpha-specific performance reports anytime.',
    ],
    keyCapabilities: [
      'Isolated Alpha Zone accuracy ledger tracking micro-cap TP1/TP2 settlement precision',
      'Closed-loop `alpha_global` online ML residual & quantile width auto-calibration',
      'Per-venue & per-horizon error metrics proving live Alpha prediction improvement over time',
    ],
    screenKind: 'radar_accuracy',
    screenCaption: 'Screen Preview: Alpha Goal Accuracy Ledger & alpha_global Online ML Calibration',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Tracking real-world hit rates of Alpha Zone tokens and watching ML calibration adapt',
    dataSources: 'Alpha Prediction Archive + alpha_global Calibration Store + Live Alpha OHLCV',
    routePath: 'Sidebar -> Alpha Zone -> Alpha Goal Accuracy (?tab=alpha_accuracy)',
    proTip: 'Compare 4h vs 24h Alpha hit rates to focus on the horizon with highest historical profit factor.',
  },
  {
    id: 'equities-macro-suite',
    chapterNum: '15',
    title: 'Equities & Macro (Stock Explorer, Intelligence & Accuracy)',
    menuGroup: 'Equities & Macro',
    tabTarget: 'stocks_explorer',
    tagline: 'Dedicated US Stocks, ETFs & Macro workspace separated cleanly from Crypto & Alpha.',
    whatItIs:
      'Houses US mega-cap equities (NVDA, AAPL, MSFT, TSLA, META), index ETFs (SPY, QQQ), and macro catalysts inside its own Equities & Macro sidebar group—complete with Stock Explorer, Equity Intelligence (with 12-horizon forecasts), and Stock Goal Accuracy.',
    howToUseSteps: [
      'Open Equities & Macro -> Stock Explorer to screen US stocks & ETFs by sector, momentum, and session move.',
      'Click any ticker to launch Equity Intelligence with earnings calendar windows and multi-horizon targets.',
      'Audit historical US equity setups inside Stock Accuracy with downloadable compliance PDFs.',
    ],
    keyCapabilities: [
      'Dedicated Equities & Macro menu group isolating traditional markets from crypto volatility',
      'Integrated FOMC, CPI, and corporate earnings catalyst window warnings',
      'Full 6-pillar quant scoring & Goal Accuracy ledger tailored specifically for US equities',
    ],
    screenKind: 'equities_macro',
    screenCaption: 'Screen Preview: Equities & Macro Stock Explorer & Earnings Catalyst Desk',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Equities & macro swing traders combining tech/ETF structure with earnings risk awareness',
    dataSources: 'Stock Market Feed + Macro Calendar + 6-Pillar Equity Consensus Engine',
    routePath: 'Sidebar -> Equities & Macro -> Stock Explorer / Equity Intelligence / Stock Accuracy',
    proTip: 'Always check the Earnings Proximity warning badge before holding 3D–7D stock swing setups.',
  },
  {
    id: 'watchlists-smart-alerts',
    chapterNum: '16',
    title: 'Watchlists, Smart Alerts & Delivery Channels',
    menuGroup: 'Portfolio & Validation',
    tabTarget: 'watchlists',
    tagline: 'Multi-asset watchlists wired to SSRF-hardened Telegram, Discord, Web Push & Audio chimes.',
    whatItIs:
      'Centralizes saved Crypto, Alpha, and Stock watchlists alongside programmable threshold alerts (Price Cross, Conviction >= X%, MTF Flip, RSI Extreme)—dispatched via Web Push notifications, subtle Web Audio chimes, Telegram Bot APIs, and Discord webhooks.',
    howToUseSteps: [
      'Open Portfolio & Validation -> Watchlists & Alerts (or click Alert from any coin/Alpha card).',
      'Pin priority tickers and create conditional triggers on price levels or quant conviction jumps.',
      'Connect your Telegram Chat ID or Discord Webhook URL with built-in server validation.',
    ],
    keyCapabilities: [
      'Unified watchlist cards updating in real time across Crypto, Alpha & Equities',
      'SSRF-hardened outbound webhook delivery (Discord & Telegram) + Web Push support',
      'Custom Web Audio chime preferences for gentle non-intrusive desk alerts',
    ],
    screenKind: 'paper_switchboard',
    screenCaption: 'Screen Preview: Unified Multi-Asset Watchlist & Smart Alert Delivery Rules',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Never missing key Entry zones or TP1/SL breaks without staring at charts 24/7',
    dataSources: 'Alert Evaluator Loop + Telegram/Discord Delivery Queue + Browser Push API',
    routePath: 'Sidebar -> Portfolio & Validation -> Watchlists & Alerts (?tab=watchlists)',
    proTip: 'Set an alert 0.5% inside your Entry Zone so you have time to verify volume before execution.',
  },
  {
    id: 'paper-journal-portfolio',
    chapterNum: '17',
    title: 'Paper Execution Journal & Live Portfolio Sync',
    menuGroup: 'Portfolio & Validation',
    tabTarget: 'paper',
    tagline: 'Simulated TP1/TP2 execution ledger with auto 50% scale-outs, breakeven stops & live sync.',
    whatItIs:
      'Full risk-free execution sandbox featuring automated 50% TP1 scale-outs that move stops to breakeven, Paper Bot Trial simulation, Live Portfolio Sync read-only tracking, equity curve telemetry, and formula-safe CSV/JSON ledger exports.',
    howToUseSteps: [
      'Log simulated positions via 1-click Paper Long buttons across Radar/Predictor or add custom orders in Paper Journal.',
      'Switch between Execution Journal, Paper Bot Trial, and Live Portfolio Sync sub-tabs.',
      'Inspect Realized PnL, Average R-Multiple, and download formula-safe CSV/JSON audit trails.',
    ],
    keyCapabilities: [
      'Real-time tick engine evaluating partial 50% TP1 exits, trailing breakeven, TP2 & SL',
      'Live Portfolio Sync balancing spot exposure alongside paper strategy R&D',
      'Formula-injection shielded CSV & structured JSON audit exports',
    ],
    screenKind: 'paper_switchboard',
    screenCaption: 'Screen Preview: Paper Execution Journal, TP1 Breakeven Ledger & Portfolio Sync',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Proving personal discipline & expectancy in live conditions before risking capital',
    dataSources: 'Real-Time Tick Evaluator + SQLite Paper Ledger + Portfolio Sync Adapter',
    routePath: 'Sidebar -> Portfolio & Validation -> Paper Journal (?tab=paper)',
    proTip: 'Require at least 20 positive-expectancy paper trades before deploying real capital to a new strategy.',
  },
  {
    id: 'backtesting-lab',
    chapterNum: '18',
    title: 'Walk-Forward Backtesting Lab',
    menuGroup: 'Portfolio & Validation',
    tabTarget: 'backtesting',
    tagline: 'Historical candle replay testing signal weights, drawdown, and profit factor.',
    whatItIs:
      'Replays historical Binance and Bybit OHLCV bars to validate 6-pillar quant weights, measuring win rate, Sharpe ratio, max drawdown, and profit factor before applying live settings.',
    howToUseSteps: [
      'Open Portfolio & Validation -> Backtesting and choose your target symbol.',
      'Adjust factor weights, conviction threshold, and neutral band parameters.',
      'Run walk-forward replay and inspect equity curve, drawdown, and trade log.',
    ],
    keyCapabilities: [
      'Historical OHLCV candle replay with configurable stop-loss and take-profit targets',
      'Equity curve, Sharpe ratio, max drawdown, and expectancy analytics',
      'Direct weight tuning before syncing preferences to live scanning',
    ],
    screenKind: 'backtest_lab',
    screenCaption: 'Screen Preview: Walk-Forward Backtesting Lab',
    audienceTags: ['trader', 'pitch'],
    bestFor: 'Systematic traders validating signal weight hypotheses against historical data',
    dataSources: 'Historical Exchange OHLCV Candles + 6-Pillar Scoring Engine',
    routePath: 'Sidebar -> Portfolio & Validation -> Backtesting (?tab=backtesting)',
    proTip: 'Verify parameter stability across multiple market regimes to avoid curve fitting.',
  },
  {
    id: 'packages-payments-versions',
    chapterNum: '19',
    title: 'Packages, Multi-Chain & Manual Checkout, Switchboard & Versions',
    menuGroup: 'Account & Plan',
    tabTarget: 'packages',
    tagline: 'Stripe, Base USDC, Multi-Chain Crypto & Manual verification checkout plus Version Roadmap.',
    whatItIs:
      'Houses Free/Pro/VIP tier upgrades with 4 payment rails (Stripe cards, Base USDC on-chain, Multi-Chain crypto transfers, and Admin-verified Manual Payment checkout with TXID/proof submission), self-serve Feature Switchboard toggles, Help Desk, Member Surveys, Qubrix Pocketbook, and Version & Upgrades.',
    howToUseSteps: [
      'Compare Free Starter, Pro Quant, and VIP Institutional tiers inside Account & Plan -> Packages & Plan.',
      'Choose Stripe, Base USDC, Crypto TXID, or Manual Transfer inside Checkout and track confirmation status.',
      'Check Account & Plan -> Version & Upgrades for live release tags, roadmap history, and the Pending Checklist.',
    ],
    keyCapabilities: [
      'Complete 4-rail checkout: Stripe Fiat, Base USDC, Multi-Chain Crypto & Manual Queue',
      'Self-serve Feature Switchboard synced with admin global feature kill-switches',
      'Version & Upgrades tracker with live rollout cadence (.01–.10) & pending item checklist',
    ],
    screenKind: 'paper_switchboard',
    screenCaption: 'Screen Preview: Packages Checkout Rails, Feature Switchboard & Version Upgrades',
    audienceTags: ['trader', 'pitch', 'admin'],
    bestFor: 'Managing plans, crypto/manual checkouts, workspace toggles, and release visibility',
    dataSources: 'Stripe API + EVM Base USDC + Manual Checkout Queue + Version Counter Registry',
    routePath: 'Sidebar -> Account & Plan -> Packages / Features / Version & Upgrades',
    proTip: 'Paste your exact transaction hash & network when using Crypto or Manual Checkout for instant review.',
  },
  {
    id: 'enterprise-bos-hrm-admin',
    chapterNum: '20',
    title: 'Business OS, HRM Payroll, Sealed Letters, Chat, CRM & Admin',
    menuGroup: 'Business Operating System',
    tabTarget: 'bos',
    tagline: 'OKRs, HRM Payroll, signed .docx/PDF Letterhead Studio, Employee Chat & 4-Role Admin Control.',
    whatItIs:
      'Qubrix runs both trading desks and company operations: OKRs & SOP Playbooks (Business OS), Employee Directory/Attendance/Payroll (HRM), Official Letters & Pads (.docx & PDF with Verified Round Seals), Real-Time Employee Chat, Support Desk, Growth CRM, and 4-Role Admin Control.',
    howToUseSteps: [
      'Manage company OKRs, operations Kanban boards, and SOP playbooks under Business Operating System -> Business OS.',
      'Track staff shifts, leave requests, payroll ledgers, and issue Official Letters (.docx & PDF) with Verified Seals.',
      'Approve manual/crypto checkouts, govern 4-role RBAC (Member, Support, AppTester, Admin), and send SMTP broadcasts in Admin.',
    ],
    keyCapabilities: [
      '4-Role RBAC (Member, Support, AppTester, Admin) + Per-User Feature & Quota Overrides',
      'Official Letterhead Studio generating signed OOXML .docx & PDF documents with Round Seals',
      'Real-Time Employee Chat + Agency/Referral CRM + Manual Payment Approval Queue + SMTP Mailer',
    ],
    screenKind: 'enterprise_suite',
    screenCaption: 'Screen Preview: Enterprise Business OS, HRM, Sealed Letters & Admin Control',
    audienceTags: ['pitch', 'admin'],
    bestFor: 'Founders, HR, Support Leads, and Admins operating an entire quant SaaS business',
    dataSources: 'Enterprise SQLite Tables + OOXML .docx Generator + RBAC Middleware + SMTP',
    routePath: 'Sidebar -> Business OS / Support Operations / Business & Growth / Admin',
    proTip: 'Use AppTester role overrides to preview upcoming desks safely before rolling them to all Members.',
  },
];

export const QUBRIX_QUANT_PILLARS: ManualQuantPillar[] = [
  {
    name: 'Technicals & Momentum',
    weight: '22%',
    range: '-100 to +100',
    summary: 'EMA alignment (20/50/200), RSI regime divergence, MACD histogram slope, and ATR volatility expansion.',
  },
  {
    name: 'Smart Money Structure (SMC)',
    weight: '22%',
    range: '-100 to +100',
    summary: 'Break of Structure (BOS), Change of Character (CHoCH), unmitigated Order Blocks, and Fair Value Gaps (FVG).',
  },
  {
    name: 'ML Multi-Horizon Ensemble',
    weight: '18%',
    range: '-100 to +100',
    summary: 'Walk-forward calibrated return expectations across 12 horizons (15m to 30d) with conformal 90% intervals.',
  },
  {
    name: 'Derivatives & Funding Flow',
    weight: '14%',
    range: '-100 to +100',
    summary: 'Open Interest velocity, perpetual funding imbalance across Binance/Bybit, and liquidation cluster asymmetry.',
  },
  {
    name: 'VPVR & Volume Profile',
    weight: '14%',
    range: '-100 to +100',
    summary: 'Point of Control (POC), Value Area High/Low (VAH/VAL) magnet levels, and climax volume verification.',
  },
  {
    name: 'Macro & Sector Sentiment',
    weight: '10%',
    range: '-100 to +100',
    summary: 'Market breadth ratio, Fear & Greed extremes, BTC dominance trend, and FOMC/CPI/TGE catalyst proximity.',
  },
];

export const QUBRIX_GLOSSARY_TERMS: ManualGlossaryItem[] = [
  {
    term: 'BOS / CHoCH (SMC)',
    category: 'Price Action',
    definition: 'Break of Structure confirms trend continuation; Change of Character warns of an early trend reversal.',
  },
  {
    term: 'VPVR (POC / VAH / VAL)',
    category: 'Volume',
    definition: 'Volume Profile Visible Range highlighting highest-volume price control (POC) and 70% value boundaries.',
  },
  {
    term: 'Binance Alpha / TGE',
    category: 'Alpha Zone',
    definition: 'Early-stage Web3 tokens listed via Binance Alpha Open API often preceded by Token Generation Events or Airdrops.',
  },
  {
    term: 'Alpha Long Radar',
    category: 'Alpha Zone',
    definition: 'Dedicated bullish Alpha screener pairing Conviction Scores with a Trajectory Envelope Ruler (SL/Entry/TP1/TP2).',
  },
  {
    term: 'alpha_global Calibration',
    category: 'Quant ML',
    definition: 'Online closed-loop calibration engine adjusting Alpha forecast drift and conformal error bounds from settled outcomes.',
  },
  {
    term: '50% TP1 Breakeven Guard',
    category: 'Execution',
    definition: 'Paper Journal rule closing half the position at Target 1 and automatically shifting Stop Loss to entry price.',
  },
  {
    term: 'Multi-Chain / Manual Checkout',
    category: 'Billing',
    definition: 'Checkout supporting Stripe, Base USDC, BTC/ETH/SOL/USDT transfers, and Admin-verified TXID manual queues.',
  },
  {
    term: '4-Role RBAC & Switchboard',
    category: 'Governance',
    definition: 'Member, Support, AppTester, and Admin permissions paired with self-serve local module ON/OFF toggles.',
  },
  {
    term: 'OOXML .docx Seal Studio',
    category: 'Enterprise',
    definition: 'Generates official Microsoft Word and PDF letters embedding Verified Round Seals and multi-person signatures.',
  },
  {
    term: 'Version Rollout Cadence',
    category: 'Platform Ops',
    definition: 'Structured release counter rolling .01 to .10 before advancing minor versions, paired with a Pending Checklist.',
  },
];

export const QUBRIX_SHOWCASE_PLANS: ManualRoadmapPlanItem[] = [
  {
    phase: 'Stage 01 · Live Foundation',
    horizon: 'Deployed Now',
    title: 'Multi-Asset Quant, Verified Alpha & Equities Terminal',
    summary:
      'Production workspace uniting Binance/Bybit WebSocket streams, 6-pillar quant scoring, Coin Details 12-horizon predictions, verified Alpha Zone + Alpha Long Radar + Alpha Accuracy, and isolated Equities & Macro.',
    deliverables: [
      '350+ Crypto pairs + US Equities + Multi-source verified Binance Alpha & Bybit Innovation feeds',
      'Coin Details embedded 12-horizon predictions & Alpha Long Radar Trajectory Envelope Desk',
      'Dual Audited Goal Accuracy ledgers (Crypto, Alpha alpha_global ML & Stocks) + PDF exports',
    ],
  },
  {
    phase: 'Stage 02 · Execution, Payments & Customer Portal',
    horizon: 'Deployed Now',
    title: 'Paper Ledger, Multi-Chain/Manual Checkout & Showcase Portal',
    summary:
      '4-page Public Customer Showcase Portal, Paper Journal with 50% TP1 breakeven, Stripe + Base USDC + Multi-Chain/Manual Checkout queue, Feature Switchboard, and Version Roadmap Checklist.',
    deliverables: [
      '4-page Frontend Customer Viewer Portal + Ctrl+K palette + Custom Drawing Tools Engine',
      'Stripe, Base USDC, BTC/ETH/SOL/USDT & Admin-reviewed Manual Payment verification flow',
      'Business OS, HRM Payroll, OOXML .docx/PDF Official Letterhead Studio & Employee Chat',
    ],
  },
  {
    phase: 'Stage 03 · Scale & Enterprise Expansion',
    horizon: 'Next Milestone Plan',
    title: 'Public Verification Portal, Mobile Companion & Automated Broker Routing',
    summary:
      'Roadmap built on Qubrix’s existing Business OS, HRM, and quant APIs to scale institutional desks, agency white-labeling, and automated order routing.',
    deliverables: [
      'Public QR Document Verification Portal for Official Letters & Audited Goal Reports',
      'Read-write API Broker Routing with strict max-daily-drawdown circuit breakers',
      'Native Mobile Offline Sync + Custom Strategy Marketplace for VIP institutional desks',
    ],
  },
];

export const QUBRIX_QUICK_START = [
  {
    step: '01',
    title: 'Start at Basics, Customer Portal & Regime',
    detail:
      'Review the 4-page Customer Showcase Portal or sign into Overview to read market breadth, Fear & Greed, and Alpha Pulse.',
    targetTab: 'overview',
  },
  {
    step: '02',
    title: 'Navigate Isolated Crypto, Alpha & Equities Menus',
    detail:
      'Keep workflows clean across Crypto Explorer, Alpha Zone (Explorer, Predictor, Long Radar & Accuracy), and Equities & Macro.',
    targetTab: 'alpha_radar',
  },
  {
    step: '03',
    title: 'Inspect Coin Details, Drawing Tools & All Predictions',
    detail:
      'Open Coin Details & Predictions for SMC zones, VPVR, Fib/Trendline tools, and all 12-horizon ML targets inside one view.',
    targetTab: 'coin',
  },
  {
    step: '04',
    title: 'Paper Test, Automate & Verify Accuracy',
    detail:
      'Log a 1-click Paper Long, inspect Crypto/Alpha/Stock Goal Accuracy audits, or wire HMAC TradingView webhooks.',
    targetTab: 'paper',
  },
  {
    step: '05',
    title: 'Checkout, Switchboard, Versions & Pocketbook',
    detail:
      'Upgrade via Stripe/Crypto/Manual Checkout, toggle desks in Switchboard, track Version Checklists, and export PDFs.',
    targetTab: 'packages',
  },
];

export interface CryptoFundamentalTopic {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  plainEnglish: string;
  mechanics: string[];
  exampleMath: string;
  riskRule: string;
}

export interface PlattCalibrationExplainer {
  badge: string;
  term: string;
  headlineValue: string;
  meaning: string;
  deepDive: string;
}

export interface CoinDetailsTermBreakdown {
  label: string;
  sampleValue: string;
  explanation: string;
}

export interface CoinDetailsSectionManual {
  id: string;
  sectionNum: string;
  title: string;
  subtitle: string;
  whatItDoes: string;
  howToReadIt: string;
  terms: CoinDetailsTermBreakdown[];
  proRule: string;
}

export type CoinDictionaryCategory =
  | 'Crypto 101'
  | 'Platt & ML'
  | 'Signal & MTF'
  | 'Indicators'
  | 'SMC & VPVR'
  | 'Derivatives & Flow'
  | 'Risk & Sizing';

export interface CryptoIndicatorDictionaryEntry {
  term: string;
  category: CoinDictionaryCategory;
  sampleValue: string;
  meaning: string;
  howTradersUseIt: string;
}

export const QUBRIX_CRYPTO_FUNDAMENTALS: CryptoFundamentalTopic[] = [
  {
    id: 'what-is-crypto',
    badge: '01 · CRYPTO BASICS',
    title: 'What Is Crypto & How Trading Pairs Work',
    subtitle: 'Digital ledger assets quoted as Base / Quote pairs (e.g., BTC/USDT)',
    plainEnglish:
      'Cryptocurrency is programmable digital value secured on decentralized blockchains. On exchanges, coins trade in pairs such as BTC/USDT: the first symbol (BTC) is the Base asset you buy or sell, and the second (USDT, a US-dollar stablecoin) is the Quote currency used to measure price.',
    mechanics: [
      'Spot ownership gives you real underlying tokens with zero borrowing cost and zero liquidation price.',
      'Market Cap = Price × Circulating Supply; FDV (Fully Diluted Valuation) = Price × Max Supply.',
      'Liquidity & 24H Turnover measure how easily large orders fill without pushing price (slippage).',
      'Order Book Bids sit below spot price (buyers waiting); Asks sit above spot price (sellers waiting).',
    ],
    exampleMath: 'If BTC/USDT = $47,622.26, buying $1,000 gives 1000 / 47622.26 = 0.02099 BTC in Spot.',
    riskRule: 'Always inspect 24H turnover and spread bps before trading thin altcoins or Alpha tokens.',
  },
  {
    id: 'buy-and-sell-spot',
    badge: '02 · BUY & SELL (SPOT)',
    title: 'How Buying, Selling & Order Types Execute',
    subtitle: 'Market vs Limit orders, Spot Profit, and Fee/Slippage protection',
    plainEnglish:
      'Buying (entering Spot) exchanges USDT for a coin because you expect its price to rise. Selling exits the coin back into USDT to lock in profit or cut a loss. Limit orders let you pick the exact Entry Zone ($47,527.27–$47,717.25) instead of crossing the spread.',
    mechanics: [
      'Limit Order: Rests on the order book at your exact target price (lower Maker fees, zero surprise slippage).',
      'Market Order: Fills immediately against resting liquidity on the book (higher Taker fees, instant execution).',
      'Stop-Loss (SL / Invalidation): An automated exit order triggered if price breaks structure against your trade.',
      'Scale-Out Profit Taking: Selling 50% at TP1 locks guaranteed profit and lets you move SL to Entry (breakeven).',
    ],
    exampleMath: 'Buy 1 SOL at $200, sell 50% at TP1 ($220 = +$10), sell 50% at TP2 ($240 = +$20) -> Total +$30 (+15%).',
    riskRule: 'Never market-buy wide-spread micro-caps; stage limit bids inside the Entry Zone or Discount zone.',
  },
  {
    id: 'long-vs-short',
    badge: '03 · LONG VS SHORT',
    title: 'Long (Bullish) vs Short (Bearish) Mechanics',
    subtitle: 'Making money whether price rises OR falls — plus Qubrix Longs-Only safety',
    plainEnglish:
      'Going LONG means buying first to profit when price rises (Exit > Entry). Going SHORT means selling a perpetual contract high first to profit when price drops (Exit < Entry), then buying it back cheaper to close. Notice how in a Short setup, TP1 and TP2 sit BELOW Entry while SL sits ABOVE Entry.',
    mechanics: [
      'LONG Setup Geometry: SL < Entry < TP1 < TP2 (e.g., Entry $47,000, SL $46,400, TP1 $47,900, TP2 $48,800).',
      'SHORT Setup Geometry: TP2 < TP1 < Entry < SL (e.g., Entry $47,622.26, TP1 $46,799.83, TP2 $46,261.00, SL $48,189.45).',
      'Perpetual Funding Fee: Every 4h or 8h, longs pay shorts when Funding > 0% (or shorts pay longs when Funding < 0%).',
      'Short Off Guard: When Qubrix Longs-Only Mode is active for spot portfolios, all Short setups display "Short Off".',
    ],
    exampleMath: 'Short 1 BTC at $47,622.26 -> Hit TP1 $46,799.83 = +$822.43 (+1.73%) with 1.45:1 Reward-to-Risk.',
    riskRule: 'Spot accounts can only LONG (or hold USDT). You need a Margin/Perpetual account to SHORT.',
  },
  {
    id: 'leverage-margin-rr',
    badge: '04 · LEVERAGE, R:R & HEAT',
    title: 'Leverage, Liquidations, R:R & Portfolio Heat Guard',
    subtitle: 'Why Stop Loss distance dictates position size—never random high leverage',
    plainEnglish:
      'Leverage (1x–20x) lets you control a larger position with smaller margin collateral, but it also pulls your Liquidation Price closer to Entry. Professional quant desks size every position by Risk % of equity (0.5%–2.0%) so a Stop Loss costs the exact same dollar amount regardless of leverage.',
    mechanics: [
      '10x Leverage Liquidation Rule: Roughly a ~10% move against your entry liquidates 100% of isolated margin.',
      'Reward-to-Risk (R:R): TP1 1.45:1 means you gain $1.45 for every $1.00 risked; TP2 2.4:1 gains $2.40 per $1.',
      'Fixed-Fractional Position Size = (Account Equity × Risk %) ÷ |Entry - Stop Loss| × Entry.',
      'Portfolio Heat Guard: Caps total combined open risk across all active trades at 6.0% of account equity.',
    ],
    exampleMath: '$10,000 equity × 1% risk = $100 max loss. With a 1.19% SL distance, position size = $100 / 0.0119 = $8,403.',
    riskRule: 'Always keep Stop Loss BEFORE your Liquidation Price so invalidation closes cleanly without exchange liquidation penalties.',
  },
];

export const QUBRIX_PLATT_CALIBRATION_GUIDE: PlattCalibrationExplainer[] = [
  {
    badge: 'SLOPE · a = 1.00',
    term: 'Platt Slope Parameter (a)',
    headlineValue: 'a = 1.00',
    meaning: 'Controls how aggressively raw model log-odds are stretched or compressed.',
    deepDive:
      'When a = 1.00, confidence sharpness is untouched (neutral identity). Once >= 12 graded outcomes settle, closed-loop logistic regression fits "a": if a drops below 1.00 (e.g., 0.82), historical signals were overconfident so probabilities soften toward 50%; if a > 1.00, genuine directional edges are amplified.',
  },
  {
    badge: 'INTERCEPT · b = 0.00',
    term: 'Platt Bias / Drift Intercept (b)',
    headlineValue: 'b = 0.00',
    meaning: 'Removes systematic bullish or bearish over-optimism across settled trades.',
    deepDive:
      'At b = 0.00, zero directional offset is added to Bull vs Bear probabilities. After grading live Alpha/Crypto outcomes, if the model predicted Bull too frequently during choppy ranges, closed-loop Platt shifts "b" slightly negative so odds stay empirically calibrated.',
  },
  {
    badge: 'SAMPLE COUNTER · 0 ALPHA SAMPLES',
    term: 'Closed-Loop Sample Count',
    headlineValue: '0 Alpha samples',
    meaning: 'Number of expired Alpha setups already graded against live candles.',
    deepDive:
      'Shows "0 Alpha samples" until logged Alpha predictions reach expiry (e.g., 15m, 1h, 4h, 24h) and are graded by the settlement job. Zero samples means Qubrix safely operates in unadjusted Identity Mode (a=1.00 · b=0.00) rather than hallucinating fake calibration weights. Per-horizon fits unlock at >= 12 samples.',
  },
  {
    badge: 'LOGISTIC CALIBRATION FORMULA',
    term: 'P_cal = sigmoid(a * log(P_bull / P_bear) + b)',
    headlineValue: 'Closed-Loop Tuning',
    meaning: 'Exact server calibration formula inside Qubrix forecasting.ts.',
    deepDive:
      'Raw normal-CDF directional log-odds pass through a*logit + b inside a clamped sigmoid [-5..+5], preserving total directional probability mass while redistributing Bull vs Bear share to match historical out-of-sample win frequency. Scoped separately for crypto_global, alpha_global, and stock_global.',
  },
  {
    badge: 'OOB ACCURACY & 90% CONFORMAL INTERVAL',
    term: 'Walk-Forward Out-of-Bag Validation',
    headlineValue: 'OOB 25%–83% · 90% CI',
    meaning: 'Tests ensemble accuracy on unseen historical windows before grading live signals.',
    deepDive:
      'OOB Accuracy reports true walk-forward hit rate on purged out-of-sample folds (displays "—" when that horizon lacks enough bars). The 90% Interval (Low–High) widens dynamically via Conformal MAE residuals so 9 out of 10 realized prices stay inside the forecast cone.',
  },
  {
    badge: 'LOGGED & GRADED FEED',
    term: 'Pending · Act · err% · DIR OK',
    headlineValue: 'Live Audit Trail',
    meaning: 'How every timestamped prediction is graded once its horizon timer expires.',
    deepDive:
      'Example "[15m] $47,458.90 -> $47,467.95 · Act: $47,482.20 (0.03% err) · DIR OK": Entry was $47,458.90, 15m forecast target was $47,467.95 (+0.02%), real candle closed at $47,482.20 (only 0.03% absolute price error!), and because price moved up as predicted, it earned "DIR OK". Unexpired forecasts remain "Pending".',
  },
];

export const QUBRIX_COIN_DETAILS_ATLAS: CoinDetailsSectionManual[] = [
  {
    id: 'signal-breakdown',
    sectionNum: '01',
    title: 'Deterministic Signal Breakdown (-100 to +100) & Signal Drivers',
    subtitle: 'Six weighted quantitative pillars combined into one auditable directional score',
    whatItDoes:
      'Aggregates Technicals, Smart Money Structure, 24H ML Forecast, Derivatives/Order-Flow, Volume Pressure, and Sentiment into a deterministic score from -100 (Extreme Bear) to +100 (Extreme Bull).',
    howToReadIt:
      'Scores above +20 lean Bullish; +50 or higher trigger Strong Buy; -19 to +19 means Neutral/Mixed; -20 or lower signal Bearish pressure. Inspect Signal Drivers right underneath to see the exact rules that fired.',
    terms: [
      {
        label: 'technical (25%)',
        sampleValue: '+12.2',
        explanation:
          'Scores EMA20/50 stack, HMA20 slope, Ichimoku Cloud, Supertrend, MACD crossover, RSI(14), Fisher Transform, Z-Score(20), and MTF bias scaled by Choppiness regime.',
      },
      {
        label: 'structure (20%)',
        sampleValue: '+90',
        explanation:
          'Scores Smart Money bias (higher highs/lows = +45, lower lows = -45), latest BOS/CHoCH event (+/-25), and Discount (<50% range = +20) vs Premium (>50% = -15).',
      },
      {
        label: 'forecast (25%)',
        sampleValue: '-16.4',
        explanation:
          'Weighted blend of 24H Ensemble directional probability edge (Bull% - Bear%) and expected 24H return drift.',
      },
      {
        label: 'derivatives (15%)',
        sampleValue: '0',
        explanation:
          'Reads smoothed L2 Order Book imbalance, cross-exchange funding extremes, Taker B/S ratio, 15m @aggTrade CVD divergence, Options P/C OI, and 1h liquidations (0 if Spot Only).',
      },
      {
        label: 'volume (10%) & sentiment (5%)',
        sampleValue: '+7.6 / +20.4',
        explanation:
          'Volume blends CMF(20), MFI(14), OBV slope, and 10-bar buying pressure %. Sentiment combines Fear & Greed extremes and BTC dominance macro tilt.',
      },
      {
        label: 'Signal Drivers',
        sampleValue: 'BULLISH CHoCH · Discount 33%',
        explanation:
          'Human-readable bullets explaining every active pillar trigger—for example why Structure is +90 (Bullish CHoCH + Discount zone 33%) even while 24H Ensemble forecasts -0.58%.',
      },
    ],
    proRule: 'When Structure (+90) strongly disagrees with Forecast (-16.4) and HTF is Bearish, expect a WAIT signal rather than chasing.',
  },
  {
    id: 'mtf-consensus',
    sectionNum: '02',
    title: 'MTF Confluence (15m–1d) & Unified Multi-Timeframe Consensus Setup',
    subtitle: 'Why switching chart candles never flips direction — plus Entry, TP1, TP2, SL & Action Bar',
    whatItDoes:
      'Simultaneously evaluates 6 timeframes (15m, 1h, 2h, 4h, 6h, 1d) so clicking a 15m chart never flips a 4H/1D macro verdict. Emits one canonical Trade Setup valid until TP2, SL, or HTF break.',
    howToReadIt:
      'WAIT (2/6 TFs) means only 2 of 6 intervals agree (e.g., HTF 4H–1D Bearish vs LTF 15m–2H Neutral). Wait for price to test the Entry Zone with LTF confirmation or wait for >= 4/6 TF alignment.',
    terms: [
      {
        label: 'WAIT (2/6 TFs) & HTF/LTF Split',
        sampleValue: 'HTF: Bearish · LTF: Neutral',
        explanation:
          'HTF = Higher Timeframes (4H, 6H, 1D macro tide); LTF = Lower Timeframes (15m, 1h, 2h execution timing). Each card shows RSI(14), EMA20/50 alignment, and SMC bias.',
      },
      {
        label: 'Entry Reference & Zone',
        sampleValue: '$47,622.26 ($47,527.27–$47,717.25)',
        explanation:
          'Anchor price plus +/-0.2% liquidity fill band where limit orders can scale in cleanly.',
      },
      {
        label: 'TP 1 (Primary) & TP 2 (Stretch)',
        sampleValue: 'TP1 $46,799.83 (1.45:1) · TP2 $46,261 (2.4:1)',
        explanation:
          'Structural take-profit targets anchored to MTF liquidity and VPVR shelves. R:R shows exact profit multiple relative to Stop Loss distance.',
      },
      {
        label: 'SL (Invalidation) & Validity Rule',
        sampleValue: '$48,189.45 (-1.19% Risk Stop)',
        explanation:
          'Exact price invalidating the setup. In a Short setup SL sits ABOVE Entry; in a Long setup SL sits BELOW Entry. Validity text specifies when the Wait plan triggers or expires.',
      },
      {
        label: 'TP1 Odds 28% / Conf 36%',
        sampleValue: '28% TP1 / 36% Conf',
        explanation:
          'Estimated probability of touching TP1 before SL given current HTF vs LTF conflict—low odds (<35%) explain why the desk flags WAIT instead of full-size entry.',
      },
      {
        label: 'Action Toolbar',
        sampleValue: 'Paper Trade · Alerts · CSV · Share Card',
        explanation:
          'Send Setup (Site + Email), Track TP1 & SL Alerts, Copy text card, Paper Trade 1-click log, Alert Rule builder, CSV export, and Share Card.',
      },
    ],
    proRule: 'Treat 2/6 TF WAIT setups as watchlist alerts—scale real capital only when HTF and LTF align (>= 4/6 TFs).',
  },
  {
    id: 'fingerprint-analog',
    sectionNum: '03',
    title: 'Setup "Fingerprint" Historical Analog Matcher (1h)',
    subtitle: 'Top 5 non-overlapping historical bars matching current market DNA',
    whatItDoes:
      'Compares the live candle across 6 normalized quantitative traits (RSI, EMA20 extension, Bollinger Band width, ATR%, momentum, and volume ratio) against historical bars to find the 5 closest twins.',
    howToReadIt:
      'Look at Fingerprint Match % (>= 90% is tight similarity), Analog Positive Rate (e.g. 80% rose over next 24 bars), and Avg +24b Move (+1.57%).',
    terms: [
      {
        label: 'Fingerprint Match %',
        sampleValue: '95.5% · 94.9% · 92.0%',
        explanation:
          'Similarity score across all 6 technical state vectors—excluding adjacent overlapping candles so every match is an independent historical sample.',
      },
      {
        label: '+6 Bars / +12 Bars / +24 Bars',
        sampleValue: '+4.23% / +6.94% / +2.58%',
        explanation:
          'Actual realized percentage return 6, 12, and 24 candles AFTER that historical match occurred (e.g., on 1h charts, +24 bars = 24 hours later).',
      },
      {
        label: 'Jump Replay',
        sampleValue: 'Interactive Chart Time-Travel',
        explanation:
          'Clicks directly into Replay Mode at that historical bar so you can inspect the exact candle structure and price follow-through visually.',
      },
    ],
    proRule: 'When ML forecast looks slightly bearish (-0.58%) but 80% of 91%+ historical fingerprint twins rallied +1.57% over 24 bars, cut short aggressiveness.',
  },
  {
    id: 'all-horizon-predictions',
    sectionNum: '04',
    title: 'All-Horizon Price Predictions (15m–30d), Canonical Bands & Graded Feed',
    subtitle: '12-horizon ensemble matrix, 90% confidence intervals, Short Off & 40-bar cone',
    whatItDoes:
      'Projects expected target prices, uncertainty cones, Bull/Neut/Bear odds, and OOB historical hit accuracy across 12 horizons split into Intraday (15m–12h) and Swing (24h–30d).',
    howToReadIt:
      'Do not read Predicted Target alone—always check 90% Interval width, Bull/Neut/Bear split, Confidence vs OOB Accuracy, and Canonical Setup Price Bands.',
    terms: [
      {
        label: 'Predicted Target & Expected Move',
        sampleValue: '24h $47,190.37 (-0.58%)',
        explanation:
          'Regime-weighted ensemble median expectation for that horizon. Example 30d $41,019.24 (-13.61%) reflects strong multi-week macro downtrend pressure.',
      },
      {
        label: '90% Interval (Low – High)',
        sampleValue: '$43,781.14 – $50,865.09',
        explanation:
          'Conformal 90% uncertainty band: wide bands on 7d–30d reflect elevated annualized volatility (67.4% ann.).',
      },
      {
        label: 'Bull / Neut / Bear Odds & Neutral ±%',
        sampleValue: '25.2% / 26.9% (±1.05%) / 47.9%',
        explanation:
          'Probability of closing above +1.05% (Bullish), inside +/-1.05% (Neutral chop), or below -1.05% (Bearish) at the 24H mark.',
      },
      {
        label: 'Action Setup (SL / TP1) & Short Off',
        sampleValue: '$47,239.03 / $48,374.85 · Short Off',
        explanation:
          'Long horizons print exact SL / TP1 prices; bearish horizons show "Short Off" whenever Longs-Only Spot Guard is active so spot traders never receive short triggers.',
      },
      {
        label: 'Canonical Setup Price Bands',
        sampleValue: '40-Bar Close vs Entry/TP1/TP2/SL',
        explanation:
          'Plots the last 40 exchange closes directly against horizontal Entry, TP1, TP2, and SL rails alongside Bullish Target ($48,834.56) and Bearish Target ($45,601.54).',
      },
    ],
    proRule: 'Notice on 15m how SL ($47,239) < Entry < TP1 ($48,374) signals a Long micro-bounce, whereas 30m–30d show Bearish odds and display "Short Off".',
  },
  {
    id: 'technical-indicators',
    sectionNum: '05',
    title: 'Technical & Quantitative Indicators Encyclopedia',
    subtitle: 'Every trend, momentum, volatility, and volume indicator shown in Coin Details',
    whatItDoes:
      'Displays raw measurements across Market Regime, Moving Averages, Momentum Oscillators, Volatility Compression, and Volume Accumulation in one unified grid.',
    howToReadIt:
      'Group them into 4 buckets: (1) Regime/Trend tells you direction & trendiness; (2) Momentum spots overbought/oversold turning points; (3) Volatility sizes stops & squeezes; (4) Volume confirms smart-money participation.',
    terms: [
      {
        label: 'Market Regime & Choppiness (14)',
        sampleValue: 'Trending Bearish · CHOP 42.0',
        explanation:
          'CHOP < 38.2 = strong clean trend; 38.2–61.8 = transitional/mixed (42.0); > 61.8 = sideways chop where trend-following fails.',
      },
      {
        label: 'HMA (20) / Slope & SMA 20/50/100/200 & EMA 9/20',
        sampleValue: 'HMA $47,701.18 (+0.22%)',
        explanation:
          'Hull Moving Average (HMA) reacts faster than SMA/EMA with minimal lag. SMA 200 marks long-term macro trend; EMA 9/20 track short-term swing momentum.',
      },
      {
        label: 'ADX (14) (+DI) & Parabolic SAR & Ichimoku',
        sampleValue: 'ADX 25.1 (+DI 20.4) · SAR $46,667 · Ichimoku bullish',
        explanation:
          'ADX >= 25 proves a real trend exists (+DI vs -DI shows buyer strength). Parabolic SAR dots trail below price in uptrends ($46,667). Ichimoku compares cloud lead spans.',
      },
      {
        label: 'RSI 7/14/21, Divergence, Fisher, TRIX(15), Stoch RSI, CCI, Will %R',
        sampleValue: 'RSI 55.8 · Fisher 1.57 · TRIX 0.009% · Stoch 86.8/90',
        explanation:
          'RSI 7 (fast) / 14 (standard) / 21 (slow): <30 oversold, >70 overbought. Fisher sharpens reversals above +1.5/-1.5. Stoch RSI >80 flags near-term cooling; CCI > +100 / Will %R > -20 show strong short-term thrust.',
      },
      {
        label: 'ATR (14), TTM Squeeze / Z(20), Hist Volatility',
        sampleValue: '$379.97 (0.80%) · Squeeze Off · Z 0.94 · HV 67.4%',
        explanation:
          'ATR = average bar range (sizes stops cleanly). TTM Squeeze ON = Bollinger Bands squeezed inside Keltner Channels (explosive move loading). Z(20) = standard deviations from 20-bar mean.',
      },
      {
        label: 'VWAP/Dist %, MFI(14), CMF(20), Buy Pressure(10b), Vol Osc, Keltner',
        sampleValue: 'VWAP $47,177 (+0.61%) · MFI 72.6 · CMF -0.088 · Buy 45.7%',
        explanation:
          'VWAP = session volume-weighted fair value (+0.61% above = mild intraday premium). MFI is volume-weighted RSI; CMF < 0 with Buy Pressure 45.7% (<50%) shows light distribution into the bounce.',
      },
    ],
    proRule: 'Watch for mismatches: MFI 72.6 rising while CMF is -0.088 and Vol Osc is -23.99% warns volume is drying up into resistance.',
  },
  {
    id: 'smc-vpvr',
    sectionNum: '06',
    title: 'Smart Money Concepts (SMC) & Volume Profile (VPVR)',
    subtitle: 'Institutional liquidity zones, Dealing Range Discount/Premium & Point of Control',
    whatItDoes:
      'Maps structural swing pivots (BOS/CHoCH), unfilled Fair Value Gaps (FVGs), institutional Order Blocks (OBs), Fibonacci retracements, Support/Resistance tiers (S1–S5 / R1–R5), and VPVR volume shelves.',
    howToReadIt:
      'Institutional buyers prefer Discount (<50% of dealing range, e.g., 33%) inside Bullish OBs/FVGs; sellers target Premium (>50%) or overhead VPVR VAH liquidity.',
    terms: [
      {
        label: 'Bias & Dealing Range Zone',
        sampleValue: 'Bias: bullish · discount (33%)',
        explanation:
          'Measured between major swing low (0%) and swing high (100%). At 33%, price sits in the lower Discount third—cheap relative to recent swing range.',
      },
      {
        label: 'BOS vs CHoCH',
        sampleValue: 'BULLISH CHoCH',
        explanation:
          'BOS (Break of Structure) continues an existing trend; CHoCH (Change of Character) breaks the prior counter-swing for the first time, signaling an early trend shift.',
      },
      {
        label: 'Order Blocks (OBs) & Fair Value Gaps (FVGs)',
        sampleValue: 'Demand S1–S5 · Supply R1–R5',
        explanation:
          'OBs are the last opposite candle before an impulsive institutional move; FVGs are 3-candle price imbalances that frequently act as retest magnets.',
      },
      {
        label: 'VPVR (POC / VAL / VAH) & Fib 0.618 / 1.618',
        sampleValue: 'POC · VAL · VAH',
        explanation:
          'POC (Point of Control) is the exact price level with highest traded volume. VAH/VAL bound the central 70% Value Area. Fib 0.618 marks golden-pocket retracements; 1.618 marks extension targets.',
      },
    ],
    proRule: 'Anchor TP1 right ahead of opposing VPVR VAH or Supply R1 levels rather than waiting blindly behind thick overhead volume.',
  },
  {
    id: 'derivatives-cvd-liquidations',
    sectionNum: '07',
    title: 'Derivatives, Live @aggTrade CVD, Order Book & Liquidation Clusters',
    subtitle: 'Perpetual positioning, Spot-Only fallback, CVD divergence & leverage stop-hunt maps',
    whatItDoes:
      'Monitors Binance/Bybit perpetual futures Open Interest, Funding Rates, L/S skew, L2 order book bid/ask depth, real-time @aggTrade 15m CVD, and estimated leverage liquidation shelves.',
    howToReadIt:
      'When viewing a Spot-Only asset or if a pair sits outside Top-20 @aggTrade streams, CVD shows inactive cleanly without polluting derivatives scoring (pillar stays neutral 0).',
    terms: [
      {
        label: 'Open Interest, Funding Rate & L/S Ratio',
        sampleValue: 'OI $ USD · Funding % (Ann) · Taker B/S',
        explanation:
          'Rising OI + negative funding signals crowded shorts vulnerable to a squeeze. L/S > 1.5 with high positive funding flags crowded retail longs.',
      },
      {
        label: 'Perp/Spot Basis & Lead: Parity',
        sampleValue: 'Basis % · Lead: Parity / Binance / Bybit',
        explanation:
          'Shows whether Futures trade above Spot (contango/bullish) or below (backwardation), and which exchange leads price discovery in basis points (bps).',
      },
      {
        label: 'Bid/Ask Imbalance, Spread bps & Micro Price',
        sampleValue: 'Top-12 Depth · L2 EMA Filter',
        explanation:
          'Measures resting liquidity ratio across top-12 book levels smoothed by an anti-spoofing EMA so fleeting spoof walls do not trigger false signals.',
      },
      {
        label: 'Live @aggTrade 15m CVD & CVD Divergence',
        sampleValue: 'Top-20 Futures Stream · Limit Absorption',
        explanation:
          'Cumulative Volume Delta tracks aggressive Market Buys minus Market Sells. Price dropping while CVD rises signals Bullish Limit Absorption; price rising on negative CVD warns of Ask Distribution.',
      },
      {
        label: 'Estimated Liquidation Clusters (10x–100x)',
        sampleValue: 'Short Liq / Long Liq · Swing Stop Pool',
        explanation:
          'Maps where 10x, 25x, 50x, and 100x leveraged positions get forced out. Market makers frequently sweep Swing Stop Pools ("Sell-Side Sweep Reclaim") before reversing.',
      },
    ],
    proRule: 'Sell-Side Sweep Reclaim + Bullish Limit Absorption on CVD is one of the highest-probability reversal footprints in crypto.',
  },
  {
    id: 'venues-whales-heat-ai',
    sectionNum: '08',
    title: 'Cross-Exchange Venues, Whale Telemetry, Heat Guard & AI Engine',
    subtitle: 'Composite VWAP, Block Whale Delta, 6.0% Heat Cap & Deterministic 0-Token AI Guarantee',
    whatItDoes:
      'Cross-verifies Binance & Bybit prices via Composite VWAP, tracks large block buys/sells & net exchange outflows, sizes risk inside Position Risk Calculator, and explains the optional AI narrative layer.',
    howToReadIt:
      'Verify venue dispersion < 0.3% before executing; check Block Buy/Sell delta; keep total open portfolio heat under 6.0%; and toggle AI Engine ON/OFF freely without changing forecast numbers.',
    terms: [
      {
        label: 'Composite VWAP & Cross-Venue Disp.',
        sampleValue: 'Outlier Shield · Mark / Index',
        explanation:
          'Volume-weighted price across active Binance & Bybit books excluding outlier feeds. Mark Price prevents single-venue flash-wick liquidations.',
      },
      {
        label: 'Float / FDV Ratio & ATH Drawdown',
        sampleValue: '% Circulating · FDV $',
        explanation:
          'Low Float (<25%) with high FDV warns of future token unlocks/dilution. High Float (>80%) means supply is already circulating.',
      },
      {
        label: 'Block Buy/Sell, Net Whale Delta & Exch Netflow',
        sampleValue: 'Live Whale Telemetry',
        explanation:
          'Tracks large institutional block trades and 24H Exchange Netflows (negative netflow = coins leaving exchanges to cold storage = accumulation).',
      },
      {
        label: 'Live Portfolio Heat Guard & Load Plan',
        sampleValue: 'Open Risk % / Max Cap 6.0%',
        explanation:
          'Sums risk across all open paper/live positions. Enforces directional SL validation ("Stop Loss must be below Entry Price for Long setups").',
      },
      {
        label: 'AI Engine: OFF (0 Tok) vs ON',
        sampleValue: '100% Deterministic Quant Core',
        explanation:
          'Price targets, probabilities, MTF setups, and Platt calibration are computed strictly by math & ML engines—identical whether AI narrative commentary is ON or OFF.',
      },
    ],
    proRule: 'Run AI Engine OFF (0 Tok) during rapid screening, then turn it ON only on your top 1–2 final candidates to save daily AI quota.',
  },
];

export const QUBRIX_CRYPTO_INDICATOR_DICTIONARY: CryptoIndicatorDictionaryEntry[] = [
  // Crypto 101
  {
    term: 'Spot Buy / Sell (BTC/USDT)',
    category: 'Crypto 101',
    sampleValue: '1x Owned Asset',
    meaning: 'Direct purchase or sale of the Base coin (BTC) using the Quote currency (USDT) with zero leverage or liquidation.',
    howTradersUseIt: 'Best for holding strong trends safely without funding fees or forced exchange liquidations.',
  },
  {
    term: 'LONG Position (Bullish)',
    category: 'Crypto 101',
    sampleValue: 'SL < Entry < TP1 < TP2',
    meaning: 'Profits when asset price rises above Entry Price.',
    howTradersUseIt: 'Place Stop Loss below Swing Low / Order Block and scale 50% off at TP1.',
  },
  {
    term: 'SHORT Position (Bearish)',
    category: 'Crypto 101',
    sampleValue: 'TP2 < TP1 < Entry < SL',
    meaning: 'Profits when asset price falls below Entry Price using Perpetual Futures/Margin.',
    howTradersUseIt: 'Requires margin collateral; blocked as "Short Off" when Longs-Only Spot Guard is enabled.',
  },
  {
    term: 'Limit vs Market Order',
    category: 'Crypto 101',
    sampleValue: 'Zone $47,527–$47,717',
    meaning: 'Limit fills only at your chosen price or better; Market fills instantly at current book prices.',
    howTradersUseIt: 'Use Limit orders inside the Entry Zone to cut fees and eliminate slippage.',
  },
  {
    term: 'Leverage (1x–20x) & Liquidation',
    category: 'Crypto 101',
    sampleValue: '10x ≈ -10% Margin Wipe',
    meaning: 'Multiplies exposure relative to margin collateral; higher leverage moves liquidation closer to entry.',
    howTradersUseIt: 'Always place SL well inside liquidation distance and size by Account Risk %, not leverage.',
  },
  // Platt & ML
  {
    term: 'Alpha Platt Calibration (a=1.00 · b=0.00)',
    category: 'Platt & ML',
    sampleValue: '0 Alpha samples',
    meaning: 'Logistic calibration slope (a) and intercept (b); 1.00/0.00 means unadjusted identity mode until graded Alpha samples accumulate.',
    howTradersUseIt: 'Confirms honest probability pass-through; updates automatically once settled calls >= 12.',
  },
  {
    term: 'OOB Accuracy (Out-of-Bag)',
    category: 'Platt & ML',
    sampleValue: '25% / 41.7% / 83.3% / —',
    meaning: 'Purged walk-forward cross-validation directional hit rate on unseen historical folds for that horizon.',
    howTradersUseIt: 'Favor horizons with proven OOB accuracy (>= 55%) and tight 90% intervals.',
  },
  {
    term: '90% Interval (Low – High)',
    category: 'Platt & ML',
    sampleValue: '$43,781 – $50,865',
    meaning: 'Conformal uncertainty cone expected to contain 90% of future price closes at expiry.',
    howTradersUseIt: 'Avoid tight stops inside high-noise volatility cones; place stops outside expected noise.',
  },
  {
    term: 'Logged & Graded (Pending / DIR OK / err%)',
    category: 'Platt & ML',
    sampleValue: 'Act: $47,482 (0.03% err) · DIR OK',
    meaning: 'Timestamped forecast archive grading direction (DIR OK) and exact % target error once horizon expires.',
    howTradersUseIt: 'Audits real live accuracy per horizon without hindsight bias.',
  },
  {
    term: 'AI Engine: OFF (0 Tok)',
    category: 'Platt & ML',
    sampleValue: '100% Deterministic Core',
    meaning: 'Numeric forecasts, signals, and probabilities are purely mathematical and identical whether AI commentary is ON or OFF.',
    howTradersUseIt: 'Keep OFF while scanning 20+ coins to save AI tokens; toggle ON for narrative briefs.',
  },
  // Signal & MTF
  {
    term: 'Deterministic Signal Breakdown (-100 to +100)',
    category: 'Signal & MTF',
    sampleValue: 'Tech 25% · Struct 20% · Fcst 25%',
    meaning: '6 weighted sub-scores: technical (25%), structure (20%), forecast (25%), derivatives (15%), volume (10%), sentiment (5%).',
    howTradersUseIt: 'Pinpoints WHY an asset is bullish, bearish, or neutral rather than showing a black-box number.',
  },
  {
    term: 'Signal Drivers',
    category: 'Signal & MTF',
    sampleValue: 'BULLISH CHoCH · Discount 33%',
    meaning: 'Exact quantitative conditions contributing positive or negative points to the composite score.',
    howTradersUseIt: 'Spot divergence between bullish SMC structure and bearish 24H ensemble forecasts.',
  },
  {
    term: 'MTF Consensus & WAIT (2/6 TFs)',
    category: 'Signal & MTF',
    sampleValue: 'HTF: Bearish · LTF: Neutral',
    meaning: 'Scans 15m, 1h, 2h, 4h, 6h, 1d together; 2/6 alignment triggers WAIT so switching candles never flips direction.',
    howTradersUseIt: 'Wait for HTF and LTF alignment (>= 4/6 TFs) before deploying full trade size.',
  },
  {
    term: 'Canonical Entry / TP1 / TP2 / SL & R:R',
    category: 'Signal & MTF',
    sampleValue: '1.45:1 / 2.4:1',
    meaning: 'Locked setup coordinates anchored to MTF liquidity and VPVR shelves, valid until TP2, SL, or HTF break.',
    howTradersUseIt: 'Scale 50% at TP1, move SL to Entry, let remaining 50% ride toward TP2.',
  },
  {
    term: 'Short Off (Longs-Only Guard)',
    category: 'Signal & MTF',
    sampleValue: 'Spot Safety Mode',
    meaning: 'Replaces Short trade action prompts when Longs-Only mode is enabled.',
    howTradersUseIt: 'Keeps spot-only traders from acting on perpetual short setups.',
  },
  {
    term: 'Setup "Fingerprint" Analog Matcher',
    category: 'Signal & MTF',
    sampleValue: '95.5% Match · 80% +24b Win',
    meaning: 'Matches current RSI, EMA20 ext, BB width, ATR%, momentum & volume ratio against top 5 historical bars.',
    howTradersUseIt: 'Click Jump Replay to inspect how previous identical setups played out over +6/+12/+24 bars.',
  },
  // Indicators
  {
    term: 'Market Regime & Choppiness (14)',
    category: 'Indicators',
    sampleValue: 'Trending Bearish · CHOP 42.0',
    meaning: 'CHOP < 38.2 marks directional trending; > 61.8 warns of sideways range chop.',
    howTradersUseIt: 'Trend-follow below 38.2; switch to range mean-reversion above 61.8.',
  },
  {
    term: 'HMA (20) / Slope & SMA / EMA Stack',
    category: 'Indicators',
    sampleValue: 'HMA $47,701 (+0.22%)',
    meaning: 'Low-lag Hull Moving Average slope paired with SMA 20/50/100/200 and fast EMA 9/20.',
    howTradersUseIt: 'Clean trend exists when price > EMA9 > EMA20 > SMA50 > SMA200 (or reverse for shorts).',
  },
  {
    term: 'ADX (14) (+DI) & Parabolic SAR & Ichimoku',
    category: 'Indicators',
    sampleValue: 'ADX 25.1 (+DI 20.4)',
    meaning: 'ADX measures trend strength regardless of direction (>=25 trending); SAR trails swing stops; Ichimoku grades cloud bias.',
    howTradersUseIt: 'Use ADX >= 25 to confirm breakouts carry real directional power.',
  },
  {
    term: 'RSI 7/14/21 & RSI Divergence',
    category: 'Indicators',
    sampleValue: '60.6 / 55.8 / 52.5 · NONE',
    meaning: 'Momentum speed across fast (7), standard (14), and macro (21) windows plus price-vs-RSI swing divergence.',
    howTradersUseIt: 'Bullish divergence at support (lower price low, higher RSI low) marks seller exhaustion.',
  },
  {
    term: 'Fisher Transform & TRIX (15)',
    category: 'Indicators',
    sampleValue: 'Fisher 1.57 · TRIX 0.009%',
    meaning: 'Fisher converts price into Gaussian extremes (+/-1.8); TRIX tracks triple-smoothed EMA rate-of-change.',
    howTradersUseIt: 'Spot sharp momentum turning points before slower moving averages cross.',
  },
  {
    term: 'Stoch RSI K/D, CCI (20) & Will %R',
    category: 'Indicators',
    sampleValue: '86.8 / 90.0 · CCI 73.5 · %R -24.0',
    meaning: 'Short-term cyclic oscillators measuring where close sits inside recent high/low bands.',
    howTradersUseIt: 'Avoid buying right as Stoch RSI > 85 hits resistance; wait for K/D cool-off.',
  },
  {
    term: 'ATR (14), TTM Squeeze, Z(20) & Hist Volatility',
    category: 'Indicators',
    sampleValue: '$379.97 (0.80%) · Z 0.94 · HV 67.4%',
    meaning: 'ATR measures bar volatility; TTM Squeeze fires when BB compresses inside Keltner; Z(20) counts std devs from 20-bar mean.',
    howTradersUseIt: 'Z(20) > +2.0 or < -2.0 warns of statistical overextension; TTM Squeeze signals imminent breakout.',
  },
  {
    term: 'VWAP/Dist %, MFI(14), CMF(20), Buy Pressure & Vol Osc',
    category: 'Indicators',
    sampleValue: 'VWAP +0.61% · CMF -0.088 · Buy 45.7%',
    meaning: 'Session fair-value anchor plus Money Flow Index, Chaikin Money Flow (-1..+1), 10-bar buyer share, and Volume Oscillator.',
    howTradersUseIt: 'Healthy rallies hold Buy Pressure > 55% and positive CMF > 0.',
  },
  // SMC & VPVR
  {
    term: 'BOS vs CHoCH (Smart Money Structure)',
    category: 'SMC & VPVR',
    sampleValue: 'BULLISH CHoCH',
    meaning: 'Break of Structure confirms trend continuation; Change of Character alerts on an initial trend flip.',
    howTradersUseIt: 'Look for a pullback into Demand / Order Block right after a confirmed CHoCH.',
  },
  {
    term: 'Discount vs Premium Zone (%)',
    category: 'SMC & VPVR',
    sampleValue: 'Discount (33% of range)',
    meaning: 'Shows exact position between swing low (0%) and swing high (100%).',
    howTradersUseIt: 'Institutional longs favor Discount (<50%); institutional shorts/TPs favor Premium (>50%).',
  },
  {
    term: 'FVGs (Fair Value Gaps) & OBs (Order Blocks)',
    category: 'SMC & VPVR',
    sampleValue: 'S1–S5 Demand / R1–R5 Supply',
    meaning: '3-candle liquidity inefficiencies (FVG) and last counter-candles before impulsive displacement (OB).',
    howTradersUseIt: 'Anchor Limit Entries on OBs/FVGs and place SL strictly behind the Order Block.',
  },
  {
    term: 'VPVR (POC / VAL / VAH) & Fib 0.618 / 1.618',
    category: 'SMC & VPVR',
    sampleValue: 'High-Volume Nodes',
    meaning: 'Volume Profile Visible Range highlighting Point of Control (highest volume) and 70% Value Area.',
    howTradersUseIt: 'Expect price to stall at VAH/POC overhead; place TP1 just inside heavy volume walls.',
  },
  // Derivatives & Flow
  {
    term: 'Open Interest, Funding Rate & L/S Skew',
    category: 'Derivatives & Flow',
    sampleValue: 'Binance + Bybit Futures',
    meaning: 'Tracks active perpetual contracts, periodic long/short carry rate, and directional account crowding.',
    howTradersUseIt: 'Extreme positive funding + rising OI into resistance warns of a long flush.',
  },
  {
    term: 'Live @aggTrade 15m CVD & Divergence',
    category: 'Derivatives & Flow',
    sampleValue: 'Top-20 Liquid Pairs',
    meaning: 'Cumulative Volume Delta measuring net market buy vs sell aggression; identifies hidden limit absorption.',
    howTradersUseIt: 'Bullish Limit Absorption occurs when price makes lower lows while 15m CVD holds higher lows.',
  },
  {
    term: 'Bid/Ask Imbalance, Spread bps & L2 EMA Filter',
    category: 'Derivatives & Flow',
    sampleValue: 'Top-12 Book Depth',
    meaning: 'Smoothed orderbook pressure ignoring transient spoof walls.',
    howTradersUseIt: 'Wide Spread bps signals thin liquidity—use strict Limit orders.',
  },
  {
    term: 'Estimated Liquidation Clusters & Sweeps',
    category: 'Derivatives & Flow',
    sampleValue: '10x · 25x · 50x · 100x · Swing Pool',
    meaning: 'Estimated price bands where leveraged positions face forced liquidation ("Sell-Side Sweep Reclaim").',
    howTradersUseIt: 'Do not place stops right inside obvious 25x–50x liquidation shelves; let sweeps complete first.',
  },
  {
    term: 'Composite VWAP, Cross-Venue Disp. & Whale Delta',
    category: 'Derivatives & Flow',
    sampleValue: 'Binance · Bybit · Netflow',
    meaning: 'Volume-weighted multi-exchange fair value paired with large Block Buy/Sell net whale flow.',
    howTradersUseIt: 'Negative Exchange Netflow + positive Net Whale Delta signals quiet accumulation.',
  },
  // Risk & Sizing
  {
    term: 'Fixed-Fractional Position Sizing',
    category: 'Risk & Sizing',
    sampleValue: '0.5%–5% Risk / Trade',
    meaning: 'Sizes position automatically from Account Equity, Risk %, and Entry-to-SL distance.',
    howTradersUseIt: 'Guarantees a losing trade never hurts more than your chosen Risk % cap.',
  },
  {
    term: 'Live Portfolio Heat Guard (Max Cap 6.0%)',
    category: 'Risk & Sizing',
    sampleValue: 'Open % / 6.0% Cap',
    meaning: 'Blocks over-exposure by summing simultaneous SL risk across all active open positions.',
    howTradersUseIt: 'Keeps total simultaneous downside strictly capped below 6.0% during market crashes.',
  },
  {
    term: '50% TP1 Breakeven & Directional SL Guard',
    category: 'Risk & Sizing',
    sampleValue: 'Auto Risk Lock',
    meaning: 'Closes half size at TP1 and moves Stop Loss to Entry; enforces SL < Entry for Longs and SL > Entry for Shorts.',
    howTradersUseIt: 'Turns winning setups into risk-free runner trades toward TP2.',
  },
];

export function estimatePocketbookPageCount(params: {
  preset: PocketbookPreset;
  includeShowcasePlan?: boolean;
  includePackagesMatrix?: boolean;
}): number {
  const { preset, includeShowcasePlan = true, includePackagesMatrix = true } = params;
  if (preset === 'academy') {
    // 12 Dedicated Encyclopedia Pages: Cover+TOC, Crypto 101+Buy/Sell, Long/Short+Leverage, Alpha Platt Calibration,
    // Signal Breakdown+Drivers, MTF+Fingerprint, 12-Horizons+Bands, Technical Indicators, SMC+VPVR,
    // Derivatives+CVD+Liquidations, Venues+Whales+HeatGuard+AI, Complete Indicator/Crypto Dictionary+Colophon
    return 12;
  }
  const chaptersCount =
    preset === 'full'
      ? QUBRIX_MANUAL_CHAPTERS.length
      : preset === 'pitch'
        ? QUBRIX_MANUAL_CHAPTERS.filter((c) => c.audienceTags.includes('pitch')).length
        : QUBRIX_MANUAL_CHAPTERS.filter((c) => c.audienceTags.includes('trader')).length;
  // 5 Front-Matter pages (Cover/TOC1, TOC2/Personas, 8-Group Website Atlas, Day-0 Basics & Rhythm, Live Telemetry Digest)
  // + N Chapters
  // + 5 Reference Pages (6-Pillar/alpha_global, SMC/VPVR/Drawing/12-Horizons, Multi-Source Price Verification/Arb, Payments/Switchboard/RBAC, Website Routes/Security/Versions)
  // + Conditional Roadmap/Tiers (0 or 1)
  // + 1 Final Glossary/Verification Checklist/Colophon
  const roadmapPage = includeShowcasePlan || includePackagesMatrix ? 1 : 0;
  return 5 + chaptersCount + 5 + roadmapPage + 1;
}

export function buildQubrixManualBlueprint(params: {
  context: PocketbookLiveContext;
  preset: PocketbookPreset;
  theme: PocketbookTheme;
  preparedFor?: string;
}): QubrixPocketbookBlueprint {
  const { context, preset, theme, preparedFor } = params;
  const metrics = extractLiveSnapshotMetrics(context);

  const filteredChapters =
    preset === 'full'
      ? QUBRIX_MANUAL_CHAPTERS
      : preset === 'pitch'
        ? QUBRIX_MANUAL_CHAPTERS.filter((c) => c.audienceTags.includes('pitch'))
        : QUBRIX_MANUAL_CHAPTERS.filter((c) => c.audienceTags.includes('trader'));

  const packagesSource =
    context.packages && context.packages.length > 0
      ? context.packages
      : [
          {
            id: 1,
            slug: 'free' as PackageSlug,
            name: 'Free Starter',
            tagline: 'Market discovery & live Alpha explorer essentials',
            targetAudience: 'New retail traders exploring market structure',
            priceLabel: '$0 / mo',
            dailyAiLimit: 5,
            sortOrder: 1,
            isActive: true,
            features: {} as SubscriptionPackageDto['features'],
          },
          {
            id: 2,
            slug: 'pro' as PackageSlug,
            name: 'Pro Quant',
            tagline: 'Full SMC, Bull/Bear & Alpha Radar, Goal Accuracy & Reports',
            targetAudience: 'Active swing & intraday crypto/alpha/equity traders',
            priceLabel: '$49 / mo',
            dailyAiLimit: 50,
            sortOrder: 2,
            isActive: true,
            features: {} as SubscriptionPackageDto['features'],
          },
          {
            id: 3,
            slug: 'vip' as PackageSlug,
            name: 'VIP Institutional',
            tagline: 'AI Terminal, Backtesting Lab, Webhooks & Custom Weights',
            targetAudience: 'Quant desks, agencies & power users',
            priceLabel: '$99 / mo',
            dailyAiLimit: 250,
            sortOrder: 3,
            isActive: true,
            features: {} as SubscriptionPackageDto['features'],
          },
        ];

  return {
    preset,
    theme,
    preparedFor: (preparedFor || '').trim(),
    versionTag: context.versionTag || 'v3.8.07',
    metrics,
    chapters: filteredChapters,
    quickStartSteps: QUBRIX_QUICK_START,
    showcasePlans: QUBRIX_SHOWCASE_PLANS,
    quantPillars: QUBRIX_QUANT_PILLARS,
    glossaryTerms: QUBRIX_GLOSSARY_TERMS,
    packagesSummary: packagesSource.map((p) => ({
      slug: p.slug,
      name: p.name,
      priceLabel: p.priceLabel,
      targetAudience: p.targetAudience,
      dailyAiLimit: p.dailyAiLimit,
      tagline: p.tagline,
    })),
  };
}
