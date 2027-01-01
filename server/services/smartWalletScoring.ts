import type {
  ConfidenceLevel,
  DataCompleteness,
  ExtendedWalletClassification,
  ScoringConfigDto,
} from '../../src/types/smartWalletPro.ts';

export const DEFAULT_SCORING_CONFIG: ScoringConfigDto = {
  weightRepeatEarlyEntries: 25,
  weightEarlyEntryTiming: 20,
  weightRealizedProfit: 20,
  weightRiskAdjusted: 15,
  weightConsistency: 10,
  weightDataTransparency: 10,
  minGainThresholdPct: 10,
  minLiquidityUsd: 50_000,
  minVolumeUsd: 100_000,
  minBuyUsd: 500,
  minTokensForHighScore: 2,
  minTradesForHighConfidence: 6,
  defaultAlertThresholdUsd: 10_000,
  whaleAlertThresholdUsd: 50_000,
  updatedByEmail: 'system',
  updatedAt: new Date(0).toISOString(),
};

export interface RawWalletTxForFifo {
  tokenSymbol: string;
  tokenContract?: string | null;
  chain: string;
  txType: string; // 'buy' | 'sell' | 'transfer' | 'exchange_inflow' | 'exchange_outflow'
  tokenAmount: number;
  usdValue: number;
  pricePerTokenUsd: number;
  isEarlyEntry?: boolean;
  isPeakExit?: boolean;
  blockTimestamp: Date;
}

export interface ComputedFifoPosition {
  tokenSymbol: string;
  chain: string;
  tokenContract: string | null;
  status: 'open' | 'partial' | 'closed';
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
  dataStatus: 'VERIFIED' | 'PARTIAL' | 'INSUFFICIENT DATA';
  firstAcquiredAt: Date;
  lastActivityAt: Date;
}

