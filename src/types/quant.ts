export type SignalLabel = 'Strong Buy' | 'Buy' | 'Neutral' | 'Sell' | 'Strong Sell';

export type ForecastHorizon =
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '4h'
  | '6h'
  | '12h'
  | '24h'
  | '3d'
  | '7d'
  | '14d'
  | '30d';

export type ModelName =
  | 'Ensemble'
  | 'LightGBM-GBDT'
  | 'XGBoost-Reg'
  | 'CatBoost-Sym'
  | 'RandomForest'
  | 'ARIMA'
  | 'TCN-Seq';

export interface SignalWeights {
  technical: number;
  structure: number;
  forecast: number;
  derivatives: number;
  volume: number;
  sentiment: number;
}

export const DEFAULT_SIGNAL_WEIGHTS: SignalWeights = {
  technical: 25,
  structure: 20,
  forecast: 25,
  derivatives: 15,
  volume: 10,
  sentiment: 5,
};

export interface Candle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type AlphaVenue = 'Binance Alpha' | 'Bybit Alpha';

export interface TradingPairInfo {
  exchange: 'Binance' | 'Bybit' | 'Binance Perp' | 'Bybit Perp' | 'Binance Alpha' | 'Bybit Alpha';
  pair: string;
  symbol: string;
  quoteAsset: string;
  lastPrice: number;
  volume24hUsd: number;
  priceChange24hPct: number;
}

export interface AlphaPriceSourceReading {
  source: string;
  price: number;
  weight: number;
  spreadPct?: number | null;
  liquidityUsd?: number | null;
}

export interface AlphaPriceVerification {
  verifiedPrice: number;
  rawListPrice: number;
  deviationVsListPct: number;
  crossSourceSpreadPct: number;
  bidAskSpreadPct: number | null;
  confidenceGrade: 'High Precision' | 'Verified Live' | 'DEX Consensus' | 'Divergence Alert';
  primarySource: string;
  resolvedPairSymbol: string;
  sources: AlphaPriceSourceReading[];
  checkedAt: number;
}

export interface AlphaTokenRecord {
  id: string;
  venue: AlphaVenue;
  alphaId: string;
  symbol: string;
  name: string;
  chainName: string;
  contractAddress: string | null;
  iconUrl?: string | null;
  price: number;
  change24hPct: number;
  volume24hUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  holders: number | null;
  high24h: number | null;
  low24h: number | null;
  txCount24h: number | null;
  score: number | null;
  hotTag: boolean;
  listingCex: boolean;
  bnExclusive: boolean;
  onlineAirdrop: boolean;
  onlineTge: boolean;
  innovationTag: boolean;
  stTag: boolean;
  listingTime: number | null;
  pairSymbol: string;
  annUrl?: string | null;
  verifiedPrice?: number | null;
  priceConfidenceGrade?: AlphaPriceVerification['confidenceGrade'] | null;
  priceSourceTag?: string | null;
  dexBuySellRatio1h?: number | null;
  dexNetBuyShare1hPct?: number | null;
  dexFlowAcceleration?: number | null;
  dexTxCount1h?: number | null;
}

export interface AlphaMarketOverview {
  lastUpdated: number;
  totalCount: number;
  binanceAlphaCount: number;
  bybitAlphaCount: number;
  chainBreakdown: Array<{ chain: string; count: number }>;
  tokens: AlphaTokenRecord[];
  sources: {
    binanceAlpha: { ok: boolean; count: number; latencyMs: number };
    bybitAlpha: { ok: boolean; count: number; latencyMs: number };
  };
}

export interface AlphaKlineBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface AlphaMarketPulseSummary {
  lastUpdated: number;
  totalTokens: number;
  binanceAlphaCount: number;
  bybitAlphaCount: number;
  advancingCount: number;
  decliningCount: number;
  breadthPct: number;
  totalVolume24hUsd: number;
  avgChange24hPct: number;
  hotCount: number;
  tgeCount: number;
  airdropCount: number;
  topChain: { chain: string; count: number; volumeUsd: number } | null;
  topGainers: AlphaTokenRecord[];
  topPullbacks: AlphaTokenRecord[];
  highestVolume: AlphaTokenRecord[];
  newLaunches: AlphaTokenRecord[];
  marketHeadline: string;
  marketSummary: string;
}

export interface AlphaPredictionAnalysis {
  token: AlphaTokenRecord;
  timeframe: string;
  candleSource: string;
  candles: Candle[];
  indicators: TechnicalIndicatorsResult;
  smc: SmartMoneyAnalysis;
  multiTimeframeConfluence: TimeframeBiasSnapshot[];
  consensusPlan: ConsensusTradePlan;
  forecasts: HorizonForecast[];
  signal: SignalBreakdown;
  verdictHeadline: string;
  whereIsItGoing: string;
  keyDrivers: string[];
  riskWarnings: string[];
  priceVerification?: AlphaPriceVerification | null;
  calibrationActive?: {
    sampleCount: number;
    plattSlope: number;
    plattIntercept: number;
    conformalHorizons: number;
    adaptiveWeightsApplied: boolean;
    thompsonVenueWinPct?: number | null;
    thompsonRegimeWinPct?: number | null;
    thompsonConfidenceMult?: number | null;
  } | null;
  postTgeLifecycle?: {
    phase: 'fresh_tge' | 'unlock_watch' | 'seasoned';
    hoursSinceListing: number | null;
    fdvToMcapRatio: number | null;
    momentumDecayFactor: number;
    label: string;
  } | null;
  alphaMlTelemetry?: {
    hazardScorePct: number;
    survivalProbPct: number;
    hazardTier: 'low_risk' | 'elevated_dilution' | 'high_hazard';
    dexCexLeadStatus: 'dex_accumulating' | 'dex_distributing' | 'wash_suspect' | 'neutral';
    dexCexLeadBps: number | null;
    contextualBanditScorePct: number;
    contextualBanditConfidenceMult: number;
    isolationAnomalyClass?: 'smart_wallet_accumulation' | 'wash_trade_anomaly' | 'organic_balanced';
    isolationAnomalyScorePct?: number;
    isolationAnomalyNote?: string | null;
    patchTstExpectedPct?: number | null;
    gnnContagionPct?: number | null;
    kellySizingMult?: number | null;
    recommendedRiskPct?: number | null;
  } | null;
  lastUpdated: number;
}

