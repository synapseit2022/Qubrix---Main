export type UserRole = 'member' | 'apptester' | 'support' | 'admin';
export type CorePackageSlug = 'free' | 'pro' | 'vip';
export type PackageSlug = string;
export const CORE_PACKAGE_SLUGS: readonly CorePackageSlug[] = ['free', 'pro', 'vip'];
export function isValidPackageSlug(slug: string): boolean {
  return /^[a-z][a-z0-9_-]{1,31}$/.test(String(slug || '').trim().toLowerCase());
}
export type GlobalFeatureMode = 'everyone_on' | 'package_controlled' | 'global_off';
export type OverrideMode = 'inherit' | 'allow' | 'deny';
export type BannerSeverity = 'info' | 'success' | 'warning';
export type DigestFrequency = 'off' | 'daily' | 'weekly';

export type FeatureKey =
  | 'crypto_market_suite'
  | 'stock_market_suite'
  | 'alpha_zone_suite'
  | 'market_overview'
  | 'market_explorer'
  | 'ai_market_scanner'
  | 'bull_bear_radar'
  | 'onchain_whale_flow'
  | 'goal_accuracy_reports'
  | 'coin_intelligence'
  | 'split_chart_desk'
  | 'price_predictions'
  | 'ai_research_engine'
  | 'watchlists_alerts'
  | 'paper_trading_journal'
  | 'backtesting_lab'
  | 'report_exports'
  | 'short_signals_access'
  | 'custom_quant_weights'
  | 'live_ws_streaming'
  | 'qubrix_pocketbook'
  | 'support_help_center'
  | 'social_media_studio';

export type FeaturePermissionSource =
  | 'admin'
  | 'apptester'
  | 'suspended'
  | 'global_on'
  | 'global_off'
  | 'user_override_allow'
  | 'user_override_deny'
  | 'package';

export interface ResolvedFeatureAccess {
  enabled: boolean;
  source: FeaturePermissionSource;
  globalMode: GlobalFeatureMode;
  label: string;
}

export interface SubscriptionPackageDto {
  id: number;
  slug: PackageSlug;
  name: string;
  tagline: string;
  targetAudience: string;
  priceLabel: string;
  annualPriceLabel?: string;
  dailyAiLimit: number;
  sortOrder: number;
  isActive: boolean;
  features: Record<FeatureKey, boolean>;
}

export interface FeatureControlDto {
  id: number;
  key: FeatureKey;
  label: string;
  description: string;
  category: string;
  globalMode: GlobalFeatureMode;
  sortOrder: number;
}

export interface MemberProfileDto {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  packageSlug: PackageSlug;
  isSuspended: boolean;
  emailNotificationsEnabled?: boolean;
  digestFrequency?: DigestFrequency;
  invitedByCode: string | null;
  subscriptionExpiresAt?: string | null;
  referralCode?: string | null;
  referralBonusDays?: number;
  personalPasswordConfigured: boolean;
  personalPasswordUpdatedAt?: string | null;
  personalPasswordLockedUntil?: string | null;
  createdAt: string;
  lastActiveAt: string;
}

export interface UpgradeRequestDto {
  id: number;
  userId: number;
  userEmail?: string;
  userDisplayName?: string | null;
  currentPackageSlug?: PackageSlug;
  requestedPackageSlug: PackageSlug;
  note: string;
  status: 'pending' | 'approved' | 'declined';
  reviewedAt: string | null;
  createdAt: string;
}

