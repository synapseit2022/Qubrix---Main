export type ConfidenceLevel = 'High' | 'Medium' | 'Low' | 'Insufficient Evidence';
export type DataCompleteness = 'FULL' | 'PARTIAL' | 'LIMITED' | 'INSUFFICIENT DATA';

export type ExtendedWalletClassification =
  | 'Smart Money Wallet'
  | 'Whale Wallet'
  | 'Early Buyer Wallet'
  | 'Profitable Trader Wallet'
  | 'High-Activity Wallet'
  | 'Dormant Wallet'
  | 'Newly Discovered Wallet'
  | 'High-Risk Wallet'
  | 'Insufficient Evidence Wallet';

export type MonitorEventType =
  | 'NEW_TOKEN_BUY'
  | 'REPEAT_ACCUMULATION'
  | 'LARGE_PURCHASE'
  | 'PARTIAL_SALE'
  | 'FULL_EXIT'
  | 'LARGE_TRANSFER'
  | 'EXCHANGE_DEPOSIT'
  | 'EXCHANGE_WITHDRAWAL'
  | 'NEW_WALLET_LINK'
  | 'MULTI_WALLET_CONFLUENCE'
  | 'EARLY_ENTRY_BREAKOUT'
  | 'DORMANT_WALLET_ACTIVATION';

export const ALL_MONITOR_EVENT_TYPES: Array<{ id: MonitorEventType; label: string; group: string }> = [
  { id: 'NEW_TOKEN_BUY', label: 'New Token Buy', group: 'Accumulation' },
  { id: 'REPEAT_ACCUMULATION', label: 'Repeat Accumulation', group: 'Accumulation' },
  { id: 'LARGE_PURCHASE', label: 'Large Purchase', group: 'Accumulation' },
  { id: 'MULTI_WALLET_CONFLUENCE', label: 'Multi-Wallet Confluence', group: 'Accumulation' },
  { id: 'EARLY_ENTRY_BREAKOUT', label: 'Early Entry Breakout', group: 'Performance' },
  { id: 'PARTIAL_SALE', label: 'Partial Sale', group: 'Exits' },
  { id: 'FULL_EXIT', label: 'Full Exit', group: 'Exits' },
  { id: 'LARGE_TRANSFER', label: 'Large Transfer', group: 'Transfers' },
  { id: 'EXCHANGE_DEPOSIT', label: 'Exchange Deposit (Unconfirmed Sale)', group: 'Exchange Flow' },
  { id: 'EXCHANGE_WITHDRAWAL', label: 'Exchange Withdrawal', group: 'Exchange Flow' },
  { id: 'NEW_WALLET_LINK', label: 'New Linked Wallet', group: 'Relationships' },
  { id: 'DORMANT_WALLET_ACTIVATION', label: 'Dormant Wallet Activation', group: 'Activity' },
];

export type GraphEdgeType =
  | 'direct_transfer'
  | 'shared_funding'
  | 'co_accumulation'
  | 'similar_timing'
  | 'common_exchange_dest';

export type ResearchReportType =
  | 'individual_wallet'
  | 'smart_money_performance'
  | 'early_buyer_discovery'
  | 'multi_wallet_accumulation'
  | 'whale_intelligence'
  | 'exchange_flow'
  | 'relationship_analysis'
  | 'daily_summary'
  | 'weekly_summary'
  | 'monthly_summary';

export interface ScoringConfigDto {
  weightRepeatEarlyEntries: number;
  weightEarlyEntryTiming: number;
  weightRealizedProfit: number;
  weightRiskAdjusted: number;
  weightConsistency: number;
  weightDataTransparency: number;
  minGainThresholdPct: number;
  minLiquidityUsd: number;
  minVolumeUsd: number;
  minBuyUsd: number;
  minTokensForHighScore: number;
  minTradesForHighConfidence: number;
  defaultAlertThresholdUsd: number;
  whaleAlertThresholdUsd: number;
  updatedByEmail: string;
  updatedAt: string;
}