export interface CoinAsset {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  currentPrice: number;
  marketCap: number | null;
  volume24h: number;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  fdv: number | null;
  change24hPct: number;
  change7dPct: number | null;
  change30dPct: number | null;
  ath: number | null;
  atl: number | null;
  exchanges: string[];
  primaryPair: string;
  pairs: TradingPairInfo[];
  lastUpdated: number;
  dataSource: string;
  compositePrice?: number | null;
  priceDispersionPct?: number | null;
  outliersExcluded?: number;
  markPrice?: number | null;
  indexPrice?: number | null;
  markIndexSpreadBps?: number | null;
  sparkline24h?: number[];
}

export interface TechnicalIndicatorsResult {
  timeframe: string;
  lastUpdated: number;
  candleCount: number;
  latestClose: number;
  regime: 'Trending Bullish' | 'Trending Bearish' | 'Ranging / Chop' | 'Volatility Squeeze';
  trend: {
    sma20: number | null;
    sma50: number | null;
    sma100: number | null;
    sma200: number | null;
    ema9: number | null;
    ema20: number | null;
    ema50: number | null;
    ema100: number | null;
    ema200: number | null;
    hma20: number | null;
    hmaSlopePct: number | null;
    chop14: number | null;
    macd: {
      line: number | null;
      signal: number | null;
      histogram: number | null;
      crossover: 'bullish' | 'bearish' | 'none';
    };
    adx: {
      adx: number | null;
      plusDI: number | null;
      minusDI: number | null;
    };
    parabolicSar: number | null;
    supertrend: {
      value: number | null;
      direction: 'bullish' | 'bearish';
    };
    ichimoku: {
      tenkan: number | null;
      kijun: number | null;
      senkouA: number | null;
      senkouB: number | null;
      chikou: number | null;
      cloudBias: 'bullish' | 'bearish' | 'neutral';
    };
  };
  momentum: {
    rsi7: number | null;
    rsi14: number | null;
    rsi21: number | null;
    rsiDivergence: 'bullish' | 'bearish' | 'none';
    stochRsi: { k: number | null; d: number | null };
    stochastic: { k: number | null; d: number | null };
    cci20: number | null;
    williamsR14: number | null;
    roc12: number | null;
    momentum10: number | null;
    fisherTransform: number | null;
    trix15: number | null;
  };
  volatility: {
    bollinger: {
      upper: number | null;
      middle: number | null;
      lower: number | null;
      bandwidthPct: number | null;
      percentB: number | null;
    };
    atr14: number | null;
    atrPct: number | null;
    keltner: { upper: number | null; middle: number | null; lower: number | null };
    donchian: { upper: number | null; middle: number | null; lower: number | null };
    historicalVolatilityPct: number | null;
    ttmSqueeze: boolean;
    zScore20: number | null;
  };
  volume: {
    obv: number | null;
    obvSlope: number | null;
    vwap: number | null;
    vwapDistancePct: number | null;
    mfi14: number | null;
    cmf20: number | null;
    volumeOscillatorPct: number | null;
    accumulationDistribution: number | null;
    volumeSpikeRatio: number | null;
    buyingPressurePct: number | null;
  };
  series: Array<{
    timestamp: number;
    sma20: number | null;
    ema20: number | null;
    ema50: number | null;
    bbUpper: number | null;
    bbLower: number | null;
    supertrend: number | null;
    rsi14: number | null;
    macdLine: number | null;
    macdSignal: number | null;
    macdHist: number | null;
    vwap: number | null;
  }>;
}

export interface StructureEvent {
  type: 'BOS' | 'CHoCH';
  direction: 'bullish' | 'bearish';
  price: number;
  timestamp: number;
}

export interface FairValueGap {
  direction: 'bullish' | 'bearish';
  top: number;
  bottom: number;
  timestamp: number;
  mitigated: boolean;
}

export interface OrderBlock {
  direction: 'bullish' | 'bearish';
  high: number;
  low: number;
  timestamp: number;
  strength: number;
}

export interface LiquiditySweep {
  side: 'buy-side' | 'sell-side';
  sweptLevel: number;
  wickExtreme: number;
  timestamp: number;
}

export interface VolumeProfileMetrics {
  pocPrice: number;
  vahPrice: number;
  valPrice: number;
  valueAreaWidthPct: number;
  positionInValueArea: 'above_vah' | 'inside_va' | 'below_val';
  lvnLevels: number[];
  bins: Array<{
    priceMid: number;
    volume: number;
    sharePct: number;
    inValueArea: boolean;
  }>;
}

export interface LiquidationSweepSignal {
  status: 'sell_side_reclaim' | 'buy_side_rejection' | 'magnet_above' | 'magnet_below' | 'neutral';
  magnetPrice: number | null;
  distancePct: number | null;
  strengthScore: number;
  note: string;
}

export interface EdgeGateResult {
  allowed: boolean;
  tier: 'high_conviction' | 'tradable' | 'chop_suppressed' | 'low_edge';
  reason: string;
  scorePct: number;
}

