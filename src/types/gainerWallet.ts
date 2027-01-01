export type GainerWindowDays = 3 | 7 | 15 | 30;

export type GainerChainKey =
  | 'all'
  | 'solana'
  | 'ethereum'
  | 'base'
  | 'bsc'
  | 'arbitrum'
  | 'polygon'
  | 'other';

export type GainerSortBy = 'gain' | 'volume' | 'liquidity' | 'buy_ratio' | 'boosts';

export interface GainerSocialLink {
  type: string;
  label: string;
  url: string;
}

export interface GainerTokenItem {
  id: string;
  symbol: string;
  name: string;
  chainId: string;
  chainLabel: string;
  chainKey: GainerChainKey;
  gtNetwork: string | null;
  dexId: string;
  tokenAddress: string;
  pairAddress: string;
  priceUsd: number;
  windowGainPct: number;
  windowGainSource: 'ohlcv' | 'pair_change' | 'historical_db';
  priceChange5mPct: number | null;
  priceChange1hPct: number | null;
  priceChange6hPct: number | null;
  priceChange24hPct: number | null;
  volume24hUsd: number;
  liquidityUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  buys24h: number;
  sells24h: number;
  buyRatioPct: number;
  pairCreatedAt: number | null;
  boostCount: number;
  imageUrl: string | null;
  dexScreenerUrl: string;
  explorerTokenUrl: string;
  socials: GainerSocialLink[];
  quickReason: string;
  source: 'dexscreener' | 'geckoterminal' | 'historical_db';
  historicalMeta?: {
    entryPrice: number;
    peakPrice: number;
    closePrice: number;
    signalCount: number;
    direction: string;
  };
}

export interface GainerScannerResponse {
  windowDays: GainerWindowDays;
  windowOffset: number;
  windowStart: number;
  windowEnd: number;
  windowLabel: string;
  hasPrevWindow: boolean;
  hasNextWindow: boolean;
  isLiveWindow: boolean;
  page: number;
  pageSize: number;
  totalMatched: number;
  totalPages: number;
  chainCounts: Record<string, number>;
  summary: {
    topGainPct: number;
    topSymbol: string;
    avgGainPct: number;
    totalVolume24hUsd: number;
    avgBuyRatioPct: number;
    totalLiquidityUsd: number;
  };
  items: GainerTokenItem[];
  dataSourceNote: string;
  generatedAt: number;
}

export interface BuyerWalletAggregate {
  walletAddress: string;
  explorerUrl: string;
  dexScreenerMakerUrl: string;
  totalBoughtUsd: number;
  totalBoughtTokens: number;
  totalSoldUsd: number;
  totalSoldTokens: number;
  netAccumulatedUsd: number;
  netAccumulatedTokens: number;
  buyTxCount: number;
  sellTxCount: number;
  avgBuyPriceUsd: number | null;
  shareOfBuysPct: number;
  largestSingleBuyUsd: number;
  firstSeenAt: string;
  lastSeenAt: string;
  label:
    | 'Top Whale Buyer'
    | 'Whale Accumulator'
    | 'Repeat Buyer'
    | 'Active Accumulator'
    | 'Rotating Trader'
    | 'Heavy Seller';
  recentTxHashes: string[];
}

export interface WalletTradePrint {
  id: string;
  txHash: string;
  blockTimestamp: string;
  kind: 'buy' | 'sell';
  walletAddress: string;
  tokenAmount: number;
  usdValue: number;
  priceUsd: number;
  isAnomalous: boolean;
  explorerTxUrl: string;
}

export interface GainDriverItem {
  factor: string;
  status: 'bullish' | 'watch' | 'risk';
  score: number;
  metricLabel: string;
  explanation: string;
}

export interface OhlcvSparkPoint {
  ts: number;
  dateLabel: string;
  close: number;
  volume: number;
}

export interface GainerWalletDetailResponse {
  token: GainerTokenItem;
  poolAddress: string | null;
  priceHistory: OhlcvSparkPoint[];
  tradeSummary: {
    trackedTrades: number;
    buyTrades: number;
    sellTrades: number;
    totalBuyVolumeUsd: number;
    totalSellVolumeUsd: number;
    netFlowUsd: number;
    buyPressurePct: number;
    uniqueBuyers: number;
    uniqueSellers: number;
    anomalousCount: number;
    topBuyerSharePct: number;
    top3BuyerSharePct: number;
    topBuyerWallet: string | null;
    topBuyerUsd: number;
    topBuyerTokens: number;
    timeframeCovered: string | null;
  };
  topBuyers: BuyerWalletAggregate[];
  topAccumulators: BuyerWalletAggregate[];
  topSellers: BuyerWalletAggregate[];
  recentTrades: WalletTradePrint[];
  whyGainingHeadline: string;
  whyGainingBullets: string[];
  gainDrivers: GainDriverItem[];
  riskFlags: string[];
  dataCoverageNote: string;
  checkedAt: number;
}