export interface WalletTokenPositionDto {
  tokenSymbol: string;
  chain: string;
  tokenContract: string | null;
  exchange: string;
  status: 'open' | 'partial' | 'closed' | string;
  totalAcquiredTokens: number;
  totalDisposedTokens: number;
  remainingTokens: number;
  totalCostBasisUsd: number;
  remainingCostBasisUsd: number;
  totalProceedsUsd: number;
  avgEntryPriceUsd: number;
  avgExitPriceUsd: number;
  currentPriceUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  estimatedTotalPnlUsd: number;
  roiPct: number;
  maxFavorableExcursionPct: number;
  maxAdverseExcursionPct: number;
  holdingDurationHours: number;
  buyCount: number;
  sellCount: number;
  transferCount: number;
  wasEarlyEntry: boolean;
  dataStatus: 'VERIFIED' | 'PARTIAL' | 'INSUFFICIENT DATA' | string;
  accountingMethod: string;
  firstAcquiredAt: string;
  lastActivityAt: string;
}

export interface WalletReputationDto {
  walletAddress: string;
  chain: string;
  intelligenceScore: number;
  confidenceLevel: ConfidenceLevel;
  primaryClassification: ExtendedWalletClassification | string;
  classifications: string[];
  scoreRepeatEarly: number;
  scoreEarlyTiming: number;
  scoreRealizedProfit: number;
  scoreRiskAdjusted: number;
  scoreConsistency: number;
  scoreTransparency: number;
  evaluatedTokensCount: number;
  evaluatedTradesCount: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  winRatePct: number;
  scoreRationale: string;
  dataCompleteness: DataCompleteness;
  evaluatedAt: string;
}

export interface ProfitableHunterWalletRow {
  walletAddress: string;
  chain: string;
  primaryClassification: string;
  classifications: string[];
  intelligenceScore: number;
  confidenceLevel: ConfidenceLevel;
  dataCompleteness: DataCompleteness;
  estimatedPortfolioUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  estimatedTotalPnlUsd: number;
  winRatePct: number;
  earlyEntryTokens: string[];
  earlyEntryCount: number;
  repeatWinnerTokens: string[];
  tokensEvaluated: number;
  totalTrades: number;
  totalBuyUsd: number;
  isMonitored: boolean;
  explorerUrl: string;
  lastActiveAt: string;
  scoreBreakdown: {
    repeatEarly: number;
    earlyTiming: number;
    realizedProfit: number;
    riskAdjusted: number;
    consistency: number;
    transparency: number;
  };
  rationale: string;
}

export interface ProfitableHunterResponse {
  windowLabel: string;
  dateFrom: string;
  dateTo: string;
  exchangeFilter: string;
  config: ScoringConfigDto;
  stats: {
    totalCandidates: number;
    highConfidenceCount: number;
    repeatEarlyBuyers: number;
    monitoredCount: number;
    tokensMatched: number;
    avgIntelligenceScore: number;
    totalRealizedPnlUsd: number;
    totalUnrealizedPnlUsd: number;
  };
  wallets: ProfitableHunterWalletRow[];
  repeatBuyerMatrix: Array<{
    walletAddress: string;
    chain: string;
    tokens: Array<{ symbol: string; exchange: string; buyUsd: number; gainPct: number; early: boolean }>;
    tokenCount: number;
    totalBuyUsd: number;
    avgGainPct: number;
  }>;
  coverageNote: string;
}