export interface SmartMoneyAnalysis {
  currentBias: 'bullish' | 'bearish' | 'ranging';
  structureEvents: StructureEvent[];
  fairValueGaps: FairValueGap[];
  orderBlocks: OrderBlock[];
  liquiditySweeps: LiquiditySweep[];
  buySideLiquidity: number[];
  sellSideLiquidity: number[];
  supportLevels: number[];
  resistanceLevels: number[];
  supplyZones: Array<{ top: number; bottom: number }>;
  demandZones: Array<{ top: number; bottom: number }>;
  dealingRange: {
    high: number;
    low: number;
    equilibrium: number;
    currentZone: 'premium' | 'discount' | 'equilibrium';
    positionPct: number;
  };
  fibonacci: {
    swingHigh: number;
    swingLow: number;
    retracements: Record<string, number>;
    extensions: Record<string, number>;
  };
  vpvr?: VolumeProfileMetrics | null;
}

export interface DerivativesAnalysis {
  symbol: string;
  exchangeSource: string;
  available: boolean;
  lastUpdated: number;
  spotPrice: number;
  perpPrice: number | null;
  basisPct: number | null;
  openInterestUsd: number | null;
  openInterestChange1hPct: number | null;
  openInterestChange24hPct: number | null;
  fundingRatePct: number | null;
  fundingAnnualizedPct: number | null;
  fundingHistory: Array<{ timestamp: number; fundingRatePct: number }>;
  openInterestHistory: Array<{ timestamp: number; openInterestUsd: number }>;
  longShortRatio: number | null;
  takerBuySellRatio: number | null;
  perpVolume24hUsd: number | null;
  spotVolume24hUsd: number | null;
  orderBook: {
    bidDepthUsd: number;
    askDepthUsd: number;
    bidAskImbalance: number;
    bestBid: number;
    bestAsk: number;
    spreadBps: number;
    topBids: Array<{ price: number; quantity: number; totalUsd: number }>;
    topAsks: Array<{ price: number; quantity: number; totalUsd: number }>;
  } | null;
  exchangeLiquidationsNote: string;
  microPrice?: number | null;
  orderBookSlope?: number | null;
  smoothedOrderBookImbalance?: number | null;
  crossExchangeFundingMeanPct?: number | null;
  liveLiquidationFlow?: {
    longLiqUsd1h: number;
    shortLiqUsd1h: number;
    netImbalancePct: number | null;
    eventCount1h: number;
  } | null;
  liveCvdFlow?: {
    cvd15mUsd: number;
    cvd1hUsd: number;
    cvdImbalance15mPct: number | null;
    cvdDivergence: 'bullish' | 'bearish' | 'none';
    tradeCount15m: number;
  } | null;
  optionsTelemetry?: {
    currency: string;
    dvolPct: number | null;
    putCallOiRatio: number | null;
    ivSkewBias: 'put_heavy' | 'call_heavy' | 'balanced';
  } | null;
  estimatedLiquidationClusters: Array<{
    price: number;
    side: 'long_liq' | 'short_liq';
    leverageTier: string;
    estimatedDensityScore: number;
    sourceLabel: 'Estimated (Model-Derived)';
  }>;
  liquidationSweep?: LiquidationSweepSignal | null;
  basisVelocityPct?: number | null;
  venueLeadExchange?: 'Binance' | 'Bybit' | 'Parity';
  venueLeadBps?: number | null;
  takerRatioHistory?: Array<{ timestamp: number; buySellRatio: number }>;
  basisHistory?: Array<{ timestamp: number; basisPct: number }>;
  whaleRatioHistory?: Array<{ timestamp: number; longShortRatio: number }>;
  marketRegimes: string[];
}

export interface HorizonPriceIdea {
  bias: 'Long' | 'Short' | 'Neutral';
  entryZoneLow: number;
  entryZoneHigh: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  riskRewardRatio: number;
  invalidationPrice: number;
  setupType: string;
  rationale: string;
  tp1HitProbPct?: number;
  slHitProbPct?: number;
  liquiditySnapped?: boolean;
  barrierModelLabel?: string;
}

export interface TimeframeBiasSnapshot {
  timeframe: '15m' | '1h' | '2h' | '4h' | '6h' | '1d';
  trend: 'Bullish' | 'Bearish' | 'Neutral';
  rsi14: number | null;
  emaAlignment: 'bullish' | 'bearish' | 'mixed';
  supertrend: 'bullish' | 'bearish';
  smcBias: 'bullish' | 'bearish' | 'ranging';
  nearestSupport: number | null;
  nearestResistance: number | null;
}

export interface ConsensusTradePlan {
  action: 'LONG' | 'SHORT' | 'WAIT';
  bias: 'Long' | 'Short' | 'Wait';
  alignmentStatus:
    | 'aligned_bullish'
    | 'aligned_bearish'
    | 'pullback_uptrend'
    | 'bounce_downtrend'
    | 'conflicted';
  headline: string;
  alignedTimeframes: number;
  totalTimeframes: number;
  bullishTimeframes: string[];
  bearishTimeframes: string[];
  neutralTimeframes: string[];
  htfBias: 'Bullish' | 'Bearish' | 'Neutral';
  ltfBias: 'Bullish' | 'Bearish' | 'Neutral';
  entryPrice: number;
  entryZoneLow: number;
  entryZoneHigh: number;
  takeProfit1: number;
  takeProfit2: number;
  stopLoss: number;
  riskReward1: number;
  riskReward2: number;
  tp1Pct: number;
  tp2Pct: number;
  slPct: number;
  confidencePct: number;
  tp1HitProbPct: number;
  slHitProbPct: number;
  validUntilCondition: string;
  setupMode: 'MTF Trend Alignment' | 'Pullback Limit Zone' | 'Conflict — Wait for Break';
  rationale: string;
  formattedSummary: string;
}

