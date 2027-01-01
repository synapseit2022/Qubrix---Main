export type WhaleAlertCategory =
  | 'exchange_inflow'
  | 'exchange_outflow'
  | 'dex_whale_swap'
  | 'cex_block_trade'
  | 'stablecoin_mint_burn';

export type WhaleAlertSeverity = 'critical' | 'high' | 'medium';

export type WhaleAlertDirection = 'bullish' | 'bearish' | 'neutral';

export interface WhaleAlertItem {
  id: string;
  timestamp: number;
  isoTime: string;
  category: WhaleAlertCategory;
  severity: WhaleAlertSeverity;
  direction: WhaleAlertDirection;
  asset: string;
  chain: string;
  venue: string;
  amountUsd: number;
  tokenAmount: number | null;
  priceUsd: number | null;
  fromLabel: string;
  toLabel: string;
  walletAddress: string | null;
  txHash: string | null;
  explorerUrl: string | null;
  headline: string;
  interpretation: string;
  source: string;
}

export interface ExchangeFlowAlertRow {
  symbol: string;
  name: string;
  asOfDate: string;
  inflowExUsd24h: number | null;
  outflowExUsd24h: number | null;
  netflowExUsd24h: number | null;
  netflow7dUsd: number | null;
  exchangeReserveChange7dPct: number | null;
  activeAddresses24h: number | null;
  activeAddressesChange7dPct: number | null;
  flowBias: 'Accumulation (Outflow)' | 'Distribution (Inflow)' | 'Balanced';
  severity: WhaleAlertSeverity;
  signalNote: string;
}

export interface WhaleAlertsResponse {
  summary: {
    totalAlerts: number;
    criticalCount: number;
    bullishCount: number;
    bearishCount: number;
    totalTrackedVolumeUsd: number;
    netExchangeFlow24hUsd: number;
    totalExchangeInflow24hUsd: number;
    totalExchangeOutflow24hUsd: number;
    largestAlertUsd: number;
    largestAlertLabel: string;
    marketFlowBias: 'Accumulation (Outflow)' | 'Distribution (Inflow)' | 'Balanced';
    stablecoinNetMint7dUsd: number;
    stablecoinRegime: string;
  };
  alerts: WhaleAlertItem[];
  exchangeFlows: ExchangeFlowAlertRow[];
  stablecoins: Array<{
    symbol: string;
    name: string;
    circulatingUsd: number;
    change24hUsd: number;
    change7dUsd: number;
    change7dPct: number;
    dominancePct: number;
  }>;
  anomalyNotes: {
    stablecoinCexStatus: string;
    stablecoinCexSummary: string;
    washSmartStatus: string;
    washSmartSummary: string;
  };
  sourcesUsed: string[];
  lastUpdated: number;
}

export interface ConfluenceLayerStatus {
  key: 'model_forecast' | 'whale_flow' | 'mtf_technical' | 'historical_edge';
  label: string;
  passed: boolean;
  metric: string;
  detail: string;
}

export interface ConfluenceEdgeItem {
  symbol: string;
  name: string;
  imageUrl: string | null;
  currentPrice: number;
  probabilityScore: number; // 0-100 composite probability
  layersPassed: number;
  layersTotal: number;
  convictionTier: 'A+ Prime' | 'A Strong' | 'B Watch' | 'C Caution';
  peakDay: number;
  d1GainPct: number;
  d3GainPct: number;
  d7GainPct: number;
  bullishProbPct: number;
  stopLossPrice: number;
  stopLossPct: number;
  rewardToRisk: number | null;
  whaleBiasLabel: string;
  exchangeNetflow24hUsd: number | null;
  volume24hUsd: number;
  riskTier: 'low' | 'moderate' | 'elevated' | 'high';
  layers: ConfluenceLayerStatus[];
  invalidationWarnings: string[];
}

export interface ConfluenceEdgeResponse {
  summary: {
    totalEvaluated: number;
    primeCount: number;
    strongCount: number;
    topSymbol: string;
    topScore: number;
    topPeakGainPct: number;
    marketFlowBias: string;
  };
  items: ConfluenceEdgeItem[];
  methodologyNote: string;
  lastUpdated: number;
}
