export type TelegramSubTab =
  | 'tg_overview'
  | 'tg_destinations'
  | 'tg_notifications'
  | 'tg_coins'
  | 'tg_approvals'
  | 'tg_composer'
  | 'tg_scheduled'
  | 'tg_templates'
  | 'tg_history'
  | 'tg_bot'
  | 'tg_rules';

export type TelegramMessageStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'QUEUED'
  | 'SENDING'
  | 'SENT'
  | 'FAILED'
  | 'REJECTED'
  | 'CANCELLED';

export type TelegramDestinationType = 'group' | 'supergroup' | 'channel';

export type TelegramParseMode = 'HTML' | 'MarkdownV2' | 'PLAIN';

export type TelegramCategory =
  | 'new_signal'
  | 'tp_hit'
  | 'sl_hit'
  | 'trade_lifecycle'
  | 'coin_update'
  | 'breaking_news'
  | 'exchange_announcement'
  | 'macro_announcement'
  | 'listing_delisting'
  | 'tge_airdrop'
  | 'project_announcement'
  | 'product_update'
  | 'educational'
  | 'market_commentary'
  | 'ai_summary'
  | 'system_status'
  | 'maintenance'
  | 'subscription';

export type TelegramEventType =
  | 'NEW_SIGNAL'
  | 'TP1_HIT'
  | 'TP2_HIT'
  | 'TP3_HIT'
  | 'SL_PRICE_TOUCHED'
  | 'SL_ORDER_SUBMITTED'
  | 'SL_ORDER_EXECUTED'
  | 'SL_CONFIRMED'
  | 'TRADE_CLOSED_MANUAL'
  | 'TRADE_CANCELLED'
  | 'TRADE_EXPIRED'
  | 'BREAK_EVEN_REACHED'
  | 'PARTIAL_PROFIT_BOOKED'
  | 'TRAILING_STOP_ACTIVATED'
  | 'ENTRY_ORDER_FILLED'
  | 'ENTRY_ORDER_CANCELLED'
  | 'PLAN_INVALIDATED'
  | 'NEWS_DETECTED'
  | 'MACRO_CATALYST'
  | 'SYSTEM_STATUS';

export type TelegramPermissionKey =
  | 'view_dashboard'
  | 'manage_destinations'
  | 'manage_bot_config'
  | 'manage_coin_rules'
  | 'manage_automation_rules'
  | 'create_drafts'
  | 'approve_news'
  | 'approve_announcements'
  | 'publish_manual'
  | 'manage_scheduled'
  | 'view_delivery_logs'
  | 'pause_automation';

export const TELEGRAM_PERMISSION_LIST: Array<{
  key: TelegramPermissionKey;
  label: string;
  description: string;
}> = [
  { key: 'view_dashboard', label: 'View Telegram Dashboard', description: 'Access overview KPIs and recent activity.' },
  { key: 'manage_destinations', label: 'Manage Destinations', description: 'Add, edit, test, and remove groups/channels.' },
  { key: 'manage_bot_config', label: 'Manage Bot Configuration', description: 'Configure bot token, owner mode, and safety settings.' },
  { key: 'manage_coin_rules', label: 'Manage Coin Publishing', description: 'Control per-coin publishing permissions and thresholds.' },
  { key: 'manage_automation_rules', label: 'Manage Automation Rules', description: 'Create, edit, and toggle IF/AND/OR rules and templates.' },
  { key: 'create_drafts', label: 'Create Drafts', description: 'Compose drafts and submit items into approval queue.' },
  { key: 'approve_news', label: 'Approve News', description: 'Approve, edit, or reject news & AI research summaries.' },
  { key: 'approve_announcements', label: 'Approve Announcements', description: 'Approve product, exchange, and community announcements.' },
  { key: 'publish_manual', label: 'Publish Manual Messages', description: 'Immediately publish approved manual messages.' },
  { key: 'manage_scheduled', label: 'Manage Scheduled Messages', description: 'Create, pause, edit, or cancel scheduled publications.' },
  { key: 'view_delivery_logs', label: 'View Delivery Logs', description: 'Inspect queue, delivery logs, and audit history.' },
  { key: 'pause_automation', label: 'Pause All Automation', description: 'Toggle master switch and trigger emergency stop.' },
];

export const TELEGRAM_CATEGORIES: Array<{
  key: TelegramCategory;
  label: string;
  discretionary: boolean;
}> = [
  { key: 'new_signal', label: 'New Trade Signal', discretionary: false },
  { key: 'tp_hit', label: 'TP1 / TP2 / TP3 Hit', discretionary: false },
  { key: 'sl_hit', label: 'Stop-Loss Event', discretionary: false },
  { key: 'trade_lifecycle', label: 'Trade Lifecycle (Close/BE/Trail)', discretionary: false },
  { key: 'coin_update', label: 'Coin / Market Alert', discretionary: false },
  { key: 'system_status', label: 'System Status Alert', discretionary: false },
  { key: 'breaking_news', label: 'Breaking News', discretionary: true },
  { key: 'exchange_announcement', label: 'Exchange Announcement', discretionary: true },
  { key: 'macro_announcement', label: 'Macro / FOMC / CPI', discretionary: true },
  { key: 'listing_delisting', label: 'Listing / Delisting', discretionary: true },
  { key: 'tge_airdrop', label: 'TGE / Airdrop', discretionary: true },
  { key: 'project_announcement', label: 'Project Announcement', discretionary: true },
  { key: 'product_update', label: 'Product Update', discretionary: true },
  { key: 'educational', label: 'Educational Content', discretionary: true },
  { key: 'market_commentary', label: 'Market Commentary', discretionary: true },
  { key: 'ai_summary', label: 'AI Research Summary', discretionary: true },
  { key: 'maintenance', label: 'Maintenance Notice', discretionary: true },
  { key: 'subscription', label: 'Subscription Notice', discretionary: true },
];

