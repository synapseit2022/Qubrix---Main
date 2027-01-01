export type ExchangeFilter = 'all' | 'binance' | 'bybit' | 'both';
export type DiscoveryWindowDays = 1 | 3 | 7 | 30 | 90;

export type WalletCategory =
  | 'Whale Wallet'
  | 'Smart Money Wallet'
  | 'Early Buyer Wallet'
  | 'Profitable Trader Wallet'
  | 'High-Activity Wallet'
  | 'Dormant Wallet';

export type AccumulationTrend =
  | 'Strong increase'
  | 'Increasing'
  | 'Stable'
  | 'Distributing';

export type IntelligenceStatus =
  | 'High priority'
  | 'High interest'
  | 'Monitoring';

export interface SmartWalletTokenItem {
  symbol: string;
  name: string;
  cmcId: number | null;
  cmcSlug: string | null;
  cmcRank: number | null;
  chain: string;
  contractAddress: string | null;
  dexPairAddress: string | null;
  dexId: string | null;
  listedExchanges: string[];
  isBinanceListed: boolean;
  isBybitListed: boolean;
  exchange: 'binance' | 'bybit' | 'both';
  priceUsd: number;
  marketCapUsd: number;
  volume24hUsd: number;
  liquidityUsd: number;
  changePct: number;
  change24hPct: number;
  gainDriverSummary: string;
  walletsDiscovered: number;
  earlyBuyersCount: number;
  profitableSellersCount: number;
  smartWalletsHolding: number;
  explorerTokenUrl: string;
  lastSyncedAt: string;
}

export interface TrackedWalletItem {
  address: string;
  chain: string;
  primaryCategory: WalletCategory | string;
  labels: string[];
  intelligenceScore: number;
  estimatedPortfolioUsd: number;
  totalBuyVolumeUsd: number;
  totalSellVolumeUsd: number;
  netAccumulatedUsd: number;
  tokenConcentrationPct: number;
  tradeCount: number;
  tokensSeenCount: number;
  repeatTokenWins: number;
  isManualWatch: boolean;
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
  historicalAccuracyPct: number;
  topTokens: string[];
}

export interface WalletDiscoveryItem {
  walletAddress: string;
  chain: string;
  tokenSymbol: string;
  tokenContract: string | null;
  exchange: string;
  windowDays: number;
  buyAmountTokens: number;
  buyAmountUsd: number;
  sellAmountUsd: number;
  netAccumulatedUsd: number;
  estimatedRealizedPnlUsd: number;
  avgBuyPriceUsd: number;
  peakPriceUsd: number;
  wasEarlyBuyer: boolean;
  wasProfitableSeller: boolean;
  tokenGainPctAtDiscovery: number;
  discoveryReason: string;
  discoveredAt: string;
  explorerWalletUrl: string;
}

export interface SmartMoneyRadarItem {
  tokenSymbol: string;
  chain: string;
  exchange: string;
  trackedWalletsHolding: number;
  smartWalletsCount: number;
  whaleWalletsCount: number;
  repeatBuyersCount: number;
  totalAccumulatedUsd: number;
  netFlow24hUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  change24hPct: number;
  accumulationTrend: AccumulationTrend | string;
  intelligenceStatus: IntelligenceStatus | string;
  candidateScore: number;
  isNextDayCandidate: boolean;
  signalReason: string;
  evaluatedAt: string;
}

export interface PersistedWhaleAlertItem {
  alertKey: string;
  alertType: string;
  severity: string;
  chain: string;
  tokenSymbol: string;
  walletAddress: string | null;
  counterpartyAddress: string | null;
  exchangeTag: string | null;
  amountTokens: number;
  usdValue: number;
  title: string;
  summary: string;
  interpretationNote: string;
  txHash: string | null;
  explorerUrl: string | null;
  detectedAt: string;
}

export interface WalletConnectionItem {
  sourceWallet: string;
  targetWallet: string;
  chain: string;
  tokenSymbol: string;
  relationType: string;
  transferCount: number;
  totalUsdMoved: number;
  confidenceNote: string;
  lastSeenAt: string;
}

export interface DailyIntelligenceReportItem {
  reportDate: string;
  periodType: 'daily' | 'weekly' | 'monthly' | string;
  trackedWalletsCount: number;
  newWalletsDiscovered: number;
  tokensTrackedCount: number;
  binanceTokensCount: number;
  bybitTokensCount: number;
  highPrioritySignals: number;
  alertsGenerated: number;
  avgWinRatePct: number;
  avgEarlyEntryRatePct: number;
  totalTrackedPnlUsd: number;
  historicalAccuracyPct: number;
  summaryJson: Record<string, unknown>;
  createdAt: string;
}

export interface SmartWalletOverviewResponse {
  sourcePolicy: string;
  windowDays: DiscoveryWindowDays;
  exchangeFilter: ExchangeFilter;
  stats: {
    trackedWallets: number;
    whaleWallets: number;
    smartMoneyWallets: number;
    earlyBuyers: number;
    tokensTracked: number;
    binanceTokens: number;
    bybitTokens: number;
    highPrioritySignals: number;
    alertsCount: number;
    connectionsCount: number;
    totalTrackedPnlUsd: number;
    avgWinRatePct: number;
    avgEarlyEntryRatePct: number;
    discoveriesTotal?: number;
    lastSyncAt: string | null;
  };
  tokens: SmartWalletTokenItem[];
  discoveries: WalletDiscoveryItem[];
  wallets: TrackedWalletItem[];
  radar: SmartMoneyRadarItem[];
  alerts: PersistedWhaleAlertItem[];
  connections: WalletConnectionItem[];
  reports: DailyIntelligenceReportItem[];
  disclaimers: string[];
}

export interface WalletDetailProfileResponse {
  wallet: TrackedWalletItem;
  holdings: Array<{
    tokenSymbol: string;
    chain: string;
    tokenContract: string | null;
    estimatedQty: number;
    avgEntryPriceUsd: number;
    currentPriceUsd: number;
    estimatedValueUsd: number;
    unrealizedPnlUsd: number;
    unrealizedPnlPct: number;
    realizedPnlUsd: number;
    buyTxCount: number;
    sellTxCount: number;
    concentrationPct: number;
    accumulationTrend: string;
    firstBoughtAt: string;
    lastTxAt: string;
  }>;
  transactions: Array<{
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
    explorerTxUrl: string;
    blockTimestamp: string;
  }>;
  connections: WalletConnectionItem[];
  discoveries: WalletDiscoveryItem[];
  coverageNote: string;
}

export interface DiscoveryRunResponse {
  ok: boolean;
  windowDays: DiscoveryWindowDays;
  exchangeFilter: ExchangeFilter;
  cmcFetchedCount: number;
  binanceMatchedCount: number;
  bybitMatchedCount: number;
  tokensSaved: number;
  walletsDiscovered: number;
  newWalletsSaved: number;
  transactionsSaved: number;
  alertsCreated: number;
  connectionsCreated: number;
  durationMs: number;
  sourcesUsed: string[];
  message: string;
}

export interface MonitorRunResponse {
  ok: boolean;
  reportDate: string;
  walletsEvaluated: number;
  reportsUpdated: number;
  avgWinRatePct: number;
  totalTrackedPnlUsd: number;
  durationMs: number;
  message: string;
}