export interface HorizonForecast {
  horizon: ForecastHorizon;
  horizonHours: number;
  currentPrice: number;
  predictedPrice: number;
  bullishTarget: number;
  bearishTarget: number;
  lowerBound: number;
  upperBound: number;
  expectedChangePct: number;
  bullishProb: number;
  bearishProb: number;
  neutralProb: number;
  confidence: number;
  volatilityPct: number;
  neutralThresholdPct: number;
  sourceInterval?: string;
  conformalAdjusted?: boolean;
  plattCalibrated?: boolean;
  plattScope?: 'horizon' | 'global';
  regimeStacked?: boolean;
  yangZhangVolPct?: number;
  metaWinProbPct?: number;
  metaLabelPass?: boolean;
  edgeGate?: EdgeGateResult;
  vpvrSnapped?: boolean;
  advancedMl?: {
    hmmRegime: 'accumulation' | 'breakout' | 'chop' | 'flush';
    hmmRegimeLabel: string;
    hmmPersistencePct: number;
    harRvGarchVolPct: number;
    quantileQ10Price: number;
    quantileQ50Price: number;
    quantileQ90Price: number;
    quantileSkewRatio: number;
    vpinBreakoutVerdict: 'clean_breakout' | 'fakeout_risk' | 'squeeze_setup' | 'neutral';
    vpinToxicityPct: number;
    crossSectionalRankPct?: number | null;
    leadLagRegime?: 'btc_lead_up' | 'btc_lead_down' | 'eth_alt_rotation' | 'decoupled_alpha' | 'neutral' | null;
    leadLagLagBars?: number | null;
    leadLagSpilloverPct?: number | null;
    ethBtcRotationPct?: number | null;
    termStructureState?: 'backwardation_squeeze' | 'steep_contango_flush' | 'balanced_carry' | null;
    crowdingIndexPct?: number | null;
    tcnSeqExpectedPct?: number | null;
    executionVerdict?: 'optimal' | 'tight_margin' | 'cost_blocked' | null;
    executionCostBps?: number | null;
    netExpectedEdgePct?: number | null;
    stockKalmanZScore?: number | null;
    stockOuHalfLifeHours?: number | null;
    stockAlphaIdioPct?: number | null;
    optionsExpectedMovePct?: number | null;
    isotonicApplied?: boolean;
    patchTstExpectedPct?: number | null;
    gnnContagionPct?: number | null;
    gnnSyncPct?: number | null;
    hawkesImbalancePct?: number | null;
    bstsReturnPct?: number | null;
    metaFilterTopDriver?: string | null;
    ppoExitAction?: 'hold' | 'trail_breakeven' | 'partial_scale_out' | 'tighten_stop' | null;
    kellySizingMult?: number | null;
    recommendedRiskPct?: number | null;
    catalystSentimentScore?: number | null;
    catalystEventRiskPct?: number | null;
    conformalRadiusPct?: number | null;
  };
  priceIdea: HorizonPriceIdea;
  modelBreakdown: Array<{
    model: ModelName;
    predictedPrice: number;
    expectedChangePct: number;
    weight: number;
    oobRmsePct: number;
  }>;
}

export interface LiveAccuracyScorecard {
  symbol: string | null;
  totalLogged: number;
  gradedCount: number;
  pendingCount: number;
  overallDirectionalAccPct: number | null;
  overallMapePct: number | null;
  overallTp1HitRatePct: number | null;
  overallSlHitRatePct: number | null;
  byHorizon: Array<{
    horizon: string;
    gradedCount: number;
    directionalAccPct: number;
    mapePct: number;
    conformalP90ErrorPct: number;
    tp1HitRatePct: number | null;
  }>;
  recentGraded: Array<{
    id: number;
    symbol: string;
    horizon: string;
    currentPrice: number;
    predictedPrice: number;
    actualPrice: number;
    absErrorPct: number;
    directionCorrect: boolean;
    tp1Hit: boolean | null;
    slHit: boolean | null;
    priceIdeaBias: string | null;
    createdAt: string;
    gradedAt: string;
  }>;
}

export type BullBearGoalStatus =
  | 'PENDING'
  | 'GOAL_HIT'
  | 'STRETCH_GOAL_HIT'
  | 'DIR_CORRECT'
  | 'STOP_HIT'
  | 'MISSED';

export type BullBearLookbackWindow =
  | 'all'
  | 'today'
  | 'last_1d'
  | '1d_ago'
  | '2d_ago'
  | '3d_ago'
  | 'last_3d'
  | 'last_7d'
  | 'date';

export interface CallMultiDayCheckpoint {
  day: 1 | 2 | 3;
  label: '1D' | '2D' | '3D';
  state: 'STRETCH_HIT' | 'GOAL_HIT' | 'STOP_HIT' | 'AHEAD' | 'BEHIND' | 'AWAITING';
  returnPct: number | null;
  closePrice: number | null;
  highPrice: number | null;
  lowPrice: number | null;
  evaluatedAt: string | null;
}

export interface BullBearDayCohortSummary {
  window: 'today' | '1d_ago' | '2d_ago' | '3d_ago' | '4_to_7d_ago';
  label: string;
  dateLabel: string;
  totalCalls: number;
  gradedCalls: number;
  pendingCalls: number;
  goalHits: number;
  accurateCount: number;
  missedOrStopCount: number;
  goalHitRatePct: number | null;
  accuracyPct: number | null;
}

export interface BullBearCallRecord {
  id: string;
  source: 'radar' | 'forecast';
  symbol: string;
  pair: string;
  direction: 'bullish' | 'bearish';
  horizon: string;
  probabilityScore: number;
  signalLabel: string;
  signalScore: number;
  reasons: string[];
  entryPrice: number;
  goalPrice: number;
  stretchGoalPrice: number;
  stopLossPrice: number;
  expectedChangePct: number;
  status: BullBearGoalStatus;
  goalHit: boolean | null;
  stretchGoalHit: boolean | null;
  stopHit: boolean | null;
  directionCorrect: boolean | null;
  settledPrice: number | null;
  livePrice: number | null;
  peakPrice: number | null;
  returnPct: number | null;
  absErrorPct: number | null;
  progressToGoalPct: number | null;
  ageDays?: number;
  announcementRef?: string | null;
  achievedAt?: string | null;
  multiDayCheckpoints?: CallMultiDayCheckpoint[];
  targetTimestamp: string;
  gradedAt: string | null;
  createdAt: string;
}

