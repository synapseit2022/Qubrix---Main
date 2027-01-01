export type ForecastDayHorizon = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type GainerForecastRiskTier = 'low' | 'moderate' | 'elevated' | 'high';

export type GainerForecastSortBy =
  | 'projected_gain'
  | 'composite'
  | 'probability'
  | 'volume'
  | 'accuracy';

export interface DayForecastProjection {
  day: ForecastDayHorizon;
  label: string; // e.g., "Day 1 (24h)"
  shortLabel: string; // e.g., "D1"
  sourceType: 'direct' | 'interpolated';
  sourceHorizon: '24h' | '3d' | '7d' | '24h-3d' | '3d-7d';
  predictedPrice: number;
  bullishTarget: number;
  bearishFloor: number;
  upperBound: number;
  lowerBound: number;
  expectedGainPct: number;
  upsideStretchPct: number;
  downsideRiskPct: number;
  bullishProb: number;
  bearishProb: number;
  neutralProb: number;
  confidence: number;
  metaWinProbPct: number | null;
  volatilityPct: number;
  quantileQ10Price: number | null;
  quantileQ50Price: number | null;
  quantileQ90Price: number | null;
}

export interface GainerForecastCandidate {
  symbol: string;
  name: string;
  pair: string;
  imageUrl: string | null;
  currentPrice: number;
  change24hPct: number;
  volume24hUsd: number;
  marketCapUsd: number | null;
  signalLabel: string;
  signalScore: number;
  compositeScore: number;
  riskTier: GainerForecastRiskTier;
  stopLossPrice: number;
  stopLossPct: number;
  recommendedEntryPrice: number;
  rewardToRisk: number | null;
  mtfBullishCount: number;
  mtfTotalCount: number;
  mtfLabel: string;
  hmmRegimeLabel: string | null;
  vpinVerdict: string | null;
  leadLagRegime: string | null;
  fundingRatePct: number | null;
  termStructureState: string | null;
  smcStructure: string | null;
  backtestWinRatePct: number | null;
  dbRecentWinRatePct: number | null;
  dbRecentCalls: number;
  peakDay: ForecastDayHorizon;
  peakGainPct: number;
  days: Record<ForecastDayHorizon, DayForecastProjection>;
  dayList: DayForecastProjection[];
  modelTags: string[];
  whyLeadHeadline: string;
  whyLeadBullets: string[];
  riskFlags: string[];
  scannerFlags: string[];
}

export interface GainerForecastResponse {
  selectedDay: ForecastDayHorizon | 'all';
  sortBy: GainerForecastSortBy;
  totalUniverseScanned: number;
  deepAnalyzedCount: number;
  qualifiedCount: number;
  excludedLowEdgeCount: number;
  modelsUsed: string[];
  summary: {
    topSymbol: string;
    topGainPct: number;
    topDay: ForecastDayHorizon;
    avgProjectedGainPct: number;
    avgBullishProbPct: number;
    highConvictionCount: number;
  };
  dayLeaders: Array<{
    day: ForecastDayHorizon;
    label: string;
    topSymbol: string;
    expectedGainPct: number;
    bullishProb: number;
    confidence: number;
    predictedPrice: number;
  }>;
  items: GainerForecastCandidate[];
  methodologyNote: string;
  generatedAt: number;
  cacheTtlSeconds: number;
}