export interface InviteLinkDto {
  id: number;
  code: string;
  label: string;
  assignedPackageSlug: PackageSlug;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export type CouponType = 'access' | 'discount';
export type CouponAppliesTo = 'all' | 'pro' | 'vip';

export interface CouponCodeDto {
  id: number;
  code: string;
  label: string;
  couponType?: CouponType;
  discountPct?: number;
  appliesToPackage?: CouponAppliesTo;
  targetPackageSlug: PackageSlug;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface CouponRedemptionDto {
  id: number;
  code: string;
  grantedPackageSlug: PackageSlug;
  redeemedAt: string;
}

export interface AdminUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  packageSlug: PackageSlug;
  isSuspended: boolean;
  emailNotificationsEnabled: boolean;
  digestFrequency?: DigestFrequency;
  invitedByCode: string | null;
  subscriptionExpiresAt?: string | null;
  referralCode?: string | null;
  referralBonusDays?: number;
  personalPasswordConfigured: boolean;
  personalPasswordUpdatedAt?: string | null;
  personalPasswordFailedAttempts?: number;
  personalPasswordLockedUntil?: string | null;
  createdAt: string;
  lastActiveAt: string;
  overrides: Partial<Record<FeatureKey, 'allow' | 'deny'>>;
  dailyAiUsed: number;
  alertsCount?: number;
  watchlistsCount?: number;
}

export interface ConfiguredPaymentLinkDto {
  id: string;
  label: string;
  url: string;
  provider: string;
  instructions: string;
  mode: 'manual' | 'automatic';
  enabled: boolean;
  autoEmailLoginDetails?: boolean;
}

export interface ConfiguredPaymentGatewayDto {
  id: string;
  category: 'crypto' | 'manual';
  label: string;
  assetOrMethod: string;
  network: string;
  destination: string;
  accountName?: string;
  routingOrSwift?: string;
  referenceLabel: string;
  referenceHint: string;
  instructions: string;
  autoVerifySupported: boolean;
  enabled: boolean;
  isCustom?: boolean;
  sortOrder?: number;
}

export interface GatewaySwitchesDto {
  cryptoEnabled: boolean;
  automaticLinksEnabled: boolean;
  manualEnabled: boolean;
  stripeEnabled: boolean;
  hideSamplePlaceholders?: boolean;
}

export interface StoredPaymentGatewaysConfig {
  switches: GatewaySwitchesDto;
  rails: ConfiguredPaymentGatewayDto[];
}

export interface PlatformSettingsDto {
  bannerEnabled: boolean;
  bannerTitle: string;
  bannerMessage: string;
  bannerSeverity: BannerSeverity;
  allowNewRegistrations: boolean;
  requireInviteToJoin: boolean;
  maintenanceMode: boolean;
  siteClosed?: boolean;
  siteClosedTitle?: string;
  siteClosedMessage?: string;
  siteClosedEta?: string;
  signalsKillSwitch?: boolean;
  signalsPausedReason?: string;
  highSecurityMode?: boolean;
  requireSeniorApprovalForChanges?: boolean;
  minApprovalHierarchyLevel?: number;
  requiredApproverCount?: number;
  lastEmergencyActionAt?: string | null;
  lastEmergencyActionBy?: string;
  defaultScanIntervalSec: number;
  manualPaymentLinks?: ConfiguredPaymentLinkDto[];
  automaticPaymentLinks?: ConfiguredPaymentLinkDto[];
  paymentGateways?: StoredPaymentGatewaysConfig;
  autoLinkWebhookConfigured?: boolean;
  updatedAt: string;
}

export interface AdminAuditLogDto {
  id: number;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface AdminAiUsageRecordDto {
  id: number;
  userEmail: string;
  endpoint: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: string;
  createdAt: string;
}

export interface AdminSystemTelemetryDto {
  wsLive: boolean;
  trackedCoinsCount: number;
  mlEngineVersion: string;
  mlSampleCount: number;
  mlGoalHitRatePct: number | null;
  mlDirectionalAccPct: number | null;
  bullBearTotalCalls: number;
  bullBearPendingCalls: number;
  forecastSnapshotsCount: number;
  aiCalls24h: number;
  aiTokens24h: number;
  aiCostUsd24h: number;
  aiCallsTotal: number;
  activeWsClients?: number;
  paperOpenCount?: number;
  providerHealth?: Array<{
    name: string;
    ok: boolean;
    latencyMs: number;
    detail?: string;
  }>;
}

export interface AdminPaymentQueueItemDto {
  id: number;
  source: 'member' | 'prelogin';
  reference: string;
  payerEmail: string;
  packageSlug: PackageSlug;
  billingCycle: string;
  channel: string;
  amountUsd: number;
  status: string;
  createdAt: string;
}

export interface AdminPaymentSummaryDto {
  cryptoCompletedCount: number;
  cryptoCompletedVolumeUsd: number;
  cryptoAutoCount: number;
  cryptoAutoVolumeUsd: number;
  cryptoManualCount: number;
  cryptoManualVolumeUsd: number;
  cryptoPendingCount: number;
  cryptoPendingVolumeUsd: number;
  cryptoTotalCount: number;
  cryptoTotalVolumeUsd: number;
  cryptoPreloginCount: number;
  cryptoMemberCount: number;
  manualPendingCount: number;
  manualPendingUsd: number;
  manualMemberPendingCount: number;
  manualPreloginPendingCount: number;
  manualApprovedCount: number;
  manualApprovedUsd: number;
  manualRejectedCount: number;
  oldestPendingCreatedAt: string | null;
  queueStatus: 'clear' | 'pending_review' | 'elevated';
  recentPendingItems: AdminPaymentQueueItemDto[];
}

export type SmtpSecurityMode = 'starttls' | 'smtps' | 'plain';
export type MailAudienceFilter =
  | 'all'
  | 'active'
  | 'free'
  | 'pro'
  | 'vip'
  | 'apptesters'
  | 'admins'
  | 'custom'
  | 'direct'
  | 'leads_all'
  | `leads_tag:${string}`
  | `package:${string}`
  | (string & {});

export interface SmtpSettingsDto {
  enabled: boolean;
  host: string;
  port: number;
  securityMode: SmtpSecurityMode;
  username: string;
  hasPassword: boolean;
  envManaged: boolean;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  autoWelcomeEmail: boolean;
  autoUpgradeEmail: boolean;
  lastVerifiedAt: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestError: string;
  updatedAt: string;
}

export interface EmailDeliveryLogDto {
  id: number;
  campaignId: number;
  recipientEmail: string;
  recipientName: string;
  packageSlug: string;
  status: 'sent' | 'failed';
  messageId: string;
  error: string;
  createdAt: string;
}

export interface EmailCampaignDto {
  id: number;
  subject: string;
  bodyText: string;
  audienceFilter: MailAudienceFilter;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  status: 'sent' | 'partial' | 'failed';
  senderEmail: string;
  errorSummary: string;
  sentAt: string;
  deliveries?: EmailDeliveryLogDto[];
}

export interface AdminAnalyticsDto {
  totalMembers: number;
  activeMembers: number;
  suspendedMembers: number;
  appTestersCount?: number;
  subscribedMembers7d: number;
  emailOptInCount: number;
  tierBreakdown: Array<{
    slug: PackageSlug;
    name: string;
    count: number;
    pct: number;
  }>;
  inviteLeaderboard: Array<{
    code: string;
    label: string;
    assignedPackageSlug: PackageSlug;
    usedCount: number;
    maxUses: number;
    isActive: boolean;
  }>;
  topPowerUsers: Array<{
    id: number;
    email: string;
    displayName: string | null;
    packageSlug: PackageSlug;
    dailyAiUsed: number;
    alertsCount: number;
    watchlistsCount: number;
    lastActiveAt: string;
  }>;
  totalAlertsCount: number;
  totalWatchlistsCount: number;
  totalEmailsSent: number;
  totalCampaigns: number;
}

import type { RbacSessionSummary } from './rbac.ts';

export interface MemberSessionPayload {
  user: MemberProfileDto;
  isAdmin: boolean;
  isSuspended: boolean;
  package: SubscriptionPackageDto;
  packages: SubscriptionPackageDto[];
  features: Record<FeatureKey, ResolvedFeatureAccess>;
  dailyAiUsed: number;
  dailyAiLimit: number;
  upgradeRequests: UpgradeRequestDto[];
  platformSettings: PlatformSettingsDto;
  couponRedemptions: CouponRedemptionDto[];
  rbac?: RbacSessionSummary;
  redeemedInvite?: {
    code: string;
    assignedPackageSlug: PackageSlug;
  } | null;
  redeemedCoupon?: {
    code: string;
    grantedPackageSlug: PackageSlug;
  } | null;
}

export interface CanonicalFeatureDefinition {
  key: FeatureKey;
  label: string;
  description: string;
  category: string;
  sortOrder: number;
  defaultPackages: Record<CorePackageSlug, boolean>;
}

export const CANONICAL_FEATURES: CanonicalFeatureDefinition[] = [
  {
    key: 'crypto_market_suite',
    label: 'Crypto Market Features',
    description: 'Master switch for all cryptocurrency feeds, Binance/Bybit screener, Radar, On-Chain & Crypto predictions.',
    category: 'Platform Suites',
    sortOrder: -2,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'stock_market_suite',
    label: 'Stock Market Features',
    description: 'Master switch for US Equities Explorer, Stock Intelligence, S&P/Macro metrics, and Stock Goal Accuracy.',
    category: 'Platform Suites',
    sortOrder: -1,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'alpha_zone_suite',
    label: 'Alpha Zone (Binance & Bybit Alpha)',
    description: 'Master switch for Alpha Explorer, Alpha Price Predictor, Alpha Long Radar, and Alpha Goal Accuracy.',
    category: 'Platform Suites',
    sortOrder: 0,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'market_overview',
    label: 'Market Overview',
    description: 'Executive market cap overview, sentiment indicators, top movers, and quick trade signals.',
    category: 'Market Discovery',
    sortOrder: 1,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'market_explorer',
    label: 'Live Coin & Stock Explorer',
    description: 'Multi-asset Binance, Bybit & Equities screener tables with sparklines, liquidity filters, and sorting.',
    category: 'Market Discovery',
    sortOrder: 2,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'ai_market_scanner',
    label: 'AI Market Scanner',
    description: 'Automated multi-coin confluence radar scanning breakouts, squeezes, and momentum shifts.',
    category: 'Market Discovery',
    sortOrder: 3,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'price_predictions',
    label: 'ML Price & Alpha Predictions',
    description: '12-horizon statistical & walk-forward ensemble forecasts with probability intervals.',
    category: 'Quantitative Desk',
    sortOrder: 4,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'watchlists_alerts',
    label: 'Watchlists & Live Alerts',
    description: 'Saved coin watchlists and automated live price, RSI, MACD, and signal triggers.',
    category: 'Portfolio & Alerts',
    sortOrder: 5,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'live_ws_streaming',
    label: 'Real-Time WebSocket Ticks',
    description: 'Sub-second live Binance & Bybit WebSocket price tick updates across tables and charts.',
    category: 'System & Feeds',
    sortOrder: 6,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'bull_bear_radar',
    label: 'Bull / Bear & Alpha Long Radar',
    description: 'Real-time breakout radar with entry zones, TP1/TP2 goals, and stop-loss trade plans.',
    category: 'Market Discovery',
    sortOrder: 7,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'onchain_whale_flow',
    label: 'On-Chain & Whale Flow',
    description: 'Live whale trade tape, exchange netflow intelligence, open interest shifts, and accumulation signals.',
    category: 'Market Discovery',
    sortOrder: 9,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'goal_accuracy_reports',
    label: 'Goal Accuracy Scorecard',
    description: 'Verified historical Bull/Bear, Alpha & Stock call ledger and live candle settlement proof.',
    category: 'Validation & ML',
    sortOrder: 10,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'coin_intelligence',
    label: 'Coin & Equity Intelligence Desk',
    description: 'Deep Smart Money Concepts (BOS/OB/FVG), VPVR, derivatives flow, and orderbook depth.',
    category: 'Quantitative Desk',
    sortOrder: 11,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'split_chart_desk',
    label: 'Split Multi-Chart Desk',
    description: 'Synchronized multi-panel terminal for side-by-side crypto and US equity chart analysis.',
    category: 'Quantitative Desk',
    sortOrder: 12,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'paper_trading_journal',
    label: 'Paper Journal & Portfolio Sync',
    description: 'Zero-risk paper execution journal and encrypted read-only exchange sync.',
    category: 'Trading & Execution',
    sortOrder: 13,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'report_exports',
    label: 'Short & Detailed Exports',
    description: 'Download Short PDF, Detailed Goal Accuracy PDF (01–04), CSV, Markdown, and JSON.',
    category: 'Reports & Data',
    sortOrder: 15,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'short_signals_access',
    label: 'Bearish & Short Signals',
    description: 'View Bearish / Sell / Short calls across the terminal (when off, Longs-Only mode applies).',
    category: 'Signals Control',
    sortOrder: 16,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'custom_quant_weights',
    label: 'Custom Signal Weights',
    description: 'Customize the 6-pillar quant model weights, neutral band, and synchronization preferences.',
    category: 'Quantitative Desk',
    sortOrder: 17,
    defaultPackages: { free: false, pro: true, vip: true },
  },
  {
    key: 'ai_research_engine',
    label: 'AI Terminal & Coin Reports',
    description: 'Gemini-powered institutional coin briefings and interactive AI research terminal Q&A.',
    category: 'AI Intelligence',
    sortOrder: 18,
    defaultPackages: { free: false, pro: false, vip: true },
  },
  {
    key: 'backtesting_lab',
    label: 'Walk-Forward Backtesting',
    description: 'Historical walk-forward model comparison, calibration metrics, and ML retraining controls.',
    category: 'Validation & ML',
    sortOrder: 19,
    defaultPackages: { free: false, pro: false, vip: true },
  },
  {
    key: 'qubrix_pocketbook',
    label: 'Qubrix Pocketbook & PDF Manual',
    description: 'Interactive crypto/trading field guide, Platt calibration & quant glossary, tour, and PDF manual.',
    category: 'Guides & Support',
    sortOrder: 20,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'support_help_center',
    label: 'Support Desk, Surveys & Feedback',
    description: 'Help & support tickets, billing invoices, announcements, bug feedback board, and questionnaires.',
    category: 'Guides & Support',
    sortOrder: 21,
    defaultPackages: { free: true, pro: true, vip: true },
  },
  {
    key: 'social_media_studio',
    label: 'Programmatic Social Media Studio',
    description: 'Code-based template generator for X, Instagram, LinkedIn, Stories & OG market cards (PNG/SVG export).',
    category: 'Reports & Data',
    sortOrder: 22,
    defaultPackages: { free: true, pro: true, vip: true },
  },
];

export const FEATURE_KEYS: FeatureKey[] = CANONICAL_FEATURES.map((f) => f.key);