export interface DailyPredictionMatrixCell {
  date: string; // YYYY-MM-DD
  direction: 'bullish' | 'bearish';
  horizon: string;
  entryPrice: number;
  predictedPrice: number;
  goalPrice: number;
  stretchGoalPrice: number;
  stopLossPrice: number;
  expectedChangePct: number;
  probabilityScore: number;
  status: BullBearGoalStatus;
  settledPrice: number | null;
  returnPct: number | null; // null while PENDING
  progressToGoalPct: number | null;
  source: 'radar' | 'forecast';
  callCountForDay: number;
  createdAt: string;
}

export interface DailyPredictionMatrixRow {
  symbol: string;
  pair: string;
  assetClass: 'crypto' | 'alpha' | 'stock';
  totalCalls: number;
  gradedCalls: number;
  goalHits: number;
  avgReturnPct: number | null;
  cellsByDate: Record<string, DailyPredictionMatrixCell | null>;
}

export interface DailyPredictionDateSummary {
  date: string; // YYYY-MM-DD
  label: string;
  totalPredictions: number;
  bullishCount: number;
  bearishCount: number;
  tp1Hits: number;
  tp2Hits: number;
  stopHits: number;
  pendingCount: number;
  accuracyPct: number | null;
  avgLockedReturnPct: number | null;
}

export interface DailyPredictionMatrixReport {
  generatedAt: number;
  assetClass: 'crypto' | 'alpha' | 'stock';
  days: number;
  dates: DailyPredictionDateSummary[];
  rows: DailyPredictionMatrixRow[];
  ledger: BullBearCallRecord[];
  totalAssetsInWindow?: number;
  totalCallsInWindow?: number;
  radarCallsInWindow?: number;
  forecastCallsInWindow?: number;
  ledgerTruncated?: boolean;
  availableDays?: number;
  earliestDate?: string | null;
  isFullExport?: boolean;
}

export interface BullBearAccuracyReport {
  generatedAt: number;
  appliedWindow?: BullBearLookbackWindow;
  appliedDate?: string | null;
  appliedHorizon?: string;
  dayCohorts?: BullBearDayCohortSummary[];
  multiDayFollowUp?: {
    evaluatedCalls: number;
    day1GoalHitRatePct: number | null;
    day2GoalHitRatePct: number | null;
    day3GoalHitRatePct: number | null;
  };
  summary: {
    totalCalls: number;
    gradedCalls: number;
    pendingCalls: number;
    goalHitCount: number;
    stretchGoalHitCount: number;
    dirCorrectCount: number;
    stopHitCount: number;
    missedCount: number;
    goalHitRatePct: number | null;
    overallAccuracyPct: number | null;
    stopHitRatePct: number | null;
    avgDirectionalReturnPct: number | null;
    avgAbsErrorPct: number | null;
    bullishTotal: number;
    bullishGraded: number;
    bullishGoalHits: number;
    bullishAccurateCount: number;
    bullishGoalHitRatePct: number | null;
    bullishAccuracyPct: number | null;
    bearishTotal: number;
    bearishGraded: number;
    bearishGoalHits: number;
    bearishAccurateCount: number;
    bearishGoalHitRatePct: number | null;
    bearishAccuracyPct: number | null;
  };
  bySymbol: Array<{
    symbol: string;
    totalCalls: number;
    gradedCalls: number;
    goalHits: number;
    accurateCount: number;
    goalHitRatePct: number | null;
    accuracyPct: number | null;
    avgReturnPct: number | null;
  }>;
  byHorizon: Array<{
    horizon: string;
    gradedCalls: number;
    goalHits: number;
    accurateCount: number;
    goalHitRatePct: number | null;
    accuracyPct: number | null;
    avgAbsErrorPct: number | null;
  }>;
  calls: BullBearCallRecord[];
}

export interface ModelBacktestMetrics {
  model: ModelName;
  horizon: ForecastHorizon;
  sampleCount: number;
  mae: number;
  rmse: number;
  mapePct: number;
  directionalAccuracyPct: number;
  precisionPct: number;
  recallPct: number;
  brierScore: number;
  strategyWinRatePct: number;
  maxDrawdownPct: number;
  profitFactor: number;
  sharpeRatio: number;
  calibrationBins: Array<{
    predictedBucketPct: number;
    observedFreqPct: number;
    count: number;
  }>;
  equityCurve: Array<{
    step: number;
    timestamp: number;
    strategyReturnPct: number;
    buyHoldReturnPct: number;
  }>;
}

export interface SignalBreakdown {
  score: number; // -100 to +100
  label: SignalLabel;
  conviction?: 'High' | 'Moderate' | 'Low';
  regime?: 'Trending Bullish' | 'Trending Bearish' | 'Ranging / Chop' | 'Volatility Squeeze';
  components: {
    technical: { raw: number; weight: number; weighted: number };
    structure: { raw: number; weight: number; weighted: number };
    forecast: { raw: number; weight: number; weighted: number };
    derivatives: { raw: number; weight: number; weighted: number };
    volume: { raw: number; weight: number; weighted: number };
    sentiment: { raw: number; weight: number; weighted: number };
  };
  reasoning: string[];
}

export interface CoinSummaryQuant {
  asset: CoinAsset;
  rsi14: number | null;
  trend: 'Bullish' | 'Bearish' | 'Neutral';
  macdCrossover: 'bullish' | 'bearish' | 'none';
  forecast24h: HorizonForecast | null;
  signal: SignalBreakdown;
  scannerFlags: string[];
  consensusPlan?: ConsensusTradePlan | null;
  mtfConfluence?: TimeframeBiasSnapshot[];
}