export interface FullWalletProfileResponse {
  wallet: {
    address: string;
    chain: string;
    primaryClassification: string;
    classifications: string[];
    intelligenceScore: number;
    confidenceLevel: ConfidenceLevel;
    dataCompleteness: DataCompleteness;
    estimatedPortfolioUsd: number;
    totalBuyVolumeUsd: number;
    totalSellVolumeUsd: number;
    netAccumulatedUsd: number;
    tokenConcentrationPct: number;
    tradeCount: number;
    tokensSeenCount: number;
    repeatTokenWins: number;
    walletAgeDays: number;
    isMonitored: boolean;
    isExchangeWallet: boolean;
    exchangeTag: string | null;
    notes: string;
    explorerUrl: string;
    firstSeenAt: string;
    lastActiveAt: string;
    lastMonitoredAt: string | null;
    winRatePct: number;
    realizedPnlUsd: number;
    unrealizedPnlUsd: number;
    earlyEntryRatePct: number;
    avgHoldingHours: number;
    whaleActivityScore: number;
  };
  reputation: WalletReputationDto | null;
  positions: WalletTokenPositionDto[];
  earlyEntries: Array<{
    tokenSymbol: string;
    exchange: string;
    windowDays: number;
    entryPriceUsd: number;
    observedPeakPriceUsd: number;
    currentPriceUsd: number;
    entryBuyUsd: number;
    subsequentGainPct: number;
    realizedPnlUsd: number;
    holdingBehavior: string;
    timingScore: number;
    dataStatus: string;
    firstEntryAt: string;
  }>;
  recentEvents: WalletMonitoringEventDto[];
  relationships: WalletGraphEdgeDto[];
  timeline: Array<{
    id: string;
    timestamp: string;
    kind: 'buy' | 'sell' | 'transfer' | 'exchange_flow' | 'discovery' | 'alert';
    tokenSymbol: string;
    title: string;
    detail: string;
    usdValue: number;
    explorerUrl?: string | null;
  }>;
  tradeHistory: Array<{
    id: number;
    txHash: string;
    txType: string;
    tokenSymbol: string;
    tokenAmount: number;
    pricePerTokenUsd: number;
    usdValue: number;
    isEarlyEntry: boolean;
    isPeakExit: boolean;
    exchangeTag: string | null;
    counterpartyAddress: string | null;
    explorerTxUrl: string;
    blockTimestamp: string;
    source: string;
  }>;
  coinProfitSummary: Array<{
    tokenSymbol: string;
    exchange: string;
    status: string;
    firstBuyDate: string;
    lastActivityDate: string;
    avgBuyPriceUsd: number;
    avgSellPriceUsd: number;
    currentPriceUsd: number;
    totalBuyUsd: number;
    totalSellUsd: number;
    realizedPnlUsd: number;
    unrealizedPnlUsd: number;
    totalPnlUsd: number;
    roiPct: number;
    holdingHours: number;
    buyCount: number;
    sellCount: number;
    wasEarlyEntry: boolean;
    dataStatus: string;
  }>;
  sourcesUsed: string[];
  limitations: string[];
  generatedAt: string;
}

export type SmartWalletModuleId =
  | 'discovery'
  | 'whales'
  | 'radar'
  | 'monitor'
  | 'performance'
  | 'gainers_dex'
  | 'hunter'
  | 'profiles'
  | 'graph'
  | 'live_monitor'
  | 'notifications'
  | 'research_reports'
  | 'next_gainers';

export interface NextHigherGainerPredictionItem {
  tokenSymbol: string;
  tokenName: string;
  chain: string;
  exchange: 'binance' | 'bybit' | 'both' | string;
  contractAddress: string | null;
  currentPriceUsd: number;
  change24hPct: number;
  volume24hUsd: number;
  liquidityUsd: number;
  trackedWalletsHolding: number;
  smartWalletsCount: number;
  whaleWalletsCount: number;
  earlyBuyersCount: number;
  repeatBuyersCount: number;
  netFlow24hUsd: number;
  accumulationTrend: string;
  intelligenceStatus: string;
  convictionScore: number;
  riskLevel: 'Low' | 'Moderate' | 'Elevated' | 'High';
  projectedUpside1dLowPct: number;
  projectedUpside1dHighPct: number;
  projectedUpside3dLowPct: number;
  projectedUpside3dHighPct: number;
  projectedUpside7dLowPct: number;
  projectedUpside7dHighPct: number;
  projectedPrice7dMidUsd: number;
  keyDrivers: string[];
  riskNotes: string[];
  updatedAt: string;
}

