import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BrainCircuit,
  Loader2,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { MlCalibrationSnapshot } from '../types/quant.ts';

interface BenchmarkRow {
  modelKey: string;
  modelName: string;
  discipline: string;
  assetClass: string;
  horizon: string;
  status: 'Live Ensemble' | 'Shadow';
  sampleCount: number;
  directionalAccPct: number;
  brierScore: number;
  winRatePct: number;
  netSharpe: number;
  profitFactor: number;
  purgedFolds: number;
  notes: string;
  evaluatedAt: string;
}

export type ModelDiscipline =
  | 'all'
  | 'Deep Learning'
  | 'Reinforcement Learning'
  | 'Quant / Algo Trading'
  | 'NLP'
  | 'Time-Series Forecasting'
  | 'On-Chain / Anomaly';

interface ActiveModelSpec {
  id: string;
  name: string;
  discipline: Exclude<ModelDiscipline, 'all'>;
  subCategory: string;
  markets: Array<'Crypto Spot/Perp' | 'Alpha Zone' | 'US Equities' | 'Platform AI'>;
  moduleRef: string;
  howItWorks: string;
  accuracyRole: string;
  liveTargetTab:
    | 'coin'
    | 'alpha_predictor'
    | 'stock_detail'
    | 'onchain'
    | 'terminal'
    | 'backtesting'
    | 'accuracy';
  liveTargetLabel: string;
}