export interface GlobalMarketOverview {
  totalMarketCapUsd: number;
  totalVolume24hUsd: number;
  btcDominancePct: number;
  ethDominancePct: number;
  trackedCoinsCount: number;
  bullishCoinsCount: number;
  bearishCoinsCount: number;
  neutralCoinsCount: number;
  fearGreedIndex: {
    value: number;
    classification: string;
    timestamp: number;
  } | null;
  overallSentiment: 'Bullish' | 'Bearish' | 'Neutral';
  lastUpdated: number;
  providers: Record<string, { ok: boolean; latencyMs: number; message?: string }>;
}

export interface HorizonAiPriceIdea {
  horizon: string;
  bias: string;
  entryZone: string;
  stopLoss: string;
  takeProfit1: string;
  takeProfit2: string;
  riskReward: string;
  rationale: string;
}

export interface StructuredAiReport {
  marketOverview: string;
  trendClassification: string;
  technicalAnalysis: string;
  smartMoneyConceptsAnalysis: string;
  derivativesAnalysis: string;
  quantitativeForecast: string;
  bullishScenario: string;
  bearishScenario: string;
  neutralScenario: string;
  potentialEntryZone: string;
  stopLossReference: string;
  takeProfitTargets: string[];
  riskRewardRatio: string;
  horizonPriceIdeas?: HorizonAiPriceIdea[];
  marketRisks: string[];
  finalAiAssessment: string;
}

export interface AlertRule {
  id: number;
  symbol: string;
  assetClass?: 'crypto' | 'stock';
  conditionType: string;
  threshold: number;
  timeframe: string;
  notifyEmail?: boolean;
  isActive: boolean;
  triggeredAt: string | null;
  lastCheckedValue: number | null;
  createdAt?: string;
}

export interface PaperTradeRecord {
  id: number;
  symbol: string;
  pair: string;
  assetClass?: 'crypto' | 'stock';
  side: 'long' | 'short';
  entryPrice: number;
  sizeUsd: number;
  leverage: number;
  quantity: number;
  stopLoss: number | null;
  takeProfit: number | null;
  takeProfit2?: number | null;
  initialStopLoss?: number | null;
  partialClosedPct?: number;
  trailingBreakeven?: boolean;
  status: 'open' | 'closed';
  exitPrice: number | null;
  realizedPnlUsd: number | null;
  realizedPnlPct: number | null;
  realizedRMultiple?: number | null;
  closeReason?: 'manual' | 'sl_hit' | 'tp1_hit' | 'tp2_hit' | string;
  notes: string;
  openedAt: string;
  closedAt: string | null;
}

export interface ScreenerPresetFilters {
  search?: string;
  exchangeFilter?: string;
  signalFilter?: string;
  priceTier?: 'ALL' | 'UNDER_1' | '1_10' | '10_100' | '100_1000' | 'OVER_1000' | 'CUSTOM';
  minPriceInput?: string;
  maxPriceInput?: string;
  changeFilter?: 'ALL' | 'POSITIVE' | 'GAINERS_2' | 'GAINERS_5' | 'NEGATIVE' | 'PULLBACK_3' | 'VOLATILE_5';
  rsiFilter?: 'ALL' | 'OVERSOLD' | 'MID' | 'OVERBOUGHT';
  trendFilter?: 'ALL' | 'Bullish' | 'Neutral' | 'Bearish';
  forecastFilter?: 'ALL' | 'UPSIDE' | 'STRONG_UP' | 'DOWNSIDE';
  watchlistOnly?: boolean;
  alertsOnly?: boolean;
  minMcap?: string;
  minVol?: string;
  sortBy?: 'marketCap' | 'price' | 'change24h' | 'volume' | 'rsi' | 'forecast' | 'signalScore';
  sortDir?: 'asc' | 'desc';
}

export interface ScreenerPresetRecord {
  id: number;
  name: string;
  filters: ScreenerPresetFilters;
  alertEnabled?: boolean;
  lastAlertAt?: string | null;
  lastMatchedSymbols?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: number;
  alertId?: number | null;
  symbol: string;
  title: string;
  message: string;
  severity: string;
  isRead: boolean;
  createdAt: string;
}

export interface LivePriceTick {
  symbol: string;
  price: number;
  change24hPct: number;
  updatedAt: number;
}

export interface AlphaThompsonSegmentPosterior {
  key: string;
  label: string;
  segmentType: 'venue' | 'chain' | 'regime';
  alpha: number;
  beta: number;
  sampleCount: number;
  posteriorMeanPct: number;
  sampledScorePct: number;
  confidenceMultiplier: number;
  priorTilt: number;
}

export interface MlCalibrationSnapshot {
  engineVersion: string;
  adaptiveWeights: SignalWeights;
  plattSlope: number;
  plattIntercept: number;
  perHorizonPlatt: Record<string, { slope: number; intercept: number; samples: number }>;
  horizonWinPriors: Record<string, number>;
  sampleCount: number;
  goalHitRatePct: number | null;
  directionalAccPct: number | null;
  regimeAccuracy?: Record<
    string,
    { gradedCount: number; accuracyPct: number | null; goalHitRatePct: number | null }
  >;
  thompsonSegments?: Record<string, AlphaThompsonSegmentPosterior>;
  isotonicBins?: Array<{ maxProb: number; calibratedProb: number; count: number }>;
  horizonModelWeights?: Record<string, Record<string, number>>;
  contextualBanditWeights?: number[];
  calibrationNotes: string;
  updatedAt: string;
}

