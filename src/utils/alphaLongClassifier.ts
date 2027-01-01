import { AlphaTokenRecord } from '../types/quant.ts';
import {
  computeAlphaHazardRisk,
  computeDexCexLeadLag,
  scoreAlphaContextualBandit,
} from '../../server/quant/advancedMlModels.ts';

export type AlphaLongSetupTier = 'Breakout Leader' | 'Accumulation Watch' | 'Early Momentum';
export type AlphaLongResearchMode = 'strict' | 'balanced';
export type AlphaLongResearchGrade = 'A+' | 'A' | 'B+' | 'B';

export interface AlphaLongCandleAudit {
  verified: boolean;
  timeframe: string;
  candleSource: string;
  rsi14: number | null;
  ema20: number | null;
  ema50: number | null;
  atrPct: number | null;
  vwapDistPct: number | null;
  spreadPct: number | null;
  trendLabel: string;
  smcBias: 'bullish' | 'bearish' | 'neutral' | null;
  tp1AtrMultiple: number | null;
  barrierModelLabel?: string | null;
}

export interface AlphaLongCandidate {
  token: AlphaTokenRecord;
  probabilityScore: number; // 35..96 long likelihood score
  tier: AlphaLongSetupTier;
  researchGrade: AlphaLongResearchGrade;
  confluenceCount: number; // 1..5 independent quantitative pillars aligned
  tp1ReachabilityPct: number; // 35..94 realistic 24H TP1 hit likelihood
  researchSummary: string;
  reasons: string[];
  riskFlags: string[];
  isGuarded: boolean;
  rangePositionPct: number | null;
  volumeToLiquidityRatio: number | null;
  entryZoneLow: number;
  entryZoneHigh: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  riskReward1: number;
  candleAudit?: AlphaLongCandleAudit | null;
  postTgePhase?: 'fresh_tge' | 'unlock_watch' | 'seasoned' | null;
  dexNetBuyShare1hPct?: number | null;
  alphaMlTelemetry?: {
    hazardScorePct: number;
    survivalProbPct: number;
    hazardTier: 'low_risk' | 'elevated_dilution' | 'high_hazard';
    dexCexLeadStatus: 'dex_accumulating' | 'dex_distributing' | 'wash_suspect' | 'neutral';
    contextualBanditScorePct: number;
  };
}

export interface AlphaLongClassifierOptions {
  includeGuarded?: boolean;
  minScore?: number;
  researchMode?: AlphaLongResearchMode;
  maxCandidates?: number | null;
}

export interface AlphaLongRejectionBreakdown {
  thinVolumeOrLiquidity: number;
  overextendedOrBlowoff: number;
  weakMomentumOrRange: number;
  dilutionOrChurn: number;
  lowConfluence: number;
  scoreBelowThreshold: number;
}

export interface AlphaLongClassificationResult {
  candidates: AlphaLongCandidate[];
  qualifiedCount: number;
  evaluatedCount: number;
  rejectedResearchCount: number;
  rejectionBreakdown: AlphaLongRejectionBreakdown;
  researchMode: AlphaLongResearchMode;
  shortlistCapped: boolean;
  guardedCount: number;
  binanceCount: number;
  bybitCount: number;
  catalystCount: number;
}

export interface AlphaLongResearchResponse extends AlphaLongClassificationResult {
  universeCount: number;
  preScreenCount: number;
  candleVerifiedPassedCount: number;
  candleRejectedCount: number;
  candleRejectionReasons: {
    overboughtRsi: number;
    bearishTrend: number;
    overextendedFromEma: number;
    wideSpread: number;
    insufficientDepth: number;
  };
  deepResearchActive: boolean;
  lastUpdated: number;
}

function fmtSignedPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

export function roundAlphaLongPrice(price: number, ref: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const scale = Math.max(Math.abs(ref || 0), Math.abs(price));
  if (scale >= 100) return Number(price.toFixed(2));
  if (scale >= 1) return Number(price.toFixed(4));
  if (scale >= 0.01) return Number(price.toFixed(5));
  if (scale >= 0.0001) return Number(price.toFixed(7));
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(scale)));
  const decimals = Math.min(12, Math.max(7, leadingZeros + 5));
  return Number(price.toFixed(decimals));
}