interface FifoLot {
  qty: number;
  unitCostUsd: number;
  acquiredAtMs: number;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Deterministic FIFO position accounting engine.
 * - Transfers / exchange deposits / exchange withdrawals NEVER create realized PnL.
 * - Partial sells match earliest acquisition lots first (FIFO).
 * - Separates realized PnL (completed disposals) from unrealized PnL (remaining cost basis vs live price).
 */
export function computeFifoPositions(
  txs: RawWalletTxForFifo[],
  currentPriceBySymbol: Map<string, number>,
  nowMs = Date.now()
): ComputedFifoPosition[] {
  const byToken = new Map<string, RawWalletTxForFifo[]>();
  for (const tx of txs) {
    const sym = String(tx.tokenSymbol || '').toUpperCase().trim();
    if (!sym) continue;
    if (!byToken.has(sym)) byToken.set(sym, []);
    byToken.get(sym)!.push(tx);
  }

  const results: ComputedFifoPosition[] = [];

  for (const [symbol, tokenTxs] of byToken.entries()) {
    const sorted = [...tokenTxs].sort(
      (a, b) => a.blockTimestamp.getTime() - b.blockTimestamp.getTime()
    );

    const lots: FifoLot[] = [];
    let totalAcquiredTokens = 0;
    let totalDisposedTokens = 0;
    let totalCostBasisUsd = 0;
    let totalProceedsUsd = 0;
    let realizedPnlUsd = 0;
    let matchedDisposalCostUsd = 0;
    let buyCount = 0;
    let sellCount = 0;
    let transferCount = 0;
    let wasEarlyEntry = false;
    let unmatchedSell = false;
    let tokenContract: string | null = null;
    let chain = sorted[0]?.chain || 'ethereum';

    let firstAcquiredAt = sorted[0]?.blockTimestamp || new Date(nowMs);
    let lastActivityAt = sorted[0]?.blockTimestamp || new Date(nowMs);
    let weightedHoldHoursNum = 0;
    let weightedHoldHoursDen = 0;
    let minObservedPrice = Number.POSITIVE_INFINITY;
    let maxObservedPrice = 0;

    for (const tx of sorted) {
      if (tx.tokenContract) tokenContract = tx.tokenContract;
      if (tx.chain) chain = tx.chain;
      if (tx.isEarlyEntry) wasEarlyEntry = true;
      const ts = tx.blockTimestamp;
      if (ts.getTime() > lastActivityAt.getTime()) lastActivityAt = ts;

      const qty = Number(tx.tokenAmount || 0);
      const usd = Number(tx.usdValue || 0);
      const unitPrice =
        tx.pricePerTokenUsd > 0
          ? tx.pricePerTokenUsd
          : qty > 0 && usd > 0
          ? usd / qty
          : 0;

      if (unitPrice > 0) {
        if (unitPrice < minObservedPrice) minObservedPrice = unitPrice;
        if (unitPrice > maxObservedPrice) maxObservedPrice = unitPrice;
      }

      const kind = String(tx.txType || '').toLowerCase();

      if (kind === 'buy') {
        buyCount += 1;
        if (buyCount === 1) firstAcquiredAt = ts;
        const effectiveQty = qty > 0 ? qty : unitPrice > 0 && usd > 0 ? usd / unitPrice : 0;
        const effectiveCost = usd > 0 ? usd : effectiveQty * unitPrice;
        if (effectiveQty > 0 && effectiveCost >= 0) {
          lots.push({
            qty: effectiveQty,
            unitCostUsd: effectiveQty > 0 ? effectiveCost / effectiveQty : 0,
            acquiredAtMs: ts.getTime(),
          });
          totalAcquiredTokens += effectiveQty;
          totalCostBasisUsd += effectiveCost;
        }
      } else if (kind === 'sell') {
        sellCount += 1;
        let qtyToDispose = qty > 0 ? qty : unitPrice > 0 && usd > 0 ? usd / unitPrice : 0;
        const effectiveProceeds = usd > 0 ? usd : qtyToDispose * unitPrice;
        const saleUnitPrice = qtyToDispose > 0 ? effectiveProceeds / qtyToDispose : unitPrice;

        if (qtyToDispose > 0) {
          totalDisposedTokens += qtyToDispose;
          totalProceedsUsd += effectiveProceeds;

          let lotMatchedQty = 0;
          let lotCostMatched = 0;
          while (qtyToDispose > 1e-12 && lots.length > 0) {
            const head = lots[0];
            const take = Math.min(head.qty, qtyToDispose);
            lotCostMatched += take * head.unitCostUsd;
            lotMatchedQty += take;
            const heldHours = Math.max(0, (ts.getTime() - head.acquiredAtMs) / 3_600_000);
            weightedHoldHoursNum += heldHours * take;
            weightedHoldHoursDen += take;
            head.qty -= take;
            qtyToDispose -= take;
            if (head.qty <= 1e-12) lots.shift();
          }

          if (qtyToDispose > 1e-9) {
            // Sold more than observed prior buys (partial history / external deposit)
            unmatchedSell = true;
          }

          // Only compute realized PnL on matched FIFO cost basis (no fabricated zero-cost profits!)
          if (lotMatchedQty > 0 && saleUnitPrice > 0) {
            const matchedProceeds = lotMatchedQty * saleUnitPrice;
            realizedPnlUsd += matchedProceeds - lotCostMatched;
            matchedDisposalCostUsd += lotCostMatched;
          }
        }
      } else {
        // transfers, exchange_inflow, exchange_outflow MUST NOT trigger realized PnL
        transferCount += 1;
      }
    }

    const remainingTokens = lots.reduce((sum, l) => sum + l.qty, 0);
    const remainingCostBasisUsd = lots.reduce((sum, l) => sum + l.qty * l.unitCostUsd, 0);
    const avgEntryPriceUsd =
      totalAcquiredTokens > 0
        ? totalCostBasisUsd / totalAcquiredTokens
        : minObservedPrice !== Number.POSITIVE_INFINITY
        ? minObservedPrice
        : 0;
    const avgExitPriceUsd =
      totalDisposedTokens > 0 ? totalProceedsUsd / totalDisposedTokens : 0;

    const livePrice = currentPriceBySymbol.get(symbol) || 0;
    const currentPriceUsd =
      livePrice > 0
        ? livePrice
        : avgExitPriceUsd > 0
        ? avgExitPriceUsd
        : avgEntryPriceUsd;

    if (currentPriceUsd > 0) {
      if (currentPriceUsd > maxObservedPrice) maxObservedPrice = currentPriceUsd;
      if (currentPriceUsd < minObservedPrice) minObservedPrice = currentPriceUsd;
    }

    const unrealizedPnlUsd =
      remainingTokens > 0 && currentPriceUsd > 0
        ? remainingTokens * currentPriceUsd - remainingCostBasisUsd
        : 0;

    const estimatedTotalPnlUsd = realizedPnlUsd + unrealizedPnlUsd;
    const baseCost = totalCostBasisUsd > 0 ? totalCostBasisUsd : matchedDisposalCostUsd;
    const roiPct = baseCost > 0 ? (estimatedTotalPnlUsd / baseCost) * 100 : 0;

    let status: 'open' | 'partial' | 'closed' = 'open';
    if (totalAcquiredTokens > 0 && remainingTokens <= totalAcquiredTokens * 0.02 && sellCount > 0) {
      status = 'closed';
    } else if (sellCount > 0 && remainingTokens > 0) {
      status = 'partial';
    }

    // Add open lot holding time into weighted duration
    for (const lot of lots) {
      if (lot.qty > 0) {
        const openHours = Math.max(0, (nowMs - lot.acquiredAtMs) / 3_600_000);
        weightedHoldHoursNum += openHours * lot.qty;
        weightedHoldHoursDen += lot.qty;
      }
    }
    const holdingDurationHours =
      weightedHoldHoursDen > 0 ? weightedHoldHoursNum / weightedHoldHoursDen : 0;

    const mfePct =
      avgEntryPriceUsd > 0 && maxObservedPrice > 0
        ? Math.max(0, ((maxObservedPrice - avgEntryPriceUsd) / avgEntryPriceUsd) * 100)
        : 0;
    const maePct =
      avgEntryPriceUsd > 0 && minObservedPrice !== Number.POSITIVE_INFINITY
        ? Math.min(0, ((minObservedPrice - avgEntryPriceUsd) / avgEntryPriceUsd) * 100)
        : 0;

    let dataStatus: 'VERIFIED' | 'PARTIAL' | 'INSUFFICIENT DATA' = 'PARTIAL';
    if (buyCount === 0 && sellCount === 0) {
      dataStatus = 'INSUFFICIENT DATA';
    } else if (buyCount >= 1 && !unmatchedSell && livePrice > 0) {
      dataStatus = sellCount > 0 ? 'VERIFIED' : 'PARTIAL';
    } else if (unmatchedSell) {
      dataStatus = 'PARTIAL';
    }

    results.push({
      tokenSymbol: symbol,
      chain,
      tokenContract,
      status,
      totalAcquiredTokens,
      totalDisposedTokens,
      remainingTokens,
      totalCostBasisUsd,
      remainingCostBasisUsd,
      totalProceedsUsd,
      avgEntryPriceUsd,
      avgExitPriceUsd,
      currentPriceUsd,
      realizedPnlUsd,
      unrealizedPnlUsd,
      estimatedTotalPnlUsd,
      roiPct: clamp(roiPct, -100, 10_000),
      maxFavorableExcursionPct: clamp(mfePct, 0, 10_000),
      maxAdverseExcursionPct: clamp(maePct, -100, 0),
      holdingDurationHours: clamp(holdingDurationHours, 0, 100_000),
      buyCount,
      sellCount,
      transferCount,
      wasEarlyEntry,
      dataStatus,
      firstAcquiredAt,
      lastActivityAt,
    });
  }

  return results.sort((a, b) => Math.abs(b.estimatedTotalPnlUsd) - Math.abs(a.estimatedTotalPnlUsd));
}

export interface WalletScoreInput {
  positions: ComputedFifoPosition[];
  earlyEntriesCount: number;
  repeatEarlyTokensCount: number;
  totalBuyVolumeUsd: number;
  estimatedPortfolioUsd: number;
  isExchangeWallet: boolean;
  lastActiveAt: Date;
  firstSeenAt: Date;
  nowMs?: number;
}

export interface WalletScoreOutput {
  intelligenceScore: number;
  confidenceLevel: ConfidenceLevel;
  dataCompleteness: DataCompleteness;
  primaryClassification: ExtendedWalletClassification;
  classifications: ExtendedWalletClassification[];
  scoreRepeatEarly: number;
  scoreEarlyTiming: number;
  scoreRealizedProfit: number;
  scoreRiskAdjusted: number;
  scoreConsistency: number;
  scoreTransparency: number;
  winRatePct: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  rationale: string;
}

/**
 * Transparent weighted Intelligence Scoring engine (default weights: 25/20/20/15/10/10).
 * Keeps Confidence Level strictly separate from Intelligence Score.
 * Never awards high scores based on 1–2 trades.
 */
export function computeWalletIntelligenceScore(
  input: WalletScoreInput,
  cfg: ScoringConfigDto = DEFAULT_SCORING_CONFIG
): WalletScoreOutput {
  const nowMs = input.nowMs ?? Date.now();
  const positions = input.positions;
  const totalTrades = positions.reduce((s, p) => s + p.buyCount + p.sellCount, 0);
  const totalTokens = positions.length;
  const closedOrPartial = positions.filter((p) => p.sellCount > 0 && p.buyCount > 0);
  const evaluatedForWin = positions.filter((p) => p.buyCount > 0 || p.sellCount > 0);
  const winningPositions = evaluatedForWin.filter((p) => p.estimatedTotalPnlUsd > 0);
  const winRatePct =
    evaluatedForWin.length > 0 ? (winningPositions.length / evaluatedForWin.length) * 100 : 0;

  const realizedPnlUsd = positions.reduce((s, p) => s + p.realizedPnlUsd, 0);
  const unrealizedPnlUsd = positions.reduce((s, p) => s + p.unrealizedPnlUsd, 0);
  const totalCost = positions.reduce((s, p) => s + p.totalCostBasisUsd, 0);
  const netRoiPct = totalCost > 0 ? ((realizedPnlUsd + unrealizedPnlUsd) / totalCost) * 100 : 0;
  const avgMae =
    positions.length > 0
      ? positions.reduce((s, p) => s + Math.abs(p.maxAdverseExcursionPct), 0) / positions.length
      : 0;
  const verifiedCount = positions.filter((p) => p.dataStatus === 'VERIFIED').length;
  const partialCount = positions.filter((p) => p.dataStatus === 'PARTIAL').length;

  // 1) Repeated profitable early entries (0–100)
  const repeatEarlyTokens = Math.max(
    input.repeatEarlyTokensCount,
    positions.filter((p) => p.wasEarlyEntry && p.estimatedTotalPnlUsd >= 0).length
  );
  const scoreRepeatEarly = clamp(
    repeatEarlyTokens >= 4
      ? 92
      : repeatEarlyTokens === 3
      ? 80
      : repeatEarlyTokens === 2
      ? 62
      : input.earlyEntriesCount >= 1
      ? 36
      : 10,
    0,
    100
  );

  // 2) Early entry timing (0–100)
  const avgMfe =
    positions.length > 0
      ? positions.reduce((s, p) => s + p.maxFavorableExcursionPct, 0) / positions.length
      : 0;
  const earlyRatio = totalTokens > 0 ? input.earlyEntriesCount / totalTokens : 0;
  const scoreEarlyTiming = clamp(
    earlyRatio * 60 + Math.min(40, avgMfe * 0.75),
    0,
    100
  );

  // 3) Realized profitability (0–100) — neutral 40 when no closed sells yet
  let scoreRealizedProfit = 40;
  if (closedOrPartial.length > 0) {
    const realizedRoi = totalCost > 0 ? (realizedPnlUsd / totalCost) * 100 : 0;
    scoreRealizedProfit = clamp(45 + realizedRoi * 0.8 + (realizedPnlUsd > 5_000 ? 15 : 0), 0, 100);
  } else if (unrealizedPnlUsd > 0) {
    scoreRealizedProfit = clamp(40 + Math.min(20, netRoiPct * 0.3), 0, 60);
  } else if (unrealizedPnlUsd < 0) {
    scoreRealizedProfit = clamp(40 + Math.max(-25, netRoiPct * 0.3), 10, 40);
  }

  // 4) Risk-adjusted returns (0–100)
  const drawdownPenalty = Math.min(45, avgMae * 1.1);
  const scoreRiskAdjusted = clamp(55 + clamp(netRoiPct * 0.45, -25, 38) - drawdownPenalty, 0, 100);

  // 5) Consistency across tokens (0–100)
  const scoreConsistency = clamp(
    (winRatePct * 0.65) + Math.min(35, totalTokens * 10),
    0,
    100
  );

  // 6) Data transparency & history quality (0–100)
  const transparencyBase =
    totalTokens > 0 ? ((verifiedCount * 1 + partialCount * 0.55) / totalTokens) * 70 : 10;
  const sampleBonus = Math.min(30, totalTrades * 4);
  const scoreTransparency = clamp(transparencyBase + sampleBonus, 0, 100);

  const wSum =
    Math.max(0, cfg.weightRepeatEarlyEntries) +
    Math.max(0, cfg.weightEarlyEntryTiming) +
    Math.max(0, cfg.weightRealizedProfit) +
    Math.max(0, cfg.weightRiskAdjusted) +
    Math.max(0, cfg.weightConsistency) +
    Math.max(0, cfg.weightDataTransparency);

  const norm = wSum > 0 ? wSum : 100;
  let rawScore =
    (scoreRepeatEarly * cfg.weightRepeatEarlyEntries +
      scoreEarlyTiming * cfg.weightEarlyEntryTiming +
      scoreRealizedProfit * cfg.weightRealizedProfit +
      scoreRiskAdjusted * cfg.weightRiskAdjusted +
      scoreConsistency * cfg.weightConsistency +
      scoreTransparency * cfg.weightDataTransparency) /
    norm;

  // Guardrail: never award high scores on 1–2 trades or insufficient token breadth
  if (totalTrades <= 1) {
    rawScore = Math.min(rawScore, 48);
  } else if (totalTrades <= 2 || totalTokens < cfg.minTokensForHighScore) {
    rawScore = Math.min(rawScore, 64);
  }
  const intelligenceScore = Math.round(clamp(rawScore, 0, 100) * 10) / 10;

  // Separate Confidence Level (strictly evidence-based)
  let confidenceLevel: ConfidenceLevel = 'Insufficient Evidence';
  if (totalTrades >= cfg.minTradesForHighConfidence && totalTokens >= 2 && verifiedCount >= 1) {
    confidenceLevel = 'High';
  } else if (totalTrades >= 3 && (totalTokens >= 2 || closedOrPartial.length >= 1)) {
    confidenceLevel = 'Medium';
  } else if (totalTrades >= 1) {
    confidenceLevel = 'Low';
  }

  let dataCompleteness: DataCompleteness = 'INSUFFICIENT DATA';
  if (totalTrades >= 6 && verifiedCount >= Math.max(1, Math.floor(totalTokens * 0.6))) {
    dataCompleteness = 'FULL';
  } else if (totalTrades >= 2) {
    dataCompleteness = 'PARTIAL';
  } else if (totalTrades === 1) {
    dataCompleteness = 'LIMITED';
  }

  // Wallet classifications (9 types)
  const classifications: ExtendedWalletClassification[] = [];
  const daysSinceActive = (nowMs - input.lastActiveAt.getTime()) / 86_400_000;
  const ageDays = (nowMs - input.firstSeenAt.getTime()) / 86_400_000;

  if (totalTrades < 1 || dataCompleteness === 'INSUFFICIENT DATA') {
    classifications.push('Insufficient Evidence Wallet');
  }
  if (input.estimatedPortfolioUsd >= 50_000 || input.totalBuyVolumeUsd >= 75_000) {
    classifications.push('Whale Wallet');
  }
  if (intelligenceScore >= 68 && totalTokens >= cfg.minTokensForHighScore && confidenceLevel !== 'Insufficient Evidence') {
    classifications.push('Smart Money Wallet');
  }
  if (input.earlyEntriesCount >= 1) {
    classifications.push('Early Buyer Wallet');
  }
  if (realizedPnlUsd >= 500 || (closedOrPartial.length >= 1 && winRatePct >= 60)) {
    classifications.push('Profitable Trader Wallet');
  }
  if (totalTrades >= 8) {
    classifications.push('High-Activity Wallet');
  }
  if (daysSinceActive >= 21) {
    classifications.push('Dormant Wallet');
  }
  if (ageDays <= 3 && !classifications.includes('Smart Money Wallet')) {
    classifications.push('Newly Discovered Wallet');
  }
  if (avgMae >= 35 && netRoiPct < -15) {
    classifications.push('High-Risk Wallet');
  }

  if (classifications.length === 0) {
    classifications.push('Newly Discovered Wallet');
  }

  const priorityOrder: ExtendedWalletClassification[] = [
    'Smart Money Wallet',
    'Whale Wallet',
    'Profitable Trader Wallet',
    'Early Buyer Wallet',
    'High-Risk Wallet',
    'High-Activity Wallet',
    'Dormant Wallet',
    'Newly Discovered Wallet',
    'Insufficient Evidence Wallet',
  ];
  const primaryClassification =
    priorityOrder.find((c) => classifications.includes(c)) || classifications[0];

  const rationaleParts = [
    `${totalTrades} observed trade(s) across ${totalTokens} token(s)`,
    `repeat early entries: ${repeatEarlyTokens}`,
    closedOrPartial.length > 0
      ? `FIFO realized PnL: $${Math.round(realizedPnlUsd).toLocaleString()}`
      : 'no closed DEX sells observed yet',
    totalTrades <= 2 ? 'score capped due to limited trade sample' : `confidence: ${confidenceLevel}`,
  ];

  return {
    intelligenceScore,
    confidenceLevel,
    dataCompleteness,
    primaryClassification,
    classifications,
    scoreRepeatEarly: Math.round(scoreRepeatEarly * 10) / 10,
    scoreEarlyTiming: Math.round(scoreEarlyTiming * 10) / 10,
    scoreRealizedProfit: Math.round(scoreRealizedProfit * 10) / 10,
    scoreRiskAdjusted: Math.round(scoreRiskAdjusted * 10) / 10,
    scoreConsistency: Math.round(scoreConsistency * 10) / 10,
    scoreTransparency: Math.round(scoreTransparency * 10) / 10,
    winRatePct: Math.round(winRatePct * 10) / 10,
    realizedPnlUsd: Math.round(realizedPnlUsd * 100) / 100,
    unrealizedPnlUsd: Math.round(unrealizedPnlUsd * 100) / 100,
    rationale: rationaleParts.join(' · '),
  };
}