export interface VersionNoteRecord {
  id: number;
  versionTag: string;
  title: string;
  category: 'ML & Quant' | 'Data Feeds' | 'UI & Reports' | 'Bug Fix' | 'User Idea' | string;
  status: 'shipped' | 'in_progress' | 'planned' | 'idea' | string;
  impactPriority: 'critical' | 'high' | 'medium' | string;
  accuracyImpact: string;
  notes: string;
  isSystemRelease: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VersionSummaryMetrics {
  currentVersion: string;
  versionCount: number;
  shippedCount: number;
  inProgressCount: number;
  plannedCount: number;
  ideasCount: number;
  futureCount: number;
  totalTrackedCount: number;
  nextVersionTag: string;
  upgradeNumbersById: Record<number, number>;
  rolledTagsById: Record<number, string>;
}

export interface CoinPredictionDigest {
  horizon: ForecastHorizon;
  horizonHours: number;
  currentPrice: number;
  predictedPrice: number;
  expectedChangePct: number;
  bullishProb: number;
  neutralProb: number;
  bearishProb: number;
  confidence: number;
  lowerBound: number;
  upperBound: number;
  bias: 'Long' | 'Short' | 'Neutral';
  entryZoneLow: number | null;
  entryZoneHigh: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  riskRewardRatio: number | null;
  tp1HitProbPct: number | null;
  setupType: string;
}

export interface GoalAccuracyCoinDetailBundle {
  symbol: string;
  name: string;
  pair: string;
  exchanges: string[];
  spotPrice: number;
  change24hPct: number;
  marketCap: number | null;
  volume24h: number;
  signalLabel: SignalLabel;
  signalScore: number;
  conviction: string;
  regime: string;
  trend: 'Bullish' | 'Bearish' | 'Neutral';
  rsi14: number | null;
  macdCrossover: string;
  atrPct: number | null;
  vwap: number | null;
  smcBias: string;
  smcZone: string;
  supportLevels: number[];
  resistanceLevels: number[];
  openInterestUsd: number | null;
  fundingRatePct: number | null;
  longShortRatio: number | null;
  scannerFlags: string[];
  reasoning: string[];
  hasDeepAnalysis: boolean;
  accuracyStats: {
    totalCalls: number;
    gradedCalls: number;
    goalHits: number;
    accurateCount: number;
    goalHitRatePct: number | null;
    accuracyPct: number | null;
    avgReturnPct: number | null;
  } | null;
  predictions: CoinPredictionDigest[];
}

export interface GoalAccuracyDetailedReportPayload {
  generatedAt: number;
  report: BullBearAccuracyReport;
  overview: GlobalMarketOverview;
  coinDetails: GoalAccuracyCoinDetailBundle[];
}

export interface OnChainFlowDayPoint {
  date: string;
  inflowUsd: number | null;
  outflowUsd: number | null;
  netflowUsd: number | null;
  activeAddresses: number | null;
  txCount: number | null;
  exchangeReserveNative: number | null;
}

export interface OnChainAssetFlow {
  symbol: string;
  name: string;
  asOfDate: string;
  inflowExUsd24h: number | null;
  outflowExUsd24h: number | null;
  netflowExUsd24h: number | null;
  netflow7dUsd: number | null;
  exchangeReserveNative: number | null;
  exchangeReserveChange7dPct: number | null;
  activeAddresses24h: number | null;
  activeAddressesChange7dPct: number | null;
  txCount24h: number | null;
  flowBias: 'Accumulation (Outflow)' | 'Distribution (Inflow)' | 'Balanced';
  history: OnChainFlowDayPoint[];
}

export interface StablecoinFlowItem {
  symbol: string;
  name: string;
  pegMechanism: string;
  circulatingUsd: number;
  change24hUsd: number;
  change7dUsd: number;
  change30dUsd: number;
  change7dPct: number;
  dominancePct: number;
}

export interface ChainTvlSnapshot {
  name: string;
  tokenSymbol: string | null;
  tvlUsd: number;
  sharePct: number;
}

export interface WhaleTradePrint {
  exchange: 'Binance' | 'Bybit';
  symbol: string;
  side: 'buy' | 'sell';
  price: number;
  qty: number;
  notionalUsd: number;
  timestamp: number;
}

export interface WhaleTapeSummary {
  symbol: string;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  netWhaleDeltaUsd: number;
  whalePrintCount: number;
  thresholdUsd: number;
  topTraderLongRatio: number | null;
  prints: WhaleTradePrint[];
  lastUpdated: number;
}

export interface OnChainWhaleOverview {
  lastUpdated: number;
  btcNetwork: {
    activeAddresses24h: number | null;
    txCount24h: number | null;
    estimatedTxVolumeUsd: number | null;
    hashRateEh: number | null;
    mempoolFastSatVb: number | null;
    mempoolHalfHourSatVb: number | null;
    mempoolHourSatVb: number | null;
  };
  stablecoinsSummary: {
    totalMarketCapUsd: number;
    netMint24hUsd: number;
    netMint7dUsd: number;
    netMint30dUsd: number;
    regime: 'Expansion (Bullish Dry Powder)' | 'Contraction (Outflow)' | 'Neutral';
    topStablecoins: StablecoinFlowItem[];
  };
  assetFlows: OnChainAssetFlow[];
  topChains: ChainTvlSnapshot[];
  whaleTape: WhaleTapeSummary;
  anomalyAlerts?: {
    stablecoinCexWarning: {
      alertLevel: 'cex_deposit_flush_warning' | 'stablecoin_dry_powder_surge' | 'balanced';
      severityScorePct: number;
      inflowZScore: number;
      stablecoinVelocityPct: number;
      flaggedSymbols: string[];
      headline: string;
    };
    whaleTapeAnomaly: {
      anomalyScorePct: number;
      classification: 'smart_wallet_accumulation' | 'wash_trade_anomaly' | 'organic_balanced';
      reconstructionError: number;
      note: string;
    };
  };
}

export type AssetClass = 'crypto' | 'stock' | 'alpha';

export type MarketSessionState = 'PRE_MARKET' | 'REGULAR_OPEN' | 'AFTER_HOURS' | 'CLOSED';

export interface StockSessionInfo {
  state: MarketSessionState;
  label: string;
  exchangeTimezone: string;
  isRegularHours: boolean;
  preMarketPrice: number | null;
  preMarketChangePct: number | null;
  postMarketPrice: number | null;
  postMarketChangePct: number | null;
  overnightGapPct: number | null;
  relativeVolume: number | null;
  previousClose: number | null;
}

export interface StockFundamentals {
  sector: string;
  industry: string;
  marketCap: number | null;
  peRatio: number | null;
  forwardPe: number | null;
  pegRatio: number | null;
  priceToBook: number | null;
  evToEbitda: number | null;
  epsTrailing: number | null;
  epsForward: number | null;
  revenueGrowthPct: number | null;
  earningsGrowthPct: number | null;
  profitMarginPct: number | null;
  freeCashFlow: number | null;
  dividendYieldPct: number | null;
  exDividendDate: string | null;
  shortPercentOfFloat: number | null;
  shortRatioDays: number | null;
  beta: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  analystTargetMean: number | null;
  analystTargetHigh: number | null;
  analystTargetLow: number | null;
  analystUpsidePct: number | null;
  analystRecommendation: string | null;
  analystCount: number | null;
  nextEarningsDate: string | null;
  daysToEarnings: number | null;
  lastEpsSurprisePct: number | null;
}

export interface StockOptionsFlowMetrics {
  available: boolean;
  nearestExpiration: string | null;
  putCallVolumeRatio: number | null;
  putCallOiRatio: number | null;
  totalCallVolume: number;
  totalPutVolume: number;
  totalCallOi: number;
  totalPutOi: number;
  atmImpliedVolPct: number | null;
  expectedMove1dPct: number | null;
  expectedMove7dPct: number | null;
  maxPainStrike: number | null;
  callWallStrike: number | null;
  putWallStrike: number | null;
  optionsBias: 'Call-Heavy / Bullish' | 'Put-Heavy / Hedged' | 'Balanced';
}

export interface StockMacroTicker {
  symbol: string;
  name: string;
  price: number;
  change1dPct: number;
  change5dPct: number | null;
  role: 'index' | 'volatility' | 'rates' | 'dollar';
}

export interface StockSectorItem {
  symbol: string;
  sector: string;
  price: number;
  change1dPct: number;
  change5dPct: number | null;
  change1mPct: number | null;
}

export interface StockAssetSummary {
  symbol: string;
  name: string;
  exchange: string;
  instrumentType: 'EQUITY' | 'ETF';
  sector: string;
  sectorEtf: string;
  currentPrice: number;
  previousClose: number;
  change1dPct: number;
  change5dPct: number | null;
  volume: number;
  avgVolume: number | null;
  relativeVolume: number | null;
  overnightGapPct: number | null;
  marketCap: number | null;
  peRatio: number | null;
  forwardPe: number | null;
  beta: number | null;
  shortFloatPct: number | null;
  daysToEarnings: number | null;
  lastEpsSurprisePct: number | null;
  analystTargetMean: number | null;
  analystUpsidePct: number | null;
  optionsAtmIvPct: number | null;
  putCallRatio: number | null;
  sessionState: MarketSessionState;
  sparkline: number[];
  rsi14: number | null;
  trend: 'Bullish' | 'Bearish' | 'Neutral';
  macdCrossover: 'bullish' | 'bearish' | 'none';
  forecast24h: HorizonForecast | null;
  signal: SignalBreakdown;
  scannerFlags: string[];
  eventRiskWarning?: string | null;
  consensusPlan?: ConsensusTradePlan | null;
  mtfConfluence?: TimeframeBiasSnapshot[];
  lastUpdated: number;
}

export interface StockMarketOverview {
  sessionState: MarketSessionState;
  sessionLabel: string;
  trackedStocksCount: number;
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  breadthScore: number; // -100 to +100
  vixLevel: number | null;
  vixRegime: 'Low Vol (Complacent)' | 'Normal Regime' | 'Elevated Stress' | 'High Volatility Panic';
  macroTickers: StockMacroTicker[];
  sectors: StockSectorItem[];
  lastUpdated: number;
}

export interface NotificationChannelConfigDto {
  telegramBotTokenSet: boolean;
  telegramChatId: string;
  discordWebhookSet: boolean;
  channelAlertsEnabled: boolean;
  pushAlertsEnabled: boolean;
  customConsensusTimeframes: string[];
  maxPortfolioHeatPct: number;
}

export interface CatalystEvent {
  id: string;
  title: string;
  category: 'macro_us' | 'crypto_unlock' | 'earnings' | 'central_bank';
  impact: 'high' | 'medium' | 'low';
  assetScope: 'ALL' | 'CRYPTO' | 'STOCK' | string;
  timestampIso: string;
  hoursUntil: number;
  isWithin24h: boolean;
  summary: string;
}

export interface PortfolioHoldingDto {
  symbol: string;
  assetClass: 'crypto' | 'stock';
  quantity: number;
  usdValue: number;
  entryPrice: number | null;
  currentPrice: number | null;
  unrealizedPnlUsd: number | null;
  consensusAction?: 'LONG' | 'SHORT' | 'WAIT' | null;
  consensusHeadline?: string | null;
}

export interface ExchangeConnectionDto {
  id: number;
  provider: 'binance' | 'bybit' | 'alpaca';
  label: string;
  isTestnet: boolean;
  lastSyncedAt: string | null;
  lastSyncStatus: 'pending' | 'ok' | 'error' | string;
  lastSyncError: string;
  totalEquityUsd: number;
  unrealizedPnlUsd: number;
  holdings: PortfolioHoldingDto[];
  createdAt: string;
}

export interface SupportNoteRecord {
  id: number;
  targetUserId: number;
  authorUserId: number | null;
  authorEmail: string;
  category: 'billing' | 'access' | 'technical' | 'general' | string;
  status: 'open' | 'resolved' | string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface MultiAssetBacktestRow {
  symbol: string;
  assetClass: 'crypto' | 'stock';
  tradesCount: number;
  winRatePct: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  sharpe: number;
  avgRMultiple: number;
}