export interface NextHigherGainersResponse {
  horizon: '1d' | '3d' | '7d';
  exchangeFilter: string;
  generatedAt: string;
  totalEvaluated: number;
  highConvictionCount: number;
  strongAccumulationCount: number;
  predictions: NextHigherGainerPredictionItem[];
  methodologyNote: string;
  disclaimer: string;
}

export interface PaginatedWalletTransactionsResponse {
  walletAddress: string;
  chain: string;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  items: Array<{
    id: number;
    txHash: string;
    chain: string;
    tokenSymbol: string;
    txType: string;
    tokenAmount: number;
    usdValue: number;
    pricePerTokenUsd: number;
    isEarlyEntry: boolean;
    isPeakExit: boolean;
    exchangeTag: string | null;
    counterpartyAddress: string | null;
    explorerTxUrl: string;
    blockTimestamp: string;
    source: string;
  }>;
}

export interface WalletGraphNodeDto {
  id: string;
  address: string;
  chain: string;
  nodeType: 'main' | 'related' | 'exchange' | 'new' | 'high_value' | 'unknown';
  label: string;
  intelligenceScore: number;
  estimatedValueUsd: number;
  confidenceLevel: ConfidenceLevel;
  degree: number;
  isMonitored: boolean;
  explorerUrl: string;
}

export interface WalletGraphEdgeDto {
  id: string;
  sourceWallet: string;
  targetWallet: string;
  chain: string;
  tokenSymbol: string;
  edgeType: GraphEdgeType | string;
  interactionCount: number;
  totalUsdMoved: number;
  confidenceScore: number;
  confidenceLabel: 'High' | 'Medium' | 'Low' | string;
  evidenceNote: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface WalletRelationshipGraphResponse {
  centerWallet: string | null;
  nodes: WalletGraphNodeDto[];
  edges: WalletGraphEdgeDto[];
  summary: {
    totalNodes: number;
    totalEdges: number;
    directTransfers: number;
    coAccumulations: number;
    exchangeLinks: number;
  };
  disclaimer: string;
}

export interface WalletMonitoringEventDto {
  id: number;
  eventKey: string;
  eventType: MonitorEventType | string;
  severity: 'critical' | 'high' | 'medium' | 'info' | string;
  chain: string;
  walletAddress: string;
  walletCategory: string;
  tokenSymbol: string;
  exchangeTag: string | null;
  counterpartyAddress: string | null;
  amountTokens: number;
  usdValue: number;
  intelligenceScore: number;
  confidenceLevel: ConfidenceLevel | string;
  title: string;
  summary: string;
  interpretationNote: string;
  txHash: string | null;
  explorerUrl: string | null;
  detectedAt: string;
}

export interface NotificationConnectionDto {
  id: number;
  channelType: 'discord' | 'telegram' | 'email';
  name: string;
  secretPreview: string;
  targetMeta: Record<string, unknown>;
  isEnabled: boolean;
  isVerified: boolean;
  lastTestedAt: string | null;
  lastError: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRuleDto {
  id: number;
  connectionId: number;
  connectionName: string;
  channelType: 'discord' | 'telegram' | 'email';
  walletAddress: string | null;
  chain: string | null;
  events: string[];
  minUsdValue: number;
  minIntelScore: number;
  frequency: 'instant' | 'daily_digest';
  isEnabled: boolean;
  createdAt: string;
}

export interface NotificationDeliveryDto {
  id: number;
  connectionId: number;
  eventId: number | null;
  eventType: string;
  walletAddress: string | null;
  tokenSymbol: string | null;
  channelType: string;
  status: 'sent' | 'failed' | 'pending' | 'skipped' | string;
  attemptCount: number;
  summary: string;
  errorMessage: string;
  deliveredAt: string | null;
  createdAt: string;
}

export interface WalletResearchReportDto {
  id: number;
  reportType: ResearchReportType | string;
  title: string;
  walletAddress: string | null;
  chain: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  format: string;
  coverageStatus: string;
  summary: Record<string, unknown>;
  payload?: Record<string, unknown>;
  createdAt: string;
}