const ACTIVE_WORKING_MODELS: ActiveModelSpec[] = [
  // Deep Learning & Sequence
  {
    id: 'tcn-seq',
    name: 'TCN-Seq (Causal Dilated Temporal Encoder)',
    discipline: 'Deep Learning',
    subCategory: 'Temporal Sequence Architecture',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/advancedMlModels.ts · extractTemporalSequenceSignals / trainTemporalSequenceEncoder',
    howItWorks:
      'Applies causal dilated kernels across 1-bar impulse, 3-bar swing wave, and 6/12/24-bar macro structural channels plus gated multi-timeframe alignment interactions trained walk-forward via L2 readout.',
    accuracyRole: 'Member 6 of the multi-horizon ensemble; prevents look-ahead leakage while capturing multi-scale sequence structure.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Predictions',
  },
  // Reinforcement Learning
  {
    id: 'alpha-contextual-bandit',
    name: 'Epsilon-Greedy Contextual Bandit (Alpha Horizon Router)',
    discipline: 'Reinforcement Learning',
    subCategory: 'Contextual Bandit Policy',
    markets: ['Alpha Zone', 'Crypto Spot/Perp'],
    moduleRef: 'server/quant/advancedMlModels.ts · scoreAlphaContextualBandit / computeAlphaContextualBanditWeights',
    howItWorks:
      'Dynamically re-weights ensemble horizon policies and alpha setup quality scores by conditioning on current volatility regime, DEX/CEX flow ratio, and trailing realized bandit reward outcomes.',
    accuracyRole: 'Adapts signal weights across Trending, Volatile, and Choppy regimes instead of using fixed static weights.',
    liveTargetTab: 'alpha_predictor',
    liveTargetLabel: 'Alpha Predictor',
  },
  // Time-Series Forecasting
  {
    id: 'ridge-walkforward',
    name: 'Walk-Forward Ridge Linear Learner',
    discipline: 'Time-Series Forecasting',
    subCategory: 'Regularized Cross-Sectional Regression',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/forecasting.ts · trainRidgeForecast',
    howItWorks:
      'Fits L2-regularized multivariate return weights over exponentially decayed technical, momentum, taker flow, basis, and multi-timeframe features strictly prior to evaluation bars.',
    accuracyRole: 'Primary low-variance drift estimator for 1h–30d return projections.',
    liveTargetTab: 'backtesting',
    liveTargetLabel: 'Backtesting Lab',
  },
  {
    id: 'holt-winters',
    name: 'Double-Exponential Trend & Volatility (Holt-Winters)',
    discipline: 'Time-Series Forecasting',
    subCategory: 'State-Space Smoothing',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/forecasting.ts · holtWintersTrend',
    howItWorks:
      'Separates local price level and local linear slope with adaptive damping so sudden exhaustion spikes decay realistically over longer forecast horizons.',
    accuracyRole: 'Prevents linear overshoot during extended rallies or sharp capitulations.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'har-rv-garch',
    name: 'HAR-RV + GARCH(1,1) Volatility Cone',
    discipline: 'Time-Series Forecasting',
    subCategory: 'Stochastic Volatility Modeling',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/advancedMlModels.ts · forecastHarRvGarchVolatility',
    howItWorks:
      'Blends heterogeneous autoregressive realized variance (short/medium/long memory) with GARCH(1,1) conditional variance persistence to project asymmetric price cones.',
    accuracyRole: 'Calibrates Stop Loss breathing room and TP1/TP2 probability bounds dynamically by volatility regime.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'quantile-gbm',
    name: 'Quantile Gradient Boosted Bounds (P10 / P50 / P90)',
    discipline: 'Time-Series Forecasting',
    subCategory: 'Distribution Forecasting',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/quant/advancedMlModels.ts · trainQuantileGbmBounds',
    howItWorks:
      'Trains stagewise boosted regression stumps optimizing pinball loss at the 10th, 50th, and 90th percentiles directly from historical feature rows.',
    accuracyRole: 'Computes non-Gaussian upside vs downside tail asymmetry for trade risk-reward scoring.',
    liveTargetTab: 'backtesting',
    liveTargetLabel: 'Backtesting Lab',
  },
  {
    id: 'knn-analogues',
    name: 'Cosine k-NN Historical Pattern Analogue Matcher',
    discipline: 'Time-Series Forecasting',
    subCategory: 'Non-Parametric Case Retrieval',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/forecasting.ts · knnAnalogueForecast',
    howItWorks:
      'Searches historical L2-normalized multi-factor market vectors via cosine similarity to measure realized forward outcomes of structurally identical setups.',
    accuracyRole: 'Captures nonlinear regime patterns that linear models smooth away.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Details',
  },
  // Quant / Algo Trading
  {
    id: 'hmm-regime',
    name: '4-State Hidden Markov Regime Classifier (HMM)',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Latent Regime Inference',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/advancedMlModels.ts · detectHmmMarketRegime',
    howItWorks:
      'Uses Gaussian log-likelihood emissions over trend, realized vol, choppiness, and volume surge with transition matrix persistence across Breakout, Uptrend, Chop, and Flush states.',
    accuracyRole: 'Suppresses low-quality sideways Chop setups and adjusts TP targets in Breakout vs Flush regimes.',
    liveTargetTab: 'accuracy',
    liveTargetLabel: 'Goal Accuracy',
  },
  {
    id: 'crypto-lead-lag',
    name: 'Crypto Cross-Asset VAR-X Lead-Lag Spillover Graph',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Cross-Asset Lead-Lag',
    markets: ['Crypto Spot/Perp', 'Alpha Zone'],
    moduleRef: 'server/quant/advancedMlModels.ts · computeCryptoLeadLagSpillover',
    howItWorks:
      'Computes lagged predictive beta across 1, 2, 3, and 6-bar horizons from BTC/ETH into altcoins while tracking ETH/BTC capital rotation and BTC dominance pressure.',
    accuracyRole: 'Detects BTC-led impulse spillovers and decoupled altcoin strength before lag catches up.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Crypto Desk',
  },
  {
    id: 'crypto-liq-term',
    name: 'Liquidation Cluster & Derivatives Term-Structure Model',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Derivatives Microstructure',
    markets: ['Crypto Spot/Perp'],
    moduleRef: 'server/quant/advancedMlModels.ts · computeCryptoLiquidationTermModel',
    howItWorks:
      'Analyzes cross-exchange funding z-scores, perp-spot basis velocity, OI expansion, whale long/short skew, and DVOL options skew to detect backwardation squeezes or contango flushes.',
    accuracyRole: 'Widens SL buffers around nearby stop-hunt liquidation clusters and flags overcrowded positioning.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'exec-cost-filter',
    name: 'Spread & L2 Depth-Impact Execution Filter',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Transaction Cost Analysis (TCA)',
    markets: ['Crypto Spot/Perp', 'Alpha Zone'],
    moduleRef: 'server/quant/advancedMlModels.ts · evaluateCryptoExecutionFilter',
    howItWorks:
      'Models live bid/ask spread bps, L2 book depth utilization slippage, and round-trip fee drag vs expected forecast move to tag Optimal, Tight Margin, or Cost Blocked setups.',
    accuracyRole: 'Prevents publishing thin short-horizon calls where trading fees and slippage exceed expected profit.',
    liveTargetTab: 'alpha_predictor',
    liveTargetLabel: 'Alpha Predictor',
  },
  {
    id: 'vpvr-liquidity-barrier',
    name: '28-Bin VPVR & Triple-Barrier Goal Calibration + Isotonic PAVA',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Probability Calibration & Barrier Design',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/forecasting.ts · computeLiquidityAdjustedBarrierProfile & advancedMlModels.ts · fitIsotonicCalibrationPava',
    howItWorks:
      'Snaps TP1/SL levels around heavy Point-of-Control / VAH / VAL volume shelves, scores Triple-Barrier goal odds, and calibrates confidence via monotonic Isotonic (PAVA) bins.',
    accuracyRole: 'Aligns reported confidence probabilities directly with real audited TP1 hit rates.',
    liveTargetTab: 'accuracy',
    liveTargetLabel: 'Goal Accuracy',
  },
  {
    id: 'stock-quant-suite',
    name: 'Equity Residual Factor + Kalman/OU + Options GEX & Gap/PEAD',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Institutional Equities Suite',
    markets: ['US Equities'],
    moduleRef: 'server/quant/advancedMlModels.ts · computeStockIdiosyncraticFactor / estimateKalmanOuMeanReversion / computeStockOptionsSkewGex / computeStockGapPeadModel',
    howItWorks:
      'Decomposes stock alpha from SPY + sector ETF beta, estimates Kalman Ornstein-Uhlenbeck half-life, extracts Options IV/Max Pain/GEX pin levels, and adjusts for overnight gap & earnings PEAD drift.',
    accuracyRole: 'Specializes stock signals for Wall Street market microstructure, gap openings, and options expiry pinning.',
    liveTargetTab: 'stock_detail',
    liveTargetLabel: 'Equity Intelligence',
  },
  {
    id: 'alpha-hazard-dex',
    name: 'Alpha Rug/Hazard Survival & DEX-to-CEX Lead-Lag',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Early-Token Risk Scoring',
    markets: ['Alpha Zone'],
    moduleRef: 'server/quant/advancedMlModels.ts · computeAlphaHazardRisk / computeDexCexLeadLag',
    howItWorks:
      'Scores liquidity thinness, FDV/MCap unlock overhang, extreme tail whipsaw hazard, and on-chain DEX vs CEX volume lead ratios before issuing Alpha Long calls.',
    accuracyRole: 'Filters fragile micro-cap tokens prone to sudden liquidity pulls or CEX listing dumps.',
    liveTargetTab: 'alpha_predictor',
    liveTargetLabel: 'Alpha Predictor',
  },
  // On-Chain / Anomaly
  {
    id: 'vpin-anomaly',
    name: 'VPIN Toxicity & Order-Flow Fakeout Anomaly Detector',
    discipline: 'On-Chain / Anomaly',
    subCategory: 'Microstructure Toxicity',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/advancedMlModels.ts · scoreMicrostructureBreakout',
    howItWorks:
      'Measures Volume-Synchronized Probability of Informed Trading (VPIN) order imbalance and candle wick absorption to distinguish genuine institutional breakouts from liquidity traps.',
    accuracyRole: 'Applies conviction penalties and flags Fakeout Risk before chasing thin breakout wicks.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'onchain-netflow-whale',
    name: 'CoinMetrics Netflow + DeFiLlama TVL & Live Whale Tape Scanner',
    discipline: 'On-Chain / Anomaly',
    subCategory: 'On-Chain Flow & Whale Telemetry',
    markets: ['Crypto Spot/Perp', 'Alpha Zone'],
    moduleRef: 'server/services/onChainService.ts · getOnChainWhaleOverview / fetchWhaleTapeForSymbol',
    howItWorks:
      'Ingests exchange inflow/outflow reserves, active address growth, stablecoin mint/burn velocity, chain TVL shifts, and real-time block-size exchange prints ($25K+ prints).',
    accuracyRole: 'Confirms exchange accumulation vs distribution anomalies alongside technical price action.',
    liveTargetTab: 'onchain',
    liveTargetLabel: 'On-Chain & Whale Flow',
  },
  // NLP
  {
    id: 'gemini-nlp-desk',
    name: 'Gemini Structured Institutional Briefing & Terminal Q&A',
    discipline: 'NLP',
    subCategory: 'LLM Financial Reasoning',
    markets: ['Platform AI', 'Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/services/aiService.ts · generateCoinIntelligenceReport / runAiResearchQuery',
    howItWorks:
      'Synthesizes SMC levels, VPVR nodes, derivatives skew, macro catalysts, and quantitative forecasts into strict JSON-schema scenario plans and natural-language terminal queries.',
    accuracyRole: 'Translates multi-model numerical telemetry into structured institutional trade briefs and scenario trees.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'AI Terminal',
  },
  // Newly Shipped Next-Tier Suite (12/12 Active in Production)
  {
    id: 'patchtst-itransformer',
    name: 'PatchTST / iTransformer Cross-Horizon Forecaster',
    discipline: 'Deep Learning',
    subCategory: 'Cross-Channel Patch Attention',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · computePatchTstCrossHorizonForecast (wired in forecasting.ts & alphaPredictor.ts)',
    howItWorks:
      'Embeds overlapping 4-bar return, candle-body, volume-z, and realized-vol patches and runs scaled dot-product attention paired with iTransformer BTC cross-channel synchronization.',
    accuracyRole: 'Blends patch-level sequence attention into 1h–30d ensemble targets to reduce regime-transition error.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'temporal-gnn-contagion',
    name: 'Temporal Graph Neural Network (GNN) Asset Contagion Model',
    discipline: 'Deep Learning',
    subCategory: 'Dynamic Graph Message Passing',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · computeTemporalGnnContagion (wired in forecasting.ts & alphaPredictor.ts)',
    howItWorks:
      'Builds dynamic rolling correlation adjacency weights across Target, Leader (BTC/SPY), Cluster (ETH/Sector), and Market Breadth nodes and executes 2-hop non-linear message passing.',
    accuracyRole: 'Detects synchronized rallies, contagion selloffs, and decoupled idiosyncratic alpha across asset clusters.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'ppo-dynamic-exit',
    name: 'Offline PPO Dynamic Trailing Stop & Partial Take-Profit Agent',
    discipline: 'Reinforcement Learning',
    subCategory: 'Actor-Critic Exit Policy',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · evaluatePpoDynamicExitPolicy (wired in forecasting.ts & paperTradingService.ts)',
    howItWorks:
      'Evaluates unrealized R-multiple, ATR volatility, VPIN flow toxicity, and HMM flush risk to emit Hold, Trail Breakeven, Partial Scale-Out, or Tighten Stop policies.',
    accuracyRole: 'Protects open trade profits ahead of exhaustion spikes and adverse order-flow reversals.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'safe-rl-kelly',
    name: 'Safe-RL Fractional Kelly Portfolio Heat & Sizing Policy',
    discipline: 'Reinforcement Learning',
    subCategory: 'Drawdown-Constrained Sizing',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · computeSafeRlFractionalKelly (wired in forecasting.ts & alphaPredictor.ts)',
    howItWorks:
      'Combines calibrated TP1 hit probability and risk/reward payoff into a constrained quarter-Kelly multiplier (0.25x–1.25x) penalized by drawdown budget and VPIN/event shock risk.',
    accuracyRole: 'Scales position riskPct down automatically during correlated drawdowns and event shocks while sizing up clean high-edge setups.',
    liveTargetTab: 'alpha_predictor',
    liveTargetLabel: 'Alpha Predictor',
  },
  {
    id: 'hawkes-l2-obi',
    name: 'Self-Exciting Hawkes Process & Multi-Level L2 Order Book Imbalance',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Order-Flow Microstructure',
    markets: ['Crypto Spot/Perp', 'Alpha Zone'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · computeHawkesOrderBookImbalance (wired in forecasting.ts)',
    howItWorks:
      'Models clustering of aggressive buy/sell arrivals via exponential decay paired with depth-weighted top-5 L2 bid/ask queue imbalance to capture short-horizon pressure.',
    accuracyRole: 'Improves 15m–4h tactical entry precision and adjusts ensemble tilt when order-book bids or asks are actively swept.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'adaptive-conformal-bounds',
    name: 'Adaptive Conformal Prediction Uncertainty Intervals',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Finite-Sample Uncertainty Calibration',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · computeAdaptiveConformalBounds (wired in forecasting.ts)',
    howItWorks:
      'Computes asymmetric P90 nonconformity residuals from rolling out-of-sample errors and live PostgreSQL conformal quantiles to widen or tighten price bands dynamically.',
    accuracyRole: 'Provides distribution-free 90% coverage bounds even during fat-tailed breakouts and liquidation flushes.',
    liveTargetTab: 'accuracy',
    liveTargetLabel: 'Goal Accuracy',
  },
  {
    id: 'catalyst-news-nlp',
    name: 'Real-Time Macro & Token Catalyst Sentiment Scoring',
    discipline: 'NLP',
    subCategory: 'Event-Shock Polarity Engine',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities', 'Platform AI'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · scoreCatalystNewsSentiment (wired in forecasting.ts & aiService.ts)',
    howItWorks:
      'Scores macro calendar releases (FOMC, CPI, NFP), token unlocks, earnings surprises, and news headlines with time-decay proximity weighting into numeric polarity & shock risk.',
    accuracyRole: 'Dampens counter-trend exposure and scales risk down ahead of high-impact binary catalysts.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'vector-quant-rag',
    name: 'TF-IDF Cosine Vector Earnings & Call Post-Mortem RAG Analyst',
    discipline: 'NLP',
    subCategory: 'Retrieval-Augmented Research Memory',
    markets: ['Platform AI', 'Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · queryQuantRagContext (wired in aiService.ts)',
    howItWorks:
      'Indexes historical graded bull_bear_calls post-mortems from PostgreSQL alongside upcoming macro/crypto catalysts using TF-IDF log-weighted cosine similarity ranking.',
    accuracyRole: 'Grounds AI Terminal answers and institutional reports in real realized track-record outcomes instead of generic prose.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'AI Terminal',
  },
  {
    id: 'bsts-macro-kalman',
    name: 'Bayesian Structural Time Series (BSTS) Trend + Macro Regressors',
    discipline: 'Time-Series Forecasting',
    subCategory: 'State-Space Kalman Decomposition',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · computeBstsMacroForecast (wired in forecasting.ts)',
    howItWorks:
      'Decomposes price paths into damped Local Linear Trend and slope via forward Kalman filtering combined with macro covariates (BTC Dominance, Market Breadth, and VIX).',
    accuracyRole: 'Stabilizes 7d–30d swing horizon drift estimates with Bayesian posterior variance tracking.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'boosted-meta-labeler',
    name: 'Boosted Decision-Stump Meta-Labeler (Primary Trade Filter)',
    discipline: 'Time-Series Forecasting',
    subCategory: 'Triple-Barrier Meta Classification',
    markets: ['Crypto Spot/Perp', 'Alpha Zone', 'US Equities'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · scoreBoostedMetaLabeler (wired in forecasting.ts)',
    howItWorks:
      'Trains stagewise boosted classification stumps directly over historical Triple-Barrier metaHit outcomes conditioned on HMM breakout odds, VPIN toxicity, and event shock risk.',
    accuracyRole: 'Filters low-probability chop trades and surfaces the #1 quantitative driver explaining each setup win probability.',
    liveTargetTab: 'coin',
    liveTargetLabel: 'Coin Intelligence',
  },
  {
    id: 'iforest-alpha-anomaly',
    name: 'Isolation Forest + Autoencoder Wash-Trade & Smart-Wallet Detector',
    discipline: 'On-Chain / Anomaly',
    subCategory: 'Manifold Outlier Quarantine',
    markets: ['Alpha Zone', 'Crypto Spot/Perp'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · detectIsolationForestWashAndSmartWallet (wired in alphaPredictor.ts & onChainService.ts)',
    howItWorks:
      'Projects 5D microstructure vectors (Vol/Liq churn, cross-venue spread, DEX buy/sell skew, flow acceleration, and avg ticket USD) to separate wash-trade outliers from smart-wallet accumulation.',
    accuracyRole: 'Quarantines wash-traded Alpha tokens with conviction penalties while elevating genuine large-ticket smart-wallet flow.',
    liveTargetTab: 'alpha_predictor',
    liveTargetLabel: 'Alpha Predictor',
  },
  {
    id: 'stablecoin-cex-anomaly',
    name: 'Stablecoin Mint Velocity & Large CEX Deposit Spike Early Warning',
    discipline: 'On-Chain / Anomaly',
    subCategory: 'On-Chain Liquidity Shock Scanner',
    markets: ['Crypto Spot/Perp', 'Alpha Zone'],
    moduleRef: 'server/quant/nextGenMlSuite.ts · detectStablecoinAndCexDepositAnomaly (wired in onChainService.ts)',
    howItWorks:
      'Monitors 7D CoinMetrics exchange inflow sigma-spikes paired with heavy sell-side whale block tape prints and 24H/7D DeFiLlama stablecoin mint velocity.',
    accuracyRole: 'Flags pre-flush CEX deposit walls and fresh dry-powder mint surges directly inside On-Chain & Whale Flow.',
    liveTargetTab: 'onchain',
    liveTargetLabel: 'On-Chain & Whale Flow',
  },
  // Phase 1–3 Data Foundation, Quantitative Tail-Risk, Shadow Benchmarks & Hybrid pgvector RAG
  {
    id: 'ws-l2-data-foundation',
    name: 'Persistent Binance + Bybit WS Collector, L2 Depth Store & Gap Auto-Repair',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Phase 1 Data Foundation (Cloud SQL)',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/services/dataFoundationService.ts · flushPendingMarketTicks / captureOrderBookSnapshots / scanMarketDataQuality',
    howItWorks:
      'Aggregates simultaneous Binance Spot and Bybit V5 Spot/Linear WS ticks into Cloud SQL 1m buckets alongside sampled top-10 L2 depth snapshots and rolling 8-sigma gap/outlier repair.',
    accuracyRole: 'Eliminates look-ahead stale gaps and builds the clean historical microstructure store powering realistic execution replay.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'Data Ops & Execution Lab',
  },
  {
    id: 'l2-execution-simulator',
    name: 'L2-Depth, Queue Latency & Funding Historical Execution Simulator',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Transaction Cost & Fill Replay',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/services/dataFoundationService.ts · simulateHistoricalExecution / runAndPersistExecutionSimulation',
    howItWorks:
      'Evaluates historical fills under configurable maker/taker bps, queue latency ms, Cloud SQL L2 depth impact slippage, and 8h perpetual funding carry to isolate net-of-cost Sharpe.',
    accuracyRole: 'Prevents overestimating edge on thin high-turnover strategies and supplies realistic replay transitions to Offline CQL.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'Execution Simulator',
  },
  {
    id: 'risk-parity-hrp-allocator',
    name: 'Ledoit-Wolf Shrinkage Covariance, Risk-Parity (ERC) & HRP Allocator',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Portfolio Risk Optimization',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/quant/portfolioRiskEngine.ts · computeLedoitWolfCovariance / computeRiskParityWeights / computeHrpWeights',
    howItWorks:
      'Stabilizes multi-asset Crypto + Equity covariance via Ledoit-Wolf shrinkage, computes Equal Risk Contribution weights, and performs matrix-inversion-free Hierarchical Risk Parity bisection.',
    accuracyRole: 'Balances portfolio risk budgets across correlated regimes instead of concentrating capital in high-beta altcoins.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'Risk-Parity Desk',
  },
  {
    id: 'copula-evt-tail-engine',
    name: 'Student-t Copula Tail Dependence & EVT Generalized Pareto Engine',
    discipline: 'Quant / Algo Trading',
    subCategory: 'Extreme Tail Risk & Heat Cap',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/quant/portfolioRiskEngine.ts · estimateEvtGpdTail / computeStudentTCopulaTailDependence',
    howItWorks:
      'Fits Peaks-Over-Threshold GPD tails to estimate 95%/99% EVT VaR & Expected Shortfall and measures Student-t lower-tail crash dependence across baskets to trigger automatic heat scaling.',
    accuracyRole: 'Detects joint crash correlation spikes early and caps aggregate beta-adjusted exposure when tail dependence exceeds 72%.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'Copula + EVT Desk',
  },
  {
    id: 'smart-wallet-cohorts',
    name: 'Smart Wallet Behavioral Cohort Intelligence (Accumulator / MM / Distributor)',
    discipline: 'On-Chain / Anomaly',
    subCategory: 'Entity Flow Clustering',
    markets: ['Crypto Spot/Perp', 'Alpha Zone'],
    moduleRef: 'server/quant/portfolioRiskEngine.ts · clusterSmartWalletCohorts',
    howItWorks:
      'Clusters live Binance & Bybit institutional block prints by ticket percentile, directional persistence, and rapid cross-side inventory flips into Early Accumulator, CEX Market Maker, and Exit Distributor cohorts.',
    accuracyRole: 'Distinguishes organic accumulation absorption from two-sided market-making churn and large distribution walls.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'Wallet Cohorts',
  },
  {
    id: 'tft-shadow-benchmark',
    name: 'Temporal Fusion Transformer (TFT) Variable-Selection Shadow Benchmark',
    discipline: 'Deep Learning',
    subCategory: 'Purged Shadow Benchmark',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/quant/benchmarkModels.ts · computeTftVariableSelectionForecast (Purged 5-Fold CV)',
    howItWorks:
      'Applies softmax Variable Selection gating across momentum, realized vol, volume shock, wick absorption, and mean-reversion covariates followed by causal temporal attention.',
    accuracyRole: 'Evaluated strictly out-of-sample with 4-bar embargo against PatchTST & TCN-Seq before any ensemble promotion.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'AI Terminal',
  },
  {
    id: 'causal-bilstm-benchmark',
    name: 'Causal Sequence Attention (Bi-LSTM Leakage-Free Baseline)',
    discipline: 'Deep Learning',
    subCategory: 'Purged Shadow Benchmark',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/quant/benchmarkModels.ts · computeCausalBiLstmBaselineForecast',
    howItWorks:
      'Enforces strict causal gating t <= T across fast/slow gated cell memories so recurrent sequence comparisons avoid future-bar look-ahead leakage in walk-forward tests.',
    accuracyRole: 'Provides an honest recurrent baseline in the Model Registry leaderboard.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'AI Terminal',
  },
  {
    id: 'offline-cql-critic',
    name: 'Offline Conservative Q-Learning (CQL) Policy Critic',
    discipline: 'Reinforcement Learning',
    subCategory: 'Offline Trajectory RL',
    markets: ['Crypto Spot/Perp', 'US Equities'],
    moduleRef: 'server/quant/benchmarkModels.ts · evaluateOfflineCqlPolicy',
    howItWorks:
      'Trains a conservative state-action value critic over net-of-cost Historical Execution Simulator trajectories, penalizing sparse or out-of-distribution action Q-values.',
    accuracyRole: 'Scores whether net-of-slippage historical replays support Long, Short, or Hold discipline without overfitting optimistic fills.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'Execution Simulator',
  },
  {
    id: 'edgar-hybrid-pgvector-rag',
    name: 'SEC EDGAR (8-K/10-Q/13F), Token Unlock & Hybrid pgvector + tsvector RRF RAG',
    discipline: 'NLP',
    subCategory: 'Hybrid Vector + Full-Text RRF',
    markets: ['Platform AI', 'US Equities', 'Crypto Spot/Perp'],
    moduleRef: 'server/services/edgarCatalystService.ts & server/services/hybridRagService.ts · gemini-embedding-2 + RRF',
    howItWorks:
      'Polls official SEC EDGAR submissions alongside token unlock cliffs and graded call post-mortems, indexing 768-D embeddings in PostgreSQL pgvector HNSW + tsvector GIN fused via Reciprocal Rank Fusion.',
    accuracyRole: 'Grounds terminal research and catalyst alerts in verifiable Cloud SQL citations rather than ungrounded summaries.',
    liveTargetTab: 'terminal',
    liveTargetLabel: 'Hybrid RAG Desk',
  },
];

const RECOMMENDED_COUNT = 0;

const DISCIPLINE_OPTIONS: ModelDiscipline[] = [
  'all',
  'Deep Learning',
  'Reinforcement Learning',
  'Quant / Algo Trading',
  'NLP',
  'Time-Series Forecasting',
  'On-Chain / Anomaly',
];

interface ModelRegistryViewProps {
  onNavigateTab: (tab: string) => void;
}

export const ModelRegistryView: React.FC<ModelRegistryViewProps> = ({ onNavigateTab }) => {
  const { getToken } = useAuth();

  const [sectionTab, setSectionTab] = useState<'active' | 'benchmarks' | 'roadmap'>('active');
  const [disciplineFilter, setDisciplineFilter] = useState<ModelDiscipline>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [calibration, setCalibration] = useState<MlCalibrationSnapshot | null>(null);
  const [engineVersion, setEngineVersion] = useState<string>('v3.9.10');
  const [loadingCalib, setLoadingCalib] = useState(false);

  const [benchmarks, setBenchmarks] = useState<BenchmarkRow[]>([]);
  const [loadingBench, setLoadingBench] = useState(false);
  const [runningBench, setRunningBench] = useState(false);
  const [benchSymbol, setBenchSymbol] = useState('BTC');
  const [benchAssetClass, setBenchAssetClass] = useState<'crypto' | 'stock'>('crypto');
  const [benchError, setBenchError] = useState<string | null>(null);

  const loadCalibrationTelemetry = async () => {
    setLoadingCalib(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/versions', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        engineVersion?: string;
        calibration?: MlCalibrationSnapshot;
      };
      if (json.engineVersion) setEngineVersion(json.engineVersion);
      if (json.calibration) setCalibration(json.calibration);
    } catch {
      // non-fatal telemetry fetch
    } finally {
      setLoadingCalib(false);
    }
  };

  const loadBenchmarks = async () => {
    setLoadingBench(true);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await siteFetch('/api/models/benchmarks', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const j = await res.json();
        setBenchmarks(Array.isArray(j.benchmarks) ? j.benchmarks : []);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingBench(false);
    }
  };

  const handleRunBenchmarks = async () => {
    setRunningBench(true);
    setBenchError(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/models/benchmarks/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          symbol: benchSymbol.trim().toUpperCase() || 'BTC',
          assetClass: benchAssetClass,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setBenchmarks(Array.isArray(j.benchmarks) ? j.benchmarks : []);
    } catch (err) {
      setBenchError(err instanceof Error ? err.message : 'Benchmark run failed.');
    } finally {
      setRunningBench(false);
    }
  };

  useEffect(() => {
    void loadCalibrationTelemetry();
    void loadBenchmarks();
  }, []);

  const filteredActive = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ACTIVE_WORKING_MODELS.filter((m) => {
      if (disciplineFilter !== 'all' && m.discipline !== disciplineFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.discipline.toLowerCase().includes(q) ||
        m.subCategory.toLowerCase().includes(q) ||
        m.howItWorks.toLowerCase().includes(q) ||
        m.markets.some((mk) => mk.toLowerCase().includes(q))
      );
    });
  }, [disciplineFilter, searchQuery]);

  const disciplineCounts = useMemo(() => {
    const counts: Record<string, { active: number }> = {};
    for (const d of DISCIPLINE_OPTIONS) {
      if (d === 'all') continue;
      counts[d] = {
        active: ACTIVE_WORKING_MODELS.filter((m) => m.discipline === d).length,
      };
    }
    return counts;
  }, []);

  return (
    <div className="space-y-6">
      {/* Header & Overview Metrics */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 dark:border-white/[0.07] pb-4">
          <div className="space-y-1 max-w-3xl">
            <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-slate-50 tracking-tight flex items-center gap-2.5">
              <BrainCircuit className="w-6 h-6 text-sky-500 dark:text-sky-400 shrink-0" />
              <span>AI, Deep Learning, RL &amp; Quant Model Architecture</span>
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Complete audited inventory of all {ACTIVE_WORKING_MODELS.length} machine learning, deep sequence, reinforcement learning, quantitative algo, NLP/RAG, time-series, and on-chain anomaly models running live in production across Crypto, Alpha Zone, US Equities, and AI Terminal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadCalibrationTelemetry()}
              disabled={loadingCalib}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#080C14] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingCalib ? 'animate-spin' : ''}`} />
              <span>Refresh Telemetry</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('version')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <span>Version &amp; Upgrades</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Clean Single-Elevation Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Working Models Live</div>
            <div className="text-xl font-mono font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {ACTIVE_WORKING_MODELS.length}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Next-Tier Shipped</div>
            <div className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              12 / 12
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active Engine</div>
            <div className="text-xl font-mono font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {engineVersion}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Calibrated Samples</div>
            <div className="text-xl font-mono font-bold text-slate-900 dark:text-slate-50 mt-1 tabular-nums">
              {calibration ? calibration.sampleCount.toLocaleString() : '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Goal Hit Rate</div>
            <div className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {calibration?.goalHitRatePct != null
                ? `${calibration.goalHitRatePct.toFixed(1)}%`
                : '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs text-slate-500 dark:text-slate-400">Directional Accuracy</div>
            <div className="text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {calibration?.directionalAccPct != null
                ? `${calibration.directionalAccPct.toFixed(1)}%`
                : '—'}
            </div>
          </div>
        </div>

        {/* 6-Discipline Matrix Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          {(DISCIPLINE_OPTIONS.filter((d) => d !== 'all') as Array<Exclude<ModelDiscipline, 'all'>>).map(
            (disc) => {
              const info = disciplineCounts[disc];
              const isSelected = disciplineFilter === disc;
              return (
                <button
                  key={disc}
                  type="button"
                  onClick={() => setDisciplineFilter(isSelected ? 'all' : disc)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    isSelected
                      ? 'bg-sky-500/15 border-sky-400/60 text-slate-900 dark:text-slate-50'
                      : 'bg-slate-50 dark:bg-[#080C14] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="font-semibold truncate">{disc}</div>
                  <div className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                    {info.active} live in production
                  </div>
                </button>
              );
            }
          )}
        </div>
      </section>

      {/* Segmented View Tabs + Search + Filter Bar */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-4">
          <div className="inline-flex flex-wrap rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] p-1 self-start">
            <button
              type="button"
              onClick={() => setSectionTab('active')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sectionTab === 'active'
                  ? 'bg-white dark:bg-[#152033] text-sky-600 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Active Models Working Right Now ({filteredActive.length})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('benchmarks')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sectionTab === 'benchmarks'
                  ? 'bg-white dark:bg-[#152033] text-sky-600 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Out-of-Sample Benchmark Leaderboard ({benchmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('roadmap')}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sectionTab === 'roadmap'
                  ? 'bg-white dark:bg-[#152033] text-sky-600 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Phase 1–3 Architecture ({RECOMMENDED_COUNT})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 md:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by model, discipline, or market..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            {disciplineFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setDisciplineFilter('all')}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
              >
                Show All 6 Disciplines
              </button>
            )}
          </div>
        </div>

        {/* Section 1: Active Working Models */}
        {sectionTab === 'active' ? (
          filteredActive.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No active models match your current filter. Clear the search or discipline filter to view all {ACTIVE_WORKING_MODELS.length} models.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/[0.07]">
              {filteredActive.map((m, idx) => (
                <article
                  key={m.id}
                  className="py-4 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4"
                >
                  <div className="space-y-2 max-w-4xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span className="text-sky-600 dark:text-sky-400 font-semibold">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-700 dark:text-slate-200 font-medium">
                        {m.discipline}
                      </span>
                      <span aria-hidden="true">/</span>
                      <span>{m.subCategory}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Active in Production
                      </span>
                    </div>

                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50">
                      {m.name}
                    </h3>

                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {m.howItWorks}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                      <span>
                        <strong className="text-slate-700 dark:text-slate-300 font-semibold">
                          Coverage:
                        </strong>{' '}
                        {m.markets.join(', ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        <strong className="text-slate-700 dark:text-slate-300 font-semibold">
                          Accuracy Role:
                        </strong>{' '}
                        {m.accuracyRole}
                      </span>
                    </div>

                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-500">
                      Codepath: {m.moduleRef}
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center lg:pt-2">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(m.liveTargetTab)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-[#080C14] hover:border-sky-400/50 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                    >
                      <span>Open {m.liveTargetLabel}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : sectionTab === 'benchmarks' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Purged &amp; Embargoed Walk-Forward Head-to-Head Leaderboard
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compares Live Ensemble models (PatchTST, TCN-Seq) vs Shadow Benchmarks (TFT, Causal Bi-LSTM, Offline CQL) strictly out-of-sample (5 folds, 4-bar embargo)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={benchSymbol}
                  onChange={(e) => setBenchSymbol(e.target.value.toUpperCase())}
                  placeholder="BTC / NVDA"
                  className="w-24 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-white/[0.1] text-xs font-mono uppercase"
                />
                <select
                  value={benchAssetClass}
                  onChange={(e) => setBenchAssetClass(e.target.value as 'crypto' | 'stock')}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-white/[0.1] text-xs"
                >
                  <option value="crypto">Crypto</option>
                  <option value="stock">US Equity</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleRunBenchmarks()}
                  disabled={runningBench}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  {runningBench ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{runningBench ? 'Evaluating 5 Folds...' : 'Run Benchmark Suite'}</span>
                </button>
              </div>
            </div>

            {benchError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                {benchError}
              </div>
            )}

            {loadingBench ? (
              <div className="space-y-2 animate-pulse">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-10 rounded-lg bg-slate-100 dark:bg-white/[0.04]" />
                ))}
              </div>
            ) : benchmarks.length === 0 ? (
              <div className="py-10 text-center space-y-2 text-xs text-slate-500">
                <p>No Cloud SQL benchmark evaluations saved yet. Run the 5-fold purged walk-forward benchmark suite above.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono">
                  <thead className="text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2 pr-3 text-left">Model</th>
                      <th className="py-2 pr-3 text-left">Status</th>
                      <th className="py-2 pr-3 text-right">Samples</th>
                      <th className="py-2 pr-3 text-right">Dir Acc</th>
                      <th className="py-2 pr-3 text-right">Brier</th>
                      <th className="py-2 pr-3 text-right">Win Rate</th>
                      <th className="py-2 pr-3 text-right">Net Sharpe</th>
                      <th className="py-2 pr-3 text-right">Profit Factor</th>
                      <th className="py-2 text-left">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                    {benchmarks.map((b) => (
                      <tr key={b.modelKey}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{b.modelName}</div>
                          <div className="text-[10px] text-slate-500">{b.discipline} · {b.horizon}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className={b.status === 'Live Ensemble' ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                            {b.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{b.sampleCount}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-sky-400">{b.directionalAccPct}%</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{b.brierScore}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{b.winRatePct}%</td>
                        <td className={`py-2.5 pr-3 text-right tabular-nums font-semibold ${b.netSharpe >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {b.netSharpe}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{b.profitFactor}</td>
                        <td className="py-2.5 text-[11px] font-sans text-slate-500 max-w-xs truncate">{b.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="py-10 px-4 text-center space-y-3">
            <h3 className="text-base font-display font-bold text-emerald-600 dark:text-emerald-400">
              All {ACTIVE_WORKING_MODELS.length} Production &amp; Phase 1–3 Quant, Data, RL, Tail-Risk &amp; Hybrid RAG Modules Are Live
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-3xl mx-auto">
              Phase 1 (Binance+Bybit WS 1m Collector, L2 Depth Snapshots, Gap Detection &amp; Auto-Repair, Historical Execution Simulator), Phase 2 (Ledoit-Wolf Risk-Parity &amp; HRP, Student-t Copula + EVT GPD Tail Risk, Smart Wallet Cohorts), and Phase 3 (Shadow TFT, Causal Bi-LSTM, Offline CQL, SEC EDGAR + Token Unlock Hybrid pgvector RRF RAG) are deployed on Cloud SQL.
            </p>
            <div className="pt-1 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setSectionTab('benchmarks')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <span>Open Out-of-Sample Leaderboard</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSectionTab('active')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <span>View All {ACTIVE_WORKING_MODELS.length} Active Models</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