export const DISCRETIONARY_CATEGORIES = new Set<TelegramCategory>(
  TELEGRAM_CATEGORIES.filter((c) => c.discretionary).map((c) => c.key)
);

export const TELEGRAM_TEMPLATE_VARIABLES = [
  'coin',
  'pair',
  'exchange',
  'market_type',
  'direction',
  'entry_price',
  'current_price',
  'exit_price',
  'stop_loss',
  'tp1',
  'tp2',
  'tp3',
  'risk_reward',
  'timeframe',
  'confidence',
  'signal_id',
  'event_time',
  'status_label',
  'headline',
  'summary',
  'source_name',
  'source_url',
  'asset_list',
  'title',
  'message',
] as const;

export const TELEGRAM_SUBTAB_META: Array<{
  id: TelegramSubTab;
  label: string;
  shortLabel: string;
}> = [
  { id: 'tg_overview', label: 'Overview Dashboard', shortLabel: 'Overview' },
  { id: 'tg_destinations', label: 'Group & Channel Management', shortLabel: 'Groups & Channels' },
  { id: 'tg_notifications', label: 'Automated Trading Notifications', shortLabel: 'Trading Alerts' },
  { id: 'tg_coins', label: 'Coin Publishing Controls', shortLabel: 'Coin Controls' },
  { id: 'tg_approvals', label: 'News & Announcement Approval', shortLabel: 'Approval Queue' },
  { id: 'tg_composer', label: 'Message Composer', shortLabel: 'Composer' },
  { id: 'tg_scheduled', label: 'Scheduled Messages', shortLabel: 'Scheduled' },
  { id: 'tg_templates', label: 'Message Templates', shortLabel: 'Templates' },
  { id: 'tg_history', label: 'Publishing History', shortLabel: 'History & Logs' },
  { id: 'tg_bot', label: 'Bot Configuration & Permissions', shortLabel: 'Bot & Access' },
  { id: 'tg_rules', label: 'Automation Rules & Settings', shortLabel: 'Rules & Settings' },
];

export interface TelegramBotConfigDto {
  tokenConfigured: boolean;
  tokenHint: string;
  tokenSource: 'database' | 'env' | 'none';
  botId: string;
  botUsername: string;
  botFirstName: string;
  connectionStatus: 'connected' | 'disconnected' | 'error' | 'unconfigured';
  lastVerifiedAt: string | null;
  lastError: string;
  defaultParseMode: TelegramParseMode;
  defaultTimezone: string;
  rateLimitPerMinute: number;
  singleOwnerApprovalMode: boolean;
  ownerEmail: string;
  updatedByEmail: string;
  updatedAt: string | null;
}

export interface TelegramAutomationSettingsDto {
  automationEnabled: boolean;
  emergencyStop: boolean;
  autoPublishVerifiedTradeEvents: boolean;
  requireApprovalForNews: boolean;
  requireApprovalForAnnouncements: boolean;
  requireApprovalForAiContent: boolean;
  eventEnabledMap: Record<string, boolean>;
  defaultCooldownMin: number;
  defaultDedupWindowMin: number;
  maxRetryAttempts: number;
  retryBaseBackoffSec: number;
  serverTimezone: string;
  displayTimezone: string;
  updatedByEmail: string;
  updatedAt: string | null;
}

export interface TelegramDestinationDto {
  id: number;
  name: string;
  chatId: string;
  destinationType: TelegramDestinationType;
  enabled: boolean;
  botPermissionStatus: string;
  connectionHealth: string;
  allowedCategories: string[];
  approvalRequiredCategories: string[];
  coinPolicyMode: 'inherit' | 'allowlist' | 'denylist';
  allowedCoins: string[];
  blockedCoins: string[];
  notes: string;
  lastSuccessAt: string | null;
  lastError: string;
  createdAt: string;
  updatedAt: string;
}

export interface TelegramCoinRuleDto {
  id: number;
  symbol: string;
  enabled: boolean;
  newSignalEnabled: boolean;
  tpEnabled: boolean;
  slEnabled: boolean;
  marketUpdateEnabled: boolean;
  aiCommentaryEnabled: boolean;
  allowedDestinationIds: number[];
  minSignalQuality: number;
  dedupWindowMin: number;
  cooldownMin: number;
  allowedPairs: string[];
  allowedExchanges: string[];
  updatedByEmail: string;
  updatedAt: string;
}