export interface AlphaPostTgeLifecycleResult {
  phase: 'fresh_tge' | 'unlock_watch' | 'seasoned';
  hoursSinceListing: number | null;
  fdvToMcapRatio: number | null;
  momentumDecayFactor: number;
  scoreDelta: number;
  reachDelta: number;
  label: string;
  riskWarning: string | null;
}

export function computeAlphaPostTgeLifecycle(params: {
  listingTime?: number | null;
  onlineTge?: boolean;
  onlineAirdrop?: boolean;
  bnExclusive?: boolean;
  fdvUsd?: number | null;
  marketCapUsd?: number | null;
  change24hPct?: number | null;
  nowMs?: number;
}): AlphaPostTgeLifecycleResult {
  const nowMs = params.nowMs ?? Date.now();
  const hoursSinceListing =
    typeof params.listingTime === 'number' &&
    Number.isFinite(params.listingTime) &&
    params.listingTime > 0 &&
    params.listingTime <= nowMs
      ? Number(((nowMs - params.listingTime) / 3_600_000).toFixed(1))
      : null;

  const fdvToMcapRatio =
    typeof params.marketCapUsd === 'number' &&
    typeof params.fdvUsd === 'number' &&
    params.marketCapUsd > 0 &&
    params.fdvUsd > 0
      ? Number((params.fdvUsd / params.marketCapUsd).toFixed(2))
      : null;

  const chg = typeof params.change24hPct === 'number' && Number.isFinite(params.change24hPct)
    ? params.change24hPct
    : 0;
  const hasUnlockEvent = Boolean(params.onlineTge || params.onlineAirdrop || params.bnExclusive);

  let phase: AlphaPostTgeLifecycleResult['phase'] = 'seasoned';
  if (
    (hoursSinceListing !== null && hoursSinceListing <= 72) ||
    (hoursSinceListing === null && params.onlineTge)
  ) {
    phase = 'fresh_tge';
  } else if (
    (hoursSinceListing !== null && hoursSinceListing > 72 && hoursSinceListing <= 336) ||
    (hasUnlockEvent && fdvToMcapRatio !== null && fdvToMcapRatio >= 4.5)
  ) {
    phase = 'unlock_watch';
  }

  let momentumDecayFactor = 1.0;
  let scoreDelta = 0;
  let reachDelta = 0;
  let label = 'Seasoned Alpha Float';
  let riskWarning: string | null = null;

  if (phase === 'fresh_tge') {
    const ageH = hoursSinceListing ?? 24;
    label = hoursSinceListing !== null ? `Fresh TGE (${Math.round(ageH)}h)` : 'Fresh TGE Window';
    if (ageH <= 24 && chg >= 24) {
      momentumDecayFactor = 0.72;
      scoreDelta = -6;
      reachDelta = -5;
      riskWarning = `Post-TGE vertical pump (${Math.round(ageH)}h old): high airdrop claim & early profit-taking decay.`;
    } else if (fdvToMcapRatio !== null && fdvToMcapRatio >= 6) {
      momentumDecayFactor = 0.78;
      scoreDelta = -4;
      reachDelta = -4;
      riskWarning = `Fresh TGE with ${fdvToMcapRatio.toFixed(1)}x FDV/MCap dilution overhang.`;
    } else if (chg >= 2 && chg <= 20) {
      momentumDecayFactor = 0.92;
      scoreDelta = 2;
      reachDelta = 1;
    } else {
      momentumDecayFactor = 0.86;
    }
  } else if (phase === 'unlock_watch') {
    const ageDays = hoursSinceListing !== null ? (hoursSinceListing / 24).toFixed(1) : null;
    label = ageDays ? `Post-TGE Unlock Watch (${ageDays}d)` : 'TGE / Airdrop Unlock Watch';
    if (fdvToMcapRatio !== null && fdvToMcapRatio >= 5.5) {
      momentumDecayFactor = chg >= 18 ? 0.76 : 0.85;
      scoreDelta = -5;
      reachDelta = -4;
      riskWarning = `Day 3–14 unlock & vesting window with ${fdvToMcapRatio.toFixed(1)}x FDV overhang.`;
    } else {
      momentumDecayFactor = 0.9;
      scoreDelta = -1;
    }
  } else if (fdvToMcapRatio !== null && fdvToMcapRatio >= 8) {
    momentumDecayFactor = 0.88;
    riskWarning = `High FDV/MCap float overhang (${fdvToMcapRatio.toFixed(1)}x).`;
  }

  return {
    phase,
    hoursSinceListing,
    fdvToMcapRatio,
    momentumDecayFactor,
    scoreDelta,
    reachDelta,
    label,
    riskWarning,
  };
}

