import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').default('member').notNull(), // 'member' | 'apptester' | 'support' | 'admin'
  packageSlug: text('package_slug').default('free').notNull(), // 'free' | 'pro' | 'vip'
  isSuspended: boolean('is_suspended').default(false).notNull(),
  emailNotificationsEnabled: boolean('email_notifications_enabled').default(true).notNull(),
  digestFrequency: text('digest_frequency').default('off').notNull(), // 'off' | 'daily' | 'weekly'
  invitedByCode: text('invited_by_code'),
  subscriptionExpiresAt: timestamp('subscription_expires_at'),
  referralCode: text('referral_code'),
  referredByUserId: integer('referred_by_user_id'),
  referralBonusDays: integer('referral_bonus_days').default(0).notNull(),
  personalPasswordHash: text('personal_password_hash'),
  personalPasswordUpdatedAt: timestamp('personal_password_updated_at'),
  personalPasswordFailedAttempts: integer('personal_password_failed_attempts').default(0).notNull(),
  personalPasswordLockedUntil: timestamp('personal_password_locked_until'),
  lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const watchlists = pgTable('watchlists', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const watchlistItems = pgTable('watchlist_items', {
  id: serial('id').primaryKey(),
  watchlistId: integer('watchlist_id')
    .references(() => watchlists.id, { onDelete: 'cascade' })
    .notNull(),
  symbol: text('symbol').notNull(),
  pair: text('pair').notNull(),
  exchange: text('exchange').default('Binance').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  addedAt: timestamp('added_at').defaultNow().notNull(),
});

export const alerts = pgTable('alerts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  symbol: text('symbol').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  conditionType: text('condition_type').notNull(),
  threshold: doublePrecision('threshold').notNull(),
  timeframe: text('timeframe').default('1h').notNull(),
  notifyEmail: boolean('notify_email').default(true).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  triggeredAt: timestamp('triggered_at'),
  lastCheckedValue: doublePrecision('last_checked_value'),
  baselineState: text('baseline_state'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  alertId: integer('alert_id').references(() => alerts.id, { onDelete: 'set null' }),
  symbol: text('symbol').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  severity: text('severity').default('info').notNull(),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiReports = pgTable('ai_reports', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  symbol: text('symbol').notNull(),
  pair: text('pair').notNull(),
  timeframe: text('timeframe').notNull(),
  provider: text('provider').notNull(),
  modelName: text('model_name').notNull(),
  reportJson: jsonb('report_json').notNull(),
  promptTokens: integer('prompt_tokens').default(0).notNull(),
  completionTokens: integer('completion_tokens').default(0).notNull(),
  estimatedCostUsd: doublePrecision('estimated_cost_usd').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const forecastSnapshots = pgTable('forecast_snapshots', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  pair: text('pair').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  timeframe: text('timeframe').notNull(),
  horizon: text('horizon').default('24h').notNull(),
  modelName: text('model_name').notNull(),
  currentPrice: doublePrecision('current_price').notNull(),
  predictedPrice: doublePrecision('predicted_price').notNull(),
  bullishTarget: doublePrecision('bullish_target').notNull(),
  bearishTarget: doublePrecision('bearish_target').notNull(),
  lowerBound: doublePrecision('lower_bound').notNull(),
  upperBound: doublePrecision('upper_bound').notNull(),
  expectedChangePct: doublePrecision('expected_change_pct').notNull(),
  bullishProb: doublePrecision('bullish_prob').notNull(),
  bearishProb: doublePrecision('bearish_prob').notNull(),
  neutralProb: doublePrecision('neutral_prob').notNull(),
  confidence: doublePrecision('confidence').notNull(),
  volatility: doublePrecision('volatility').notNull(),
  signalLabel: text('signal_label').notNull(),
  signalScore: doublePrecision('signal_score').notNull(),
  priceIdeaBias: text('price_idea_bias'),
  entryZoneLow: doublePrecision('entry_zone_low'),
  entryZoneHigh: doublePrecision('entry_zone_high'),
  stopLoss: doublePrecision('stop_loss'),
  takeProfit1: doublePrecision('take_profit_1'),
  takeProfit2: doublePrecision('take_profit_2'),
  targetTimestamp: timestamp('target_timestamp'),
  actualPrice: doublePrecision('actual_price'),
  absErrorPct: doublePrecision('abs_error_pct'),
  directionCorrect: boolean('direction_correct'),
  tp1Hit: boolean('tp1_hit'),
  tp2Hit: boolean('tp2_hit'),
  slHit: boolean('sl_hit'),
  hitPrice: doublePrecision('hit_price'),
  returnPct: doublePrecision('return_pct'),
  highestStatus: text('highest_status'),
  gradedAt: timestamp('graded_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const bullBearCalls = pgTable('bull_bear_calls', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  pair: text('pair').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  direction: text('direction').notNull(), // 'bullish' | 'bearish'
  probabilityScore: doublePrecision('probability_score').notNull(),
  signalLabel: text('signal_label').notNull(),
  signalScore: doublePrecision('signal_score').notNull(),
  reasons: jsonb('reasons').notNull(),
  entryPrice: doublePrecision('entry_price').notNull(),
  goalPrice: doublePrecision('goal_price').notNull(),
  stretchGoalPrice: doublePrecision('stretch_goal_price').notNull(),
  stopLossPrice: doublePrecision('stop_loss_price').notNull(),
  expectedChangePct: doublePrecision('expected_change_pct').notNull(),
  horizon: text('horizon').default('24h').notNull(),
  targetTimestamp: timestamp('target_timestamp').notNull(),
  status: text('status').default('PENDING').notNull(), // 'PENDING' | 'GOAL_HIT' | 'STRETCH_GOAL_HIT' | 'DIR_CORRECT' | 'STOP_HIT' | 'MISSED'
  goalHit: boolean('goal_hit'),
  stretchGoalHit: boolean('stretch_goal_hit'),
  stopHit: boolean('stop_hit'),
  directionCorrect: boolean('direction_correct'),
  settledPrice: doublePrecision('settled_price'),
  peakPrice: doublePrecision('peak_price'),
  returnPct: doublePrecision('return_pct'),
  announcementRef: text('announcement_ref'),
  achievedAt: timestamp('achieved_at'),
  gradedAt: timestamp('graded_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const candleHistory = pgTable('candle_history', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  timeframe: text('timeframe').notNull(),
  timestampMs: doublePrecision('timestamp_ms').notNull(),
  open: doublePrecision('open').notNull(),
  high: doublePrecision('high').notNull(),
  low: doublePrecision('low').notNull(),
  close: doublePrecision('close').notNull(),
  volume: doublePrecision('volume').notNull(),
  source: text('source').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const apiUsageLogs = pgTable('api_usage_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  endpoint: text('endpoint').notNull(),
  provider: text('provider').notNull(),
  modelName: text('model_name').notNull(),
  promptTokens: integer('prompt_tokens').default(0).notNull(),
  completionTokens: integer('completion_tokens').default(0).notNull(),
  estimatedCostUsd: doublePrecision('estimated_cost_usd').default(0).notNull(),
  latencyMs: integer('latency_ms').default(0).notNull(),
  status: text('status').default('ok').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  signalWeights: jsonb('signal_weights').notNull(),
  refreshIntervalSec: integer('refresh_interval_sec').default(60).notNull(),
  neutralThresholdFactor: doublePrecision('neutral_threshold_factor').default(0.35).notNull(),
  telegramBotTokenEnc: text('telegram_bot_token_enc').default('').notNull(),
  telegramChatId: text('telegram_chat_id').default('').notNull(),
  discordWebhookUrlEnc: text('discord_webhook_url_enc').default('').notNull(),
  channelAlertsEnabled: boolean('channel_alerts_enabled').default(false).notNull(),
  pushAlertsEnabled: boolean('push_alerts_enabled').default(false).notNull(),
  customConsensusTimeframes: jsonb('custom_consensus_timeframes').default(['15m', '1h', '2h', '4h', '6h', '1d']).notNull(),
  maxPortfolioHeatPct: doublePrecision('max_portfolio_heat_pct').default(6.0).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mlCalibrationState = pgTable('ml_calibration_state', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  engineVersion: text('engine_version').default('v2.6.0').notNull(),
  adaptiveWeights: jsonb('adaptive_weights').notNull(),
  plattSlope: doublePrecision('platt_slope').default(1.0).notNull(),
  plattIntercept: doublePrecision('platt_intercept').default(0.0).notNull(),
  perHorizonPlatt: jsonb('per_horizon_platt').default({}).notNull(),
  horizonWinPriors: jsonb('horizon_win_priors').notNull(),
  sampleCount: integer('sample_count').default(0).notNull(),
  goalHitRatePct: doublePrecision('goal_hit_rate_pct'),
  directionalAccPct: doublePrecision('directional_acc_pct'),
  calibrationNotes: text('calibration_notes').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const appVersionNotes = pgTable('app_version_notes', {
  id: serial('id').primaryKey(),
  versionTag: text('version_tag').notNull(),
  title: text('title').notNull(),
  category: text('category').default('ML & Quant').notNull(),
  status: text('status').default('planned').notNull(), // 'shipped' | 'in_progress' | 'planned' | 'idea'
  impactPriority: text('impact_priority').default('high').notNull(), // 'critical' | 'high' | 'medium'
  accuracyImpact: text('accuracy_impact').default('').notNull(),
  notes: text('notes').notNull(),
  isSystemRelease: boolean('is_system_release').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


export const subscriptionPackages = pgTable('subscription_packages', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(), // 'free' | 'pro' | 'vip'
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  targetAudience: text('target_audience').notNull(),
  priceLabel: text('price_label').notNull(),
  annualPriceLabel: text('annual_price_label').default('').notNull(),
  dailyAiLimit: integer('daily_ai_limit').default(3).notNull(),
  sortOrder: integer('sort_order').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const featureControls = pgTable('feature_controls', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  label: text('label').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  globalMode: text('global_mode').default('package_controlled').notNull(), // 'everyone_on' | 'package_controlled' | 'global_off'
  sortOrder: integer('sort_order').default(0).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const packageFeatureRules = pgTable('package_feature_rules', {
  id: serial('id').primaryKey(),
  packageSlug: text('package_slug').notNull(),
  featureKey: text('feature_key').notNull(),
  enabled: boolean('enabled').default(false).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userFeatureOverrides = pgTable('user_feature_overrides', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  featureKey: text('feature_key').notNull(),
  mode: text('mode').notNull(), // 'allow' | 'deny'
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const inviteLinks = pgTable('invite_links', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  label: text('label').default('Member Invite').notNull(),
  assignedPackageSlug: text('assigned_package_slug').default('free').notNull(),
  maxUses: integer('max_uses').default(25).notNull(),
  usedCount: integer('used_count').default(0).notNull(),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').default(true).notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const upgradeRequests = pgTable('upgrade_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  requestedPackageSlug: text('requested_package_slug').notNull(),
  note: text('note').default('').notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'declined'
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export interface StoredPaymentLinkConfig {
  id: string;
  label: string;
  url: string;
  provider: string;
  instructions: string;
  mode: 'manual' | 'automatic';
  enabled: boolean;
  autoEmailLoginDetails?: boolean;
}

export interface StoredPaymentGatewaySchemaItem {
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

export interface StoredPaymentGatewaysSchemaConfig {
  switches: {
    cryptoEnabled: boolean;
    automaticLinksEnabled: boolean;
    manualEnabled: boolean;
    stripeEnabled: boolean;
    hideSamplePlaceholders?: boolean;
  };
  rails: StoredPaymentGatewaySchemaItem[];
}

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  bannerEnabled: boolean('banner_enabled').default(false).notNull(),
  bannerTitle: text('banner_title').default('').notNull(),
  bannerMessage: text('banner_message').default('').notNull(),
  bannerSeverity: text('banner_severity').default('info').notNull(), // 'info' | 'success' | 'warning'
  allowNewRegistrations: boolean('allow_new_registrations').default(true).notNull(),
  requireInviteToJoin: boolean('require_invite_to_join').default(false).notNull(),
  maintenanceMode: boolean('maintenance_mode').default(false).notNull(),
  siteClosed: boolean('site_closed').default(false).notNull(),
  siteClosedTitle: text('site_closed_title').default('Platform Temporarily Closed').notNull(),
  siteClosedMessage: text('site_closed_message')
    .default(
      'Qubrix has been temporarily closed by administration. All automated trading signals and alert broadcasts are currently paused.'
    )
    .notNull(),
  siteClosedEta: text('site_closed_eta').default('').notNull(),
  signalsKillSwitch: boolean('signals_kill_switch').default(false).notNull(),
  signalsPausedReason: text('signals_paused_reason').default('').notNull(),
  highSecurityMode: boolean('high_security_mode').default(false).notNull(),
  requireSeniorApprovalForChanges: boolean('require_senior_approval_for_changes')
    .default(true)
    .notNull(),
  minApprovalHierarchyLevel: integer('min_approval_hierarchy_level').default(70).notNull(),
  requiredApproverCount: integer('required_approver_count').default(1).notNull(),
  lastEmergencyActionAt: timestamp('last_emergency_action_at'),
  lastEmergencyActionBy: text('last_emergency_action_by').default('').notNull(),
  defaultScanIntervalSec: integer('default_scan_interval_sec').default(45).notNull(),
  manualPaymentLinksJson: jsonb('manual_payment_links_json')
    .$type<StoredPaymentLinkConfig[]>()
    .default([])
    .notNull(),
  automaticPaymentLinksJson: jsonb('automatic_payment_links_json')
    .$type<StoredPaymentLinkConfig[]>()
    .default([])
    .notNull(),
  paymentGatewaysJson: jsonb('payment_gateways_json')
    .$type<StoredPaymentGatewaysSchemaConfig>()
    .default({
      switches: {
        cryptoEnabled: true,
        automaticLinksEnabled: true,
        manualEnabled: true,
        stripeEnabled: true,
        hideSamplePlaceholders: false,
      },
      rails: [],
    })
    .notNull(),
  autoPaymentWebhookSecret: text('auto_payment_webhook_secret').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  details: text('details').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const couponCodes = pgTable('coupon_codes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  label: text('label').default('Tier Access Coupon').notNull(),
  couponType: text('coupon_type').default('access').notNull(), // 'access' | 'discount'
  discountPct: integer('discount_pct').default(0).notNull(), // 0 for access pass; 1-90 for billing discount %
  appliesToPackage: text('applies_to_package').default('all').notNull(), // 'all' | 'pro' | 'vip'
  targetPackageSlug: text('target_package_slug').default('pro').notNull(), // 'free' | 'pro' | 'vip'
  maxUses: integer('max_uses').default(50).notNull(),
  usedCount: integer('used_count').default(0).notNull(),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').default(true).notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: serial('id').primaryKey(),
    couponId: integer('coupon_id')
      .references(() => couponCodes.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    codeSnapshot: text('code_snapshot').notNull(),
    grantedPackageSlug: text('granted_package_slug').notNull(),
    redeemedAt: timestamp('redeemed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('coupon_redemptions_coupon_user_idx').on(table.couponId, table.userId),
  ]
);

export const smtpSettings = pgTable('smtp_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  enabled: boolean('enabled').default(false).notNull(),
  host: text('host').default('').notNull(),
  port: integer('port').default(587).notNull(),
  securityMode: text('security_mode').default('starttls').notNull(), // 'starttls' | 'smtps' | 'plain'
  username: text('username').default('').notNull(),
  encryptedPassword: text('encrypted_password').default('').notNull(),
  fromName: text('from_name').default('Qubrix Quantitative Terminal').notNull(),
  fromEmail: text('from_email').default('').notNull(),
  replyTo: text('reply_to').default('').notNull(),
  autoWelcomeEmail: boolean('auto_welcome_email').default(false).notNull(),
  autoUpgradeEmail: boolean('auto_upgrade_email').default(true).notNull(),
  lastVerifiedAt: timestamp('last_verified_at'),
  lastTestStatus: text('last_test_status').default('untested').notNull(), // 'untested' | 'ok' | 'error'
  lastTestError: text('last_test_error').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const emailCampaigns = pgTable('email_campaigns', {
  id: serial('id').primaryKey(),
  subject: text('subject').notNull(),
  bodyText: text('body_text').notNull(),
  audienceFilter: text('audience_filter').default('all').notNull(), // 'all' | 'active' | 'free' | 'pro' | 'vip' | 'admins' | 'custom'
  recipientCount: integer('recipient_count').default(0).notNull(),
  sentCount: integer('sent_count').default(0).notNull(),
  failedCount: integer('failed_count').default(0).notNull(),
  status: text('status').default('sent').notNull(), // 'sent' | 'partial' | 'failed'
  senderEmail: text('sender_email').default('').notNull(),
  errorSummary: text('error_summary').default('').notNull(),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailDeliveryLogs = pgTable('email_delivery_logs', {
  id: serial('id').primaryKey(),
  campaignId: integer('campaign_id')
    .references(() => emailCampaigns.id, { onDelete: 'cascade' })
    .notNull(),
  recipientUserId: integer('recipient_user_id').references(() => users.id, { onDelete: 'set null' }),
  recipientEmail: text('recipient_email').notNull(),
  recipientName: text('recipient_name').default('').notNull(),
  packageSlug: text('package_slug').default('free').notNull(),
  status: text('status').default('sent').notNull(), // 'sent' | 'failed'
  messageId: text('message_id').default('').notNull(),
  error: text('error').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paperTrades = pgTable('paper_trades', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  symbol: text('symbol').notNull(),
  pair: text('pair').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  side: text('side').notNull(), // 'long' | 'short'
  entryPrice: doublePrecision('entry_price').notNull(),
  sizeUsd: doublePrecision('size_usd').notNull(),
  leverage: integer('leverage').default(1).notNull(),
  quantity: doublePrecision('quantity').notNull(),
  stopLoss: doublePrecision('stop_loss'),
  takeProfit: doublePrecision('take_profit'),
  takeProfit2: doublePrecision('take_profit_2'),
  initialStopLoss: doublePrecision('initial_stop_loss'),
  partialClosedPct: doublePrecision('partial_closed_pct').default(0).notNull(),
  trailingBreakeven: boolean('trailing_breakeven').default(false).notNull(),
  status: text('status').default('open').notNull(), // 'open' | 'closed'
  exitPrice: doublePrecision('exit_price'),
  realizedPnlUsd: doublePrecision('realized_pnl_usd'),
  realizedPnlPct: doublePrecision('realized_pnl_pct'),
  realizedRMultiple: doublePrecision('realized_r_multiple'),
  closeReason: text('close_reason').default('manual').notNull(), // 'manual' | 'sl_hit' | 'tp1_hit' | 'tp2_hit'
  notes: text('notes').default('').notNull(),
  openedAt: timestamp('opened_at').defaultNow().notNull(),
  closedAt: timestamp('closed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const screenerPresets = pgTable('screener_presets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  filtersJson: jsonb('filters_json').notNull(),
  alertEnabled: boolean('alert_enabled').default(false).notNull(),
  lastAlertAt: timestamp('last_alert_at'),
  lastMatchedSymbols: jsonb('last_matched_symbols').default([]).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const exchangeConnections = pgTable('exchange_connections', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  provider: text('provider').notNull(), // 'binance' | 'bybit' | 'alpaca'
  label: text('label').default('').notNull(),
  encryptedApiKey: text('encrypted_api_key').notNull(),
  encryptedApiSecret: text('encrypted_api_secret').notNull(),
  isTestnet: boolean('is_testnet').default(false).notNull(),
  lastSyncedAt: timestamp('last_synced_at'),
  lastSyncStatus: text('last_sync_status').default('pending').notNull(),
  lastSyncError: text('last_sync_error').default('').notNull(),
  cachedSnapshotJson: jsonb('cached_snapshot_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptionPayments = pgTable('subscription_payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  packageSlug: text('package_slug').notNull(),
  billingCycle: text('billing_cycle').default('monthly').notNull(), // 'monthly' | 'annual'
  paymentMethod: text('payment_method').default('stripe').notNull(), // 'stripe' | 'usdc' | 'crypto_manual' | 'manual_transfer' | 'coupon' | 'referral'
  paymentChannel: text('payment_channel').default('').notNull(),
  network: text('network').default('').notNull(),
  senderWalletOrPayer: text('sender_wallet_or_payer').default('').notNull(),
  proofNote: text('proof_note').default('').notNull(),
  rejectionReason: text('rejection_reason').default('').notNull(),
  amountUsd: doublePrecision('amount_usd').default(0).notNull(),
  txOrSessionRef: text('tx_or_session_ref').default('').notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'completed' | 'failed' | 'refunded' | 'void'
  invoiceNumber: text('invoice_number').default('').notNull(),
  couponCode: text('coupon_code').default('').notNull(),
  agencyId: integer('agency_id'),
  refundReason: text('refund_reason').default('').notNull(),
  refundedAt: timestamp('refunded_at'),
  grantedUntil: timestamp('granted_until'),
  authorizedByName: text('authorized_by_name').default('').notNull(),
  authorizedByTitle: text('authorized_by_title').default('').notNull(),
  authorizedByDepartment: text('authorized_by_department').default('').notNull(),
  authorizedByEmail: text('authorized_by_email').default('').notNull(),
  authorizedByEmployeeCode: text('authorized_by_employee_code').default('').notNull(),
  authorizedSignatureDataUrl: text('authorized_signature_data_url').default('').notNull(),
  authorizedAt: timestamp('authorized_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const preloginCheckoutOrders = pgTable('prelogin_checkout_orders', {
  id: serial('id').primaryKey(),
  orderRef: text('order_ref').notNull().unique(),
  buyerEmail: text('buyer_email').notNull(),
  buyerName: text('buyer_name').default('').notNull(),
  packageSlug: text('package_slug').notNull(), // 'pro' | 'vip'
  billingCycle: text('billing_cycle').default('monthly').notNull(), // 'monthly' | 'annual'
  paymentMode: text('payment_mode').notNull(), // 'crypto_auto' | 'crypto_manual' | 'manual_link' | 'manual_transfer' | 'auto_link' | 'stripe'
  paymentRailId: text('payment_rail_id').default('').notNull(),
  paymentChannel: text('payment_channel').default('').notNull(),
  paymentLinkUrl: text('payment_link_url').default('').notNull(),
  txOrSessionRef: text('tx_or_session_ref').default('').notNull(),
  senderWalletOrPayer: text('sender_wallet_or_payer').default('').notNull(),
  proofNote: text('proof_note').default('').notNull(),
  amountUsd: doublePrecision('amount_usd').default(0).notNull(),
  couponCode: text('coupon_code').default('').notNull(),
  discountPct: integer('discount_pct').default(0).notNull(),
  originalAmountUsd: doublePrecision('original_amount_usd').default(0).notNull(),
  discountAmountUsd: doublePrecision('discount_amount_usd').default(0).notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'completed' | 'rejected' | 'refunded'
  issuedCouponCode: text('issued_coupon_code').default('').notNull(),
  claimedByUserId: integer('claimed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  claimedAt: timestamp('claimed_at'),
  emailDispatchStatus: text('email_dispatch_status').default('none').notNull(), // 'none' | 'confirmation_sent' | 'login_details_sent' | 'smtp_unconfigured' | 'failed'
  emailDispatchNote: text('email_dispatch_note').default('').notNull(),
  grantedUntil: timestamp('granted_until'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('push_sub_user_endpoint_idx').on(table.userId, table.endpoint)]
);

export const supportNotes = pgTable('support_notes', {
  id: serial('id').primaryKey(),
  targetUserId: integer('target_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  authorUserId: integer('author_user_id').references(() => users.id, { onDelete: 'set null' }),
  authorEmail: text('author_email').notNull(),
  category: text('category').default('general').notNull(), // 'billing' | 'access' | 'technical' | 'general'
  status: text('status').default('open').notNull(), // 'open' | 'resolved'
  note: text('note').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ── Business Operations, Agency, Support, CRM, Sessions, Feedback & CMS ───────

export const marketingAgencies = pgTable('marketing_agencies', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  contactName: text('contact_name').default('').notNull(),
  contactEmail: text('contact_email').default('').notNull(),
  passwordHash: text('password_hash').default('').notNull(),
  failedLoginAttempts: integer('failed_login_attempts').default(0).notNull(),
  lockedUntil: timestamp('locked_until'),
  websiteUrl: text('website_url').default('').notNull(),
  marketingChannels: text('marketing_channels').default('').notNull(),
  partnershipMode: text('partnership_mode').default('affiliate').notNull(), // 'affiliate' | 'license_key' | 'white_label' | 'hybrid'
  allowedModesJson: jsonb('allowed_modes_json').$type<string[]>().default(['affiliate']).notNull(),
  offerType: text('offer_type').default('offer_b_net').notNull(), // 'offer_a_gross' | 'offer_b_net' | 'offer_c_hybrid' | 'offer_d_tiered'
  requestedCommissionPct: doublePrecision('requested_commission_pct').default(0).notNull(),
  requestedRetainerUsd: doublePrecision('requested_retainer_usd').default(0).notNull(),
  requestedLicensePriceUsd: doublePrecision('requested_license_price_usd').default(0).notNull(),
  requestedTermsNote: text('requested_terms_note').default('').notNull(),
  fixedCommissionPct: doublePrecision('fixed_commission_pct').default(0).notNull(),
  wholesaleDiscountPct: doublePrecision('wholesale_discount_pct').default(0).notNull(),
  commissionPct: doublePrecision('commission_pct').default(35).notNull(),
  baseRetainerUsd: doublePrecision('base_retainer_usd').default(0).notNull(),
  tailMonths: integer('tail_months').default(24).notNull(),
  referralCode: text('referral_code').notNull().unique(),
  couponCode: text('coupon_code').default('').notNull(),
  payoutMethod: text('payout_method').default('usdc').notNull(), // 'usdc' | 'bank' | 'wise'
  payoutAddress: text('payout_address').default('').notNull(),
  approvalStatus: text('approval_status').default('approved').notNull(), // 'pending_review' | 'approved' | 'rejected' | 'suspended'
  reviewedByEmail: text('reviewed_by_email').default('').notNull(),
  reviewedAt: timestamp('reviewed_at'),
  adminDecisionNote: text('admin_decision_note').default('').notNull(),
  licenseKeyQuota: integer('license_key_quota').default(25).notNull(),
  whiteLabelEnabled: boolean('white_label_enabled').default(false).notNull(),
  whiteLabelSlug: text('white_label_slug').default('').notNull(),
  whiteLabelBrandName: text('white_label_brand_name').default('').notNull(),
  whiteLabelTagline: text('white_label_tagline').default('').notNull(),
  whiteLabelLogoUrl: text('white_label_logo_url').default('').notNull(),
  whiteLabelAccentColor: text('white_label_accent_color').default('#0EA5E9').notNull(),
  whiteLabelSupportEmail: text('white_label_support_email').default('').notNull(),
  whiteLabelCtaLabel: text('white_label_cta_label').default('Launch Quantitative Terminal').notNull(),
  whiteLabelHideParentBranding: boolean('white_label_hide_parent_branding').default(false).notNull(),
  clicksCount: integer('clicks_count').default(0).notNull(),
  lastLoginAt: timestamp('last_login_at'),
  status: text('status').default('active').notNull(), // 'active' | 'paused'
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const agencyPayouts = pgTable('agency_payouts', {
  id: serial('id').primaryKey(),
  agencyId: integer('agency_id')
    .references(() => marketingAgencies.id, { onDelete: 'cascade' })
    .notNull(),
  periodMonth: text('period_month').notNull(), // YYYY-MM
  attributedSignups: integer('attributed_signups').default(0).notNull(),
  paidConversions: integer('paid_conversions').default(0).notNull(),
  grossSalesUsd: doublePrecision('gross_sales_usd').default(0).notNull(),
  refundsUsd: doublePrecision('refunds_usd').default(0).notNull(),
  netProfitUsd: doublePrecision('net_profit_usd').default(0).notNull(),
  commissionUsd: doublePrecision('commission_usd').default(0).notNull(),
  retainerUsd: doublePrecision('retainer_usd').default(0).notNull(),
  totalPayoutUsd: doublePrecision('total_payout_usd').default(0).notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'paid'
  txReference: text('tx_reference').default('').notNull(),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agencyLicenseKeys = pgTable('agency_license_keys', {
  id: serial('id').primaryKey(),
  agencyId: integer('agency_id')
    .references(() => marketingAgencies.id, { onDelete: 'cascade' })
    .notNull(),
  keyCode: text('key_code').notNull().unique(),
  packageSlug: text('package_slug').default('pro').notNull(), // 'pro' | 'vip'
  durationDays: integer('duration_days').default(30).notNull(),
  maxUses: integer('max_uses').default(1).notNull(),
  usedCount: integer('used_count').default(0).notNull(),
  resalePriceUsd: doublePrecision('resale_price_usd').default(0).notNull(),
  customerNote: text('customer_note').default('').notNull(),
  status: text('status').default('active').notNull(), // 'active' | 'exhausted' | 'revoked'
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agencyLicenseRedemptions = pgTable('agency_license_redemptions', {
  id: serial('id').primaryKey(),
  licenseKeyId: integer('license_key_id')
    .references(() => agencyLicenseKeys.id, { onDelete: 'cascade' })
    .notNull(),
  agencyId: integer('agency_id')
    .references(() => marketingAgencies.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  userEmail: text('user_email').notNull(),
  packageSlug: text('package_slug').notNull(),
  listValueUsd: doublePrecision('list_value_usd').default(0).notNull(),
  resalePriceUsd: doublePrecision('resale_price_usd').default(0).notNull(),
  commissionEarnedUsd: doublePrecision('commission_earned_usd').default(0).notNull(),
  redeemedAt: timestamp('redeemed_at').defaultNow().notNull(),
});

export const agencyCampaignLinks = pgTable('agency_campaign_links', {
  id: serial('id').primaryKey(),
  agencyId: integer('agency_id')
    .references(() => marketingAgencies.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().unique(),
  label: text('label').notNull(),
  channel: text('channel').default('direct').notNull(), // 'youtube' | 'telegram' | 'x' | 'newsletter' | 'whitelabel' | 'direct'
  utmCampaign: text('utm_campaign').default('').notNull(),
  clicks: integer('clicks').default(0).notNull(),
  signups: integer('signups').default(0).notNull(),
  conversions: integer('conversions').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agencyPayoutRequests = pgTable('agency_payout_requests', {
  id: serial('id').primaryKey(),
  agencyId: integer('agency_id')
    .references(() => marketingAgencies.id, { onDelete: 'cascade' })
    .notNull(),
  amountUsd: doublePrecision('amount_usd').notNull(),
  payoutMethod: text('payout_method').default('usdc').notNull(),
  payoutAddress: text('payout_address').notNull(),
  note: text('note').default('').notNull(),
  status: text('status').default('requested').notNull(), // 'requested' | 'approved' | 'paid' | 'rejected'
  txReference: text('tx_reference').default('').notNull(),
  adminNote: text('admin_note').default('').notNull(),
  processedByEmail: text('processed_by_email').default('').notNull(),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  ticketNumber: text('ticket_number').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  userEmail: text('user_email').notNull(),
  subject: text('subject').notNull(),
  category: text('category').default('general').notNull(), // 'billing' | 'account' | 'bug' | 'feature' | 'general'
  priority: text('priority').default('normal').notNull(), // 'low' | 'normal' | 'high' | 'urgent'
  status: text('status').default('open').notNull(), // 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed'
  assignedAgentUserId: integer('assigned_agent_user_id').references(() => users.id, { onDelete: 'set null' }),
  assignedAgentEmail: text('assigned_agent_email').default('').notNull(),
  departmentSlug: text('department_slug').default('general_support').notNull(),
  departmentName: text('department_name').default('General Support').notNull(),
  routedByRule: text('routed_by_rule').default('').notNull(),
  routingMode: text('routing_mode').default('auto').notNull(), // 'auto' | 'manual'
  requesterName: text('requester_name').default('').notNull(),
  sourceChannel: text('source_channel').default('portal').notNull(), // 'portal' | 'crm' | 'chat'
  lastMessagePreview: text('last_message_preview').default('').notNull(),
  unreadForUser: boolean('unread_for_user').default(false).notNull(),
  unreadForStaff: boolean('unread_for_staff').default(true).notNull(),
  firstRespondedAt: timestamp('first_responded_at'),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const supportTicketMessages = pgTable('support_ticket_messages', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => supportTickets.id, { onDelete: 'cascade' })
    .notNull(),
  authorUserId: integer('author_user_id').references(() => users.id, { onDelete: 'set null' }),
  authorEmail: text('author_email').notNull(),
  authorRole: text('author_role').default('member').notNull(), // 'member' | 'support' | 'admin'
  isInternalNote: boolean('is_internal_note').default(false).notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').default('banner').notNull(), // 'banner' | 'changelog' | 'notice'
  severity: text('severity').default('info').notNull(), // 'info' | 'success' | 'warning'
  targetAudience: text('target_audience').default('all').notNull(), // 'all' | 'free' | 'pro' | 'vip' | 'staff'
  versionTag: text('version_tag').default('').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  dismissible: boolean('dismissible').default(true).notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memberCrmMetadata = pgTable('member_crm_metadata', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  tags: jsonb('tags').default([]).notNull(),
  adminNotes: text('admin_notes').default('').notNull(),
  leadSource: text('lead_source').default('organic').notNull(),
  agencyId: integer('agency_id').references(() => marketingAgencies.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sessionKey: text('session_key').notNull().unique(),
  deviceLabel: text('device_label').default('Web Terminal').notNull(),
  ipAddress: text('ip_address').default('').notNull(),
  userAgent: text('user_agent').default('').notNull(),
  isRevoked: boolean('is_revoked').default(false).notNull(),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feedbackItems = pgTable('feedback_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  authorEmail: text('author_email').notNull(),
  authorRole: text('author_role').default('member').notNull(),
  kind: text('kind').default('feature').notNull(), // 'bug' | 'feature'
  title: text('title').notNull(),
  description: text('description').notNull(),
  severity: text('severity').default('medium').notNull(), // 'low' | 'medium' | 'high' | 'critical'
  status: text('status').default('reported').notNull(), // 'reported' | 'under_review' | 'planned' | 'in_progress' | 'shipped' | 'declined'
  environmentInfo: text('environment_info').default('').notNull(),
  upvotes: integer('upvotes').default(1).notNull(),
  adminResponse: text('admin_response').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const feedbackVotes = pgTable(
  'feedback_votes',
  {
    id: serial('id').primaryKey(),
    feedbackId: integer('feedback_id')
      .references(() => feedbackItems.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('feedback_vote_item_user_idx').on(table.feedbackId, table.userId)]
);

export const cmsDocuments = pgTable('cms_documents', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(), // 'terms' | 'privacy' | 'disclaimer' | 'faq' | 'brand'
  title: text('title').notNull(),
  content: text('content').notNull(),
  version: text('version').default('1.0').notNull(),
  requireReaccept: boolean('require_reaccept').default(false).notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  id: serial('id').primaryKey(),
  role: text('role').notNull().unique(), // 'support' | 'apptester' | 'finance' | 'admin'
  label: text('label').notNull(),
  canManageTickets: boolean('can_manage_tickets').default(false).notNull(),
  canViewBilling: boolean('can_view_billing').default(false).notNull(),
  canIssueRefunds: boolean('can_issue_refunds').default(false).notNull(),
  canManageAgencies: boolean('can_manage_agencies').default(false).notNull(),
  canManageCrm: boolean('can_manage_crm').default(false).notNull(),
  canPublishComms: boolean('can_publish_comms').default(false).notNull(),
  canManageSecurity: boolean('can_manage_security').default(false).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// BUSINESS OPERATING SYSTEM (BOS)
// ============================================================================

export const bosDepartments = pgTable('bos_departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  leadName: text('lead_name').default('').notNull(),
  leadEmail: text('lead_email').default('').notNull(),
  budgetUsd: doublePrecision('budget_usd').default(0).notNull(),
  headcountTarget: integer('headcount_target').default(1).notNull(),
  description: text('description').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bosOkrs = pgTable('bos_okrs', {
  id: serial('id').primaryKey(),
  objective: text('objective').notNull(),
  keyResult: text('key_result').notNull(),
  department: text('department').default('Operations').notNull(),
  ownerEmail: text('owner_email').default('').notNull(),
  quarter: text('quarter').default('Q1 2026').notNull(),
  targetValue: doublePrecision('target_value').default(100).notNull(),
  currentValue: doublePrecision('current_value').default(0).notNull(),
  unit: text('unit').default('%').notNull(),
  progressPct: integer('progress_pct').default(0).notNull(),
  status: text('status').default('on_track').notNull(), // 'on_track' | 'at_risk' | 'behind' | 'completed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bosTasks = pgTable('bos_tasks', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  department: text('department').default('Operations').notNull(),
  assigneeEmail: text('assignee_email').default('').notNull(),
  priority: text('priority').default('medium').notNull(), // 'low' | 'medium' | 'high' | 'critical'
  status: text('status').default('backlog').notNull(), // 'backlog' | 'in_progress' | 'review' | 'done'
  dueDate: text('due_date').default('').notNull(),
  okrId: integer('okr_id'),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bosSops = pgTable('bos_sops', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  department: text('department').default('Operations').notNull(),
  category: text('category').default('Runbook').notNull(),
  version: text('version').default('1.0').notNull(),
  ownerEmail: text('owner_email').default('').notNull(),
  status: text('status').default('published').notNull(), // 'draft' | 'published' | 'archived'
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bosKpis = pgTable('bos_kpis', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  department: text('department').default('Executive').notNull(),
  metricValue: doublePrecision('metric_value').default(0).notNull(),
  targetValue: doublePrecision('target_value').default(0).notNull(),
  unit: text('unit').default('').notNull(),
  periodLabel: text('period_label').default('Monthly').notNull(),
  trend: text('trend').default('up').notNull(), // 'up' | 'flat' | 'down'
  ownerEmail: text('owner_email').default('').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// HUMAN RESOURCE MANAGEMENT (HRM)
// ============================================================================

export const hrEmployees = pgTable('hr_employees', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  employeeCode: text('employee_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().unique(),
  jobTitle: text('job_title').notNull(),
  department: text('department').default('Operations').notNull(),
  employmentType: text('employment_type').default('full_time').notNull(), // 'full_time' | 'part_time' | 'contractor' | 'intern'
  workLocation: text('work_location').default('remote').notNull(), // 'remote' | 'hybrid' | 'onsite'
  baseSalaryUsd: doublePrecision('base_salary_usd').default(0).notNull(),
  startDate: text('start_date').notNull(),
  status: text('status').default('active').notNull(), // 'active' | 'on_leave' | 'offboarded'
  managerEmail: text('manager_email').default('').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const hrAttendanceLogs = pgTable('hr_attendance_logs', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => hrEmployees.id, { onDelete: 'cascade' })
    .notNull(),
  employeeEmail: text('employee_email').notNull(),
  workDate: text('work_date').notNull(), // YYYY-MM-DD
  clockInAt: timestamp('clock_in_at').defaultNow().notNull(),
  clockOutAt: timestamp('clock_out_at'),
  hoursWorked: doublePrecision('hours_worked').default(0).notNull(),
  workMode: text('work_mode').default('remote').notNull(), // 'remote' | 'hybrid' | 'onsite'
  note: text('note').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrLeaveRequests = pgTable('hr_leave_requests', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => hrEmployees.id, { onDelete: 'cascade' })
    .notNull(),
  employeeEmail: text('employee_email').notNull(),
  employeeName: text('employee_name').notNull(),
  leaveType: text('leave_type').default('pto').notNull(), // 'pto' | 'sick' | 'unpaid' | 'parental'
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  daysCount: doublePrecision('days_count').default(1).notNull(),
  reason: text('reason').default('').notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'rejected'
  reviewedByEmail: text('reviewed_by_email').default('').notNull(),
  reviewNote: text('review_note').default('').notNull(),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrPayrollRuns = pgTable('hr_payroll_runs', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => hrEmployees.id, { onDelete: 'cascade' })
    .notNull(),
  employeeEmail: text('employee_email').notNull(),
  employeeName: text('employee_name').notNull(),
  periodMonth: text('period_month').notNull(), // YYYY-MM
  basePayUsd: doublePrecision('base_pay_usd').default(0).notNull(),
  bonusUsd: doublePrecision('bonus_usd').default(0).notNull(),
  deductionsUsd: doublePrecision('deductions_usd').default(0).notNull(),
  netPayUsd: doublePrecision('net_pay_usd').default(0).notNull(),
  status: text('status').default('draft').notNull(), // 'draft' | 'approved' | 'paid'
  paymentRef: text('payment_ref').default('').notNull(),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const hrPerformanceReviews = pgTable('hr_performance_reviews', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => hrEmployees.id, { onDelete: 'cascade' })
    .notNull(),
  employeeEmail: text('employee_email').notNull(),
  employeeName: text('employee_name').notNull(),
  reviewerEmail: text('reviewer_email').notNull(),
  reviewPeriod: text('review_period').notNull(),
  rating: integer('rating').default(4).notNull(), // 1..5
  strengths: text('strengths').default('').notNull(),
  improvements: text('improvements').default('').notNull(),
  goalsNextPeriod: text('goals_next_period').default('').notNull(),
  status: text('status').default('shared').notNull(), // 'draft' | 'shared' | 'acknowledged'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// REAL-TIME EMPLOYEE CHAT
// ============================================================================

export interface ChatAttachmentStored {
  id: number;
  storedName: string;
  originalName: string;
  mimeType: string;
  mediaKind: 'image' | 'video' | 'file';
  sizeBytes: number;
}

export const chatChannels = pgTable('chat_channels', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  department: text('department').default('All Hands').notNull(),
  isPrivate: boolean('is_private').default(false).notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatChannelMembers = pgTable('chat_channel_members', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => chatChannels.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  userEmail: text('user_email').notNull(),
  userName: text('user_name').default('').notNull(),
  userRole: text('user_role').default('staff').notNull(),
  membershipStatus: text('membership_status').default('joined').notNull(), // 'joined' | 'left'
  addedByEmail: text('added_by_email').default('').notNull(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatAttachments = pgTable('chat_attachments', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id').references(() => chatChannels.id, { onDelete: 'cascade' }),
  uploaderUserId: integer('uploader_user_id').references(() => users.id, { onDelete: 'set null' }),
  uploaderEmail: text('uploader_email').notNull(),
  storedName: text('stored_name').notNull().unique(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  mediaKind: text('media_kind').notNull(), // 'image' | 'video' | 'file'
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => chatChannels.id, { onDelete: 'cascade' })
    .notNull(),
  senderUserId: integer('sender_user_id').references(() => users.id, { onDelete: 'set null' }),
  senderEmail: text('sender_email').notNull(),
  senderName: text('sender_name').default('').notNull(),
  senderRole: text('sender_role').default('staff').notNull(),
  messageType: text('message_type').default('text').notNull(), // 'text' | 'system'
  body: text('body').notNull(),
  attachmentsJson: jsonb('attachments_json')
    .$type<ChatAttachmentStored[]>()
    .default([])
    .notNull(),
  reactionsJson: jsonb('reactions_json')
    .$type<Record<string, string[]>>()
    .default({})
    .notNull(),
  replyToId: integer('reply_to_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// MEMBER QUESTIONNAIRES & SURVEYS
// ============================================================================

export const questionnaires = pgTable('questionnaires', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  category: text('category').default('onboarding').notNull(), // 'onboarding' | 'product' | 'trading_profile' | 'satisfaction'
  targetAudience: text('target_audience').default('all').notNull(), // 'all' | 'free' | 'pro' | 'vip'
  questionsJson: jsonb('questions_json')
    .$type<
      Array<{
        id: string;
        prompt: string;
        type: 'text' | 'single_choice' | 'multi_choice' | 'rating_1_5' | 'boolean';
        required: boolean;
        options?: string[];
      }>
    >()
    .notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  allowMultiple: boolean('allow_multiple').default(false).notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const questionnaireResponses = pgTable('questionnaire_responses', {
  id: serial('id').primaryKey(),
  questionnaireId: integer('questionnaire_id')
    .references(() => questionnaires.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  userEmail: text('user_email').notNull(),
  userPackageSlug: text('user_package_slug').default('free').notNull(),
  answersJson: jsonb('answers_json').$type<Record<string, string | string[] | number | boolean>>().notNull(),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

// ============================================================================
// LETTERHEAD PADS & OFFICIAL LETTERS STUDIO
// ============================================================================

export const letterheadPads = pgTable('letterhead_pads', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  organizationName: text('organization_name').notNull(),
  tagline: text('tagline').default('').notNull(),
  registrationNo: text('registration_no').default('').notNull(),
  email: text('email').default('').notNull(),
  phone: text('phone').default('').notNull(),
  website: text('website').default('').notNull(),
  address: text('address').default('').notNull(),
  accentColor: text('accent_color').default('#0F172A').notNull(),
  logoStyle: text('logo_style').default('quantum_cube').notNull(), // 'quantum_cube' | 'monogram' | 'crest' | 'minimal'
  headerLayout: text('header_layout').default('executive_band').notNull(), // 'executive_band' | 'classic_centered' | 'editorial_split'
  footerText: text('footer_text').default('').notNull(),
  signatoryName: text('signatory_name').default('').notNull(),
  signatoryTitle: text('signatory_title').default('').notNull(),
  isDefault: boolean('is_default').default(false).notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const officialLetters = pgTable('official_letters', {
  id: serial('id').primaryKey(),
  referenceNumber: text('reference_number').notNull().unique(),
  letterheadId: integer('letterhead_id').references(() => letterheadPads.id, { onDelete: 'set null' }),
  letterType: text('letter_type').default('appointment').notNull(), // 'appointment' | 'internship' | 'offer' | 'experience' | 'relieving' | 'notice' | 'custom'
  title: text('title').notNull(),
  subject: text('subject').notNull(),
  recipientName: text('recipient_name').notNull(),
  recipientEmail: text('recipient_email').default('').notNull(),
  recipientAddress: text('recipient_address').default('').notNull(),
  recipientRole: text('recipient_role').default('').notNull(),
  department: text('department').default('').notNull(),
  effectiveDate: text('effective_date').default('').notNull(),
  compensationSummary: text('compensation_summary').default('').notNull(),
  bodyContent: text('body_content').notNull(),
  signatoryName: text('signatory_name').default('').notNull(),
  signatoryTitle: text('signatory_title').default('').notNull(),
  signatoryDepartment: text('signatory_department').default('').notNull(),
  signatoryEmail: text('signatory_email').default('').notNull(),
  signatoryEmployeeCode: text('signatory_employee_code').default('').notNull(),
  signatorySignatureDataUrl: text('signatory_signature_data_url').default('').notNull(),
  status: text('status').default('draft').notNull(), // 'draft' | 'issued' | 'archived'
  issuedDate: text('issued_date').notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const authorizedSignatories = pgTable('authorized_signatories', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  designation: text('designation').notNull(),
  department: text('department').default('').notNull(),
  email: text('email').default('').notNull(),
  phone: text('phone').default('').notNull(),
  employeeCode: text('employee_code').default('').notNull(),
  signatureDataUrl: text('signature_data_url').default('').notNull(),
  isDefault: boolean('is_default').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// PROJECT UPGRADES, BACKUPS & DATABASE MIGRATIONS
// ============================================================================

export const schemaMigrations = pgTable('schema_migrations', {
  id: serial('id').primaryKey(),
  migrationId: text('migration_id').notNull().unique(),
  description: text('description').default('').notNull(),
  checksum: text('checksum').notNull(),
  versionTag: text('version_tag').default('').notNull(),
  appliedByRunKey: text('applied_by_run_key').default('').notNull(),
  status: text('status').default('applied').notNull(), // 'applied' | 'rolled_back'
  appliedAt: timestamp('applied_at').defaultNow().notNull(),
});

export const systemUpgradeBackups = pgTable('system_upgrade_backups', {
  id: serial('id').primaryKey(),
  backupKey: text('backup_key').notNull().unique(),
  label: text('label').notNull(),
  sourceVersion: text('source_version').default('').notNull(),
  backupDirPath: text('backup_dir_path').notNull(),
  fileCount: integer('file_count').default(0).notNull(),
  dbRowCountsJson: jsonb('db_row_counts_json')
    .$type<Record<string, number>>()
    .default({})
    .notNull(),
  dbDumpSizeBytes: integer('db_dump_size_bytes').default(0).notNull(),
  filesArchiveSizeBytes: integer('files_archive_size_bytes').default(0).notNull(),
  checksumSha256: text('checksum_sha256').default('').notNull(),
  status: text('status').default('ready').notNull(), // 'ready' | 'restored' | 'failed'
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemUpgradeRuns = pgTable('system_upgrade_runs', {
  id: serial('id').primaryKey(),
  runKey: text('run_key').notNull().unique(),
  targetVersion: text('target_version').notNull(),
  previousVersion: text('previous_version').default('').notNull(),
  releaseTitle: text('release_title').default('').notNull(),
  releaseNotes: text('release_notes').default('').notNull(),
  packageFilename: text('package_filename').default('').notNull(),
  packageChecksum: text('package_checksum').default('').notNull(),
  status: text('status').default('staged').notNull(), // 'staged' | 'running' | 'completed' | 'failed' | 'rolled_back'
  maintenanceActivated: boolean('maintenance_activated').default(false).notNull(),
  backupId: integer('backup_id').references(() => systemUpgradeBackups.id, {
    onDelete: 'set null',
  }),
  backupKey: text('backup_key').default('').notNull(),
  appliedFilesJson: jsonb('applied_files_json')
    .$type<Array<{ path: string; action: 'added' | 'replaced'; bytes: number; sha256: string }>>()
    .default([])
    .notNull(),
  migrationsJson: jsonb('migrations_json')
    .$type<
      Array<{
        id: string;
        description: string;
        status: 'applied' | 'skipped' | 'failed' | 'rolled_back';
        durationMs: number;
        error?: string;
      }>
    >()
    .default([])
    .notNull(),
  featureUpgradesJson: jsonb('feature_upgrades_json')
    .$type<Array<{ key: string; label: string; action: 'added' | 'upgraded' | 'preserved'; detail: string }>>()
    .default([])
    .notNull(),
  stepLogsJson: jsonb('step_logs_json')
    .$type<Array<{ step: string; status: 'pending' | 'running' | 'ok' | 'warn' | 'error'; message: string; at: string }>>()
    .default([])
    .notNull(),
  preservedCountsJson: jsonb('preserved_counts_json')
    .$type<{
      before?: Record<string, number>;
      after?: Record<string, number>;
    } | null>()
    .default(null),
  manifestSummaryJson: jsonb('manifest_summary_json')
    .$type<Record<string, unknown> | null>()
    .default(null),
  errorMessage: text('error_message').default('').notNull(),
  initiatedByEmail: text('initiated_by_email').default('').notNull(),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  rolledBackAt: timestamp('rolled_back_at'),
});

// ============================================================================
// EXTERNAL COMPANY API INTEGRATIONS & PROGRAMMATIC SOCIAL IMAGE PRESETS
// ============================================================================

export const externalApiIntegrations = pgTable('external_api_integrations', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  companyName: text('company_name').notNull(),
  displayName: text('display_name').notNull(),
  category: text('category').default('custom').notNull(), // 'market_data' | 'payments' | 'messaging' | 'analytics' | 'crm' | 'webhooks' | 'exchange' | 'custom'
  description: text('description').default('').notNull(),
  baseUrl: text('base_url').notNull(),
  authType: text('auth_type').default('api_key_header').notNull(), // 'none' | 'api_key_header' | 'api_key_query' | 'bearer_token' | 'basic_auth' | 'hmac_webhook'
  authHeaderName: text('auth_header_name').default('X-API-Key').notNull(),
  authQueryParam: text('auth_query_param').default('api_key').notNull(),
  encryptedApiKey: text('encrypted_api_key').default('').notNull(),
  apiKeyLast4: text('api_key_last_4').default('').notNull(),
  encryptedApiSecret: text('encrypted_api_secret').default('').notNull(),
  apiSecretLast4: text('api_secret_last_4').default('').notNull(),
  encryptedHeadersJson: text('encrypted_headers_json').default('').notNull(),
  secretHeaderKeysJson: jsonb('secret_header_keys_json').$type<string[]>().default([]).notNull(),
  defaultHeadersJson: jsonb('default_headers_json').$type<Record<string, string>>().default({}).notNull(),
  endpointsJson: jsonb('endpoints_json')
    .$type<
      Array<{
        id: string;
        name: string;
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
        path: string;
        description?: string;
        samplePayload?: string;
      }>
    >()
    .default([])
    .notNull(),
  testPath: text('test_path').default('/').notNull(),
  testMethod: text('test_method').default('GET').notNull(),
  testExpectedStatus: integer('test_expected_status').default(200).notNull(),
  timeoutMs: integer('timeout_ms').default(10000).notNull(),
  rateLimitPerMin: integer('rate_limit_per_min').default(60).notNull(),
  environment: text('environment').default('production').notNull(), // 'production' | 'sandbox'
  enabled: boolean('enabled').default(true).notNull(),
  lastTestStatus: text('last_test_status').default('untested').notNull(), // 'untested' | 'ok' | 'error'
  lastTestHttpStatus: integer('last_test_http_status'),
  lastTestLatencyMs: integer('last_test_latency_ms'),
  lastTestError: text('last_test_error').default('').notNull(),
  lastTestedAt: timestamp('last_tested_at'),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const externalApiRequestLogs = pgTable('external_api_request_logs', {
  id: serial('id').primaryKey(),
  integrationId: integer('integration_id')
    .references(() => externalApiIntegrations.id, { onDelete: 'cascade' })
    .notNull(),
  companyName: text('company_name').notNull(),
  action: text('action').default('health_test').notNull(), // 'health_test' | 'manual_request' | 'webhook_dispatch'
  method: text('method').default('GET').notNull(),
  targetPath: text('target_path').notNull(),
  httpStatus: integer('http_status'),
  latencyMs: integer('latency_ms').default(0).notNull(),
  success: boolean('success').default(false).notNull(),
  responsePreview: text('response_preview').default('').notNull(),
  errorMessage: text('error_message').default('').notNull(),
  triggeredByEmail: text('triggered_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const socialImagePresets = pgTable('social_image_presets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  templateId: text('template_id').notNull(),
  formatId: text('format_id').notNull(),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// EMPLOYEE RBAC & DEPARTMENT ACCESS CONTROL
// ============================================================================

export const rbacRoles = pgTable('rbac_roles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  isSystem: boolean('is_system').default(false).notNull(),
  hierarchyLevel: integer('hierarchy_level').default(20).notNull(),
  permissionsJson: jsonb('permissions_json').$type<Record<string, boolean>>().default({}).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rbacUserRoles = pgTable(
  'rbac_user_roles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roleSlug: text('role_slug').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    assignedByEmail: text('assigned_by_email').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('rbac_user_role_uidx').on(table.userId, table.roleSlug)]
);

export const rbacEmployeeAccess = pgTable('rbac_employee_access', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  departmentSlug: text('department_slug').default('general_support').notNull(),
  departmentName: text('department_name').default('General Support').notNull(),
  hierarchyTitle: text('hierarchy_title').default('').notNull(),
  seniorityLevel: integer('seniority_level').default(30).notNull(),
  reportsToUserId: integer('reports_to_user_id').references(() => users.id, { onDelete: 'set null' }),
  canApproveChanges: boolean('can_approve_changes').default(false).notNull(),
  isEmployeeActive: boolean('is_employee_active').default(true).notNull(),
  canReceiveRoutedTickets: boolean('can_receive_routed_tickets').default(true).notNull(),
  maxConcurrentTickets: integer('max_concurrent_tickets').default(15).notNull(),
  directPermissionsJson: jsonb('direct_permissions_json').$type<Record<string, boolean>>().default({}).notNull(),
  accessNotes: text('access_notes').default('').notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rbacDepartments = pgTable('rbac_departments', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  code: text('code').default('DEPT').notNull(),
  description: text('description').default('').notNull(),
  parentDepartmentId: integer('parent_department_id'),
  headUserId: integer('head_user_id').references(() => users.id, { onDelete: 'set null' }),
  headEmail: text('head_email').default('').notNull(),
  color: text('color').default('sky').notNull(),
  minApprovalLevel: integer('min_approval_level').default(70).notNull(),
  requiresSeniorApproval: boolean('requires_senior_approval').default(true).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  sortOrder: integer('sort_order').default(10).notNull(),
  createdByEmail: text('created_by_email').default('system').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const governanceApprovalRequests = pgTable('governance_approval_requests', {
  id: serial('id').primaryKey(),
  requestCode: text('request_code').notNull().unique(),
  status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'rejected' | 'cancelled' | 'executed' | 'failed'
  category: text('category').default('feature_toggle').notNull(),
  actionType: text('action_type').notNull(),
  targetKey: text('target_key').default('').notNull(),
  title: text('title').notNull(),
  reason: text('reason').default('').notNull(),
  beforeSnapshotJson: jsonb('before_snapshot_json')
    .$type<Record<string, unknown>>()
    .default({})
    .notNull(),
  proposedPayloadJson: jsonb('proposed_payload_json')
    .$type<Record<string, unknown>>()
    .default({})
    .notNull(),
  requestedByUserId: integer('requested_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  requestedByEmail: text('requested_by_email').notNull(),
  requestedByName: text('requested_by_name').default('').notNull(),
  requesterDepartmentSlug: text('requester_department_slug').default('general_support').notNull(),
  requesterHierarchyLevel: integer('requester_hierarchy_level').default(20).notNull(),
  departmentSlug: text('department_slug').default('executive').notNull(),
  requiredSeniorityLevel: integer('required_seniority_level').default(70).notNull(),
  requiredApprovals: integer('required_approvals').default(1).notNull(),
  highSecuritySnapshot: boolean('high_security_snapshot').default(false).notNull(),
  approvalsJson: jsonb('approvals_json')
    .$type<
      Array<{
        userId: number;
        email: string;
        name: string;
        hierarchyLevel: number;
        decision: 'approved' | 'rejected';
        comment: string;
        decidedAt: string;
      }>
    >()
    .default([])
    .notNull(),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewedByEmail: text('reviewed_by_email'),
  reviewComment: text('review_comment').default('').notNull(),
  reviewedAt: timestamp('reviewed_at'),
  executedAt: timestamp('executed_at'),
  executionError: text('execution_error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// COMPANY COMMUNICATION & SUPPORT DEPARTMENT ROUTING
// ============================================================================

export const supportDepartments = pgTable('support_departments', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  leadUserId: integer('lead_user_id').references(() => users.id, { onDelete: 'set null' }),
  leadEmail: text('lead_email').default('').notNull(),
  autoAssignStrategy: text('auto_assign_strategy').default('least_loaded').notNull(), // 'least_loaded' | 'lead_first' | 'round_robin' | 'manual'
  slaMinutes: integer('sla_minutes').default(120).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  sortOrder: integer('sort_order').default(10).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const supportRoutingRules = pgTable('support_routing_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  departmentSlug: text('department_slug').notNull(),
  matchCategory: text('match_category').default('').notNull(),
  matchKeywordsJson: jsonb('match_keywords_json').$type<string[]>().default([]).notNull(),
  priorityOverride: text('priority_override').default('').notNull(),
  autoAssignUserId: integer('auto_assign_user_id').references(() => users.id, { onDelete: 'set null' }),
  sortOrder: integer('sort_order').default(10).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ============================================================================
// UNIVERSITY & CLUB MANAGEMENT CRM
// ============================================================================

export const uniPartnershipTiers = pgTable('uni_partnership_tiers', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  revSharePct: doublePrecision('rev_share_pct').default(15).notNull(),
  sponsorshipCapUsd: doublePrecision('sponsorship_cap_usd').default(1000).notNull(),
  merchAllowanceUnits: integer('merch_allowance_units').default(25).notNull(),
  perksJson: jsonb('perks_json').$type<string[]>().default([]).notNull(),
  sortOrder: integer('sort_order').default(1).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniUniversities = pgTable('uni_universities', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  clubName: text('club_name').default('').notNull(),
  country: text('country').default('United States').notNull(),
  city: text('city').default('').notNull(),
  website: text('website').default('').notNull(),
  studentCount: integer('student_count').default(0).notNull(),
  tierSlug: text('tier_slug').default('campus_starter').notNull(),
  status: text('status').default('prospect').notNull(), // 'prospect' | 'active' | 'paused' | 'alumni'
  renewalDate: text('renewal_date').default('').notNull(),
  renewalStatus: text('renewal_status').default('current').notNull(), // 'current' | 'upcoming' | 'due_soon' | 'overdue' | 'renewed'
  accountManagerEmail: text('account_manager_email').default('').notNull(),
  totalAttributedRevenueUsd: doublePrecision('total_attributed_revenue_usd').default(0).notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniContacts = pgTable('uni_contacts', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  roleTitle: text('role_title').default('Club President').notNull(),
  department: text('department').default('').notNull(),
  email: text('email').notNull(),
  phone: text('phone').default('').notNull(),
  socialHandle: text('social_handle').default('').notNull(),
  isPrimary: boolean('is_primary').default(false).notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniApplications = pgTable('uni_applications', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id').references(() => uniUniversities.id, { onDelete: 'set null' }),
  applicantName: text('applicant_name').notNull(),
  applicantEmail: text('applicant_email').notNull(),
  universityName: text('university_name').notNull(),
  clubName: text('club_name').notNull(),
  country: text('country').default('').notNull(),
  proposalSummary: text('proposal_summary').default('').notNull(),
  requestedTierSlug: text('requested_tier_slug').default('campus_starter').notNull(),
  requestedBudgetUsd: doublePrecision('requested_budget_usd').default(500).notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'under_review' | 'approved' | 'rejected'
  assignedReviewerEmail: text('assigned_reviewer_email').default('').notNull(),
  reviewNotes: text('review_notes').default('').notNull(),
  reviewedByEmail: text('reviewed_by_email').default('').notNull(),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniAgreements = pgTable('uni_agreements', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  applicationId: integer('application_id').references(() => uniApplications.id, { onDelete: 'set null' }),
  agreementNumber: text('agreement_number').notNull().unique(),
  title: text('title').notNull(),
  tierSlug: text('tier_slug').default('campus_starter').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  renewalDate: text('renewal_date').default('').notNull(),
  revSharePct: doublePrecision('rev_share_pct').default(15).notNull(),
  status: text('status').default('draft').notNull(), // 'draft' | 'sent' | 'signed' | 'expired' | 'renewed'
  signatoryName: text('signatory_name').default('').notNull(),
  agreementNotes: text('agreement_notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniReferralLinks = pgTable('uni_referral_links', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull().unique(),
  targetUrl: text('target_url').default('/?invite=').notNull(),
  label: text('label').notNull(),
  clicksCount: integer('clicks_count').default(0).notNull(),
  signupsCount: integer('signups_count').default(0).notNull(),
  conversionsCount: integer('conversions_count').default(0).notNull(),
  revenueAttributedUsd: doublePrecision('revenue_attributed_usd').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniRevenueRewards = pgTable('uni_revenue_rewards', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  referralLinkId: integer('referral_link_id').references(() => uniReferralLinks.id, { onDelete: 'set null' }),
  periodMonth: text('period_month').notNull(),
  entryType: text('entry_type').default('revenue').notNull(), // 'revenue' | 'reward_payout' | 'bonus'
  description: text('description').default('').notNull(),
  grossRevenueUsd: doublePrecision('gross_revenue_usd').default(0).notNull(),
  clubRewardUsd: doublePrecision('club_reward_usd').default(0).notNull(),
  payoutStatus: text('payout_status').default('pending').notNull(), // 'pending' | 'approved' | 'paid'
  payoutRef: text('payout_ref').default('').notNull(),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uniMerchInventory = pgTable('uni_merch_inventory', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  itemName: text('item_name').notNull(),
  category: text('category').default('Apparel').notNull(),
  sizeVariant: text('size_variant').default('Mixed').notNull(),
  stockQty: integer('stock_qty').default(0).notNull(),
  reorderThreshold: integer('reorder_threshold').default(15).notNull(),
  unitCostUsd: doublePrecision('unit_cost_usd').default(0).notNull(),
  warehouseLocation: text('warehouse_location').default('Global Hub').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniSponsorshipBudgets = pgTable('uni_sponsorship_budgets', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  fiscalTerm: text('fiscal_term').default('FY2026').notNull(),
  category: text('category').default('Events & Grants').notNull(),
  allocatedUsd: doublePrecision('allocated_usd').default(0).notNull(),
  committedUsd: doublePrecision('committed_usd').default(0).notNull(),
  spentUsd: doublePrecision('spent_usd').default(0).notNull(),
  status: text('status').default('active').notNull(), // 'active' | 'exhausted' | 'closed'
  ownerEmail: text('owner_email').default('').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniShippingRecords = pgTable('uni_shipping_records', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  trackingNumber: text('tracking_number').default('').notNull(),
  carrier: text('carrier').default('DHL Express').notNull(),
  destinationCountry: text('destination_country').notNull(),
  recipientName: text('recipient_name').notNull(),
  shippingAddress: text('shipping_address').default('').notNull(),
  itemsSummary: text('items_summary').notNull(),
  merchItemId: integer('merch_item_id').references(() => uniMerchInventory.id, { onDelete: 'set null' }),
  quantity: integer('quantity').default(1).notNull(),
  shippingCostUsd: doublePrecision('shipping_cost_usd').default(0).notNull(),
  status: text('status').default('preparing').notNull(), // 'preparing' | 'shipped' | 'in_transit' | 'customs' | 'delivered' | 'issue'
  shippedAt: text('shipped_at').default('').notNull(),
  deliveredAt: text('delivered_at').default('').notNull(),
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniCampaigns = pgTable('uni_campaigns', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  campaignType: text('campaign_type').default('Workshop').notNull(),
  channel: text('channel').default('Campus & Discord').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').default('').notNull(),
  budgetUsd: doublePrecision('budget_usd').default(0).notNull(),
  impressions: integer('impressions').default(0).notNull(),
  leadsCount: integer('leads_count').default(0).notNull(),
  signupsCount: integer('signups_count').default(0).notNull(),
  conversionsCount: integer('conversions_count').default(0).notNull(),
  status: text('status').default('planned').notNull(), // 'planned' | 'active' | 'completed' | 'paused'
  notes: text('notes').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniMonthlyReports = pgTable('uni_monthly_reports', {
  id: serial('id').primaryKey(),
  periodMonth: text('period_month').notNull(),
  universityId: integer('university_id').references(() => uniUniversities.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  summaryMetricsJson: jsonb('summary_metrics_json').$type<Record<string, unknown>>().default({}).notNull(),
  highlights: text('highlights').default('').notNull(),
  generatedByEmail: text('generated_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uniCertificates = pgTable('uni_certificates', {
  id: serial('id').primaryKey(),
  certificateNumber: text('certificate_number').notNull().unique(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  recipientName: text('recipient_name').notNull(),
  clubName: text('club_name').default('').notNull(),
  certificateType: text('certificate_type').default('partnership').notNull(), // 'partnership' | 'ambassador' | 'achievement' | 'completion'
  tierName: text('tier_name').default('').notNull(),
  issueDate: text('issue_date').notNull(),
  validUntil: text('valid_until').default('').notNull(),
  issuedByName: text('issued_by_name').default('Qubrix by Zorted Labs').notNull(),
  verifiedHash: text('verified_hash').default('').notNull(),
  status: text('status').default('issued').notNull(), // 'issued' | 'revoked'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const uniEmailTemplates = pgTable('uni_email_templates', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').default('onboarding').notNull(),
  subjectTemplate: text('subject_template').notNull(),
  bodyTemplate: text('body_template').notNull(),
  variablesHint: text('variables_hint').default('{{university_name}}, {{club_name}}, {{contact_name}}, {{tier_name}}, {{renewal_date}}').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniFollowUpRules = pgTable('uni_follow_up_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  triggerType: text('trigger_type').default('application_pending').notNull(), // 'application_pending' | 'agreement_renewal' | 'shipping_followup' | 'campaign_checkin' | 'manual'
  delayDays: integer('delay_days').default(3).notNull(),
  templateId: integer('template_id').references(() => uniEmailTemplates.id, { onDelete: 'set null' }),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uniFollowUpTasks = pgTable('uni_follow_up_tasks', {
  id: serial('id').primaryKey(),
  universityId: integer('university_id')
    .references(() => uniUniversities.id, { onDelete: 'cascade' })
    .notNull(),
  contactId: integer('contact_id').references(() => uniContacts.id, { onDelete: 'set null' }),
  contactEmail: text('contact_email').notNull(),
  ruleId: integer('rule_id').references(() => uniFollowUpRules.id, { onDelete: 'set null' }),
  subject: text('subject').notNull(),
  bodyRendered: text('body_rendered').notNull(),
  dueAt: text('due_at').notNull(),
  status: text('status').default('scheduled').notNull(), // 'scheduled' | 'sent' | 'completed' | 'skipped'
  deliveryNote: text('delivery_note').default('').notNull(),
  sentAt: timestamp('sent_at'),
  triggeredByEmail: text('triggered_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// PHASE 1–3: DATA FOUNDATION, EXECUTION SIMULATOR, BENCHMARKS & HYBRID RAG
// ============================================================================

export const marketTicks1m = pgTable('market_ticks_1m', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  exchange: text('exchange').notNull(), // 'Binance' | 'Bybit'
  bucketTs: bigint('bucket_ts', { mode: 'number' }).notNull(),
  open: doublePrecision('open').notNull(),
  high: doublePrecision('high').notNull(),
  low: doublePrecision('low').notNull(),
  close: doublePrecision('close').notNull(),
  volumeUsd: doublePrecision('volume_usd').default(0).notNull(),
  cvdDeltaUsd: doublePrecision('cvd_delta_usd').default(0).notNull(),
  fundingRatePct: doublePrecision('funding_rate_pct'),
  openInterestUsd: doublePrecision('open_interest_usd'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orderbookSnapshots = pgTable('orderbook_snapshots', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  exchange: text('exchange').notNull(), // 'Binance' | 'Bybit'
  midPrice: doublePrecision('mid_price').notNull(),
  spreadBps: doublePrecision('spread_bps').notNull(),
  imbalanceTop10: doublePrecision('imbalance_top10').notNull(),
  bidDepthUsd: doublePrecision('bid_depth_usd').notNull(),
  askDepthUsd: doublePrecision('ask_depth_usd').notNull(),
  topLevelsJson: jsonb('top_levels_json')
    .$type<{ bids: Array<[number, number]>; asks: Array<[number, number]> }>()
    .default({ bids: [], asks: [] })
    .notNull(),
  capturedAt: timestamp('captured_at').defaultNow().notNull(),
});

export const dataQualityGaps = pgTable('data_quality_gaps', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  exchange: text('exchange').notNull(),
  timeframe: text('timeframe').notNull(),
  gapStart: bigint('gap_start', { mode: 'number' }).notNull(),
  gapEnd: bigint('gap_end', { mode: 'number' }).notNull(),
  missingBars: integer('missing_bars').default(0).notNull(),
  outlierCount: integer('outlier_count').default(0).notNull(),
  coveragePct: doublePrecision('coverage_pct').default(100).notNull(),
  severity: text('severity').default('low').notNull(), // 'low' | 'medium' | 'high'
  status: text('status').default('detected').notNull(), // 'detected' | 'repaired' | 'quarantined'
  repairedBars: integer('repaired_bars').default(0).notNull(),
  detectedAt: timestamp('detected_at').defaultNow().notNull(),
  repairedAt: timestamp('repaired_at'),
});

export const executionSimulatorRuns = pgTable('execution_simulator_runs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  symbol: text('symbol').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  timeframe: text('timeframe').default('1h').notNull(),
  strategyMode: text('strategy_mode').default('momentum_breakout').notNull(),
  feeBps: doublePrecision('fee_bps').default(10).notNull(),
  latencyMs: integer('latency_ms').default(120).notNull(),
  orderSizeUsd: doublePrecision('order_size_usd').default(10000).notNull(),
  grossReturnPct: doublePrecision('gross_return_pct').default(0).notNull(),
  netReturnPct: doublePrecision('net_return_pct').default(0).notNull(),
  slippageCostPct: doublePrecision('slippage_cost_pct').default(0).notNull(),
  fundingCostPct: doublePrecision('funding_cost_pct').default(0).notNull(),
  sharpe: doublePrecision('sharpe').default(0).notNull(),
  grossSharpe: doublePrecision('gross_sharpe').default(0).notNull(),
  maxDrawdownPct: doublePrecision('max_drawdown_pct').default(0).notNull(),
  fillRatePct: doublePrecision('fill_rate_pct').default(100).notNull(),
  tradesCount: integer('trades_count').default(0).notNull(),
  equityCurveJson: jsonb('equity_curve_json')
    .$type<Array<{ ts: number; grossEq: number; netEq: number }>>()
    .default([])
    .notNull(),
  tradesJson: jsonb('trades_json')
    .$type<
      Array<{
        side: 'LONG' | 'SHORT';
        entryTs: number;
        exitTs: number;
        entryPrice: number;
        exitPrice: number;
        grossPct: number;
        netPct: number;
        slippageBps: number;
        feePct: number;
        fundingPct: number;
      }>
    >()
    .default([])
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const modelBenchmarkScores = pgTable('model_benchmark_scores', {
  id: serial('id').primaryKey(),
  modelKey: text('model_key').notNull(),
  modelName: text('model_name').notNull(),
  discipline: text('discipline').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  horizon: text('horizon').default('24h').notNull(),
  status: text('status').default('Shadow').notNull(), // 'Live Ensemble' | 'Shadow'
  sampleCount: integer('sample_count').default(0).notNull(),
  directionalAccPct: doublePrecision('directional_acc_pct').default(50).notNull(),
  brierScore: doublePrecision('brier_score').default(0.25).notNull(),
  winRatePct: doublePrecision('win_rate_pct').default(50).notNull(),
  netSharpe: doublePrecision('net_sharpe').default(0).notNull(),
  profitFactor: doublePrecision('profit_factor').default(1).notNull(),
  purgedFolds: integer('purged_folds').default(5).notNull(),
  notes: text('notes').default('').notNull(),
  evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
});

export const hybridRagDocuments = pgTable('hybrid_rag_documents', {
  id: serial('id').primaryKey(),
  sourceKey: text('source_key').notNull().unique(),
  sourceType: text('source_type').notNull(), // 'sec_edgar' | 'token_unlock' | 'macro_catalyst' | 'post_mortem'
  symbol: text('symbol').notNull(),
  title: text('title').notNull(),
  docDate: text('doc_date').default('').notNull(),
  formType: text('form_type').default('').notNull(),
  sourceUrl: text('source_url').default('').notNull(),
  content: text('content').notNull(),
  embeddingJson: jsonb('embedding_json').$type<number[]>().default([]).notNull(),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jobPostings = pgTable('job_postings', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  department: text('department').default('Engineering').notNull(),
  location: text('location').default('Remote (Global)').notNull(),
  workMode: text('work_mode').default('remote').notNull(), // 'remote' | 'hybrid' | 'onsite'
  employmentType: text('employment_type').default('full_time').notNull(), // 'full_time' | 'part_time' | 'contract' | 'internship'
  experienceLevel: text('experience_level').default('senior').notNull(), // 'entry' | 'mid' | 'senior' | 'lead'
  compensationRange: text('compensation_range').default('').notNull(),
  summary: text('summary').default('').notNull(),
  description: text('description').default('').notNull(),
  responsibilitiesJson: jsonb('responsibilities_json').$type<string[]>().default([]).notNull(),
  requirementsJson: jsonb('requirements_json').$type<string[]>().default([]).notNull(),
  benefitsJson: jsonb('benefits_json').$type<string[]>().default([]).notNull(),
  screeningQuestionsJson: jsonb('screening_questions_json')
    .$type<
      Array<{
        id: string;
        label: string;
        type: 'short_text' | 'long_text' | 'yes_no' | 'select' | 'number' | 'url';
        required: boolean;
        placeholder?: string;
        options?: string[];
      }>
    >()
    .default([])
    .notNull(),
  applicationFieldsJson: jsonb('application_fields_json')
    .$type<{
      requirePhone: boolean;
      showImage: boolean;
      requireImage: boolean;
      imageLabel: string;
      imageHelper: string;
      requireResume: boolean;
      requireLocation: boolean;
      requireLinkedin: boolean;
      requireGithub: boolean;
      requirePortfolio: boolean;
      requireYearsExperience: boolean;
      requireExpectedCompensation: boolean;
      requireNoticePeriod: boolean;
      requireCoverLetter: boolean;
    }>()
    .default({
      requirePhone: true,
      showImage: true,
      requireImage: true,
      imageLabel: 'Profile / Applicant Photo',
      imageHelper: 'Upload a clear portrait or photo (JPG, PNG, or WebP, max 2 MB).',
      requireResume: false,
      requireLocation: false,
      requireLinkedin: false,
      requireGithub: false,
      requirePortfolio: false,
      requireYearsExperience: false,
      requireExpectedCompensation: false,
      requireNoticePeriod: false,
      requireCoverLetter: false,
    })
    .notNull(),
  status: text('status').default('open').notNull(), // 'open' | 'draft' | 'paused' | 'closed'
  featured: boolean('featured').default(false).notNull(),
  applicationDeadline: text('application_deadline').default('').notNull(),
  headcount: integer('headcount').default(1).notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jobApplications = pgTable('job_applications', {
  id: serial('id').primaryKey(),
  referenceCode: text('reference_code').notNull().unique(),
  jobId: integer('job_id')
    .references(() => jobPostings.id, { onDelete: 'cascade' })
    .notNull(),
  jobTitleSnapshot: text('job_title_snapshot').notNull(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').default('').notNull(),
  whatsappAvailable: text('whatsapp_available').default('yes').notNull(),
  location: text('location').default('').notNull(),
  linkedinUrl: text('linkedin_url').default('').notNull(),
  portfolioUrl: text('portfolio_url').default('').notNull(),
  githubUrl: text('github_url').default('').notNull(),
  resumeUrl: text('resume_url').default('').notNull(),
  resumeFilename: text('resume_filename').default('').notNull(),
  resumeMime: text('resume_mime').default('').notNull(),
  resumeDataBase64: text('resume_data_base64').default('').notNull(),
  imageFilename: text('image_filename').default('').notNull(),
  imageMime: text('image_mime').default('').notNull(),
  imageDataBase64: text('image_data_base64').default('').notNull(),
  yearsExperience: text('years_experience').default('').notNull(),
  expectedCompensation: text('expected_compensation').default('').notNull(),
  noticePeriod: text('notice_period').default('').notNull(),
  coverLetter: text('cover_letter').default('').notNull(),
  answersJson: jsonb('answers_json').$type<Record<string, string>>().default({}).notNull(),
  stage: text('stage').default('new').notNull(), // 'new' | 'reviewing' | 'shortlisted' | 'interview' | 'offer' | 'hired' | 'rejected' | 'withdrawn'
  rating: integer('rating'),
  adminNotes: text('admin_notes').default('').notNull(),
  interviewScheduledAt: text('interview_scheduled_at').default('').notNull(),
  interviewLink: text('interview_link').default('').notNull(),
  reviewedByEmail: text('reviewed_by_email').default('').notNull(),
  lastEmailedAt: timestamp('last_emailed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jobApplicationEmails = pgTable('job_application_emails', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => jobApplications.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id').references(() => jobPostings.id, { onDelete: 'set null' }),
  recipientEmail: text('recipient_email').notNull(),
  recipientName: text('recipient_name').default('').notNull(),
  templateKey: text('template_key').default('custom').notNull(),
  subject: text('subject').notNull(),
  bodyText: text('body_text').notNull(),
  deliveryStatus: text('delivery_status').default('sent').notNull(), // 'sent' | 'logged_smtp_disabled' | 'failed'
  errorMessage: text('error_message').default('').notNull(),
  sentByEmail: text('sent_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const jobQuestions = pgTable('job_questions', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id').references(() => jobPostings.id, { onDelete: 'set null' }),
  askerName: text('asker_name').notNull(),
  askerEmail: text('asker_email').default('').notNull(),
  questionText: text('question_text').notNull(),
  answerText: text('answer_text').default('').notNull(),
  isPublic: boolean('is_public').default(false).notNull(),
  status: text('status').default('open').notNull(), // 'open' | 'answered' | 'hidden'
  answeredByEmail: text('answered_by_email').default('').notNull(),
  answeredAt: timestamp('answered_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================================
// TELEGRAM AUTOMATION & COMMUNICATION CONTROL CENTER
// ============================================================================

export const telegramBotConfig = pgTable('telegram_bot_config', {
  id: serial('id').primaryKey(),
  configKey: text('config_key').default('primary').notNull().unique(),
  botTokenEnc: text('bot_token_enc').default('').notNull(),
  tokenHint: text('token_hint').default('').notNull(),
  botId: text('bot_id').default('').notNull(),
  botUsername: text('bot_username').default('').notNull(),
  botFirstName: text('bot_first_name').default('').notNull(),
  connectionStatus: text('connection_status').default('unconfigured').notNull(), // 'connected' | 'disconnected' | 'error' | 'unconfigured'
  lastVerifiedAt: timestamp('last_verified_at'),
  lastError: text('last_error').default('').notNull(),
  defaultParseMode: text('default_parse_mode').default('HTML').notNull(), // 'HTML' | 'MarkdownV2' | 'PLAIN'
  defaultTimezone: text('default_timezone').default('UTC').notNull(),
  rateLimitPerMinute: integer('rate_limit_per_minute').default(25).notNull(),
  singleOwnerApprovalMode: boolean('single_owner_approval_mode').default(false).notNull(),
  ownerEmail: text('owner_email').default('').notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramAutomationSettings = pgTable('telegram_automation_settings', {
  id: serial('id').primaryKey(),
  settingsKey: text('settings_key').default('primary').notNull().unique(),
  automationEnabled: boolean('automation_enabled').default(false).notNull(),
  emergencyStop: boolean('emergency_stop').default(false).notNull(),
  autoPublishVerifiedTradeEvents: boolean('auto_publish_verified_trade_events').default(false).notNull(),
  requireApprovalForNews: boolean('require_approval_for_news').default(true).notNull(),
  requireApprovalForAnnouncements: boolean('require_approval_for_announcements').default(true).notNull(),
  requireApprovalForAiContent: boolean('require_approval_for_ai_content').default(true).notNull(),
  eventEnabledMapJson: jsonb('event_enabled_map_json').$type<Record<string, boolean>>().default({}).notNull(),
  defaultCooldownMin: integer('default_cooldown_min').default(15).notNull(),
  defaultDedupWindowMin: integer('default_dedup_window_min').default(60).notNull(),
  maxRetryAttempts: integer('max_retry_attempts').default(4).notNull(),
  retryBaseBackoffSec: integer('retry_base_backoff_sec').default(20).notNull(),
  serverTimezone: text('server_timezone').default('UTC').notNull(),
  displayTimezone: text('display_timezone').default('UTC').notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramDestinations = pgTable('telegram_destinations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  chatId: text('chat_id').notNull().unique(),
  destinationType: text('destination_type').default('channel').notNull(), // 'group' | 'supergroup' | 'channel'
  enabled: boolean('enabled').default(true).notNull(),
  botPermissionStatus: text('bot_permission_status').default('unverified').notNull(),
  connectionHealth: text('connection_health').default('unknown').notNull(),
  allowedCategoriesJson: jsonb('allowed_categories_json').$type<string[]>().default([]).notNull(),
  approvalRequiredCategoriesJson: jsonb('approval_required_categories_json').$type<string[]>().default([]).notNull(),
  coinPolicyMode: text('coin_policy_mode').default('inherit').notNull(), // 'inherit' | 'allowlist' | 'denylist'
  allowedCoinsJson: jsonb('allowed_coins_json').$type<string[]>().default([]).notNull(),
  blockedCoinsJson: jsonb('blocked_coins_json').$type<string[]>().default([]).notNull(),
  notes: text('notes').default('').notNull(),
  lastSuccessAt: timestamp('last_success_at'),
  lastError: text('last_error').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramPublishPermissions = pgTable(
  'telegram_publish_permissions',
  {
    id: serial('id').primaryKey(),
    subjectType: text('subject_type').notNull(), // 'role' | 'user'
    subjectKey: text('subject_key').notNull(), // role slug or lowercased email
    permissionsJson: jsonb('permissions_json').$type<Record<string, boolean>>().default({}).notNull(),
    updatedByEmail: text('updated_by_email').default('').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('tg_perm_subject_idx').on(table.subjectType, table.subjectKey)]
);

export const telegramCoinRules = pgTable('telegram_coin_rules', {
  id: serial('id').primaryKey(),
  symbol: text('symbol').notNull().unique(),
  enabled: boolean('enabled').default(true).notNull(),
  newSignalEnabled: boolean('new_signal_enabled').default(true).notNull(),
  tpEnabled: boolean('tp_enabled').default(true).notNull(),
  slEnabled: boolean('sl_enabled').default(true).notNull(),
  marketUpdateEnabled: boolean('market_update_enabled').default(false).notNull(),
  aiCommentaryEnabled: boolean('ai_commentary_enabled').default(false).notNull(),
  allowedDestinationIdsJson: jsonb('allowed_destination_ids_json').$type<number[]>().default([]).notNull(),
  minSignalQuality: doublePrecision('min_signal_quality').default(0).notNull(),
  dedupWindowMin: integer('dedup_window_min').default(60).notNull(),
  cooldownMin: integer('cooldown_min').default(15).notNull(),
  allowedPairsJson: jsonb('allowed_pairs_json').$type<string[]>().default([]).notNull(),
  allowedExchangesJson: jsonb('allowed_exchanges_json').$type<string[]>().default([]).notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramEventRules = pgTable('telegram_event_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  priority: integer('priority').default(10).notNull(),
  eventType: text('event_type').notNull(),
  conditionLogic: text('condition_logic').default('ALL').notNull(), // 'ALL' | 'ANY'
  conditionsJson: jsonb('conditions_json')
    .$type<Array<{ field: string; op: string; value: string }>>()
    .default([])
    .notNull(),
  actionType: text('action_type').default('publish_template').notNull(), // 'publish_template' | 'create_approval_draft'
  templateKey: text('template_key').default('new_signal').notNull(),
  destinationIdsJson: jsonb('destination_ids_json').$type<number[]>().default([]).notNull(),
  coinFilterMode: text('coin_filter_mode').default('all').notNull(), // 'all' | 'include' | 'exclude'
  coinFiltersJson: jsonb('coin_filters_json').$type<string[]>().default([]).notNull(),
  cooldownMin: integer('cooldown_min').default(15).notNull(),
  executionCount: integer('execution_count').default(0).notNull(),
  lastTriggeredAt: timestamp('last_triggered_at'),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramMessageTemplates = pgTable('telegram_message_templates', {
  id: serial('id').primaryKey(),
  templateKey: text('template_key').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  parseMode: text('parse_mode').default('HTML').notNull(),
  body: text('body').notNull(),
  requiredVarsJson: jsonb('required_vars_json').$type<string[]>().default([]).notNull(),
  isSystem: boolean('is_system').default(false).notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  version: integer('version').default(1).notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramMessageDrafts = pgTable('telegram_message_drafts', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').default('product_update').notNull(),
  content: text('content').notNull(),
  parseMode: text('parse_mode').default('HTML').notNull(),
  inlineLinksJson: jsonb('inline_links_json')
    .$type<Array<{ label: string; url: string }>>()
    .default([])
    .notNull(),
  buttonsJson: jsonb('buttons_json')
    .$type<Array<{ text: string; url: string }>>()
    .default([])
    .notNull(),
  mediaUrl: text('media_url').default('').notNull(),
  mediaType: text('media_type').default('none').notNull(), // 'none' | 'photo' | 'document'
  destinationIdsJson: jsonb('destination_ids_json').$type<number[]>().default([]).notNull(),
  sourceName: text('source_name').default('').notNull(),
  sourceUrl: text('source_url').default('').notNull(),
  sourcePublishedAt: timestamp('source_published_at'),
  detectedAt: timestamp('detected_at'),
  relevantAssetsJson: jsonb('relevant_assets_json').$type<string[]>().default([]).notNull(),
  aiSummary: text('ai_summary').default('').notNull(),
  verificationStatus: text('verification_status').default('unverified').notNull(),
  contentHash: text('content_hash').default('').notNull(),
  status: text('status').default('DRAFT').notNull(), // DRAFT | PENDING_APPROVAL | APPROVED | SCHEDULED | QUEUED | SENDING | SENT | FAILED | REJECTED | CANCELLED
  requiresFreshApproval: boolean('requires_fresh_approval').default(false).notNull(),
  triggerSource: text('trigger_source').default('manual').notNull(),
  createdByEmail: text('created_by_email').default('').notNull(),
  approvedByEmail: text('approved_by_email').default('').notNull(),
  approvedAt: timestamp('approved_at'),
  rejectedByEmail: text('rejected_by_email').default('').notNull(),
  rejectedReason: text('rejected_reason').default('').notNull(),
  scheduledFor: timestamp('scheduled_for'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramApprovalRequests = pgTable('telegram_approval_requests', {
  id: serial('id').primaryKey(),
  draftId: integer('draft_id')
    .references(() => telegramMessageDrafts.id, { onDelete: 'cascade' })
    .notNull(),
  headline: text('headline').notNull(),
  category: text('category').notNull(),
  sourceName: text('source_name').default('').notNull(),
  sourceUrl: text('source_url').default('').notNull(),
  contentHashSnapshot: text('content_hash_snapshot').default('').notNull(),
  status: text('status').default('PENDING_APPROVAL').notNull(), // PENDING_APPROVAL | APPROVED | REJECTED | SAVED_LATER | SUPERSEDED
  proposedDestinationIdsJson: jsonb('proposed_destination_ids_json').$type<number[]>().default([]).notNull(),
  proposedPublishAt: timestamp('proposed_publish_at'),
  requestedBy: text('requested_by').default('system').notNull(),
  decisionByEmail: text('decision_by_email').default('').notNull(),
  decisionNote: text('decision_note').default('').notNull(),
  decidedAt: timestamp('decided_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramScheduledMessages = pgTable('telegram_scheduled_messages', {
  id: serial('id').primaryKey(),
  draftId: integer('draft_id').references(() => telegramMessageDrafts.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  category: text('category').default('product_update').notNull(),
  content: text('content').notNull(),
  parseMode: text('parse_mode').default('HTML').notNull(),
  destinationIdsJson: jsonb('destination_ids_json').$type<number[]>().default([]).notNull(),
  mediaUrl: text('media_url').default('').notNull(),
  mediaType: text('media_type').default('none').notNull(),
  buttonsJson: jsonb('buttons_json')
    .$type<Array<{ text: string; url: string }>>()
    .default([])
    .notNull(),
  scheduledAtUtc: timestamp('scheduled_at_utc').notNull(),
  displayTimezone: text('display_timezone').default('UTC').notNull(),
  repeatRule: text('repeat_rule').default('none').notNull(), // 'none' | 'daily' | 'weekly' | 'monthly'
  status: text('status').default('SCHEDULED').notNull(), // 'SCHEDULED' | 'PAUSED' | 'SENT' | 'CANCELLED' | 'FAILED'
  lastRunAt: timestamp('last_run_at'),
  nextRunAt: timestamp('next_run_at'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  createdByEmail: text('created_by_email').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramMessageQueue = pgTable('telegram_message_queue', {
  id: serial('id').primaryKey(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  sourceEventType: text('source_event_type').default('MANUAL').notNull(),
  sourceEventRef: text('source_event_ref').default('').notNull(),
  draftId: integer('draft_id').references(() => telegramMessageDrafts.id, { onDelete: 'set null' }),
  scheduledId: integer('scheduled_id').references(() => telegramScheduledMessages.id, { onDelete: 'set null' }),
  destinationId: integer('destination_id').references(() => telegramDestinations.id, { onDelete: 'set null' }),
  chatIdSnapshot: text('chat_id_snapshot').notNull(),
  symbol: text('symbol').default('').notNull(),
  category: text('category').default('new_signal').notNull(),
  parseMode: text('parse_mode').default('HTML').notNull(),
  textBody: text('text_body').notNull(),
  mediaUrl: text('media_url').default('').notNull(),
  mediaType: text('media_type').default('none').notNull(),
  buttonsJson: jsonb('buttons_json')
    .$type<Array<{ text: string; url: string }>>()
    .default([])
    .notNull(),
  triggerSource: text('trigger_source').default('system').notNull(),
  actorEmail: text('actor_email').default('system').notNull(),
  status: text('status').default('QUEUED').notNull(), // QUEUED | SENDING | SENT | FAILED | CANCELLED
  attempts: integer('attempts').default(0).notNull(),
  maxAttempts: integer('max_attempts').default(4).notNull(),
  nextAttemptAt: timestamp('next_attempt_at').defaultNow().notNull(),
  lastError: text('last_error').default('').notNull(),
  telegramMessageId: text('telegram_message_id').default('').notNull(),
  sentAt: timestamp('sent_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramDeliveryLogs = pgTable('telegram_delivery_logs', {
  id: serial('id').primaryKey(),
  queueId: integer('queue_id').references(() => telegramMessageQueue.id, { onDelete: 'set null' }),
  idempotencyKey: text('idempotency_key').default('').notNull(),
  destinationId: integer('destination_id').references(() => telegramDestinations.id, { onDelete: 'set null' }),
  destinationName: text('destination_name').default('').notNull(),
  chatId: text('chat_id').default('').notNull(),
  symbol: text('symbol').default('').notNull(),
  eventType: text('event_type').default('').notNull(),
  category: text('category').default('').notNull(),
  messageType: text('message_type').default('automated').notNull(),
  status: text('status').notNull(), // 'SENT' | 'FAILED' | 'SKIPPED' | 'RATE_LIMITED'
  httpStatus: integer('http_status'),
  telegramMessageId: text('telegram_message_id').default('').notNull(),
  latencyMs: integer('latency_ms'),
  triggerSource: text('trigger_source').default('system').notNull(),
  actorEmail: text('actor_email').default('system').notNull(),
  errorMessage: text('error_message').default('').notNull(),
  sourceEventRef: text('source_event_ref').default('').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const telegramPublishingAudit = pgTable('telegram_publishing_audit', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').default('').notNull(),
  symbol: text('symbol').default('').notNull(),
  destinationId: integer('destination_id'),
  status: text('status').default('ok').notNull(),
  summary: text('summary').notNull(),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// @deprecated Legacy tables preserved only so Drizzle schema push does not prompt to drop/rename existing rows.
export const legacyBotExecutionRules = pgTable('bot_execution_rules', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  symbol: text('symbol').default('ALL').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  executionMode: text('execution_mode').default('paper_bot').notNull(),
  connectionId: integer('connection_id').references(() => exchangeConnections.id, { onDelete: 'set null' }),
  allowedSides: text('allowed_sides').default('both').notNull(),
  orderSizeUsd: doublePrecision('order_size_usd').default(250).notNull(),
  leverage: integer('leverage').default(1).notNull(),
  minAlignedTimeframes: integer('min_aligned_timeframes').default(3).notNull(),
  minConfidencePct: integer('min_confidence_pct').default(55).notNull(),
  tp1ScaleOutPct: integer('tp1_scale_out_pct').default(50).notNull(),
  trailSlToBreakeven: boolean('trail_sl_to_breakeven').default(true).notNull(),
  maxOpenPositions: integer('max_open_positions').default(3).notNull(),
  dailyDrawdownCapPct: doublePrecision('daily_drawdown_cap_pct').default(5).notNull(),
  baseEquityUsd: doublePrecision('base_equity_usd').default(10000).notNull(),
  circuitBreakerTripped: boolean('circuit_breaker_tripped').default(false).notNull(),
  circuitBreakerReason: text('circuit_breaker_reason').default('').notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  lastTriggeredAt: timestamp('last_triggered_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const legacyBotWebhookEndpoints = pgTable('bot_webhook_endpoints', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  ruleId: integer('rule_id').references(() => legacyBotExecutionRules.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  routeSlug: text('route_slug').unique().notNull(),
  encryptedSecret: text('encrypted_secret').notNull(),
  secretLast4: text('secret_last_4').default('').notNull(),
  sourceType: text('source_type').default('tradingview').notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  triggerCount: integer('trigger_count').default(0).notNull(),
  lastReceivedAt: timestamp('last_received_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const legacyBotExecutionLogs = pgTable('bot_execution_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  ruleId: integer('rule_id').references(() => legacyBotExecutionRules.id, { onDelete: 'set null' }),
  webhookId: integer('webhook_id').references(() => legacyBotWebhookEndpoints.id, { onDelete: 'set null' }),
  paperTradeId: integer('paper_trade_id'),
  source: text('source').notNull(),
  symbol: text('symbol').notNull(),
  assetClass: text('asset_class').default('crypto').notNull(),
  side: text('side').notNull(),
  executionMode: text('execution_mode').notNull(),
  provider: text('provider').default('paper').notNull(),
  orderSizeUsd: doublePrecision('order_size_usd').notNull(),
  entryPrice: doublePrecision('entry_price'),
  stopLoss: doublePrecision('stop_loss'),
  takeProfit1: doublePrecision('take_profit_1'),
  takeProfit2: doublePrecision('take_profit_2'),
  status: text('status').notNull(),
  externalOrderId: text('external_order_id').default('').notNull(),
  reason: text('reason').default('').notNull(),
  rawPayloadJson: jsonb('raw_payload_json').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mailDesignSettings = pgTable('mail_design_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  themePreset: text('theme_preset').default('obsidian').notNull(),
  brandName: text('brand_name').default('Qubrix Quantitative Terminal').notNull(),
  brandTagline: text('brand_tagline').default('Institutional Trading Intelligence · Zorted Labs').notNull(),
  logoText: text('logo_text').default('Q').notNull(),
  accentColor: text('accent_color').default('#0EA5E9').notNull(),
  headerStyle: text('header_style').default('band').notNull(),
  defaultCtaLabel: text('default_cta_label').default('Open Qubrix Terminal').notNull(),
  footerText: text('footer_text')
    .default('Qubrix Quantitative Terminal · Engineered by Zorted Labs.')
    .notNull(),
  companyAddress: text('company_address').default('Zorted Labs · Global Digital Desk').notNull(),
  supportEmail: text('support_email').default('').notNull(),
  websiteUrl: text('website_url').default('').notNull(),
  telegramUrl: text('telegram_url').default('').notNull(),
  includeRiskDisclaimer: boolean('include_risk_disclaimer').default(true).notNull(),
  includeUnsubscribe: boolean('include_unsubscribe').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const emailTemplates = pgTable('email_templates', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').default('marketing').notNull(),
  description: text('description').default('').notNull(),
  subject: text('subject').notNull(),
  preheader: text('preheader').default('').notNull(),
  bodyText: text('body_text').notNull(),
  highlightsJson: jsonb('highlights_json').$type<string[]>().default([]).notNull(),
  ctaLabel: text('cta_label').default('Explore Qubrix').notNull(),
  ctaPath: text('cta_path').default('/').notNull(),
  themeOverride: text('theme_override'),
  attachQubrixPdf: boolean('attach_qubrix_pdf').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  usageCount: integer('usage_count').default(0).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const marketingContacts = pgTable('marketing_contacts', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').default('').notNull(),
  company: text('company').default('').notNull(),
  source: text('source').default('manual').notNull(),
  tagsJson: jsonb('tags_json').$type<string[]>().default([]).notNull(),
  status: text('status').default('subscribed').notNull(), // 'subscribed' | 'unsubscribed'
  notes: text('notes').default('').notNull(),
  lastEmailedAt: timestamp('last_emailed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const marketingSequences = pgTable('marketing_sequences', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').default('').notNull(),
  targetTag: text('target_tag').default('prospect').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  stepsJson: jsonb('steps_json')
    .$type<Array<{ stepOrder: number; delayDays: number; templateSlug: string; subjectOverride?: string }>>()
    .default([])
    .notNull(),
  enrolledCount: integer('enrolled_count').default(0).notNull(),
  sentCount: integer('sent_count').default(0).notNull(),
  lastRunAt: timestamp('last_run_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  watchlists: many(watchlists),
  alerts: many(alerts),
  notifications: many(notifications),
  aiReports: many(aiReports),
  featureOverrides: many(userFeatureOverrides),
  upgradeRequests: many(upgradeRequests),
  settings: one(userSettings),
}));

export const watchlistsRelations = relations(watchlists, ({ one, many }) => ({
  owner: one(users, {
    fields: [watchlists.userId],
    references: [users.id],
  }),
  items: many(watchlistItems),
}));

export const watchlistItemsRelations = relations(watchlistItems, ({ one }) => ({
  watchlist: one(watchlists, {
    fields: [watchlistItems.watchlistId],
    references: [watchlists.id],
  }),
}));

export const alertsRelations = relations(alerts, ({ one }) => ({
  owner: one(users, {
    fields: [alerts.userId],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  owner: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
}));

// ============================================================================
// Qubrix Smart Wallet Intelligence & Whale Tracking (CMC + Binance/Bybit Only)
// ============================================================================

export const tokenRegistry = pgTable(
  'token_registry',
  {
    id: serial('id').primaryKey(),
    symbol: text('symbol').notNull(),
    name: text('name').notNull(),
    cmcId: integer('cmc_id'),
    cmcSlug: text('cmc_slug'),
    cmcRank: integer('cmc_rank'),
    chain: text('chain').notNull(),
    contractAddress: text('contract_address'),
    dexPairAddress: text('dex_pair_address'),
    dexId: text('dex_id'),
    listedExchanges: jsonb('listed_exchanges').$type<string[]>().default([]).notNull(),
    isBinanceListed: boolean('is_binance_listed').default(false).notNull(),
    isBybitListed: boolean('is_bybit_listed').default(false).notNull(),
    priceUsd: doublePrecision('price_usd').default(0).notNull(),
    marketCapUsd: doublePrecision('market_cap_usd').default(0).notNull(),
    volume24hUsd: doublePrecision('volume_24h_usd').default(0).notNull(),
    liquidityUsd: doublePrecision('liquidity_usd').default(0).notNull(),
    change24hPct: doublePrecision('change_24h_pct').default(0).notNull(),
    sourcePlatform: text('source_platform').default('coinmarketcap').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
    lastSyncedAt: timestamp('last_synced_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('token_registry_symbol_chain_uq').on(t.symbol, t.chain),
    index('token_registry_cmc_id_idx').on(t.cmcId),
    index('token_registry_exchanges_idx').on(t.isBinanceListed, t.isBybitListed),
  ]
);

export const topGainerSnapshots = pgTable(
  'top_gainer_snapshots',
  {
    id: serial('id').primaryKey(),
    snapshotDate: text('snapshot_date').notNull(),
    windowDays: integer('window_days').default(1).notNull(),
    exchange: text('exchange').notNull(), // 'binance' | 'bybit' | 'both'
    symbol: text('symbol').notNull(),
    tokenName: text('token_name').notNull(),
    chain: text('chain').notNull(),
    contractAddress: text('contract_address'),
    dexPairAddress: text('dex_pair_address'),
    cmcId: integer('cmc_id'),
    cmcRank: integer('cmc_rank'),
    priceUsd: doublePrecision('price_usd').default(0).notNull(),
    changePct: doublePrecision('change_pct').default(0).notNull(),
    volume24hUsd: doublePrecision('volume_24h_usd').default(0).notNull(),
    liquidityUsd: doublePrecision('liquidity_usd').default(0).notNull(),
    gainDriverSummary: text('gain_driver_summary').default('').notNull(),
    source: text('source').default('coinmarketcap').notNull(),
    capturedAt: timestamp('captured_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('top_gainer_snapshots_key_uq').on(t.snapshotDate, t.windowDays, t.symbol, t.chain),
    index('top_gainer_snapshots_exchange_idx').on(t.exchange, t.windowDays),
  ]
);

export const trackedWallets = pgTable(
  'tracked_wallets',
  {
    id: serial('id').primaryKey(),
    address: text('address').notNull(),
    chain: text('chain').notNull(),
    primaryCategory: text('primary_category').default('Early Buyer Wallet').notNull(),
    intelligenceScore: doublePrecision('intelligence_score').default(50).notNull(),
    estimatedPortfolioUsd: doublePrecision('estimated_portfolio_usd').default(0).notNull(),
    totalBuyVolumeUsd: doublePrecision('total_buy_volume_usd').default(0).notNull(),
    totalSellVolumeUsd: doublePrecision('total_sell_volume_usd').default(0).notNull(),
    netAccumulatedUsd: doublePrecision('net_accumulated_usd').default(0).notNull(),
    tokenConcentrationPct: doublePrecision('token_concentration_pct').default(0).notNull(),
    tradeCount: integer('trade_count').default(0).notNull(),
    tokensSeenCount: integer('tokens_seen_count').default(0).notNull(),
    repeatTokenWins: integer('repeat_token_wins').default(0).notNull(),
    isManualWatch: boolean('is_manual_watch').default(false).notNull(),
    isMonitored: boolean('is_monitored').default(true).notNull(),
    isExchangeWallet: boolean('is_exchange_wallet').default(false).notNull(),
    exchangeTag: text('exchange_tag'),
    confidenceLevel: text('confidence_level').default('Low').notNull(), // 'High' | 'Medium' | 'Low' | 'Insufficient Evidence'
    dataCompleteness: text('data_completeness').default('PARTIAL').notNull(), // 'FULL' | 'PARTIAL' | 'LIMITED' | 'INSUFFICIENT DATA'
    notes: text('notes').default('').notNull(),
    explorerUrl: text('explorer_url').default('').notNull(),
    firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    lastMonitoredAt: timestamp('last_monitored_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('tracked_wallets_address_chain_uq').on(t.address, t.chain),
    index('tracked_wallets_score_idx').on(t.intelligenceScore),
    index('tracked_wallets_category_idx').on(t.primaryCategory),
  ]
);

export const walletLabels = pgTable(
  'wallet_labels',
  {
    id: serial('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    chain: text('chain').notNull(),
    label: text('label').notNull(),
    confidenceScore: doublePrecision('confidence_score').default(70).notNull(),
    reason: text('reason').default('').notNull(),
    assignedBy: text('assigned_by').default('system').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_labels_unique_uq').on(t.walletAddress, t.chain, t.label),
    index('wallet_labels_label_idx').on(t.label),
  ]
);

export const walletTransactions = pgTable(
  'wallet_transactions',
  {
    id: serial('id').primaryKey(),
    txHash: text('tx_hash').notNull(),
    chain: text('chain').notNull(),
    walletAddress: text('wallet_address').notNull(),
    counterpartyAddress: text('counterparty_address'),
    tokenSymbol: text('token_symbol').notNull(),
    tokenContract: text('token_contract'),
    pairAddress: text('pair_address'),
    txType: text('tx_type').notNull(), // 'buy' | 'sell' | 'transfer' | 'exchange_inflow' | 'exchange_outflow'
    tokenAmount: doublePrecision('token_amount').default(0).notNull(),
    usdValue: doublePrecision('usd_value').default(0).notNull(),
    pricePerTokenUsd: doublePrecision('price_per_token_usd').default(0).notNull(),
    isEarlyEntry: boolean('is_early_entry').default(false).notNull(),
    isPeakExit: boolean('is_peak_exit').default(false).notNull(),
    exchangeTag: text('exchange_tag'),
    explorerTxUrl: text('explorer_tx_url').default('').notNull(),
    blockTimestamp: timestamp('block_timestamp').defaultNow().notNull(),
    source: text('source').default('geckoterminal').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_transactions_hash_wallet_uq').on(t.txHash, t.walletAddress, t.txType),
    index('wallet_transactions_wallet_idx').on(t.walletAddress, t.chain),
    index('wallet_transactions_symbol_idx').on(t.tokenSymbol, t.blockTimestamp),
  ]
);

export const walletHoldings = pgTable(
  'wallet_holdings',
  {
    id: serial('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    chain: text('chain').notNull(),
    tokenSymbol: text('token_symbol').notNull(),
    tokenContract: text('token_contract'),
    estimatedQty: doublePrecision('estimated_qty').default(0).notNull(),
    avgEntryPriceUsd: doublePrecision('avg_entry_price_usd').default(0).notNull(),
    currentPriceUsd: doublePrecision('current_price_usd').default(0).notNull(),
    estimatedValueUsd: doublePrecision('estimated_value_usd').default(0).notNull(),
    unrealizedPnlUsd: doublePrecision('unrealized_pnl_usd').default(0).notNull(),
    unrealizedPnlPct: doublePrecision('unrealized_pnl_pct').default(0).notNull(),
    realizedPnlUsd: doublePrecision('realized_pnl_usd').default(0).notNull(),
    buyTxCount: integer('buy_tx_count').default(0).notNull(),
    sellTxCount: integer('sell_tx_count').default(0).notNull(),
    concentrationPct: doublePrecision('concentration_pct').default(0).notNull(),
    accumulationTrend: text('accumulation_trend').default('Stable').notNull(), // 'Strong increase' | 'Increasing' | 'Stable' | 'Distributing'
    firstBoughtAt: timestamp('first_bought_at').defaultNow().notNull(),
    lastTxAt: timestamp('last_tx_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_holdings_unique_uq').on(t.walletAddress, t.chain, t.tokenSymbol),
    index('wallet_holdings_symbol_idx').on(t.tokenSymbol),
  ]
);

export const walletConnections = pgTable(
  'wallet_connections',
  {
    id: serial('id').primaryKey(),
    sourceWallet: text('source_wallet').notNull(),
    targetWallet: text('target_wallet').notNull(),
    chain: text('chain').notNull(),
    tokenSymbol: text('token_symbol').notNull(),
    relationType: text('relation_type').default('transaction_linked').notNull(), // 'transaction_linked' | 'co_accumulated' | 'exchange_flow'
    transferCount: integer('transfer_count').default(1).notNull(),
    totalUsdMoved: doublePrecision('total_usd_moved').default(0).notNull(),
    confidenceNote: text('confidence_note')
      .default('Transaction-linked addresses (not confirmed common ownership)')
      .notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_connections_pair_uq').on(
      t.sourceWallet,
      t.targetWallet,
      t.chain,
      t.tokenSymbol,
      t.relationType
    ),
    index('wallet_connections_src_idx').on(t.sourceWallet),
    index('wallet_connections_dst_idx').on(t.targetWallet),
  ]
);

export const walletDiscoveries = pgTable(
  'wallet_discoveries',
  {
    id: serial('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    chain: text('chain').notNull(),
    tokenSymbol: text('token_symbol').notNull(),
    tokenContract: text('token_contract'),
    exchange: text('exchange').notNull(), // 'binance' | 'bybit' | 'both'
    windowDays: integer('window_days').default(1).notNull(),
    buyAmountTokens: doublePrecision('buy_amount_tokens').default(0).notNull(),
    buyAmountUsd: doublePrecision('buy_amount_usd').default(0).notNull(),
    sellAmountUsd: doublePrecision('sell_amount_usd').default(0).notNull(),
    netAccumulatedUsd: doublePrecision('net_accumulated_usd').default(0).notNull(),
    estimatedRealizedPnlUsd: doublePrecision('estimated_realized_pnl_usd').default(0).notNull(),
    avgBuyPriceUsd: doublePrecision('avg_buy_price_usd').default(0).notNull(),
    peakPriceUsd: doublePrecision('peak_price_usd').default(0).notNull(),
    wasEarlyBuyer: boolean('was_early_buyer').default(false).notNull(),
    wasProfitableSeller: boolean('was_profitable_seller').default(false).notNull(),
    tokenGainPctAtDiscovery: doublePrecision('token_gain_pct_at_discovery').default(0).notNull(),
    discoveryReason: text('discovery_reason').default('').notNull(),
    discoveredAt: timestamp('discovered_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_discoveries_unique_uq').on(
      t.walletAddress,
      t.chain,
      t.tokenSymbol,
      t.windowDays
    ),
    index('wallet_discoveries_token_idx').on(t.tokenSymbol, t.windowDays),
  ]
);

export const walletPerformance = pgTable(
  'wallet_performance',
  {
    id: serial('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    chain: text('chain').notNull(),
    winRatePct: doublePrecision('win_rate_pct').default(0).notNull(),
    realizedPnlUsd: doublePrecision('realized_pnl_usd').default(0).notNull(),
    unrealizedPnlUsd: doublePrecision('unrealized_pnl_usd').default(0).notNull(),
    earlyEntryRatePct: doublePrecision('early_entry_rate_pct').default(0).notNull(),
    avgHoldingHours: doublePrecision('avg_holding_hours').default(0).notNull(),
    whaleActivityScore: doublePrecision('whale_activity_score').default(0).notNull(),
    historicalAccuracyPct: doublePrecision('historical_accuracy_pct').default(0).notNull(),
    evaluatedPositions: integer('evaluated_positions').default(0).notNull(),
    profitablePositions: integer('profitable_positions').default(0).notNull(),
    coverageNote: text('coverage_note')
      .default('Computed from observed DEX swaps; partial history where exchange custody applies.')
      .notNull(),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('wallet_performance_wallet_chain_uq').on(t.walletAddress, t.chain)]
);

export const whaleAlerts = pgTable(
  'whale_alerts',
  {
    id: serial('id').primaryKey(),
    alertKey: text('alert_key').notNull(),
    alertType: text('alert_type').notNull(), // 'exchange_inflow' | 'exchange_outflow' | 'whale_accumulation' | 'wallet_transfer' | 'multi_wallet_move'
    severity: text('severity').default('medium').notNull(), // 'critical' | 'high' | 'medium'
    chain: text('chain').notNull(),
    tokenSymbol: text('token_symbol').notNull(),
    walletAddress: text('wallet_address'),
    counterpartyAddress: text('counterparty_address'),
    exchangeTag: text('exchange_tag'),
    amountTokens: doublePrecision('amount_tokens').default(0).notNull(),
    usdValue: doublePrecision('usd_value').default(0).notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    interpretationNote: text('interpretation_note')
      .default('On-chain movement signal; exchange deposits do not prove a sale occurred.')
      .notNull(),
    txHash: text('tx_hash'),
    explorerUrl: text('explorer_url'),
    detectedAt: timestamp('detected_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('whale_alerts_key_uq').on(t.alertKey),
    index('whale_alerts_detected_idx').on(t.detectedAt),
    index('whale_alerts_symbol_idx').on(t.tokenSymbol),
  ]
);

export const tokenAccumulationSignals = pgTable(
  'token_accumulation_signals',
  {
    id: serial('id').primaryKey(),
    tokenSymbol: text('token_symbol').notNull(),
    chain: text('chain').notNull(),
    exchange: text('exchange').notNull(), // 'binance' | 'bybit' | 'both'
    trackedWalletsHolding: integer('tracked_wallets_holding').default(0).notNull(),
    smartWalletsCount: integer('smart_wallets_count').default(0).notNull(),
    whaleWalletsCount: integer('whale_wallets_count').default(0).notNull(),
    repeatBuyersCount: integer('repeat_buyers_count').default(0).notNull(),
    totalAccumulatedUsd: doublePrecision('total_accumulated_usd').default(0).notNull(),
    netFlow24hUsd: doublePrecision('net_flow_24h_usd').default(0).notNull(),
    liquidityUsd: doublePrecision('liquidity_usd').default(0).notNull(),
    volume24hUsd: doublePrecision('volume_24h_usd').default(0).notNull(),
    change24hPct: doublePrecision('change_24h_pct').default(0).notNull(),
    accumulationTrend: text('accumulation_trend').default('Stable').notNull(), // 'Strong increase' | 'Increasing' | 'Stable' | 'Distributing'
    intelligenceStatus: text('intelligence_status').default('Monitoring').notNull(), // 'High priority' | 'High interest' | 'Monitoring'
    candidateScore: doublePrecision('candidate_score').default(0).notNull(),
    isNextDayCandidate: boolean('is_next_day_candidate').default(false).notNull(),
    signalReason: text('signal_reason').default('').notNull(),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('token_accumulation_symbol_chain_uq').on(t.tokenSymbol, t.chain),
    index('token_accumulation_score_idx').on(t.candidateScore),
  ]
);

export const dailyIntelligenceReports = pgTable(
  'daily_intelligence_reports',
  {
    id: serial('id').primaryKey(),
    reportDate: text('report_date').notNull(),
    periodType: text('period_type').default('daily').notNull(), // 'daily' | 'weekly' | 'monthly'
    trackedWalletsCount: integer('tracked_wallets_count').default(0).notNull(),
    newWalletsDiscovered: integer('new_wallets_discovered').default(0).notNull(),
    tokensTrackedCount: integer('tokens_tracked_count').default(0).notNull(),
    binanceTokensCount: integer('binance_tokens_count').default(0).notNull(),
    bybitTokensCount: integer('bybit_tokens_count').default(0).notNull(),
    highPrioritySignals: integer('high_priority_signals').default(0).notNull(),
    alertsGenerated: integer('alerts_generated').default(0).notNull(),
    avgWinRatePct: doublePrecision('avg_win_rate_pct').default(0).notNull(),
    avgEarlyEntryRatePct: doublePrecision('avg_early_entry_rate_pct').default(0).notNull(),
    totalTrackedPnlUsd: doublePrecision('total_tracked_pnl_usd').default(0).notNull(),
    historicalAccuracyPct: doublePrecision('historical_accuracy_pct').default(0).notNull(),
    summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('daily_intel_reports_date_period_uq').on(t.reportDate, t.periodType),
    index('daily_intel_reports_created_idx').on(t.createdAt),
  ]
);

// ============================================================================
// Smart Wallet Intelligence Pro — Modules 07–12
// ============================================================================

export const walletScoringConfigs = pgTable('wallet_scoring_configs', {
  id: serial('id').primaryKey(),
  configKey: text('config_key').default('primary').notNull().unique(),
  weightRepeatEarlyEntries: integer('weight_repeat_early_entries').default(25).notNull(),
  weightEarlyEntryTiming: integer('weight_early_entry_timing').default(20).notNull(),
  weightRealizedProfit: integer('weight_realized_profit').default(20).notNull(),
  weightRiskAdjusted: integer('weight_risk_adjusted').default(15).notNull(),
  weightConsistency: integer('weight_consistency').default(10).notNull(),
  weightDataTransparency: integer('weight_data_transparency').default(10).notNull(),
  minGainThresholdPct: doublePrecision('min_gain_threshold_pct').default(10).notNull(),
  minLiquidityUsd: doublePrecision('min_liquidity_usd').default(50_000).notNull(),
  minVolumeUsd: doublePrecision('min_volume_usd').default(100_000).notNull(),
  minBuyUsd: doublePrecision('min_buy_usd').default(500).notNull(),
  minTokensForHighScore: integer('min_tokens_for_high_score').default(2).notNull(),
  minTradesForHighConfidence: integer('min_trades_for_high_confidence').default(6).notNull(),
  defaultAlertThresholdUsd: doublePrecision('default_alert_threshold_usd').default(10_000).notNull(),
  whaleAlertThresholdUsd: doublePrecision('whale_alert_threshold_usd').default(50_000).notNull(),
  updatedByEmail: text('updated_by_email').default('system').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const walletTokenPositions = pgTable(
  'wallet_token_positions',
  {
    id: serial('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    chain: text('chain').notNull(),
    tokenSymbol: text('token_symbol').notNull(),
    tokenContract: text('token_contract'),
    exchange: text('exchange').default('both').notNull(),
    status: text('status').default('open').notNull(), // 'open' | 'partial' | 'closed'
    totalAcquiredTokens: doublePrecision('total_acquired_tokens').default(0).notNull(),
    totalDisposedTokens: doublePrecision('total_disposed_tokens').default(0).notNull(),
    remainingTokens: doublePrecision('remaining_tokens').default(0).notNull(),
    totalCostBasisUsd: doublePrecision('total_cost_basis_usd').default(0).notNull(),
    remainingCostBasisUsd: doublePrecision('remaining_cost_basis_usd').default(0).notNull(),
    totalProceedsUsd: doublePrecision('total_proceeds_usd').default(0).notNull(),
    avgEntryPriceUsd: doublePrecision('avg_entry_price_usd').default(0).notNull(),
    avgExitPriceUsd: doublePrecision('avg_exit_price_usd').default(0).notNull(),
    currentPriceUsd: doublePrecision('current_price_usd').default(0).notNull(),
    realizedPnlUsd: doublePrecision('realized_pnl_usd').default(0).notNull(),
    unrealizedPnlUsd: doublePrecision('unrealized_pnl_usd').default(0).notNull(),
    estimatedTotalPnlUsd: doublePrecision('estimated_total_pnl_usd').default(0).notNull(),
    roiPct: doublePrecision('roi_pct').default(0).notNull(),
    maxFavorableExcursionPct: doublePrecision('max_favorable_excursion_pct').default(0).notNull(),
    maxAdverseExcursionPct: doublePrecision('max_adverse_excursion_pct').default(0).notNull(),
    holdingDurationHours: doublePrecision('holding_duration_hours').default(0).notNull(),
    buyCount: integer('buy_count').default(0).notNull(),
    sellCount: integer('sell_count').default(0).notNull(),
    transferCount: integer('transfer_count').default(0).notNull(),
    wasEarlyEntry: boolean('was_early_entry').default(false).notNull(),
    dataStatus: text('data_status').default('PARTIAL').notNull(), // 'VERIFIED' | 'PARTIAL' | 'INSUFFICIENT DATA'
    accountingMethod: text('accounting_method').default('FIFO').notNull(),
    firstAcquiredAt: timestamp('first_acquired_at').defaultNow().notNull(),
    lastActivityAt: timestamp('last_activity_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_token_positions_uq').on(t.walletAddress, t.chain, t.tokenSymbol),
    index('wallet_token_positions_pnl_idx').on(t.estimatedTotalPnlUsd),
    index('wallet_token_positions_symbol_idx').on(t.tokenSymbol),
  ]
);

export const walletEarlyEntryHistory = pgTable(
  'wallet_early_entry_history',
  {
    id: serial('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    chain: text('chain').notNull(),
    tokenSymbol: text('token_symbol').notNull(),
    tokenContract: text('token_contract'),
    exchange: text('exchange').default('both').notNull(),
    windowDays: integer('window_days').default(1).notNull(),
    entryPriceUsd: doublePrecision('entry_price_usd').default(0).notNull(),
    observedPeakPriceUsd: doublePrecision('observed_peak_price_usd').default(0).notNull(),
    currentPriceUsd: doublePrecision('current_price_usd').default(0).notNull(),
    entryBuyUsd: doublePrecision('entry_buy_usd').default(0).notNull(),
    subsequentGainPct: doublePrecision('subsequent_gain_pct').default(0).notNull(),
    realizedPnlUsd: doublePrecision('realized_pnl_usd').default(0).notNull(),
    holdingBehavior: text('holding_behavior').default('held').notNull(), // 'held' | 'partial_exit' | 'exited'
    timingScore: doublePrecision('timing_score').default(0).notNull(),
    dataStatus: text('data_status').default('PARTIAL').notNull(),
    firstEntryAt: timestamp('first_entry_at').defaultNow().notNull(),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_early_entry_uq').on(t.walletAddress, t.chain, t.tokenSymbol, t.windowDays),
    index('wallet_early_entry_wallet_idx').on(t.walletAddress),
  ]
);

export const walletRelationshipGraph = pgTable(
  'wallet_relationship_graph',
  {
    id: serial('id').primaryKey(),
    sourceWallet: text('source_wallet').notNull(),
    targetWallet: text('target_wallet').notNull(),
    chain: text('chain').notNull(),
    tokenSymbol: text('token_symbol').notNull(),
    edgeType: text('edge_type').default('co_accumulation').notNull(), // 'direct_transfer' | 'shared_funding' | 'co_accumulation' | 'similar_timing' | 'common_exchange_dest'
    interactionCount: integer('interaction_count').default(1).notNull(),
    totalUsdMoved: doublePrecision('total_usd_moved').default(0).notNull(),
    confidenceScore: doublePrecision('confidence_score').default(55).notNull(),
    confidenceLabel: text('confidence_label').default('Medium').notNull(), // 'High' | 'Medium' | 'Low'
    evidenceNote: text('evidence_note')
      .default('Transaction-linked or behaviourally associated addresses — not confirmed common ownership.')
      .notNull(),
    firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_rel_graph_uq').on(t.sourceWallet, t.targetWallet, t.chain, t.tokenSymbol, t.edgeType),
    index('wallet_rel_graph_src_idx').on(t.sourceWallet),
    index('wallet_rel_graph_dst_idx').on(t.targetWallet),
  ]
);

export const walletReputationScores = pgTable(
  'wallet_reputation_scores',
  {
    id: serial('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    chain: text('chain').notNull(),
    intelligenceScore: doublePrecision('intelligence_score').default(0).notNull(),
    confidenceLevel: text('confidence_level').default('Low').notNull(), // 'High' | 'Medium' | 'Low' | 'Insufficient Evidence'
    primaryClassification: text('primary_classification').default('Newly Discovered Wallet').notNull(),
    classificationsJson: jsonb('classifications_json').$type<string[]>().default([]).notNull(),
    scoreRepeatEarly: doublePrecision('score_repeat_early').default(0).notNull(),
    scoreEarlyTiming: doublePrecision('score_early_timing').default(0).notNull(),
    scoreRealizedProfit: doublePrecision('score_realized_profit').default(0).notNull(),
    scoreRiskAdjusted: doublePrecision('score_risk_adjusted').default(0).notNull(),
    scoreConsistency: doublePrecision('score_consistency').default(0).notNull(),
    scoreTransparency: doublePrecision('score_transparency').default(0).notNull(),
    evaluatedTokensCount: integer('evaluated_tokens_count').default(0).notNull(),
    evaluatedTradesCount: integer('evaluated_trades_count').default(0).notNull(),
    realizedPnlUsd: doublePrecision('realized_pnl_usd').default(0).notNull(),
    unrealizedPnlUsd: doublePrecision('unrealized_pnl_usd').default(0).notNull(),
    winRatePct: doublePrecision('win_rate_pct').default(0).notNull(),
    scoreRationale: text('score_rationale').default('').notNull(),
    dataCompleteness: text('data_completeness').default('PARTIAL').notNull(),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_reputation_wallet_chain_uq').on(t.walletAddress, t.chain),
    index('wallet_reputation_score_idx').on(t.intelligenceScore),
  ]
);

export const walletMonitoringEvents = pgTable(
  'wallet_monitoring_events',
  {
    id: serial('id').primaryKey(),
    eventKey: text('event_key').notNull(),
    eventType: text('event_type').notNull(), // 12 event types
    severity: text('severity').default('medium').notNull(), // 'critical' | 'high' | 'medium' | 'info'
    chain: text('chain').notNull(),
    walletAddress: text('wallet_address').notNull(),
    walletCategory: text('wallet_category').default('Tracked Wallet').notNull(),
    tokenSymbol: text('token_symbol').default('').notNull(),
    tokenContract: text('token_contract'),
    exchangeTag: text('exchange_tag'),
    counterpartyAddress: text('counterparty_address'),
    amountTokens: doublePrecision('amount_tokens').default(0).notNull(),
    usdValue: doublePrecision('usd_value').default(0).notNull(),
    intelligenceScore: doublePrecision('intelligence_score').default(0).notNull(),
    confidenceLevel: text('confidence_level').default('Low').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    interpretationNote: text('interpretation_note')
      .default('On-chain observation only; exchange deposits do not confirm a sale occurred.')
      .notNull(),
    txHash: text('tx_hash'),
    explorerUrl: text('explorer_url'),
    detectedAt: timestamp('detected_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('wallet_monitor_events_key_uq').on(t.eventKey),
    index('wallet_monitor_events_detected_idx').on(t.detectedAt),
    index('wallet_monitor_events_wallet_idx').on(t.walletAddress),
    index('wallet_monitor_events_type_idx').on(t.eventType),
  ]
);

export const walletNotificationConnections = pgTable(
  'wallet_notification_connections',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    channelType: text('channel_type').notNull(), // 'discord' | 'telegram' | 'email'
    name: text('name').notNull(),
    encryptedSecret: text('encrypted_secret').default('').notNull(),
    secretPreview: text('secret_preview').default('').notNull(),
    targetMetaJson: jsonb('target_meta_json').$type<Record<string, unknown>>().default({}).notNull(),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    isVerified: boolean('is_verified').default(false).notNull(),
    lastTestedAt: timestamp('last_tested_at'),
    lastError: text('last_error').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('wallet_notif_conn_user_idx').on(t.userId)]
);

export const walletNotificationRules = pgTable(
  'wallet_notification_rules',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    connectionId: integer('connection_id')
      .references(() => walletNotificationConnections.id, { onDelete: 'cascade' })
      .notNull(),
    walletAddress: text('wallet_address'), // null = all monitored wallets
    chain: text('chain'),
    eventsJson: jsonb('events_json').$type<string[]>().default([]).notNull(),
    minUsdValue: doublePrecision('min_usd_value').default(0).notNull(),
    minIntelScore: doublePrecision('min_intel_score').default(0).notNull(),
    frequency: text('frequency').default('instant').notNull(), // 'instant' | 'daily_digest'
    isEnabled: boolean('is_enabled').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('wallet_notif_rules_user_idx').on(t.userId),
    index('wallet_notif_rules_conn_idx').on(t.connectionId),
  ]
);

export const walletNotificationDeliveries = pgTable(
  'wallet_notification_deliveries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    connectionId: integer('connection_id')
      .references(() => walletNotificationConnections.id, { onDelete: 'cascade' })
      .notNull(),
    eventId: integer('event_id'),
    eventType: text('event_type').default('test').notNull(),
    walletAddress: text('wallet_address'),
    tokenSymbol: text('token_symbol'),
    channelType: text('channel_type').notNull(),
    status: text('status').default('pending').notNull(), // 'sent' | 'failed' | 'pending' | 'skipped'
    attemptCount: integer('attempt_count').default(1).notNull(),
    dedupeKey: text('dedupe_key').default('').notNull(),
    summary: text('summary').default('').notNull(),
    errorMessage: text('error_message').default('').notNull(),
    deliveredAt: timestamp('delivered_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('wallet_notif_deliv_user_idx').on(t.userId, t.createdAt),
    uniqueIndex('wallet_notif_deliv_dedupe_uq').on(t.connectionId, t.dedupeKey),
  ]
);

export const walletResearchReports = pgTable(
  'wallet_research_reports',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    reportType: text('report_type').notNull(), // 'individual_wallet' | 'smart_money_performance' | 'early_buyer_discovery' | 'multi_wallet_accumulation' | 'whale_intelligence' | 'exchange_flow' | 'relationship_analysis' | 'daily_summary' | 'weekly_summary' | 'monthly_summary'
    title: text('title').notNull(),
    walletAddress: text('wallet_address'),
    chain: text('chain'),
    dateFrom: text('date_from'),
    dateTo: text('date_to'),
    format: text('format').default('pdf').notNull(), // 'pdf' | 'xlsx' | 'docx' | 'csv' | 'json'
    coverageStatus: text('coverage_status').default('PARTIAL').notNull(),
    summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().default({}).notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('wallet_research_reports_type_idx').on(t.reportType, t.createdAt),
    index('wallet_research_reports_user_idx').on(t.userId),
  ]
);

// ============================================================================
// ENTERPRISE 17-MODULE BUSINESS OPERATING SYSTEM & SYSTEM ADMINISTRATION
// ============================================================================

export const erpCompanies = pgTable(
  'erp_companies',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    parentCompanyId: integer('parent_company_id'),
    industry: text('industry').default('Technology & Finance').notNull(),
    registrationNo: text('registration_no').default('').notNull(),
    taxId: text('tax_id').default('').notNull(),
    currency: text('currency').default('USD').notNull(),
    email: text('email').default('').notNull(),
    phone: text('phone').default('').notNull(),
    website: text('website').default('').notNull(),
    address: text('address').default('').notNull(),
    brandingJson: jsonb('branding_json').$type<Record<string, unknown>>().default({}).notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('erp_companies_code_uq').on(t.code)]
);

export const erpCompanyMemberships = pgTable(
  'erp_company_memberships',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    userEmail: text('user_email').notNull(),
    roleSlug: text('role_slug').default('employee').notNull(),
    department: text('department').default('Operations').notNull(),
    allowedModulesJson: jsonb('allowed_modules_json').$type<string[]>().default([]).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    assignedByEmail: text('assigned_by_email').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('erp_company_member_uq').on(t.companyId, t.userEmail),
    index('erp_company_member_email_idx').on(t.userEmail),
  ]
);

export const erpFinanceAccounts = pgTable(
  'erp_finance_accounts',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    accountCode: text('account_code').notNull(),
    name: text('name').notNull(),
    accountType: text('account_type').notNull(), // 'asset' | 'liability' | 'equity' | 'income' | 'expense'
    subType: text('sub_type').default('operating').notNull(), // 'bank' | 'cash' | 'receivable' | 'payable' | 'payroll' | 'tax' | 'operating' | 'other'
    currency: text('currency').default('USD').notNull(),
    openingBalanceUsd: doublePrecision('opening_balance_usd').default(0).notNull(),
    description: text('description').default('').notNull(),
    isBankAccount: boolean('is_bank_account').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('erp_fin_acct_company_code_uq').on(t.companyId, t.accountCode),
    index('erp_fin_acct_type_idx').on(t.companyId, t.accountType),
  ]
);

export const erpJournalEntries = pgTable(
  'erp_journal_entries',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    entryRef: text('entry_ref').notNull(),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD
    entryType: text('entry_type').default('expense').notNull(), // 'income' | 'expense' | 'payroll' | 'invoice' | 'bill' | 'transfer' | 'adjustment' | 'recurring'
    category: text('category').default('General').notNull(),
    description: text('description').notNull(),
    debitAccountCode: text('debit_account_code').default('6000').notNull(),
    creditAccountCode: text('credit_account_code').default('1000').notNull(),
    amountUsd: doublePrecision('amount_usd').default(0).notNull(),
    status: text('status').default('posted').notNull(), // 'draft' | 'pending_approval' | 'posted' | 'void'
    sourceModule: text('source_module').default('finance').notNull(),
    sourceEntityType: text('source_entity_type').default('').notNull(),
    sourceEntityId: text('source_entity_id').default('').notNull(),
    idempotencyKey: text('idempotency_key'),
    createdByEmail: text('created_by_email').default('').notNull(),
    approvedByEmail: text('approved_by_email').default('').notNull(),
    approvedAt: timestamp('approved_at'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('erp_journal_idempotency_uq').on(t.idempotencyKey),
    index('erp_journal_company_date_idx').on(t.companyId, t.entryDate),
    index('erp_journal_type_idx').on(t.companyId, t.entryType),
  ]
);

export const erpInvoicesBills = pgTable(
  'erp_invoices_bills',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    docType: text('doc_type').default('invoice').notNull(), // 'invoice' (AR) | 'bill' (AP)
    docNumber: text('doc_number').notNull(),
    counterpartyName: text('counterparty_name').notNull(),
    counterpartyEmail: text('counterparty_email').default('').notNull(),
    issueDate: text('issue_date').notNull(),
    dueDate: text('due_date').notNull(),
    subtotalUsd: doublePrecision('subtotal_usd').default(0).notNull(),
    taxUsd: doublePrecision('tax_usd').default(0).notNull(),
    totalUsd: doublePrecision('total_usd').default(0).notNull(),
    paidUsd: doublePrecision('paid_usd').default(0).notNull(),
    status: text('status').default('draft').notNull(), // 'draft' | 'sent' | 'partial' | 'paid' | 'overdue' | 'void'
    isRecurring: boolean('is_recurring').default(false).notNull(),
    recurrenceRule: text('recurrence_rule').default('').notNull(),
    notes: text('notes').default('').notNull(),
    createdByEmail: text('created_by_email').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('erp_inv_bill_num_uq').on(t.companyId, t.docNumber),
    index('erp_inv_bill_type_status_idx').on(t.companyId, t.docType, t.status),
  ]
);

export const erpCrmRecords = pgTable(
  'erp_crm_records',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    recordType: text('record_type').default('lead').notNull(), // 'lead' | 'customer' | 'contact' | 'deal'
    name: text('name').notNull(),
    companyName: text('company_name').default('').notNull(),
    email: text('email').default('').notNull(),
    phone: text('phone').default('').notNull(),
    segment: text('segment').default('General').notNull(),
    stage: text('stage').default('lead').notNull(), // 'lead' | 'qualified' | 'proposal' | 'won' | 'lost'
    dealValueUsd: doublePrecision('deal_value_usd').default(0).notNull(),
    probabilityPct: integer('probability_pct').default(25).notNull(),
    expectedCloseDate: text('expected_close_date').default('').notNull(),
    ownerEmail: text('owner_email').default('').notNull(),
    source: text('source').default('manual').notNull(),
    nextFollowUpAt: text('next_follow_up_at').default('').notNull(),
    notes: text('notes').default('').notNull(),
    activityLogJson: jsonb('activity_log_json')
      .$type<Array<{ at: string; type: string; summary: string; actor: string }>>()
      .default([])
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    index('erp_crm_company_type_stage_idx').on(t.companyId, t.recordType, t.stage),
    index('erp_crm_email_idx').on(t.companyId, t.email),
  ]
);

export const erpProjects = pgTable(
  'erp_projects',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description').default('').notNull(),
    department: text('department').default('Operations').notNull(),
    managerEmail: text('manager_email').default('').notNull(),
    status: text('status').default('active').notNull(), // 'planning' | 'active' | 'on_hold' | 'completed' | 'overdue'
    priority: text('priority').default('medium').notNull(),
    startDate: text('start_date').default('').notNull(),
    endDate: text('end_date').default('').notNull(),
    budgetUsd: doublePrecision('budget_usd').default(0).notNull(),
    actualSpentUsd: doublePrecision('actual_spent_usd').default(0).notNull(),
    progressPct: integer('progress_pct').default(0).notNull(),
    teamEmailsJson: jsonb('team_emails_json').$type<string[]>().default([]).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('erp_projects_company_status_idx').on(t.companyId, t.status)]
);

export const erpProjectTasks = pgTable(
  'erp_project_tasks',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => erpProjects.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').default('').notNull(),
    assigneeEmail: text('assignee_email').default('').notNull(),
    status: text('status').default('todo').notNull(), // 'todo' | 'in_progress' | 'review' | 'done'
    priority: text('priority').default('medium').notNull(),
    isMilestone: boolean('is_milestone').default(false).notNull(),
    startDate: text('start_date').default('').notNull(),
    dueDate: text('due_date').default('').notNull(),
    dependsOnTaskId: integer('depends_on_task_id'),
    estimatedHours: doublePrecision('estimated_hours').default(0).notNull(),
    loggedHours: doublePrecision('logged_hours').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('erp_proj_tasks_proj_idx').on(t.projectId, t.status)]
);

export const erpInventoryItems = pgTable(
  'erp_inventory_items',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    itemKind: text('item_kind').default('product').notNull(), // 'product' | 'asset'
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    category: text('category').default('General').notNull(),
    warehouse: text('warehouse').default('Main Warehouse').notNull(),
    quantity: integer('quantity').default(0).notNull(),
    reorderLevel: integer('reorder_level').default(5).notNull(),
    unitCostUsd: doublePrecision('unit_cost_usd').default(0).notNull(),
    totalValueUsd: doublePrecision('total_value_usd').default(0).notNull(),
    assignedToEmail: text('assigned_to_email').default('').notNull(),
    conditionStatus: text('condition_status').default('good').notNull(),
    purchaseDate: text('purchase_date').default('').notNull(),
    salvageValueUsd: doublePrecision('salvage_value_usd').default(0).notNull(),
    usefulLifeYears: integer('useful_life_years').default(5).notNull(),
    lastMaintenanceAt: text('last_maintenance_at').default('').notNull(),
    nextMaintenanceAt: text('next_maintenance_at').default('').notNull(),
    status: text('status').default('active').notNull(), // 'active' | 'low_stock' | 'assigned' | 'maintenance' | 'disposed'
    notes: text('notes').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('erp_inv_company_sku_uq').on(t.companyId, t.sku),
    index('erp_inv_kind_status_idx').on(t.companyId, t.itemKind, t.status),
  ]
);

export const erpAiAgents = pgTable(
  'erp_ai_agents',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    roleTitle: text('role_title').notNull(),
    specialty: text('specialty').default('general').notNull(), // 'general' | 'hr' | 'sales' | 'finance' | 'project' | 'approval' | 'operations'
    allowedModulesJson: jsonb('allowed_modules_json').$type<string[]>().default([]).notNull(),
    canReadFinancials: boolean('can_read_financials').default(false).notNull(),
    canReadHr: boolean('can_read_hr').default(false).notNull(),
    canReadCrm: boolean('can_read_crm').default(false).notNull(),
    canDraftActions: boolean('can_draft_actions').default(true).notNull(),
    requiresHumanApproval: boolean('requires_human_approval').default(true).notNull(),
    monthlyTokenBudget: integer('monthly_token_budget').default(250000).notNull(),
    dailyUsageLimit: integer('daily_usage_limit').default(50).notNull(),
    primaryModel: text('primary_model').default('gemini-2.5-flash').notNull(),
    backupModel: text('backup_model').default('gpt-4o-mini').notNull(),
    department: text('department').default('Operations').notNull(),
    tokensUsed: integer('tokens_used').default(0).notNull(),
    costUsd: doublePrecision('cost_usd').default(0).notNull(),
    systemPrompt: text('system_prompt').default('').notNull(),
    status: text('status').default('active').notNull(), // 'active' | 'paused'
    createdByEmail: text('created_by_email').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('erp_ai_agent_company_code_uq').on(t.companyId, t.code),
    index('erp_ai_agent_company_idx').on(t.companyId, t.status),
  ]
);

export const erpAiApprovalQueue = pgTable(
  'erp_ai_approval_queue',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    agentId: integer('agent_id')
      .references(() => erpAiAgents.id, { onDelete: 'cascade' })
      .notNull(),
    workflowName: text('workflow_name').notNull(),
    actionType: text('action_type').notNull(),
    targetModule: text('target_module').notNull(),
    summary: text('summary').notNull(),
    proposedPayloadJson: jsonb('proposed_payload_json').$type<Record<string, unknown>>().default({}).notNull(),
    riskLevel: text('risk_level').default('medium').notNull(), // 'low' | 'medium' | 'high'
    status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'rejected' | 'executed'
    requestedByEmail: text('requested_by_email').default('').notNull(),
    reviewedByEmail: text('reviewed_by_email').default('').notNull(),
    reviewNote: text('review_note').default('').notNull(),
    reviewedAt: timestamp('reviewed_at'),
    tokensUsed: integer('tokens_used').default(0).notNull(),
    costUsd: doublePrecision('cost_usd').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('erp_ai_queue_company_status_idx').on(t.companyId, t.status)]
);

export const erpRecords = pgTable(
  'erp_records',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    moduleKey: text('module_key').notNull(),
    submoduleKey: text('submodule_key').notNull(),
    code: text('code').default('').notNull(),
    title: text('title').notNull(),
    summary: text('summary').default('').notNull(),
    status: text('status').default('active').notNull(),
    priority: text('priority').default('medium').notNull(),
    category: text('category').default('General').notNull(),
    department: text('department').default('').notNull(),
    ownerEmail: text('owner_email').default('').notNull(),
    counterparty: text('counterparty').default('').notNull(),
    amountUsd: doublePrecision('amount_usd').default(0).notNull(),
    startDate: text('start_date').default('').notNull(),
    dueDate: text('due_date').default('').notNull(),
    tagsJson: jsonb('tags_json').$type<string[]>().default([]).notNull(),
    sourceIdempotencyKey: text('source_idempotency_key'),
    dataJson: jsonb('data_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdByEmail: text('created_by_email').default('').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('erp_records_idempotency_uq').on(t.sourceIdempotencyKey),
    index('erp_records_lookup_idx').on(t.companyId, t.moduleKey, t.submoduleKey),
    index('erp_records_status_idx').on(t.companyId, t.status),
  ]
);

export const erpAuditLogs = pgTable(
  'erp_audit_logs',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id'),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    moduleKey: text('module_key').notNull(),
    submoduleKey: text('submodule_key').default('').notNull(),
    entityType: text('entity_type').default('').notNull(),
    entityId: text('entity_id').default('').notNull(),
    summary: text('summary').notNull(),
    metaJson: jsonb('meta_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('erp_audit_company_time_idx').on(t.companyId, t.createdAt)]
);

// ============================================================================
// BRANDING CONFIGURATION & USER LANGUAGE PREFERENCES
// ============================================================================

export const siteBrandingConfig = pgTable('site_branding_config', {
  configKey: text('config_key').primaryKey(),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().default({}).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const userLanguagePrefs = pgTable('user_language_prefs', {
  userId: integer('user_id').primaryKey(),
  lang: text('lang').default('en').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// AI WORKFORCE HQ: CONVERSATIONS, OFFLINE APPROVALS, MODEL ANALYZER, SEO & NAV
// ============================================================================

export const aiEmployeeConversations = pgTable(
  'ai_employee_conversations',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    agentId: integer('agent_id')
      .references(() => erpAiAgents.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('ai_conv_company_agent_idx').on(t.companyId, t.agentId),
    index('ai_conv_last_msg_idx').on(t.companyId, t.lastMessageAt),
  ]
);

export const aiEmployeeMessages = pgTable(
  'ai_employee_messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => aiEmployeeConversations.id, { onDelete: 'cascade' })
      .notNull(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    senderType: text('sender_type').notNull(), // 'user' | 'ai' | 'system' | 'approval_card'
    senderEmail: text('sender_email').default('').notNull(),
    content: text('content').notNull(),
    attachmentsJson: jsonb('attachments_json')
      .$type<Array<{ name: string; mimeType: string; sizeBytes: number }>>()
      .default([])
      .notNull(),
    approvalQueueId: integer('approval_queue_id'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('ai_msg_conv_time_idx').on(t.conversationId, t.createdAt)]
);

export const aiApprovalTokens = pgTable(
  'ai_approval_tokens',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    approvalQueueId: integer('approval_queue_id')
      .references(() => erpAiApprovalQueue.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull(),
    recipientEmail: text('recipient_email').notNull(),
    escalationLevel: integer('escalation_level').default(1).notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('ai_approval_token_hash_uq').on(t.tokenHash),
    index('ai_approval_token_queue_idx').on(t.approvalQueueId),
  ]
);

export const aiModelCatalog = pgTable(
  'ai_model_catalog',
  {
    id: serial('id').primaryKey(),
    provider: text('provider').notNull(), // 'google' | 'openai' | 'anthropic' | 'deepseek' | 'qwen' | 'other'
    modelId: text('model_id').notNull(),
    displayName: text('display_name').notNull(),
    inputPer1MUsd: doublePrecision('input_per_1m_usd').default(0).notNull(),
    outputPer1MUsd: doublePrecision('output_per_1m_usd').default(0).notNull(),
    cachedPer1MUsd: doublePrecision('cached_per_1m_usd').default(0).notNull(),
    contextWindow: integer('context_window').default(128000).notNull(),
    reasoningScore: integer('reasoning_score').default(80).notNull(), // 1-100
    speedScore: integer('speed_score').default(80).notNull(), // 1-100
    supportsTools: boolean('supports_tools').default(true).notNull(),
    supportsStructuredOutput: boolean('supports_structured_output').default(true).notNull(),
    bestForCategoriesJson: jsonb('best_for_categories_json').$type<string[]>().default([]).notNull(),
    pricingSource: text('pricing_source').default('manual').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('ai_model_catalog_provider_model_uq').on(t.provider, t.modelId)]
);

export const aiUsageRecords = pgTable(
  'ai_usage_records',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    agentId: integer('agent_id'),
    employeeName: text('employee_name').default('').notNull(),
    taskName: text('task_name').notNull(),
    taskCategory: text('task_category').default('general').notNull(),
    provider: text('provider').default('unavailable').notNull(),
    modelId: text('model_id').default('unavailable').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    cachedTokens: integer('cached_tokens'),
    costUsd: doublePrecision('cost_usd'),
    latencyMs: integer('latency_ms'),
    retries: integer('retries').default(0).notNull(),
    status: text('status').default('success').notNull(), // 'success' | 'failed'
    qualityRating: doublePrecision('quality_rating'),
    source: text('source').default('upload').notNull(), // 'live' | 'upload'
    uploadedByEmail: text('uploaded_by_email').default('').notNull(),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  },
  (t) => [
    index('ai_usage_company_time_idx').on(t.companyId, t.recordedAt),
    index('ai_usage_model_idx').on(t.provider, t.modelId),
  ]
);

export const aiModelChangeRequests = pgTable(
  'ai_model_change_requests',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    agentId: integer('agent_id')
      .references(() => erpAiAgents.id, { onDelete: 'cascade' })
      .notNull(),
    fromModel: text('from_model').notNull(),
    toModel: text('to_model').notNull(),
    reason: text('reason').default('').notNull(),
    estimatedMonthlySavingsUsd: doublePrecision('estimated_monthly_savings_usd').default(0).notNull(),
    status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'rejected'
    requestedByEmail: text('requested_by_email').notNull(),
    reviewedByEmail: text('reviewed_by_email').default('').notNull(),
    reviewNote: text('review_note').default('').notNull(),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('ai_model_change_company_status_idx').on(t.companyId, t.status)]
);

export const seoProjects = pgTable(
  'seo_projects',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    domain: text('domain').notNull(),
    targetUrl: text('target_url').notNull(),
    department: text('department').default('Marketing').notNull(),
    status: text('status').default('active').notNull(), // 'active' | 'paused'
    lastAuditScore: integer('last_audit_score'),
    lastAuditedAt: timestamp('last_audited_at'),
    notes: text('notes').default('').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('seo_projects_company_idx').on(t.companyId, t.status)]
);

export const seoKeywords = pgTable(
  'seo_keywords',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => seoProjects.id, { onDelete: 'cascade' })
      .notNull(),
    keyword: text('keyword').notNull(),
    intent: text('intent').default('informational').notNull(), // 'informational' | 'commercial' | 'transactional' | 'navigational'
    cluster: text('cluster').default('General').notNull(),
    searchVolume: integer('search_volume'),
    difficulty: integer('difficulty'),
    cpcUsd: doublePrecision('cpc_usd'),
    currentRank: integer('current_rank'),
    previousRank: integer('previous_rank'),
    status: text('status').default('tracking').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('seo_keyword_project_uq').on(t.projectId, t.keyword),
    index('seo_keyword_company_idx').on(t.companyId),
  ]
);

export const seoAudits = pgTable(
  'seo_audits',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    projectId: integer('project_id')
      .references(() => seoProjects.id, { onDelete: 'cascade' })
      .notNull(),
    url: text('url').notNull(),
    httpStatus: integer('http_status'),
    score: integer('score').default(0).notNull(),
    title: text('title').default('').notNull(),
    metaDescription: text('meta_description').default('').notNull(),
    h1Count: integer('h1_count').default(0).notNull(),
    h2Count: integer('h2_count').default(0).notNull(),
    canonicalUrl: text('canonical_url').default('').notNull(),
    robotsOk: boolean('robots_ok').default(false).notNull(),
    sitemapOk: boolean('sitemap_ok').default(false).notNull(),
    internalLinks: integer('internal_links').default(0).notNull(),
    externalLinks: integer('external_links').default(0).notNull(),
    wordCount: integer('word_count').default(0).notNull(),
    readabilityScore: doublePrecision('readability_score').default(0).notNull(),
    issuesJson: jsonb('issues_json')
      .$type<Array<{ severity: 'high' | 'medium' | 'low'; code: string; message: string }>>()
      .default([])
      .notNull(),
    recommendationsJson: jsonb('recommendations_json').$type<string[]>().default([]).notNull(),
    approvalQueueId: integer('approval_queue_id'),
    auditedByEmail: text('audited_by_email').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('seo_audits_project_time_idx').on(t.projectId, t.createdAt)]
);

export const userNavPreferences = pgTable('user_nav_preferences', {
  userId: integer('user_id').primaryKey(),
  hiddenKeysJson: jsonb('hidden_keys_json').$type<string[]>().default([]).notNull(),
  pinnedKeysJson: jsonb('pinned_keys_json').$type<string[]>().default([]).notNull(),
  orderKeysJson: jsonb('order_keys_json').$type<string[]>().default([]).notNull(),
  compactMode: boolean('compact_mode').default(false).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminNavDefaults = pgTable('admin_nav_defaults', {
  configKey: text('config_key').primaryKey(),
  disabledKeysJson: jsonb('disabled_keys_json').$type<string[]>().default([]).notNull(),
  customLabelsJson: jsonb('custom_labels_json').$type<Record<string, string>>().default({}).notNull(),
  orderKeysJson: jsonb('order_keys_json').$type<string[]>().default([]).notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// ATOMIC AFFILIATE FINANCIAL WALLET LEDGER & UNIFIED MONTHLY REPORTING
// ============================================================================

export const affiliateWallets = pgTable('affiliate_wallets', {
  id: serial('id').primaryKey(),
  agencyId: integer('agency_id')
    .references(() => marketingAgencies.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  currency: text('currency').default('USD').notNull(),
  availableUsd: doublePrecision('available_usd').default(0).notNull(),
  pendingHoldUsd: doublePrecision('pending_hold_usd').default(0).notNull(),
  lifetimeEarnedUsd: doublePrecision('lifetime_earned_usd').default(0).notNull(),
  lifetimePaidUsd: doublePrecision('lifetime_paid_usd').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const affiliateWalletLedger = pgTable(
  'affiliate_wallet_ledger',
  {
    id: serial('id').primaryKey(),
    agencyId: integer('agency_id')
      .references(() => marketingAgencies.id, { onDelete: 'cascade' })
      .notNull(),
    entryType: text('entry_type').notNull(), // 'commission_credit' | 'adjustment_credit' | 'payout_hold' | 'payout_release' | 'payout_paid' | 'refund_clawback'
    amountUsd: doublePrecision('amount_usd').notNull(),
    balanceAfterUsd: doublePrecision('balance_after_usd').notNull(),
    holdAfterUsd: doublePrecision('hold_after_usd').notNull(),
    referenceType: text('reference_type').default('manual').notNull(),
    referenceId: text('reference_id').default('').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    note: text('note').default('').notNull(),
    actorEmail: text('actor_email').default('system').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('affiliate_wallet_ledger_agency_time_idx').on(t.agencyId, t.createdAt)]
);

export const companyMonthlyReports = pgTable(
  'company_monthly_reports',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    periodMonth: text('period_month').notNull(), // YYYY-MM
    title: text('title').notNull(),
    summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().default({}).notNull(),
    generatedByEmail: text('generated_by_email').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('company_monthly_reports_comp_period_idx').on(t.companyId, t.periodMonth)]
);

// ============================================================================
// AI WORKFORCE — LEAD SHEETS & STRUCTURED DATA COLLECTION WORKSPACE
// ============================================================================

export const aiWorkSheets = pgTable(
  'ai_work_sheets',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    assignedAgentId: integer('assigned_agent_id').references(() => erpAiAgents.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    sheetType: text('sheet_type').default('leads').notNull(), // 'leads' | 'outreach' | 'competitors' | 'vendors' | 'content' | 'custom'
    description: text('description').default('').notNull(),
    columnsJson: jsonb('columns_json')
      .$type<Array<{ key: string; label: string; type?: string }>>()
      .default([])
      .notNull(),
    createdByEmail: text('created_by_email').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('ai_work_sheets_company_idx').on(t.companyId, t.updatedAt)]
);

export const aiWorkSheetRows = pgTable(
  'ai_work_sheet_rows',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => erpCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    sheetId: integer('sheet_id')
      .references(() => aiWorkSheets.id, { onDelete: 'cascade' })
      .notNull(),
    dataJson: jsonb('data_json').$type<Record<string, string>>().default({}).notNull(),
    status: text('status').default('new').notNull(), // 'new' | 'qualified' | 'contacted' | 'verified' | 'archived'
    source: text('source').default('manual').notNull(), // 'manual' | 'ai_collected' | 'csv_import'
    sourceUrl: text('source_url').default('').notNull(),
    collectedByAgentName: text('collected_by_agent_name').default('').notNull(),
    confidence: text('confidence').default('extracted').notNull(), // 'verified_source' | 'extracted' | 'needs_verification'
    notes: text('notes').default('').notNull(),
    createdByEmail: text('created_by_email').default('').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('ai_work_sheet_rows_sheet_idx').on(t.sheetId, t.createdAt),
    index('ai_work_sheet_rows_company_idx').on(t.companyId, t.status),
  ]
);

// ============================================================================
// SUBSCRIBER AFFILIATE PROGRAM (MEMBER-LEVEL COMMISSIONS, WALLET & PAYOUTS)
// ============================================================================

export const affiliateProgramConfig = pgTable('affiliate_program_config', {
  id: integer('id').primaryKey(), // singleton row id = 1
  isEnabled: boolean('is_enabled').default(true).notNull(),
  commissionPctPro: doublePrecision('commission_pct_pro').default(20).notNull(),
  commissionPctVip: doublePrecision('commission_pct_vip').default(25).notNull(),
  recurringEnabled: boolean('recurring_enabled').default(true).notNull(),
  refereeBonusDays: integer('referee_bonus_days').default(7).notNull(),
  referrerBonusDays: integer('referrer_bonus_days').default(14).notNull(),
  minPayoutUsd: doublePrecision('min_payout_usd').default(25).notNull(),
  holdDays: integer('hold_days').default(0).notNull(),
  attributionDays: integer('attribution_days').default(30).notNull(),
  autoApproveCommissions: boolean('auto_approve_commissions').default(false).notNull(),
  allowWalletToSubscription: boolean('allow_wallet_to_subscription').default(true).notNull(),
  tierRulesJson: jsonb('tier_rules_json')
    .$type<Array<{ paidCount: number; freeDays: number; label: string }>>()
    .default([
      { paidCount: 3, freeDays: 15, label: 'Starter (3 paid referrals)' },
      { paidCount: 5, freeDays: 30, label: 'Growth (5 paid referrals)' },
      { paidCount: 10, freeDays: 60, label: 'Ambassador (10 paid referrals)' },
    ])
    .notNull(),
  updatedByEmail: text('updated_by_email').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const subscriberAffiliateWallets = pgTable('subscriber_affiliate_wallets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  currency: text('currency').default('USD').notNull(),
  pendingCommissionUsd: doublePrecision('pending_commission_usd').default(0).notNull(),
  availableUsd: doublePrecision('available_usd').default(0).notNull(),
  reservedHoldUsd: doublePrecision('reserved_hold_usd').default(0).notNull(),
  totalSalesUsd: doublePrecision('total_sales_usd').default(0).notNull(),
  lifetimeEarnedUsd: doublePrecision('lifetime_earned_usd').default(0).notNull(),
  lifetimePaidUsd: doublePrecision('lifetime_paid_usd').default(0).notNull(),
  lifetimeAppliedToSubUsd: doublePrecision('lifetime_applied_to_sub_usd').default(0).notNull(),
  linkClicks: integer('link_clicks').default(0).notNull(),
  paidConversionsCount: integer('paid_conversions_count').default(0).notNull(),
  payoutMethod: text('payout_method').default('usdc').notNull(),
  payoutAddress: text('payout_address').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const subscriberAffiliateLedger = pgTable(
  'subscriber_affiliate_ledger',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    entryType: text('entry_type').notNull(), // 'commission_pending' | 'commission_approved' | 'commission_rejected' | 'payout_hold' | 'payout_release' | 'payout_paid' | 'subscription_credit' | 'admin_adjustment' | 'reward_days'
    amountUsd: doublePrecision('amount_usd').notNull(),
    pendingAfterUsd: doublePrecision('pending_after_usd').default(0).notNull(),
    availableAfterUsd: doublePrecision('available_after_usd').default(0).notNull(),
    reservedAfterUsd: doublePrecision('reserved_after_usd').default(0).notNull(),
    referenceType: text('reference_type').default('manual').notNull(),
    referenceId: text('reference_id').default('').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    status: text('status').default('posted').notNull(), // 'pending' | 'approved' | 'rejected' | 'posted'
    note: text('note').default('').notNull(),
    actorEmail: text('actor_email').default('system').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('sub_aff_ledger_user_time_idx').on(t.userId, t.createdAt),
    index('sub_aff_ledger_status_idx').on(t.entryType, t.status, t.createdAt),
  ]
);

export const subscriberAffiliatePayouts = pgTable(
  'subscriber_affiliate_payouts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    amountUsd: doublePrecision('amount_usd').notNull(),
    payoutMethod: text('payout_method').notNull(), // 'usdc' | 'bank' | 'wise' | 'bkash' | 'nagad'
    payoutAddress: text('payout_address').notNull(),
    note: text('note').default('').notNull(),
    status: text('status').default('pending').notNull(), // 'pending' | 'under_review' | 'approved' | 'rejected' | 'paid'
    txReference: text('tx_reference').default('').notNull(),
    adminNote: text('admin_note').default('').notNull(),
    processedByEmail: text('processed_by_email').default('').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('sub_aff_payouts_user_time_idx').on(t.userId, t.createdAt),
    index('sub_aff_payouts_status_idx').on(t.status, t.createdAt),
  ]
);