export interface TelegramEventRuleCondition {
  field: string;
  op: 'eq' | 'neq' | 'in' | 'gte' | 'lte' | 'contains';
  value: string;
}

export interface TelegramEventRuleDto {
  id: number;
  name: string;
  description: string;
  enabled: boolean;
  priority: number;
  eventType: TelegramEventType;
  conditionLogic: 'ALL' | 'ANY';
  conditions: TelegramEventRuleCondition[];
  actionType: 'publish_template' | 'create_approval_draft';
  templateKey: string;
  destinationIds: number[];
  coinFilterMode: 'all' | 'include' | 'exclude';
  coinFilters: string[];
  cooldownMin: number;
  executionCount: number;
  lastTriggeredAt: string | null;
  updatedByEmail: string;
  updatedAt: string;
}

export interface TelegramTemplateDto {
  id: number;
  templateKey: string;
  name: string;
  category: TelegramCategory;
  parseMode: TelegramParseMode;
  body: string;
  requiredVars: string[];
  isSystem: boolean;
  enabled: boolean;
  version: number;
  updatedByEmail: string;
  updatedAt: string;
}

export interface TelegramInlineButton {
  text: string;
  url: string;
}

export interface TelegramDraftDto {
  id: number;
  title: string;
  category: TelegramCategory;
  content: string;
  parseMode: TelegramParseMode;
  inlineLinks: Array<{ label: string; url: string }>;
  buttons: TelegramInlineButton[];
  mediaUrl: string;
  mediaType: 'none' | 'photo' | 'document';
  destinationIds: number[];
  sourceName: string;
  sourceUrl: string;
  sourcePublishedAt: string | null;
  detectedAt: string | null;
  relevantAssets: string[];
  aiSummary: string;
  verificationStatus: string;
  contentHash: string;
  status: TelegramMessageStatus;
  requiresFreshApproval: boolean;
  triggerSource: string;
  createdByEmail: string;
  approvedByEmail: string;
  approvedAt: string | null;
  rejectedByEmail: string;
  rejectedReason: string;
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TelegramApprovalRequestDto {
  id: number;
  draftId: number;
  headline: string;
  category: TelegramCategory;
  sourceName: string;
  sourceUrl: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SAVED_LATER' | 'SUPERSEDED';
  proposedDestinationIds: number[];
  proposedPublishAt: string | null;
  requestedBy: string;
  decisionByEmail: string;
  decisionNote: string;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  draft: TelegramDraftDto | null;
}

export interface TelegramScheduledMessageDto {
  id: number;
  draftId: number | null;
  title: string;
  category: TelegramCategory;
  content: string;
  parseMode: TelegramParseMode;
  destinationIds: number[];
  mediaUrl: string;
  mediaType: 'none' | 'photo' | 'document';
  buttons: TelegramInlineButton[];
  scheduledAtUtc: string;
  displayTimezone: string;
  repeatRule: 'none' | 'daily' | 'weekly' | 'monthly';
  status: 'SCHEDULED' | 'PAUSED' | 'SENT' | 'CANCELLED' | 'FAILED';
  lastRunAt: string | null;
  nextRunAt: string | null;
  idempotencyKey: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface TelegramDeliveryLogDto {
  id: number;
  queueId: number | null;
  idempotencyKey: string;
  destinationId: number | null;
  destinationName: string;
  chatId: string;
  symbol: string;
  eventType: string;
  category: string;
  messageType: string;
  status: string;
  httpStatus: number | null;
  telegramMessageId: string;
  latencyMs: number | null;
  triggerSource: string;
  actorEmail: string;
  errorMessage: string;
  sourceEventRef: string;
  createdAt: string;
}

export interface TelegramAuditEntryDto {
  id: number;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  symbol: string;
  destinationId: number | null;
  status: string;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface TelegramPublishPermissionDto {
  id: number;
  subjectType: 'role' | 'user';
  subjectKey: string;
  permissions: Record<TelegramPermissionKey, boolean>;
  updatedByEmail: string;
  updatedAt: string;
}

export interface TelegramQueueItemDto {
  id: number;
  idempotencyKey: string;
  sourceEventType: string;
  sourceEventRef: string;
  destinationId: number | null;
  chatIdSnapshot: string;
  symbol: string;
  category: string;
  status: TelegramMessageStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string;
  telegramMessageId: string;
  triggerSource: string;
  actorEmail: string;
  sentAt: string | null;
  createdAt: string;
}

export interface TelegramOverviewDto {
  botConfig: TelegramBotConfigDto;
  automationSettings: TelegramAutomationSettingsDto;
  stats: {
    connectedGroups: number;
    connectedChannels: number;
    totalDestinations: number;
    sentToday: number;
    pendingApprovals: number;
    scheduledMessages: number;
    successfulDeliveries: number;
    failedDeliveries: number;
    queuedMessages: number;
    activeRules: number;
    disabledRules: number;
  };
  recentActivity: TelegramDeliveryLogDto[];
  recentAudit: TelegramAuditEntryDto[];
  myPermissions: Record<TelegramPermissionKey, boolean>;
  isOwner: boolean;
}