export function classifyAlphaLongCandidates(
  tokens: AlphaTokenRecord[],
  options: AlphaLongClassifierOptions = {}
): AlphaLongClassificationResult {
  const inferredMode: AlphaLongResearchMode =
    options.researchMode ??
    (typeof options.minScore === 'number' && options.minScore < 65 ? 'balanced' : 'strict');

  const includeGuarded = options.includeGuarded ?? (inferredMode === 'balanced');
  const minScore =
    typeof options.minScore === 'number'
      ? options.minScore
      : inferredMode === 'strict'
      ? 68
      : 50;
  const maxCandidates =
    options.maxCandidates === undefined
      ? inferredMode === 'strict'
        ? 10
        : null
      : options.maxCandidates;

  const qualified: AlphaLongCandidate[] = [];
  let guardedCount = 0;
  let evaluatedCount = 0;
  const rejectionBreakdown: AlphaLongRejectionBreakdown = {
    thinVolumeOrLiquidity: 0,
    overextendedOrBlowoff: 0,
    weakMomentumOrRange: 0,
    dilutionOrChurn: 0,
    lowConfluence: 0,
    scoreBelowThreshold: 0,
  };

  for (const token of tokens) {
    const effectivePrice =
      typeof token.verifiedPrice === 'number' &&
      Number.isFinite(token.verifiedPrice) &&
      token.verifiedPrice > 0
        ? token.verifiedPrice
        : token.price;
    if (!Number.isFinite(effectivePrice) || effectivePrice <= 0) continue;
    evaluatedCount += 1;

    let bullPoints = 0;
    const reasons: string[] = [];
    const riskFlags: string[] = [];
    const pillars = new Set<'momentum' | 'structure' | 'liquidity' | 'participation' | 'catalyst'>();

    const chg = Number.isFinite(token.change24hPct) ? token.change24hPct : 0;
    const vol = Number.isFinite(token.volume24hUsd) ? token.volume24hUsd : 0;
    const liq =
      typeof token.liquidityUsd === 'number' && Number.isFinite(token.liquidityUsd) && token.liquidityUsd > 0
        ? token.liquidityUsd
        : null;
    const txCount =
      typeof token.txCount24h === 'number' && Number.isFinite(token.txCount24h) ? token.txCount24h : null;
    const holders =
      typeof token.holders === 'number' && Number.isFinite(token.holders) ? token.holders : null;

    let rangePositionPct: number | null = null;
    if (
      typeof token.high24h === 'number' &&
      typeof token.low24h === 'number' &&
      Number.isFinite(token.high24h) &&
      Number.isFinite(token.low24h) &&
      token.high24h > token.low24h
    ) {
      const raw = ((effectivePrice - token.low24h) / (token.high24h - token.low24h)) * 100;
      rangePositionPct = Math.max(0, Math.min(100, Math.round(raw)));
    }

    const volumeToLiquidityRatio = liq && liq > 0 ? Number((vol / liq).toFixed(2)) : null;
    const fdvToMcapRatio =
      typeof token.marketCapUsd === 'number' &&
      typeof token.fdvUsd === 'number' &&
      token.marketCapUsd > 0 &&
      token.fdvUsd > 0
        ? token.fdvUsd / token.marketCapUsd
        : null;

    // 0. Guardrails check first so guardedCount remains accurate across modes
    let isGuarded = false;
    if (token.stTag) {
      bullPoints -= 28;
      isGuarded = true;
      riskFlags.push('ST Risk Warning');
    }
    if (liq !== null && liq < 25_000) {
      bullPoints -= 18;
      isGuarded = true;
      riskFlags.push('Thin Pool Liquidity (<$25K)');
    }
    if (vol < 20_000) {
      isGuarded = true;
    }
    if (fdvToMcapRatio !== null && fdvToMcapRatio >= 6) {
      bullPoints -= fdvToMcapRatio >= 10 ? 10 : 4;
      riskFlags.push('High FDV Overhang');
    }

    if (isGuarded) {
      guardedCount += 1;
      if (!includeGuarded) continue;
    }

    const lifecycle = computeAlphaPostTgeLifecycle({
      listingTime: token.listingTime,
      onlineTge: token.onlineTge,
      onlineAirdrop: token.onlineAirdrop,
      bnExclusive: token.bnExclusive,
      fdvUsd: token.fdvUsd,
      marketCapUsd: token.marketCapUsd,
      change24hPct: chg,
    });
    const dexBuyShare =
      typeof token.dexNetBuyShare1hPct === 'number' && Number.isFinite(token.dexNetBuyShare1hPct)
        ? token.dexNetBuyShare1hPct
        : null;
    const dexTx1h =
      typeof token.dexTxCount1h === 'number' && Number.isFinite(token.dexTxCount1h)
        ? token.dexTxCount1h
        : 0;
    const dexAccel =
      typeof token.dexFlowAcceleration === 'number' && Number.isFinite(token.dexFlowAcceleration)
        ? token.dexFlowAcceleration
        : null;

    const hazardRisk = computeAlphaHazardRisk({
      liquidityUsd: liq,
      marketCapUsd: token.marketCapUsd ?? null,
      fdvUsd: token.fdvUsd ?? null,
      volume24hUsd: vol,
      holders,
      listingTime: token.listingTime ?? null,
      onlineTge: token.onlineTge,
      onlineAirdrop: token.onlineAirdrop,
      change24hPct: chg,
      dexNetBuyShare1hPct: dexBuyShare,
    });
    const dexCexLead = computeDexCexLeadLag({
      dexNetBuyShare1hPct: dexBuyShare,
      dexFlowAcceleration: dexAccel,
      dexTxCount1h: dexTx1h,
      volume24hUsd: vol,
      liquidityUsd: liq,
    });
    const contextualBandit = scoreAlphaContextualBandit({
      liquidityUsd: liq,
      fdvUsd: token.fdvUsd ?? null,
      marketCapUsd: token.marketCapUsd ?? null,
      dexNetBuyShare1hPct: dexBuyShare,
      listingTime: token.listingTime ?? null,
    });

    if (inferredMode === 'strict') {
      if (token.stTag) {
        rejectionBreakdown.dilutionOrChurn += 1;
        continue;
      }

      // A. Depth & Execution Quality
      const minRequiredVol = token.listingCex && liq === null ? 500_000 : 250_000;
      if (vol < minRequiredVol || (liq !== null && liq < 75_000)) {
        rejectionBreakdown.thinVolumeOrLiquidity += 1;
        continue;
      }

      // B. Wash-trading / stagnant turnover / ghost community / predatory FDV traps / heavy DEX sell dump / High Rug Hazard
      if (
        (volumeToLiquidityRatio !== null &&
          ((volumeToLiquidityRatio > 24 && vol < 2_500_000 && !token.listingCex) ||
            volumeToLiquidityRatio < 0.25)) ||
        (txCount !== null && txCount < 350) ||
        (holders !== null && holders < 800 && !token.listingCex) ||
        (fdvToMcapRatio !== null && fdvToMcapRatio >= 10 && vol < 2_000_000) ||
        (dexTx1h >= 30 && dexBuyShare !== null && dexBuyShare < 36) ||
        dexCexLead.status === 'wash_suspect' ||
        (hazardRisk.hazardScorePct >= 76 && vol < 2_500_000)
      ) {
        rejectionBreakdown.dilutionOrChurn += 1;
        continue;
      }

      // C. Anti-chasing exhaustion gate: avoid late vertical spikes (especially fresh TGEs) that dump before TP1
      if (
        chg > 55 ||
        (chg > 34 && rangePositionPct !== null && rangePositionPct >= 95) ||
        (lifecycle.phase === 'fresh_tge' && chg > 40)
      ) {
        rejectionBreakdown.overextendedOrBlowoff += 1;
        continue;
      }

      // D. Weak momentum / falling knife / broken lower-range gate
      const isInstitutionalDipAbsorption =
        chg >= -1.8 &&
        chg < 0.8 &&
        vol >= 2_500_000 &&
        (rangePositionPct === null || rangePositionPct >= 46) &&
        Boolean(token.hotTag || token.onlineTge || token.bnExclusive || token.listingCex);

      if (chg < 0.8 && !isInstitutionalDipAbsorption) {
        rejectionBreakdown.weakMomentumOrRange += 1;
        continue;
      }
      if (rangePositionPct !== null && rangePositionPct < 38) {
        rejectionBreakdown.weakMomentumOrRange += 1;
        continue;
      }
    }

    // 1. Momentum & Continuation Scoring (sweet-spot +3%..+36% continuation beats vertical +90% exhaustion)
    if (chg >= 3 && chg <= 38) {
      const pts = Math.min(22, Math.round(11 + chg * 0.34));
      bullPoints += pts;
      pillars.add('momentum');
      reasons.push(`Bullish Impulse ${fmtSignedPct(chg)}`);
    } else if (chg > 38 && chg <= 55) {
      bullPoints += 16;
      pillars.add('momentum');
      reasons.push(`Breakout Expansion ${fmtSignedPct(chg)}`);
    } else if (chg > 55 && chg <= 95) {
      bullPoints += 11;
      riskFlags.push('Extended Move · Size Carefully');
    } else if (chg > 95) {
      bullPoints += 4;
      riskFlags.push('Extended Pump · Wait Pullback');
    } else if (chg >= 0.8 && chg < 3) {
      bullPoints += 11;
      pillars.add('momentum');
      reasons.push(`Constructive Bid ${fmtSignedPct(chg)}`);
    } else if (chg >= -4 && chg < 0.8 && vol >= 250_000) {
      bullPoints += 6;
      if (vol >= 2_500_000) pillars.add('momentum');
      reasons.push(`High-Vol Support Absorption (${fmtSignedPct(chg)})`);
    } else if (chg <= -12) {
      bullPoints -= 14;
      riskFlags.push('Heavy 24H Drawdown');
    }

    // 2. 24H Range Breakout & Coiled Base Structure
    if (rangePositionPct !== null) {
      if (rangePositionPct >= 58 && rangePositionPct <= 88 && chg >= 0) {
        bullPoints += 15;
        pillars.add('structure');
        reasons.push(`Upper-Range Strength (${rangePositionPct}%)`);
      } else if (rangePositionPct > 88 && rangePositionPct <= 95 && chg > 0) {
        bullPoints += 11;
        pillars.add('structure');
        reasons.push(`24H High Press (${rangePositionPct}%)`);
      } else if (rangePositionPct > 95 && chg > 0) {
        bullPoints += 7;
        riskFlags.push(`Near 24H High (${rangePositionPct}%)`);
      } else if (rangePositionPct >= 38 && rangePositionPct < 58 && chg >= -1.5) {
        bullPoints += 9;
        pillars.add('structure');
        reasons.push(`Mid-Range Reclaim (${rangePositionPct}%)`);
      }
    }

    // 3. Volume Depth, Liquidity & Healthy Turnover Velocity
    if (vol >= 5_000_000) {
      bullPoints += 16;
      pillars.add('liquidity');
      reasons.push('High Liquidity Flow ($5M+)');
    } else if (vol >= 1_500_000) {
      bullPoints += 12;
      pillars.add('liquidity');
      reasons.push('Strong Alpha Vol ($1.5M+)');
    } else if (vol >= 500_000) {
      bullPoints += 8;
      pillars.add('liquidity');
      reasons.push('Verified Depth ($500K+)');
    } else if (vol >= 250_000) {
      bullPoints += 5;
    } else if (vol < 20_000) {
      bullPoints -= 14;
      riskFlags.push('Thin 24H Volume');
    }

    if (liq !== null && liq >= 350_000) {
      bullPoints += 5;
      pillars.add('liquidity');
    }

    if (volumeToLiquidityRatio !== null) {
      if (volumeToLiquidityRatio >= 0.5 && volumeToLiquidityRatio <= 12) {
        bullPoints += 8;
        pillars.add('liquidity');
        reasons.push(`Healthy Turnover (${volumeToLiquidityRatio.toFixed(1)}x Liq)`);
      } else if (volumeToLiquidityRatio > 22 && !token.listingCex) {
        bullPoints -= 8;
        riskFlags.push(`Elevated Churn (${volumeToLiquidityRatio.toFixed(0)}x Liq)`);
      }
    }

    // 4. On-Chain Participation & Alpha Score Validation
    if (txCount !== null && txCount >= 2000) {
      bullPoints += 7;
      pillars.add('participation');
    } else if (txCount !== null && txCount >= 1000) {
      bullPoints += 4;
      pillars.add('participation');
    }

    if (holders !== null && holders >= 5000) {
      bullPoints += 5;
      pillars.add('participation');
    }

    if (typeof token.score === 'number' && Number.isFinite(token.score) && token.score >= 70) {
      bullPoints += 8;
      pillars.add('participation');
      reasons.push(`Alpha Score ${Math.round(token.score)}`);
    }

    // 5. Verified Pricing, Smart-Money DEX Flow, Post-TGE Lifecycle & Native Exchange Catalysts
    const hasVerifiedQuote = Boolean(
      (typeof token.verifiedPrice === 'number' && token.verifiedPrice > 0) ||
        token.priceConfidenceGrade === 'High Precision' ||
        token.priceConfidenceGrade === 'DEX Consensus' ||
        token.priceConfidenceGrade === 'Verified Live'
    );
    if (hasVerifiedQuote) {
      bullPoints += token.priceConfidenceGrade === 'High Precision' ? 5 : 4;
    }

    if (dexTx1h >= 20 && dexBuyShare !== null) {
      if (dexBuyShare >= 60 && (dexAccel === null || dexAccel >= 1.15)) {
        bullPoints += 8;
        pillars.add('participation');
        reasons.push(`DEX Smart-Money Buy Flow (${dexBuyShare.toFixed(0)}%)`);
      } else if (dexBuyShare >= 55) {
        bullPoints += 5;
        pillars.add('participation');
        reasons.push(`Net DEX Buy Imbalance (${dexBuyShare.toFixed(0)}%)`);
      } else if (dexBuyShare <= 41) {
        bullPoints -= 8;
        riskFlags.push(`Heavy DEX Sell Pressure (${dexBuyShare.toFixed(0)}% buys)`);
      }
    }

    bullPoints += lifecycle.scoreDelta;
    bullPoints += Math.round(hazardRisk.scoreAdjustment * 0.5) + dexCexLead.flowScoreAdjustment + Math.round(contextualBandit.priorTilt * 10);
    if (dexCexLead.status === 'dex_accumulating' && dexCexLead.note) {
      pillars.add('participation');
      reasons.push(`DEX Lead Flow (${dexBuyShare?.toFixed(0) ?? '60'}% buys)`);
    } else if (dexCexLead.status === 'wash_suspect' && dexCexLead.note) {
      riskFlags.push('Wash-Volume Anomaly');
    }
    if (hazardRisk.warnings[0]) {
      riskFlags.push(hazardRisk.warnings[0]);
    }
    if (lifecycle.riskWarning) {
      riskFlags.push(lifecycle.riskWarning);
    }

    if (token.onlineTge || token.bnExclusive) {
      bullPoints += 8;
      pillars.add('catalyst');
      reasons.push(token.bnExclusive ? 'Binance Exclusive' : 'Online TGE Catalyst');
    }
    if (token.hotTag) {
      bullPoints += 7;
      pillars.add('catalyst');
      reasons.push('Hot Rotation Flow');
    }
    if (token.onlineAirdrop) {
      bullPoints += 5;
      pillars.add('catalyst');
      reasons.push('Active Airdrop');
    }
    if (token.listingCex) {
      bullPoints += 5;
      pillars.add('catalyst');
      reasons.push('CEX Spot Listed');
    }
    if (token.innovationTag) {
      bullPoints += 4;
      pillars.add('catalyst');
      reasons.push('Bybit Innovation Pair');
    }

    const confluenceCount = pillars.size;
    const probabilityScore = Math.min(96, Math.max(35, Math.round(28 + bullPoints)));

    if (inferredMode === 'strict' && confluenceCount < 3) {
      rejectionBreakdown.lowConfluence += 1;
      continue;
    }

    if (probabilityScore < minScore || reasons.length === 0) {
      rejectionBreakdown.scoreBelowThreshold += 1;
      continue;
    }

    // 6. Calibrated Trade Geometry (Achievable 24H Alpha Spot Long Envelope)
    const swingPct =
      token.high24h && token.low24h && token.low24h > 0 && token.high24h > token.low24h
        ? Math.min(0.095, Math.max(0.026, (token.high24h - token.low24h) / effectivePrice))
        : 0.044;
    const stopDistancePct = Math.min(0.056, Math.max(0.022, swingPct * 0.5));

    const entryZoneLow = roundAlphaLongPrice(effectivePrice * (1 - stopDistancePct * 0.28), effectivePrice);
    const entryZoneHigh = roundAlphaLongPrice(effectivePrice * 1.003, effectivePrice);
    const rawSl = effectivePrice * (1 - stopDistancePct);
    const anchoredSl =
      token.low24h && token.low24h > effectivePrice * 0.91 && token.low24h < effectivePrice * 0.985
        ? Math.max(rawSl * 0.92, token.low24h * 0.994)
        : rawSl;
    const stopLoss = roundAlphaLongPrice(Math.max(effectivePrice * 0.91, anchoredSl), effectivePrice);
    const riskUnit = Math.max(effectivePrice * 0.014, effectivePrice - stopLoss);

    const isExtendedHigh = rangePositionPct !== null && rangePositionPct >= 86;
    const tp1Mult = isExtendedHigh ? 1.54 : 1.62;
    const tp2Mult = isExtendedHigh ? 2.22 : 2.42;
    let takeProfit1 = roundAlphaLongPrice(effectivePrice + riskUnit * tp1Mult, effectivePrice);
    if (takeProfit1 <= entryZoneHigh) {
      takeProfit1 = roundAlphaLongPrice(entryZoneHigh + riskUnit * 1.54, effectivePrice);
    }
    let riskReward1 = Number(((takeProfit1 - effectivePrice) / Math.max(1e-12, riskUnit)).toFixed(2));
    if (riskReward1 < 1.5) {
      takeProfit1 = roundAlphaLongPrice(effectivePrice + riskUnit * 1.54, effectivePrice);
      riskReward1 = Number(((takeProfit1 - effectivePrice) / Math.max(1e-12, riskUnit)).toFixed(2));
    }
    let takeProfit2 = roundAlphaLongPrice(effectivePrice + riskUnit * tp2Mult, effectivePrice);
    if (takeProfit2 <= takeProfit1) {
      takeProfit2 = roundAlphaLongPrice(takeProfit1 + riskUnit * 0.75, effectivePrice);
    }

    // 7. Realistic TP1 Reachability & Institutional Research Grade
    let tp1ReachPct = Math.round(probabilityScore * 0.72 + confluenceCount * 4.2);
    if (chg >= 3 && chg <= 26) tp1ReachPct += 5;
    if (rangePositionPct !== null && rangePositionPct >= 55 && rangePositionPct <= 84) tp1ReachPct += 4;
    if (vol >= 2_500_000) tp1ReachPct += 3;
    if (hasVerifiedQuote) tp1ReachPct += 3;
    if (dexTx1h >= 20 && dexBuyShare !== null) {
      if (dexBuyShare >= 57) tp1ReachPct += 4;
      else if (dexBuyShare <= 43) tp1ReachPct -= 5;
    }
    tp1ReachPct += lifecycle.reachDelta;
    tp1ReachPct += Math.round(
      dexCexLead.flowScoreAdjustment * 0.6 +
        (hazardRisk.scoreAdjustment > 0 ? 1 : hazardRisk.scoreAdjustment <= -8 ? -4 : 0)
    );
    if (rangePositionPct !== null && rangePositionPct > 92) tp1ReachPct -= 6;
    if (riskFlags.length > 0) tp1ReachPct -= riskFlags.length * 6;
    const tp1ReachabilityPct = Math.max(38, Math.min(93, tp1ReachPct));

    const researchGrade: AlphaLongResearchGrade =
      probabilityScore >= 84 && confluenceCount >= 4 && tp1ReachabilityPct >= 76
        ? 'A+'
        : probabilityScore >= 75 && confluenceCount >= 3
        ? 'A'
        : probabilityScore >= 66
        ? 'B+'
        : 'B';

    let tier: AlphaLongSetupTier = 'Early Momentum';
    if (probabilityScore >= 75 && chg >= 3) {
      tier = 'Breakout Leader';
    } else if (chg < 5 && (token.onlineTge || token.onlineAirdrop || token.hotTag || vol >= 1_000_000)) {
      tier = 'Accumulation Watch';
    }

    const alignedToken = effectivePrice !== token.price ? { ...token, price: effectivePrice } : token;
    const researchSummary = `${researchGrade} · ${confluenceCount}/5 pillars (${reasons.slice(0, 2).join(', ')})`;

    qualified.push({
      token: alignedToken,
      probabilityScore,
      tier,
      researchGrade,
      confluenceCount,
      tp1ReachabilityPct,
      researchSummary,
      reasons: reasons.slice(0, 4),
      riskFlags: riskFlags.slice(0, 3),
      isGuarded,
      rangePositionPct,
      volumeToLiquidityRatio,
      entryZoneLow,
      entryZoneHigh,
      stopLoss,
      takeProfit1,
      takeProfit2,
      riskReward1,
      candleAudit: null,
      postTgePhase: lifecycle.phase,
      dexNetBuyShare1hPct: dexBuyShare,
      alphaMlTelemetry: {
        hazardScorePct: hazardRisk.hazardScorePct,
        survivalProbPct: hazardRisk.survivalProbPct,
        hazardTier: hazardRisk.tier,
        dexCexLeadStatus: dexCexLead.status,
        contextualBanditScorePct: contextualBandit.sampledScorePct,
      },
    });
  }

  // Sort by Market-Hit Composite Quality (conviction + TP1 reachability + confluence + log volume)
  qualified.sort((a, b) => {
    const scoreA = a.probabilityScore * 0.65 + a.tp1ReachabilityPct * 0.35;
    const scoreB = b.probabilityScore * 0.65 + b.tp1ReachabilityPct * 0.35;
    if (Math.abs(scoreB - scoreA) >= 0.4) return scoreB - scoreA;
    if (b.confluenceCount !== a.confluenceCount) return b.confluenceCount - a.confluenceCount;
    return b.token.volume24hUsd - a.token.volume24hUsd;
  });

  const qualifiedCount = qualified.length;
  const shortlistCapped =
    typeof maxCandidates === 'number' && maxCandidates > 0 && qualified.length > maxCandidates;
  const candidates =
    typeof maxCandidates === 'number' && maxCandidates > 0
      ? qualified.slice(0, maxCandidates)
      : qualified;

  const rejectedResearchCount = Math.max(0, evaluatedCount - guardedCount - qualifiedCount);

  return {
    candidates,
    qualifiedCount,
    evaluatedCount,
    rejectedResearchCount,
    rejectionBreakdown,
    researchMode: inferredMode,
    shortlistCapped,
    guardedCount,
    binanceCount: candidates.filter((c) => c.token.venue === 'Binance Alpha').length,
    bybitCount: candidates.filter((c) => c.token.venue === 'Bybit Alpha').length,
    catalystCount: candidates.filter(
      (c) => c.token.hotTag || c.token.onlineTge || c.token.onlineAirdrop || c.token.bnExclusive
    ).length,
  };
}
